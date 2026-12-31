import { ipcMain, dialog, BrowserWindow, protocol, net, shell, clipboard, nativeImage, app } from 'electron';
import { getDb, saveDb, startAutoSave, markDirty } from '../db';
import { StickerService } from '../services/sticker.service';
import { CollectionService } from '../services/collection.service';
import { ImportService } from '../services/import.service';
import { ExportService } from '../services/export.service';
import { ConversionService } from '../services/conversion.service';
import { registerAdapters, findDefaultPaths } from '../adapters';
import { ensureDirs, PATHS } from '../utils/paths';
import { existsSync, readFileSync, copyFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { pathToFileURL } from 'url';
import type { AppSettings } from '@shared/types/settings';
import { DEFAULT_SETTINGS } from '@shared/types/settings';
import type { PlatformType } from '@shared/types/sticker';
import type { ExportRequest } from '@shared/types/platform';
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
      const buffer = readFileSync(s.filePath);
      let image = nativeImage.createFromBuffer(buffer);
      if (image.isEmpty()) {
        const sharp = (await import('sharp')).default;
        const png = await sharp(buffer).png().toBuffer();
        image = nativeImage.createFromBuffer(png);
      }
      if (image.isEmpty()) return { ok: false, error: '无法复制该格式' };
      clipboard.writeImage(image);
      return { ok: true };
    } catch (err: any) {
      return { ok: false, error: err?.message || '复制失败' };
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
    const summary = await exportService.export(req);
    if (req.outputDir) {
      appSettings = { ...appSettings, lastExportDir: req.outputDir };
      persistSettings();
    }
    return summary;
  });

  ipcMain.handle('platform:default-paths', (_e, platform: PlatformType) => {
    return findDefaultPaths(platform);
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
    appSettings = { ...appSettings, ...partial };
    persistSettings();
    return appSettings;
  });

  console.log('[ipc] All handlers registered');
}
