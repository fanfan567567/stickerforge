import { ipcMain, dialog, BrowserWindow, protocol, net, shell, clipboard, nativeImage, app } from 'electron';
import { getDb, saveDb, startAutoSave, markDirty } from '../db';
import { StickerService } from '../services/sticker.service';
import { CollectionService } from '../services/collection.service';
import { ImportService } from '../services/import.service';
import { ExportService } from '../services/export.service';
import { ConversionService } from '../services/conversion.service';
import { registerAdapters, findDefaultPaths, discoverLocalSources } from '../adapters';
import { detectStickerFolders } from '../adapters/folder-scanner';
import { resolveExportTarget, resolveExportTargets } from '../services/export-targets';
import { ensureDirs, PATHS } from '../utils/paths';
import { sanitizeExportDir } from '../utils/export-dir';
import { copyStickerFileToChatClipboard } from '../utils/chat-clipboard';
import { pasteIntoChat } from '../utils/chat-input';
import { runQqAutoFavorite } from '../utils/qq-auto-favorite';
import { runWechatAutoFavorite } from '../utils/wechat-auto-favorite';
import { runDouyinSendBatch } from '../utils/douyin-send';
import { writeStickerAsGif, looksAnimated } from '../utils/favorite-format';
import { existsSync, readFileSync, copyFileSync, mkdirSync, rmSync, writeFileSync, unlinkSync } from 'fs';
import { join, extname } from 'path';
import { pathToFileURL } from 'url';
import { execFile } from 'child_process';
import { v7 as uuidv7 } from 'uuid';
import { randomUUID } from 'crypto';
import { FORMAT_META } from '@shared/constants/formats';
import type { AppSettings } from '@shared/types/settings';
import { DEFAULT_SETTINGS, normalizeThemeId } from '@shared/types/settings';
import type { PlatformType } from '@shared/types/sticker';
import type { ExportRequest, SendToPlatformResult, BatchSendResult, BatchSendItemResult, BatchImportStageResult, BatchAutoFavoriteResult, BatchDouyinSendResult } from '@shared/types/platform';
import type { ConvertRequest, StickerImageData, CreateStickerResult } from '@shared/types/ipc';
import type { Database } from 'sql.js';

let stickerService: StickerService;
let collectionService: CollectionService;
let importService: ImportService;
let exportService: ExportService;
let conversionService: ConversionService;
let appSettings: AppSettings = { ...DEFAULT_SETTINGS };
let dbRef: Database | null = null;
let batchSending = false;

const delay = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** id -> { filePath, thumbnailPath } cache used by the sticker:// protocol */
const mediaCache = new Map<string, { filePath: string; thumbnailPath: string }>();

function cacheSticker(s: { id: string; filePath: string; thumbnailPath: string }): void {
  mediaCache.set(s.id, { filePath: s.filePath, thumbnailPath: s.thumbnailPath });
}

/** token -> converted output file, served by sticker://converted/<token> for in-app animation preview */
const convertedMedia = new Map<string, { filePath: string; mimeType: string }>();

function resolveMedia(id: string, kind: string): string | null {
  let entry = mediaCache.get(id);
  if (!entry) {
    const s = stickerService.getStickerById(id);
    if (!s) return null;
    entry = { filePath: s.filePath, thumbnailPath: s.thumbnailPath };
    mediaCache.set(id, entry);
  }
  return kind === 'thumb' ? entry.thumbnailPath : entry.filePath;
}

function sendToAll(channel: string, payload: unknown): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

/** Loads a sticker file into an Electron NativeImage suitable for the clipboard (first frame for animations). */
async function loadClipboardImage(filePath: string): Promise<Electron.NativeImage | null> {
  try {
    const buffer = readFileSync(filePath);
    let image = nativeImage.createFromBuffer(buffer);
    if (image.isEmpty()) {
      const sharp = (await import('sharp')).default;
      const png = await sharp(buffer, { animated: false }).png().toBuffer();
      image = nativeImage.createFromBuffer(png);
    }
    return image.isEmpty() ? null : image;
  } catch {
    return null;
  }
}

