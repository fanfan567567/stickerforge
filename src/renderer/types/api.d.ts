interface StickerForgeAPI {
  getAppInfo: () => Promise<{ version: string; platform: string; dataPath: string }>;

  getStickers: (opts: any) => Promise<{ items: any[]; total: number }>;
  getStickerById: (id: string) => Promise<any>;
  updateSticker: (id: string, data: any) => Promise<any>;
  deleteStickers: (ids: string[]) => Promise<void>;
  searchStickers: (query: string, opts?: any) => Promise<any[]>;

  getCollections: () => Promise<any[]>;
  getCollectionTree: () => Promise<any[]>;
  createCollection: (data: any) => Promise<any>;
  updateCollection: (id: string, data: any) => Promise<any>;
  deleteCollection: (id: string) => Promise<void>;
  addStickersToCollection: (stickerIds: string[], collectionId: string) => Promise<void>;
  removeStickersFromCollection: (stickerIds: string[], collectionId: string) => Promise<void>;

  getTags: () => Promise<any[]>;
  createTag: (data: any) => Promise<any>;
  deleteTag: (id: string) => Promise<void>;
  setStickerTags: (stickerId: string, tagIds: string[]) => Promise<void>;

  startConversion: (req: any) => Promise<string>;
  cancelConversion: (jobId: string) => Promise<void>;
  getConversionHistory: (opts?: any) => Promise<any[]>;

  importStickers: (source: string, platform: string, opts?: any) => Promise<string[]>;
  exportStickers: (req: any) => Promise<string[]>;

  openFileDialog: (opts: any) => Promise<string[] | null>;
  openFolderDialog: () => Promise<string | null>;
  getThumbnailUrl: (stickerId: string) => Promise<string>;

  onConversionProgress: (callback: (evt: any) => void) => () => void;
  onImportProgress: (callback: (evt: any) => void) => () => void;

  getSettings: () => Promise<any>;
  updateSettings: (partial: any) => Promise<any>;
}

declare global {
  interface Window {
    api: StickerForgeAPI;
  }
}

export {};
