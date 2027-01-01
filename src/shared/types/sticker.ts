export type ImageFormat = 'gif' | 'png' | 'webp' | 'apng' | 'jpg' | 'jpeg' | 'bmp' | 'tiff' | 'avif' | 'webm' | 'tgs';

export interface FrameBuffer {
  data: Buffer;
  width: number;
  height: number;
  delayMs: number;
}

export interface NormalizedSticker {
  frames: FrameBuffer[];
  durationMs: number;
  isAnimated: boolean;
  loopCount: number;
  metadata: StickerMetadata;
}

export interface StickerMetadata {
  originalFormat: ImageFormat;
  originalPlatform: PlatformType | null;
  authorName?: string;
  emojiTags?: string[];
  customTags?: string[];
  sourceUrl?: string;
  originalFilename?: string;
  fileHash: string;
}

export interface Sticker {
  id: string;
  name: string;
  filePath: string;
  originalName: string | null;
  format: ImageFormat;
  width: number;
  height: number;
  isAnimated: boolean;
  frameCount: number;
  durationMs: number | null;
  fileSize: number;
  thumbnailPath: string;
  sourcePlatform: PlatformType | null;
  fileHash: string;
  metadataJson: string;
  /** How many times the sticker has been copied / sent / exported */
  usageCount: number;
  lastUsedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateStickerDTO {
  name: string;
  filePath: string;
  originalName?: string;
  format: ImageFormat;
  width: number;
  height: number;
  isAnimated: boolean;
  frameCount: number;
  durationMs?: number;
  fileSize: number;
  thumbnailPath: string;
  sourcePlatform?: PlatformType;
  fileHash: string;
  metadataJson?: string;
}

export interface UpdateStickerDTO {
  name?: string;
  metadataJson?: string;
}

export interface PaginationOpts {
  offset: number;
  limit: number;
}

export type StickerSortBy = 'usage' | 'recent' | 'oldest' | 'name' | 'size';

export interface FilterOpts {
  format?: ImageFormat;
  isAnimated?: boolean;
  sourcePlatform?: PlatformType;
  collectionId?: string;
  tagId?: string;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: StickerSortBy;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
}

export type PlatformType =
  | 'wechat'
  | 'telegram'
  | 'qq'
  | 'discord'
  | 'generic'
  | 'xiaohongshu'
  | 'weibo'
  | 'douyin'
  | 'bilibili'
  | 'dingtalk'
  | 'feishu'
  | 'whatsapp'
  | 'line'
  | 'slack';
