import { ipcMain, dialog, BrowserWindow, protocol, net } from 'electron';
import { getDb, saveDb, startAutoSave, stopAutoSave } from '../db';
import { StickerService } from '../services/sticker.service';
import { CollectionService } from '../services/collection.service';
import { ImportService } from '../services/import.service';
import { ConversionService } from '../services/conversion.service';
import { registerAdapters, adapterRegistry } from '../adapters';
import { ensureDirs, PATHS } from '../utils/paths';
import { join } from 'path';
import { existsSync } from 'fs';
import type { AppSettings } from '@shared/types/settings';
import { DEFAULT_SETTINGS } from '@shared/types/settings';
import type { PlatformType } from '@shared/types/sticker';
import type { ImageFormat } from '@shared/types/sticker';

let stickerService: StickerService;
let collectionService: CollectionService;
let importService: ImportService;
let conversionService: ConversionService;
let appSettings: AppSettings = { ...DEFAULT_SETTINGS };

function loadSettings(): void {
  const db = stickerService as any;
  try {
    const stmt = (getDb as any).call;
    // Read settings from DB
    const syncDb = getDb;
    // We'll load synchronously after init
  } catch {}
}

export async function initIpc(): Promise<void> {
  const db = await getDb();
  ensureDirs();
  registerAdapters();
  startAutoSave();

  stickerService = new StickerService(db);
  collectionService = new CollectionService(db);
  importService = new ImportService(db);
  conversionService = new ConversionService(db);

  // Load settings
  try {
    const stmt = db.prepare("SELECT value FROM settings WHERE key = 'settings'");
    if (stmt.step()) {
      const val = JSON.parse(stmt.getAsObject().value as string);
      appSettings = { ...DEFAULT_SETTINGS, ...val };
    }
    stmt.free();
  } catch {}

  // Register sticker:// protocol
  protocol.handle('sticker', (request) => {
    const url = request.url.replace('sticker://', '');
    const filePath = join(PATHS.base, url);
    if (existsSync(filePath) && filePath.startsWith(PATHS.base)) {
      return net.fetch('file://' + filePath);
    }
    return new Response('Not found', { status: 404 });
  });

  // --- App ---
  ipcMain.handle('app:info', () => ({
    version: '1.0.0',
    platform: process.platform,
    dataPath: PATHS.base,
  }));

  // --- Stickers ---
  ipcMain.handle('stickers:list', (_e, opts) => {
    return stickerService.getStickers(opts || { offset: 0, limit: 50 });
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
    stickerService.deleteStickers(ids);
    saveDb();
  });

  ipcMain.handle('stickers:search', (_e, query: string, opts: any) => {
    return stickerService.searchStickers(query, opts);
  });

  ipcMain.handle('stickers:stats', () => {
    return stickerService.getStickerStats();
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
  ipcMain.handle('conversion:start', async (_e, req: { stickerId: string; sourcePath: string; targetFormat: ImageFormat; options?: any }) => {
    try {
      const result = await conversionService.startConversion(
        req.sourcePath, req.stickerId, req.targetFormat, req.options,
      );
      return result;
    } catch (err: any) {
      return { error: err?.message || 'Conversion failed' };
    }
  });

  ipcMain.handle('conversion:cancel', (_e, jobId: string) => {
    conversionService.cancelConversion(jobId);
  });

  ipcMain.handle('conversion:history', (_e, opts: any) => {
    return conversionService.getHistory(opts);
  });

  // Forward progress events
  conversionService.onProgress((progress) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send('conversion:progress', progress);
    }
  });

  // --- Import/Export ---
  ipcMain.handle('import:start', async (_e, sourcePath: string, platform: PlatformType, opts: any) => {
    try {
      const ids = await importService.importFromPath(sourcePath, platform, opts);
      return ids;
    } catch (err: any) {
      return { error: err?.message || 'Import failed' };
    }
  });

  importService.onProgress((progress) => {
    for (const win of BrowserWindow.getAllWindows()) {
      win.webContents.send('import:progress', progress);
    }
  });

  ipcMain.handle('export:start', async (_e, req: any) => {
    try {
      const adapter = adapterRegistry.get(req.platform || 'generic');
      if (!adapter) return { error: 'No adapter found' };
      const results = await adapter.export({
        stickerIds: req.stickerIds,
        outputDir: req.outputDir,
        options: req.options || {},
      });
      return results;
    } catch (err: any) {
      return { error: err?.message || 'Export failed' };
    }
  });

  // --- File Dialogs ---
  ipcMain.handle('file:dialog-open', async (_e, opts: any) => {
    const result = await dialog.showOpenDialog({
      properties: ['openFile', 'multiSelections'],
      filters: opts?.filters || [
        { name: 'Images & Animations', extensions: ['gif', 'png', 'jpg', 'jpeg', 'webp', 'apng', 'bmp', 'tiff', 'avif', 'webm'] },
        { name: 'All Files', extensions: ['*'] },
      ],
    });
    return result.canceled ? null : result.filePaths;
  });

  ipcMain.handle('file:dialog-folder', async () => {
    const result = await dialog.showOpenDialog({
      properties: ['openDirectory'],
    });
    return result.canceled ? null : result.filePaths[0] || null;
  });

  ipcMain.handle('file:dialog-save', async (_e, opts: any) => {
    const result = await dialog.showSaveDialog({
      defaultPath: opts?.defaultPath,
      filters: opts?.filters || [],
    });
    return result.canceled ? null : result.filePath;
  });

  ipcMain.handle('file:get-thumbnail', (_e, stickerId: string) => {
    const prefix = stickerId.slice(0, 2);
    return `sticker://thumbnails/${prefix}/${stickerId}.jpg`;
  });

  // --- Settings ---
  ipcMain.handle('settings:get', () => appSettings);

  ipcMain.handle('settings:update', (_e, partial: Partial<AppSettings>) => {
    appSettings = { ...appSettings, ...partial };
    try {
      const stmt = db.prepare("UPDATE settings SET value = ?, updated_at = datetime('now') WHERE key = 'settings'");
      stmt.bind([JSON.stringify(appSettings)]);
      stmt.step();
      stmt.free();
      saveDb();
    } catch {}
    return appSettings;
  });

  console.log('[ipc] All handlers registered');
}