/** Brings a running WeChat / QQ main window to the foreground using PowerShell + user32 (works even when hidden to tray). */
function focusPlatformWindow(platform: 'wechat' | 'qq'): Promise<boolean> {
  return new Promise((resolvePromise) => {
    if (process.platform !== 'win32') { resolvePromise(false); return; }
    const names = platform === 'wechat' ? '@("Weixin","WeChat")' : '@("QQ")';
    const script = [
      'Add-Type @"',
      'using System;',
      'using System.Text;',
      'using System.Runtime.InteropServices;',
      'public class SfWinFocus {',
      '  public delegate bool EnumProc(IntPtr h, IntPtr l);',
      '  [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);',
      '  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);',
      '  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder sb, int max);',
      '  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder sb, int max);',
      '  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);',
      '  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int nCmdShow);',
      '  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);',
      '  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);',
      '  [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr hWnd, bool altTab);',
      '  [StructLayout(LayoutKind.Sequential)] public struct RECT { public int L,T,R,B; }',
      '  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);',
      '  public static IntPtr Find(uint[] pids, bool qq) {',
      '    IntPtr best = IntPtr.Zero; long bestArea = 0; string bestTitle = "";',
      '    EnumWindows((h,l) => {',
      '      uint p; GetWindowThreadProcessId(h, out p); bool matchPid = false;',
      '      foreach (var x in pids) if (x == p) { matchPid = true; break; }',
      '      if (!matchPid) return true;',
      '      var c = new StringBuilder(256); GetClassName(h, c, 256); string cls = c.ToString();',
      '      var t = new StringBuilder(256); GetWindowText(h, t, 256); string title = t.ToString();',
      '      if (title.Length == 0) return true;',
      '      bool clsOk = qq ? cls == "Chrome_WidgetWin_1" : (cls.Contains("Qt") && cls.Contains("QWindowIcon"));',
      '      if (!clsOk) return true;',
      '      RECT r; GetWindowRect(h, out r);',
      '      long w = r.R - r.L, hh = r.B - r.T; if (w <= 0 || hh <= 0) return true;',
      '      long area = w * hh;',
      '      if (area > bestArea) { bestArea = area; best = h; bestTitle = title; }',
      '      return true;',
      '    }, IntPtr.Zero);',
      '    return best;',
      '  }',
      '  public static string Focus(uint[] pids, bool qq) {',
      '    IntPtr h = Find(pids, qq);',
      '    if (h == IntPtr.Zero) return "NO_WINDOW";',
      '    ShowWindow(h, 9);',
      '    BringWindowToTop(h);',
      '    SwitchToThisWindow(h, true);',
      '    SetForegroundWindow(h);',
      '    return "FOCUSED " + h;',
      '  }',
      '}',
      '"@',
      `$procs = Get-Process -Name ${names} -ErrorAction SilentlyContinue`,
      'if ($null -eq $procs) { Write-Output "NO_WINDOW"; exit 0 }',
      '$ids = [uint32[]]@($procs | ForEach-Object { [uint32]$_.Id })',
      `$h = [SfWinFocus]::Focus($ids, ${platform === 'qq' ? '$true' : '$false'})`,
      'Write-Output $h',
    ].join('\n');
    const encoded = Buffer.from(script, 'utf16le').toString('base64');
    const psExe = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    try {
      execFile(psExe, ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { timeout: 8000, windowsHide: true }, (err, stdout) => {
        if (err) { resolvePromise(false); return; }
        resolvePromise(String(stdout).includes('FOCUSED'));
      });
    } catch {
      resolvePromise(false);
    }
  });
}

/**
 * Imports every discovered local WeChat / QQ sticker source into the current library.
 * Used by the `--import-local` command-line flag (headless, no window).
 */
export async function importLocalSources(platforms?: PlatformType[]): Promise<Array<{ platform: string; summary: unknown }>> {
  await initIpc();
  const sources = discoverLocalSources().filter(
    (s) => s.available && s.paths.length > 0 && (!platforms || platforms.includes(s.platform)),
  );
  const results: Array<{ platform: string; summary: unknown }> = [];
  for (const s of sources) {
    const summary = await importService.importFromPaths(s.paths, s.platform);
    results.push({ platform: s.platform, summary });
  }
  saveDb();
  return results;
}

