import type { Sticker, PlatformType, ImageFormat, FilterOpts, PaginatedResult } from '@shared/types/sticker';
import type { Collection, CreateCollectionDTO, UpdateCollectionDTO, CollectionTreeNode } from '@shared/types/collection';
import type { Tag, CreateTagDTO } from '@shared/types/tag';
import type { AppSettings } from '@shared/types/settings';
import type { ExportRequest, ExportSummary, LocalSourceInfo, SendToPlatformResult, BatchSendResult, BatchSendProgressEvent, BatchImportStageResult, BatchAutoFavoriteResult, BatchDouyinSendResult, DetectedStickerFolder, ExportTargetInfo, ExportPreset } from '@shared/types/platform';
import type { ImportProgressEvent, ImportSummary, ExportProgressEvent, ConvertRequest, ConvertResultItem, AppInfo, StickerImageData, CreateStickerResult } from '@shared/types/ipc';

interface StickerForgeAPI {
  getAppInfo: () => Promise<AppInfo>;
  openPath: (target: string) => Promise<void>;
  showItem: (target: string) => Promise<void>;
  copyText: (text: string) => Promise<boolean>;
  getStickerImageData: (stickerId: string) => Promise<StickerImageData>;
  saveCreatedSticker: (dataUrl: string, name: string) => Promise<CreateStickerResult>;

  windowMinimize: () => Promise<void>;
  windowToggleMaximize: () => Promise<boolean>;
  windowClose: () => Promise<void>;
  windowIsMaximized: () => Promise<boolean>;
  onWindowMaximizedChanged: (cb: (maximized: boolean) => void) => () => void;

  getStickers: (opts: { offset: number; limit: number } & FilterOpts) => Promise<PaginatedResult<Sticker>>;
  getStickerById: (id: string) => Promise<Sticker | null>;
  updateSticker: (id: string, data: { name?: string; metadataJson?: string }) => Promise<Sticker | null>;
  deleteStickers: (ids: string[]) => Promise<void>;
  searchStickers: (query: string, opts?: FilterOpts) => Promise<Sticker[]>;
  getStickerStats: () => Promise<{ total: number; totalSize: number; animated: number; byFormat: Record<string, number> }>;
  revealSticker: (id: string) => Promise<void>;
  saveStickerAs: (id: string) => Promise<{ ok: boolean; path?: string; canceled?: boolean; error?: string }>;
  copyStickerImage: (id: string) => Promise<{ ok: boolean; error?: string }>;
  getStickerCollections: (stickerId: string) => Promise<string[]>;
  getStickerTags: (stickerId: string) => Promise<Tag[]>;

  getCollections: () => Promise<Collection[]>;
  getCollectionTree: () => Promise<CollectionTreeNode[]>;
  createCollection: (data: CreateCollectionDTO) => Promise<Collection>;
  updateCollection: (id: string, data: UpdateCollectionDTO) => Promise<Collection | null>;
  deleteCollection: (id: string) => Promise<void>;
  addStickersToCollection: (stickerIds: string[], collectionId: string) => Promise<void>;
  removeStickersFromCollection: (stickerIds: string[], collectionId: string) => Promise<void>;

  getTags: () => Promise<Tag[]>;
  createTag: (data: CreateTagDTO) => Promise<Tag>;
  deleteTag: (id: string) => Promise<void>;
  setStickerTags: (stickerId: string, tagIds: string[]) => Promise<void>;

  convertSticker: (req: ConvertRequest) => Promise<ConvertResultItem>;
  getConversionHistory: (opts?: { offset: number; limit: number }) => Promise<{ items: any[]; total: number }>;

  importStickers: (paths: string[], platform: PlatformType) => Promise<ImportSummary>;
  cancelImport: () => Promise<void>;
  exportStickers: (req: ExportRequest) => Promise<ExportSummary>;
  findDefaultPaths: (platform: PlatformType) => Promise<string[]>;
  discoverLocalSources: () => Promise<LocalSourceInfo[]>;
  detectStickerFolders: (platform?: PlatformType) => Promise<DetectedStickerFolder[]>;
  getExportTargets: () => Promise<Partial<Record<ExportPreset, ExportTargetInfo>>>;
  sendStickerToPlatform: (stickerId: string, platform: 'wechat' | 'qq') => Promise<SendToPlatformResult>;
  sendStickersBatch: (stickerIds: string[], platform: 'wechat' | 'qq', autoSend?: boolean) => Promise<BatchSendResult>;
  stageBatchImport: (stickerIds: string[], platform?: 'qq' | 'wechat') => Promise<BatchImportStageResult>;
  autoFavoriteQQ: (stickerIds: string[]) => Promise<BatchAutoFavoriteResult>;
  autoFavoriteWeChat: (stickerIds: string[]) => Promise<BatchAutoFavoriteResult>;
  sendDouyinBatch: (stickerIds: string[]) => Promise<BatchDouyinSendResult>;

  openFileDialog: () => Promise<string[] | null>;
  openFolderDialog: (defaultPath?: string) => Promise<string | null>;
  showSaveDialog: (opts: { defaultPath?: string; filters?: any[] }) => Promise<string | null>;
  getPathForFile: (file: File) => string;

  onImportProgress: (cb: (evt: ImportProgressEvent) => void) => () => void;
  onExportProgress: (cb: (evt: ExportProgressEvent) => void) => () => void;
  onConversionProgress: (cb: (evt: any) => void) => () => void;
  onBatchSendProgress: (cb: (evt: BatchSendProgressEvent) => void) => () => void;

  getSettings: () => Promise<AppSettings>;
  updateSettings: (partial: Partial<AppSettings>) => Promise<AppSettings>;
}

declare global {
  interface Window {
    api: StickerForgeAPI;
  }
}

export type { Sticker, PlatformType, ImageFormat, FilterOpts, ImageFormat as Format };
export {};
