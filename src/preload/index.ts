import { contextBridge, ipcRenderer, webUtils } from 'electron';

function subscribe(channel: string, callback: (evt: any) => void): () => void {
  const handler = (_event: Electron.IpcRendererEvent, data: any) => callback(data);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

const api = {
  // App
  getAppInfo: () => ipcRenderer.invoke('app:info'),
  openPath: (target: string) => ipcRenderer.invoke('app:open-path', target),
  showItem: (target: string) => ipcRenderer.invoke('app:show-item', target),
  copyText: (text: string) => ipcRenderer.invoke('app:copy-text', text),
  getStickerImageData: (stickerId: string) => ipcRenderer.invoke('creation:source-data', stickerId),
  saveCreatedSticker: (dataUrl: string, name: string) => ipcRenderer.invoke('creation:save', dataUrl, name),

  // Window
  windowMinimize: () => ipcRenderer.invoke('window:minimize'),
  windowToggleMaximize: () => ipcRenderer.invoke('window:toggle-maximize'),
  windowClose: () => ipcRenderer.invoke('window:close'),
  windowIsMaximized: () => ipcRenderer.invoke('window:is-maximized'),
  onWindowMaximizedChanged: (cb: (maximized: boolean) => void) =>
    subscribe('window:maximized-changed', (v) => cb(!!v)),

  // Stickers
  getStickers: (opts: unknown) => ipcRenderer.invoke('stickers:list', opts),
  getStickerById: (id: string) => ipcRenderer.invoke('stickers:get', id),
  updateSticker: (id: string, data: unknown) => ipcRenderer.invoke('stickers:update', id, data),
  deleteStickers: (ids: string[]) => ipcRenderer.invoke('stickers:delete', ids),
  searchStickers: (query: string, opts?: unknown) => ipcRenderer.invoke('stickers:search', query, opts),
  getStickerStats: () => ipcRenderer.invoke('stickers:stats'),
  revealSticker: (id: string) => ipcRenderer.invoke('stickers:reveal', id),
  saveStickerAs: (id: string) => ipcRenderer.invoke('stickers:save-as', id),
  copyStickerImage: (id: string) => ipcRenderer.invoke('stickers:copy', id),
  getStickerCollections: (stickerId: string) => ipcRenderer.invoke('stickers:collections', stickerId),
  getStickerTags: (stickerId: string) => ipcRenderer.invoke('stickers:tags', stickerId),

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
  convertSticker: (req: unknown) => ipcRenderer.invoke('conversion:start', req),
  getConversionHistory: (opts?: unknown) => ipcRenderer.invoke('conversion:history', opts),

  // Import / Export
  importStickers: (paths: string[], platform: string) => ipcRenderer.invoke('import:start', paths, platform),
  cancelImport: () => ipcRenderer.invoke('import:cancel'),
  exportStickers: (req: unknown) => ipcRenderer.invoke('export:start', req),
  findDefaultPaths: (platform: string) => ipcRenderer.invoke('platform:default-paths', platform),
  discoverLocalSources: () => ipcRenderer.invoke('platform:discover-local'),
  detectStickerFolders: (platform?: string) => ipcRenderer.invoke('platform:detect-folders', platform),
  getExportTargets: () => ipcRenderer.invoke('platform:export-targets'),
  sendStickerToPlatform: (stickerId: string, platform: 'wechat' | 'qq') =>
    ipcRenderer.invoke('platform:send', stickerId, platform),
  sendStickersBatch: (stickerIds: string[], platform: 'wechat' | 'qq', autoSend = true) =>
    ipcRenderer.invoke('platform:send-batch', stickerIds, platform, autoSend),
  stageBatchImport: (stickerIds: string[], platform: 'qq' | 'wechat' = 'qq') =>
    ipcRenderer.invoke('platform:stage-batch-import', stickerIds, platform),
  autoFavoriteQQ: (stickerIds: string[]) => ipcRenderer.invoke('platform:auto-favorite-qq', stickerIds),
  autoFavoriteWeChat: (stickerIds: string[]) => ipcRenderer.invoke('platform:auto-favorite-wechat', stickerIds),
  sendDouyinBatch: (stickerIds: string[]) => ipcRenderer.invoke('platform:send-douyin-batch', stickerIds),

  // Dialogs / filesystem bridge
  openFileDialog: () => ipcRenderer.invoke('dialog:open-files'),
  openFolderDialog: (defaultPath?: string) => ipcRenderer.invoke('dialog:open-folder', defaultPath),
  showSaveDialog: (opts: unknown) => ipcRenderer.invoke('dialog:save', opts),
  /** Resolve the absolute path of a File dropped from the OS (Electron 32+). */
  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return '';
    }
  },

  // Events
  onImportProgress: (cb: (evt: any) => void) => subscribe('import:progress', cb),
  onExportProgress: (cb: (evt: any) => void) => subscribe('export:progress', cb),
  onConversionProgress: (cb: (evt: any) => void) => subscribe('conversion:progress', cb),
  onBatchSendProgress: (cb: (evt: any) => void) => subscribe('platform:send-progress', cb),

  // Settings
  getSettings: () => ipcRenderer.invoke('settings:get'),
  updateSettings: (partial: unknown) => ipcRenderer.invoke('settings:update', partial),
};

contextBridge.exposeInMainWorld('api', api);

export type StickerForgeAPI = typeof api;
