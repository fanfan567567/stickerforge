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
import { existsSync, readFileSync, copyFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { pathToFileURL } from 'url';
import { execFile } from 'child_process';
import type { AppSettings } from '@shared/types/settings';
import { DEFAULT_SETTINGS } from '@shared/types/settings';
import type { PlatformType } from '@shared/types/sticker';
import type { ExportRequest, SendToPlatformResult } from '@shared/types/platform';
import type { ConvertRequest } from '@shared/types/ipc';
import type { Database } from 'sql.js';

let stickerService: StickerService;
let collectionService: CollectionService;
let importService: ImportService;
let exportService: ExportService;
let conversionService: ConversionService;
let appSettings: AppSettings = { ...DEFAULT_SETTINGS };
let dbRef: Database | null = null;

/** id -> { filePath, thumbnailPath } cache used by the sticker:// protocol */
const mediaCache = new Map<string, { filePath: string; thumbnailPath: string }>();

function cacheSticker(s: { id: string; filePath: string; thumbnailPath: string }): void {
  mediaCache.set(s.id, { filePath: s.filePath, thumbnailPath: s.thumbnailPath });
}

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
      appSettings = { ...DEFAULT_SETTINGS, ...val };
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
    return conversionService.convert(sticker, req);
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
    appSettings = { ...appSettings, ...next };
    persistSettings();
    return appSettings;
  });

  console.log('[ipc] All handlers registered');
}