export async function initIpc(): Promise<void> {
  const db = await getDb();
  dbRef = db;
  ensureDirs();
  registerAdapters();
  startAutoSave();

  stickerService = new StickerService(db);
  collectionService = new CollectionService(db);
  importService = new ImportService(db);
  exportService = new ExportService(db);
  conversionService = new ConversionService(db);

  // Load persisted settings
  try {
    const stmt = db.prepare("SELECT value FROM settings WHERE key = 'settings'");
    if (stmt.step()) {
      const val = JSON.parse(stmt.getAsObject().value as string);
      appSettings = { ...DEFAULT_SETTINGS, ...val, theme: normalizeThemeId(val?.theme) };
    }
    stmt.free();
  } catch { /* keep defaults */ }

  // One-time migration (v1.2.1) + continuous sanitising (v1.3.1):
  // older versions auto-saved every export dir into `lastExportDir` (v1.1.0 saved the app's own
  // exports root), which bypassed the per-preset sub-folder. Always clear invalid values or paths
  // equal to / inside the app's exports directory so exports go to `exports/<平台子文件夹>`.
  const cleanedExportDir = sanitizeExportDir(appSettings.lastExportDir, PATHS.exports);
  if (!appSettings.exportDirMigrated || cleanedExportDir !== (appSettings.lastExportDir || '')) {
    appSettings = { ...appSettings, lastExportDir: cleanedExportDir, exportDirMigrated: true };
    persistSettings();
  }

  // --- Custom protocol: sticker://thumb/<id> and sticker://media/<id> ---
  protocol.handle('sticker', (request) => {
    try {
      const url = new URL(request.url);
      const kind = url.hostname;
      const id = decodeURIComponent(url.pathname.replace(/^\//, ''));
      if (kind === 'converted') {
        const entry = convertedMedia.get(id);
        if (entry && existsSync(entry.filePath)) {
          return new Response(new Uint8Array(readFileSync(entry.filePath)) as any, {
            headers: {
              'content-type': entry.mimeType,
              'cache-control': 'no-store',
            },
          });
        }
      }
      if ((kind === 'thumb' || kind === 'media') && /^[a-zA-Z0-9-]+$/.test(id)) {
        const filePath = resolveMedia(id, kind);
        if (filePath && existsSync(filePath)) {
          return net.fetch(pathToFileURL(filePath).toString());
        }
      }
    } catch (err) {
      console.error('[protocol] sticker:// error', err);
    }
    return new Response('Not found', { status: 404 });
  });

  // --- Forward progress events ---
  importService.onProgress((p) => sendToAll('import:progress', p));
  exportService.onProgress((p) => sendToAll('export:progress', p));
  conversionService.onProgress((p) => sendToAll('conversion:progress', p));

  // --- App ---
  ipcMain.handle('app:info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    dataPath: PATHS.base,
    exportsPath: PATHS.exports,
  }));

  ipcMain.handle('app:open-path', async (_e, target: string) => {
    if (!target) return;
    await shell.openPath(target);
  });

  ipcMain.handle('app:show-item', (_e, target: string) => {
    if (target && existsSync(target)) shell.showItemInFolder(target);
  });

  ipcMain.handle('app:copy-text', (_e, text: string) => {
    clipboard.writeText(String(text || ''));
    return true;
  });

  // --- Window controls ---
  const winOf = (e: Electron.IpcMainInvokeEvent) => BrowserWindow.fromWebContents(e.sender);
  ipcMain.handle('window:minimize', (e) => { winOf(e)?.minimize(); });
  ipcMain.handle('window:toggle-maximize', (e) => {
    const win = winOf(e);
    if (!win) return false;
    if (win.isMaximized()) win.unmaximize();
    else win.maximize();
    return win.isMaximized();
  });
  ipcMain.handle('window:close', (e) => { winOf(e)?.close(); });
  ipcMain.handle('window:is-maximized', (e) => winOf(e)?.isMaximized() ?? false);

  // --- Stickers ---
  ipcMain.handle('stickers:list', (_e, opts: any) => {
    return stickerService.getStickers(opts || { offset: 0, limit: 100 });
  });

  ipcMain.handle('stickers:get', (_e, id: string) => {
    return stickerService.getStickerById(id);
  });

  ipcMain.handle('stickers:update', (_e, id: string, data: any) => {
    const result = stickerService.updateSticker(id, data);
    saveDb();
    return result;
  });

  ipcMain.handle('stickers:delete', (_e, ids: string[]) => {
    for (const id of ids) mediaCache.delete(id);
    stickerService.deleteStickers(ids);
    saveDb();
  });

  ipcMain.handle('stickers:search', (_e, query: string, opts?: any) => {
    return stickerService.searchStickers(query, opts);
  });

  ipcMain.handle('stickers:stats', () => {
    return stickerService.getStickerStats();
  });

  ipcMain.handle('stickers:reveal', (_e, id: string) => {
    const s = stickerService.getStickerById(id);
    if (s && existsSync(s.filePath)) shell.showItemInFolder(s.filePath);
  });

  ipcMain.handle('stickers:save-as', async (e, id: string) => {
    const s = stickerService.getStickerById(id);
    if (!s) return { ok: false, error: '表情包不存在' };
    const ext = s.filePath.match(/\.[^.\\/]+$/)?.[0] || '.png';
    const win = BrowserWindow.fromWebContents(e.sender);
    const opts: Electron.SaveDialogOptions = {
      defaultPath: join(app.getPath('downloads'), `${s.name}${ext}`),
      filters: [{ name: '图片', extensions: [ext.replace('.', '')] }],
    };
    const result = win ? await dialog.showSaveDialog(win, opts) : await dialog.showSaveDialog(opts);
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    copyFileSync(s.filePath, result.filePath);
    return { ok: true, path: result.filePath };
  });

  ipcMain.handle('stickers:copy', async (_e, id: string) => {
    const s = stickerService.getStickerById(id);
    if (!s || !existsSync(s.filePath)) return { ok: false, error: '文件不存在' };
    try {
      const image = await loadClipboardImage(s.filePath);
      if (!image) return { ok: false, error: '无法复制该格式' };
      clipboard.writeImage(image);
      stickerService.recordUsage([id]);
      saveDb();
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || '复制失败' };
    }
  });

  /** Copy a sticker to the clipboard (animated-GIF friendly) and bring WeChat / QQ to the foreground so the user can press Ctrl+V. */
  ipcMain.handle('platform:send', async (_e, stickerId: string, platform: 'wechat' | 'qq'): Promise<SendToPlatformResult> => {
    const label = platform === 'wechat' ? '微信' : 'QQ';
    const s = stickerService.getStickerById(stickerId);
    if (!s || !existsSync(s.filePath)) return { ok: false, error: '表情包文件不存在' };
    try {
      // Prefer native file-list + HTML clipboard so animated GIF stays animated when pasted into QQ / WeChat.
      const copiedAsFile = await copyStickerFileToChatClipboard(s.filePath);
      if (!copiedAsFile) {
        const image = await loadClipboardImage(s.filePath);
        if (!image) return { ok: false, error: '该表情格式无法放入剪贴板' };
        clipboard.writeImage(image);
      }
      stickerService.recordUsage([stickerId]);
      saveDb();
      const focused = await focusPlatformWindow(platform);
      return {
        ok: true,
        focused,
        note: focused
          ? `已复制到剪贴板并切换到${label}：在聊天框按 Ctrl+V 粘贴（动图保持动画），右键图片可「添加到表情」`
          : `已复制到剪贴板。请打开${label}，在聊天框按 Ctrl+V 粘贴（动图保持动画），右键图片可「添加到表情」`,
      };
    } catch (err: any) {
      return { ok: false, error: err?.message || '发送失败' };
    }
  });

  /**
   * Direct batch send (no files): for each selected sticker, copy it to the clipboard (GIF kept animated),
   * keep the WeChat/QQ window in front, Ctrl+V into the currently open chat and press Enter.
   * Stops safely if another app steals the foreground (pasteIntoChat verifies the foreground process).
   */
  ipcMain.handle('platform:send-batch', async (_e, rawIds: string[], platform: 'wechat' | 'qq', autoSend = true): Promise<BatchSendResult> => {
    const label = platform === 'qq' ? 'QQ' : '微信';
    const ids = Array.from(new Set(Array.isArray(rawIds) ? rawIds : [])).filter(Boolean);
    const base = { platform, total: ids.length, sent: 0, failed: 0, focused: false, items: [] as BatchSendItemResult[] };
    if (platform !== 'wechat' && platform !== 'qq') return { ...base, ok: false, error: '不支持的发送目标' };
    if (ids.length === 0) return { ...base, ok: false, error: '请先选择要发送的表情包' };
    if (batchSending) return { ...base, ok: false, error: '正在发送中，请等待当前批次完成' };

    batchSending = true;
    try {
      const focused = await focusPlatformWindow(platform);
      if (!focused) {
        return {
          ...base,
          ok: false,
          failed: ids.length,
          error: `没有找到运行中的${label}窗口，请先打开并登录${label}后再试`,
          note: `未找到运行中的${label}窗口，未发送任何表情`,
        };
      }
      base.focused = true;
      const items: BatchSendItemResult[] = [];
      let sent = 0;
      let focusOk = true;

      for (let i = 0; i < ids.length; i++) {
        const id = ids[i];
        const s = stickerService.getStickerById(id);
        let item: BatchSendItemResult = { stickerId: id, name: s?.name || id, ok: false };
        try {
          if (!s || !existsSync(s.filePath)) {
            item.error = '表情包文件不存在';
          } else {
            // 1) Put the sticker on the clipboard (animated GIF friendly, with NativeImage fallback).
            let copied = await copyStickerFileToChatClipboard(s.filePath);
            if (!copied) {
              const image = await loadClipboardImage(s.filePath);
              if (!image) throw new Error('该表情格式无法放入剪贴板');
              clipboard.writeImage(image);
              copied = true;
            }
            await delay(120);

            // 2) Re-focus if needed, then paste + Enter, refusing to type into any other app.
            if (!focusOk) {
              focusOk = await focusPlatformWindow(platform);
              if (focusOk) await delay(350);
            }
            let keyRes: { ok: boolean; foreground?: string } = focusOk ? await pasteIntoChat(platform, autoSend) : { ok: false };
            if (!keyRes.ok && keyRes.foreground) {
              // Focus was stolen between stickers: bring the chat window back once and retry this sticker.
              focusOk = await focusPlatformWindow(platform);
              if (focusOk) {
                await delay(450);
                keyRes = await pasteIntoChat(platform, autoSend);
              }
            }
            if (!keyRes.ok) {
              focusOk = false;
              item.error = keyRes.foreground
                ? `当前前台窗口是 ${keyRes.foreground}，已跳过该表情（没有向其他程序发送按键）`
                : `未能向${label}窗口发送粘贴/回车按键，请确认${label}没有最小化或被遮挡`;
            } else {
              item.ok = true;
              sent++;
            }
          }
        } catch (err: any) {
          item.error = err?.message || '发送失败';
        }
        items.push(item);
        sendToAll('platform:send-progress', {
          platform,
          current: i + 1,
          total: ids.length,
          stickerId: id,
          name: item.name,
          ok: item.ok,
          error: item.error,
        });
        if (item.ok) await delay(180);
      }

      const okIds = items.filter((it) => it.ok).map((it) => it.stickerId);
      if (okIds.length > 0) {
        stickerService.recordUsage(okIds);
        saveDb();
      }
      const failed = ids.length - sent;
      const note = sent > 0
        ? `已自动发送 ${sent} 个表情到${label}当前聊天${failed > 0 ? `，${failed} 个未发出` : ''}。发送后在聊天中右键图片选「添加到表情」即可加入${label}收藏。`
        : `没有表情被发送${failed > 0 ? `（${failed} 个失败）` : ''}`;
      return { ...base, ok: sent > 0, sent, failed, items, note, error: sent === 0 ? (items.find((it) => it.error)?.error || '发送失败') : undefined };
    } catch (err: any) {
      return { ...base, ok: false, error: err?.message || '批量发送失败', note: '批量发送过程中出现错误' };
    } finally {
      batchSending = false;
    }
  });

  /**
   * "批量添加到表情": stages the selected stickers in a temporary folder (NOT an export/backup folder)
   * so the user can feed them to QQ's own official import in one go. The folder path is also
   * copied to the clipboard; nothing is written into QQ's encrypted database.
   */
  async function stageBatchImportFolder(ids: string[], platform: 'qq' | 'wechat'): Promise<{ result: BatchImportStageResult; files: string[] }> {
    if (platform !== 'qq') {
      return {
        files: [],
        result: {
          ok: false,
          error: '微信电脑版没有批量导入收藏表情的入口；请先用「发送到微信」批量发到聊天，再逐个右键图片选「添加到表情」',
          platform, folderPath: '', count: 0, skipped: 0, copiedToClipboard: false,
        },
      };
    }
    if (ids.length === 0) {
      return { files: [], result: { ok: false, error: '请先选择要添加的表情包', platform, folderPath: '', count: 0, skipped: 0, copiedToClipboard: false } };
    }
    const folderPath = join(app.getPath('temp'), `StickerForge-QQ批量导入-${Date.now().toString(36)}`);
    try {
      mkdirSync(folderPath, { recursive: true });
    } catch (err: any) {
      return { files: [], result: { ok: false, error: `无法创建临时中转文件夹：${err?.message || '未知错误'}`, platform, folderPath, count: 0, skipped: 0, copiedToClipboard: false } };
    }
    const files: string[] = [];
    let skipped = 0;
    const usedNames = new Set<string>();
    for (const id of ids) {
      const s = stickerService.getStickerById(id);
      if (!s || !existsSync(s.filePath)) { skipped++; continue; }
      try {
        const extMatch = s.filePath.match(/\.[^.\\/]+$/);
        const ext = (extMatch ? extMatch[0] : '.png').toLowerCase();
        const base = String(s.name || 'sticker').replace(/[\\/:*?"<>|\r\n\t]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60) || 'sticker';
        const animated = looksAnimated(s);
        // QQ's picker accepts png/jpg/jpeg/gif. Animated WebP / APNG must become a real multi-frame
        // GIF (previous code flattened them to a single-frame PNG, so QQ saved a static sticker).
        let outExt: string;
        if (ext === '.gif' || s.format === 'gif') outExt = '.gif';
        else if (animated) outExt = '.gif';
        else if (['.png', '.jpg', '.jpeg'].includes(ext)) outExt = ext;
        else outExt = '.png';
        let filename = `${base}${outExt}`;
        let n = 2;
        while (usedNames.has(filename.toLowerCase())) filename = `${base}_${n++}${outExt}`;
        usedNames.add(filename.toLowerCase());
        const outPath = join(folderPath, filename);
        if (outExt === '.gif' && (ext === '.gif' || s.format === 'gif') && !animated) {
          copyFileSync(s.filePath, outPath);
        } else if (outExt === '.gif') {
          await writeStickerAsGif(s, outPath);
        } else if (['.png', '.jpg', '.jpeg'].includes(ext)) {
          copyFileSync(s.filePath, outPath);
        } else {
          // Static webp/bmp/tiff/avif: QQ's picker doesn't accept them, convert to static PNG.
          const sharp = (await import('sharp')).default;
          const png = await sharp(s.filePath, { animated: false }).png().toBuffer();
          writeFileSync(outPath, png);
        }
        files.push(outPath);
      } catch {
        skipped++;
      }
    }
    let copiedToClipboard = false;
    try {
      clipboard.writeText(folderPath);
      copiedToClipboard = true;
    } catch { /* clipboard is best-effort */ }
    return {
      files,
      result: {
        ok: files.length > 0,
        error: files.length === 0 ? '选中的表情包文件都不存在，无法准备批量导入' : undefined,
        platform,
        folderPath,
        count: files.length,
        skipped,
        copiedToClipboard,
      },
    };
  }

  ipcMain.handle('platform:stage-batch-import', async (_e, rawIds: string[], platform: 'qq' | 'wechat' = 'qq'): Promise<BatchImportStageResult> => {
    const ids = Array.from(new Set(Array.isArray(rawIds) ? rawIds : [])).filter(Boolean);
    const { result } = await stageBatchImportFolder(ids, platform);
    return result;
  });

  /** Experimental: autonomously click through QQ's favorites → + picker to add the selected stickers. */
  ipcMain.handle('platform:auto-favorite-qq', async (_e, rawIds: string[]): Promise<BatchAutoFavoriteResult> => {
    const ids = Array.from(new Set(Array.isArray(rawIds) ? rawIds : [])).filter(Boolean);
    if (ids.length === 0) {
      return { ok: false, error: '请先选择要添加的表情包', platform: 'qq', requested: 0, added: 0, capacityLimited: false, capacityAllowed: 0 };
    }
    const { result, files } = await stageBatchImportFolder(ids, 'qq');
    if (!result.ok) {
      return { ok: false, error: result.error || '准备表情文件失败', platform: 'qq', requested: ids.length, added: 0, capacityLimited: false, capacityAllowed: 0 };
    }
    const auto = await runQqAutoFavorite(files);
    let note: string | undefined;
    if (auto.ok) {
      note = auto.capacityLimited
        ? `已自动添加 ${auto.added} 个到 QQ 收藏表情；QQ 提示收藏表情空间不足（本次最多只能添加 ${auto.capacityAllowed || auto.added} 张），还有 ${Math.max(0, auto.requested - auto.added)} 个未添加。请先在 QQ 收藏表情面板右键删除旧表情，再回来批量添加。`
        : `已自动把 ${auto.added} 个表情添加到 QQ 收藏表情`;
    } else if (auto.capacityLimited) {
      note = 'QQ 提示收藏表情数量已达上限，本次没有添加。请先在 QQ 收藏表情面板右键删除旧表情（非 SVIP 收藏上限约 500 张）后再试。';
    }
    return {
      ok: auto.ok,
      error: auto.ok ? undefined : (auto.error || note || '自动添加到 QQ 收藏失败'),
      platform: 'qq',
      requested: auto.requested || ids.length,
      added: auto.added,
      capacityLimited: auto.capacityLimited,
      capacityAllowed: auto.capacityAllowed,
      note,
    };
  });

  /**
   * QQ / WeChat store custom emoji as "stickers" only when the message is a GIF. To keep animated
   * WebP / APNG moving, every selected sticker is turned into a real multi-frame GIF in a temp
   * folder (writeStickerAsGif decodes all frames and re-encodes them, unlike the old sharp static
   * path that silently flattened animations).
   */
  async function stageFavoriteGifs(ids: string[], prefix: string): Promise<{ folderPath: string; files: string[] }> {
    const folderPath = join(app.getPath('temp'), `StickerForge-${prefix}-${Date.now().toString(36)}`);
    mkdirSync(folderPath, { recursive: true });
    const files: string[] = [];
    const usedNames = new Set<string>();
    for (const id of ids) {
      const s = stickerService.getStickerById(id);
      if (!s || !existsSync(s.filePath)) continue;
      try {
        const base = String(s.name || 'sticker').replace(/[\\/:*?"<>|\r\n\t]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 60) || 'sticker';
        let filename = `${base}.gif`;
        let n = 2;
        while (usedNames.has(filename.toLowerCase())) filename = `${base}_${n++}.gif`;
        usedNames.add(filename.toLowerCase());
        const outPath = join(folderPath, filename);
        await writeStickerAsGif(s, outPath);
        files.push(outPath);
      } catch { /* skip unreadable / unconvertible */ }
    }
    return { folderPath, files };
  }

  /** One-key favorite for WeChat: sends each selected sticker as GIF to the current chat, then right-click → 添加到表情. */
  ipcMain.handle('platform:auto-favorite-wechat', async (_e, rawIds: string[]): Promise<BatchAutoFavoriteResult> => {
    const ids = Array.from(new Set(Array.isArray(rawIds) ? rawIds : [])).filter(Boolean);
    const base = { platform: 'wechat' as const, requested: ids.length, added: 0, capacityLimited: false, capacityAllowed: 0 };
    if (ids.length === 0) {
      return { ...base, ok: false, error: '请先选择要添加的表情包' };
    }
    let folderPath = '';
    try {
      const staged = await stageFavoriteGifs(ids, '微信自动收藏');
      folderPath = staged.folderPath;
      if (staged.files.length === 0) {
        return { ...base, ok: false, error: '选中的表情包文件都不存在或无法转换，无法准备批量添加' };
      }
      const auto = await runWechatAutoFavorite(staged.files);
      const note = auto.ok
        ? `已把 ${auto.added} 个表情发送到当前微信聊天并自动添加到微信收藏${auto.failed > 0 ? `；${auto.failed} 个未成功` : ''}`
        : undefined;
      return {
        ...base,
        ok: auto.ok,
        error: auto.ok ? undefined : (auto.error || '自动添加到微信收藏失败'),
        requested: auto.requested || ids.length,
        added: auto.added,
        capacityLimited: auto.capacityLimited,
        capacityAllowed: 0,
        note,
      };
    } catch (err: any) {
      return { ...base, ok: false, error: err?.message || '自动添加到微信收藏失败' };
    } finally {
      if (folderPath) { try { rmSync(folderPath, { recursive: true, force: true }); } catch { /* ignore */ } }
    }
  });

  /**
   * Douyin PC 8.8.1 has no local "add favorite emoji" entry (the heart tab has no +, and a local GIF
   * sent to a chat shows only 回复/复制/分享/多选/下载/撤回/删除 on right-click). So this sends the
   * selected stickers as animated GIFs into the currently open Douyin chat and the user finishes the
   * collection on the phone (long-press the GIF → 添加到表情).
   */
  ipcMain.handle('platform:send-douyin-batch', async (_e, rawIds: string[]): Promise<BatchDouyinSendResult> => {
    const ids = Array.from(new Set(Array.isArray(rawIds) ? rawIds : [])).filter(Boolean);
    const base = { platform: 'douyin' as const, requested: ids.length, sent: 0, failed: 0 };
    if (ids.length === 0) {
      return { ...base, ok: false, error: '请先选择要发送的表情包' };
    }
    let folderPath = '';
    try {
      const staged = await stageFavoriteGifs(ids, '抖音动图发送');
      folderPath = staged.folderPath;
      if (staged.files.length === 0) {
        return { ...base, ok: false, error: '选中的表情包文件都不存在或无法转换，无法发送' };
      }
      const auto = await runDouyinSendBatch(staged.files);
      const note = auto.ok
        ? `已把 ${auto.sent} 个动图发送到抖音当前聊天${auto.failed > 0 ? `；${auto.failed} 个未成功` : ''}。在手机抖音打开这个聊天，长按刚收到的动图 →「添加到表情」即可收藏（动图会保留）。`
        : undefined;
      return {
        ...base,
        ok: auto.ok,
        error: auto.ok ? undefined : (auto.error || '发送到抖音聊天失败'),
        requested: auto.requested || ids.length,
        sent: auto.sent,
        failed: auto.failed,
        note,
      };
    } catch (err: any) {
      return { ...base, ok: false, error: err?.message || '发送到抖音聊天失败' };
    } finally {
      if (folderPath) { try { rmSync(folderPath, { recursive: true, force: true }); } catch { /* ignore */ } }
    }
  });

  // --- Sticker creator (制作表情) ---
  ipcMain.handle('creation:source-data', (_e, stickerId: string): StickerImageData => {
    const s = stickerService.getStickerById(stickerId);
    if (!s || !existsSync(s.filePath)) return { ok: false, error: '表情包文件不存在' };
    try {
      const buf = readFileSync(s.filePath);
      const ext = extname(s.filePath).toLowerCase();
      const mime = ext === '.gif' ? 'image/gif'
        : ext === '.webp' ? 'image/webp'
        : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg'
        : ext === '.bmp' ? 'image/bmp'
        : ext === '.avif' ? 'image/avif'
        : 'image/png';
      return { ok: true, dataUrl: `data:${mime};base64,${buf.toString('base64')}`, name: s.name, isAnimated: s.isAnimated };
    } catch (err: any) {
      return { ok: false, error: err?.message || '读取图片失败' };
    }
  });

  ipcMain.handle('creation:save', async (_e, dataUrl: string, rawName: string): Promise<CreateStickerResult> => {
    if (typeof dataUrl !== 'string') return { ok: false, error: '没有可保存的图片' };
    const m = dataUrl.match(/^data:image\/png;base64,(.+)$/);
    if (!m) return { ok: false, error: '只支持保存 PNG 表情' };
    let buf: Buffer;
    try { buf = Buffer.from(m[1], 'base64'); } catch { return { ok: false, error: '图片数据无效' }; }
    if (buf.length < 80) return { ok: false, error: '图片数据为空' };
    if (buf.length > 20 * 1024 * 1024) return { ok: false, error: '图片过大（超过 20MB）' };
    const safeName = String(rawName || '自制表情')
      .replace(/[\\/:*?"<>|\r\n\t]/g, '_')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 40) || '自制表情';
    const tmpDir = join(app.getPath('temp'), 'StickerForge-created');
    const tmpFile = join(tmpDir, `${safeName}.png`);
    try {
      mkdirSync(tmpDir, { recursive: true });
      writeFileSync(tmpFile, buf);
      const id = uuidv7();
      const sticker = await stickerService.importSticker(tmpFile, id, 'generic', { createdBy: 'stickerforge-creator' });
      saveDb();
      return { ok: true, sticker };
    } catch (err: any) {
      return { ok: false, error: err?.message || '保存到表情库失败' };
    } finally {
      try { if (existsSync(tmpFile)) unlinkSync(tmpFile); } catch { /* ignore */ }
    }
  });

  ipcMain.handle('stickers:collections', (_e, stickerId: string) => {
    return collectionService.getStickerCollectionIds(stickerId);
  });

  ipcMain.handle('stickers:tags', (_e, stickerId: string) => {
    return stickerService.getStickerTags(stickerId);
  });

  // --- Collections ---
  ipcMain.handle('collections:list', () => collectionService.getCollections());
  ipcMain.handle('collections:tree', () => collectionService.getCollectionTree());

  ipcMain.handle('collections:create', (_e, data: any) => {
    const result = collectionService.createCollection(data);
    saveDb();
    return result;
  });

  ipcMain.handle('collections:update', (_e, id: string, data: any) => {
    const result = collectionService.updateCollection(id, data);
    saveDb();
    return result;
  });

  ipcMain.handle('collections:delete', (_e, id: string) => {
    collectionService.deleteCollection(id);
    saveDb();
  });

  ipcMain.handle('collections:add-stickers', (_e, stickerIds: string[], collectionId: string) => {
    collectionService.addStickersToCollection(stickerIds, collectionId);
    saveDb();
  });

  ipcMain.handle('collections:remove-stickers', (_e, stickerIds: string[], collectionId: string) => {
    collectionService.removeStickersFromCollection(stickerIds, collectionId);
    saveDb();
  });

  // --- Tags ---
  ipcMain.handle('tags:list', () => stickerService.getTags());
  ipcMain.handle('tags:create', (_e, data: any) => {
    const result = stickerService.createTag(data);
    saveDb();
    return result;
  });
  ipcMain.handle('tags:delete', (_e, id: string) => {
    stickerService.deleteTag(id);
    saveDb();
  });
  ipcMain.handle('tags:set-for-sticker', (_e, stickerId: string, tagIds: string[]) => {
    stickerService.setStickerTags(stickerId, tagIds);
    saveDb();
  });

  // --- Conversion ---
  ipcMain.handle('conversion:start', async (_e, req: ConvertRequest) => {
    const sticker = stickerService.getStickerById(req.stickerId);
    if (!sticker) return { stickerId: req.stickerId, name: '', ok: false, error: '表情包不存在' };
    const result = await conversionService.convert(sticker, req);
    if (result.ok && result.outputPath) {
      const outputFormat = result.outputFormat || req.targetFormat;
      const meta = FORMAT_META[outputFormat];
      const preserve = req.options?.preserveAnimation !== false;
      const isAnimated = !!sticker.isAnimated && preserve && !!meta?.supportsAnimation;
      const token = randomUUID();
      convertedMedia.set(token, { filePath: result.outputPath, mimeType: meta?.mimeType || 'application/octet-stream' });
      result.previewUrl = `sticker://converted/${token}`;
      result.isAnimated = isAnimated;
      result.frameCount = isAnimated ? Math.max(1, sticker.frameCount || 1) : 1;
    }
    return result;
  });

  ipcMain.handle('conversion:history', (_e, opts: any) => {
    return conversionService.getHistory(opts);
  });

  // --- Import / Export ---
  ipcMain.handle('import:start', async (_e, paths: string[], platform: PlatformType) => {
    return importService.importFromPaths(paths || [], platform || 'generic');
  });

  ipcMain.handle('import:cancel', () => {
    importService.cancel();
  });

  ipcMain.handle('export:start', async (_e, req: ExportRequest) => {
    const preset = req.preset || 'generic';
    let outputDir = (req.outputDir || '').trim();
    if (!outputDir) {
      // No directory chosen: use the real platform sticker folder (or system Pictures/Downloads).
      outputDir = resolveExportTarget(preset).path;
    }
    try {
      if (!existsSync(outputDir)) mkdirSync(outputDir, { recursive: true });
    } catch (err: any) {
      throw new Error(`无法创建导出文件夹：${outputDir}（${err?.message || '未知错误'}）`);
    }
    const summary = await exportService.export({ ...req, preset, outputDir });
    try {
      const exportedIds = (summary.items || [])
        .filter((it: any) => it.ok && !it.skipped && it.stickerId)
        .map((it: any) => it.stickerId as string);
      if (exportedIds.length > 0) {
        stickerService.recordUsage(exportedIds);
        saveDb();
      }
    } catch { /* usage tracking is best-effort */ }
    return summary;
  });

  ipcMain.handle('platform:default-paths', (_e, platform: PlatformType) => {
    return findDefaultPaths(platform);
  });

  /** Auto-discover local WeChat / QQ emoticon folders and estimate counts. */
  ipcMain.handle('platform:discover-local', () => {
    try {
      return discoverLocalSources();
    } catch (err) {
      console.error('[discover-local] failed', err);
      return [];
    }
  });

  /** Returns the real export destination folder for each platform preset. */
  ipcMain.handle('platform:export-targets', () => {
    try {
      return resolveExportTargets();
    } catch (err) {
      console.error('[export-targets] failed', err);
      return {};
    }
  });

  /** Auto-detect which folders on this computer contain stickers (any platform) so they can be imported. */
  ipcMain.handle('platform:detect-folders', (_e, platform?: PlatformType) => {
    try {
      return detectStickerFolders(platform ? { platform } : {});
    } catch (err) {
      console.error('[detect-folders] failed', err);
      return [];
    }
  });

  // --- File Dialogs ---
  ipcMain.handle('dialog:open-files', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const opts: Electron.OpenDialogOptions = {
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '图片与动图', extensions: ['gif', 'png', 'apng', 'jpg', 'jpeg', 'webp', 'bmp', 'tiff', 'avif'] },
        { name: '所有文件', extensions: ['*'] },
      ],
    };
    const result = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    return result.canceled ? null : result.filePaths;
  });

  ipcMain.handle('dialog:open-folder', async (e, defaultPath?: string) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const opts: Electron.OpenDialogOptions = {
      properties: ['openDirectory'],
      defaultPath: defaultPath || undefined,
    };
    const result = win ? await dialog.showOpenDialog(win, opts) : await dialog.showOpenDialog(opts);
    return result.canceled ? null : result.filePaths[0] || null;
  });

  ipcMain.handle('dialog:save', async (e, opts: { defaultPath?: string; filters?: any[] }) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const saveOpts: Electron.SaveDialogOptions = {
      defaultPath: opts?.defaultPath,
      filters: opts?.filters || [],
    };
    const result = win ? await dialog.showSaveDialog(win, saveOpts) : await dialog.showSaveDialog(saveOpts);
    return result.canceled ? null : result.filePath;
  });

  // --- Settings ---
  function persistSettings(): void {
    try {
      if (!dbRef) return;
      const stmt = dbRef.prepare(
        "INSERT INTO settings (key, value, updated_at) VALUES ('settings', ?, datetime('now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')",
      );
      stmt.bind([JSON.stringify(appSettings)]);
      stmt.step();
      stmt.free();
      saveDb();
    } catch (err) {
      console.error('[settings] persist failed', err);
      markDirty();
    }
  }

  ipcMain.handle('settings:get', () => appSettings);

  ipcMain.handle('settings:update', (_e, partial: Partial<AppSettings>) => {
    let next = partial || {};
    if (Object.prototype.hasOwnProperty.call(next, 'lastExportDir')) {
      next = { ...next, lastExportDir: sanitizeExportDir(next.lastExportDir, PATHS.exports) };
    }
    if (Object.prototype.hasOwnProperty.call(next, 'theme')) {
      next = { ...next, theme: normalizeThemeId((next as any).theme) };
    }
    appSettings = { ...appSettings, ...next };
    persistSettings();
    return appSettings;
  });

  console.log('[ipc] All handlers registered');
}
