import { contextBridge, ipcRenderer } from 'electron';

const api = {
  // App
  getAppInfo: () => ipcRenderer.invoke('app:info'),

  // Stickers
  getStickers: (opts: unknown) => ipcRenderer.invoke('stickers:list', opts),
  getStickerById: (id: string) => ipcRenderer.invoke('stickers:get', id),
  updateSticker: (id: string, data: unknown) => ipcRenderer.invoke('stickers:update', id, data),
  deleteStickers: (ids: string[]) => ipcRenderer.invoke('stickers:delete', ids),
  searchStickers: (query: string, opts?: unknown) => ipcRenderer.invoke('stickers:search', query, opts),

  // Collections
  getCollections: () => ipcRenderer.invoke('collections:list'),
  getCollectionTree: () => ipcRenderer.invoke('collections:tree'),
  createCollection: (data: unknown) => ipcRenderer.invoke('collections:create', data),
  updateCollection: (id: string, data: unknown) => ipcRenderer.invoke('collections:update', id, data),
  deleteCollection: (id: string) => ipcRenderer.invoke('collections:delete', id),
  addStickersToCollection: (stickerIds: string[], collectionId: string) =>
    ipcRenderer.invoke('collections:add-stickers', stickerIds, collectionId),
  removeStickersFromCollection: (stickerIds: string[], collectionId: string) =>
    ipcRenderer.invoke('collections:remove-stickers', stickerIds, collectionId),

  // Tags
  getTags: () => ipcRenderer.invoke('tags:list'),
  createTag: (data: unknown) => ipcRenderer.invoke('tags:create', data),
  deleteTag: (id: string) => ipcRenderer.invoke('tags:delete', id),
  setStickerTags: (stickerId: string, tagIds: string[]) => ipcRenderer.invoke('tags:set-for-sticker', stickerId, tagIds),

  // Conversion
  startConversion: (req: unknown) => ipcRenderer.invoke('conversion:start', req),
  cancelConversion: (jobId: string) => ipcRenderer.invoke('conversion:cancel', jobId),
  getConversionHistory: (opts?: unknown) => ipcRenderer.invoke('conversion:history', opts),

  // Import/Export
  importStickers: (source: string, platform: string, opts?: unknown) =>
    ipcRenderer.invoke('import:start', source, platform, opts),
  exportStickers: (req: unknown) => ipcRenderer.invoke('export:start', req),

  // File System
  openFileDialog: (opts: unknown) => ipcRenderer.invoke('file:dialog-open', opts),
  openFolderDialog: () => ipcRenderer.invoke('file:dialog-folder'),
  getThumbnailUrl: (stickerId: string) => ipcRenderer.invoke('file:get-thumbnail', stickerId),

  // Events
  onConversionProgress: (callback: (evt: unknown) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on('conversion:progress', handler);
    return () => ipcRenderer.removeListener('conversion:progress', handler);
  },
  onImportProgress: (callback: (evt: unknown) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, data: unknown) => callback(data);
    ipcRenderer.on('import:progress', handler);
    return () => ipcRenderer.removeListener('import:progress', handler);
  },

  // Settings
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (partial: unknown) => ipcRenderer.invoke('settings:update', partial),
};

contextBridge.exposeInMainWorld('api', api);

export type StickerForgeAPI = typeof api;
