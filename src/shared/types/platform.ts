import type { ImageFormat, PlatformType } from './sticker';

/** A file discovered by a platform adapter during import scanning. */
export interface ScannedFile {
  /** Absolute path on disk */
  path: string;
  filename: string;
  format: ImageFormat;
  metadata?: Record<string, unknown>;
}

export interface PlatformImportResult {
  files: ScannedFile[];
  /** Files found on disk but skipped (unsupported format, e.g. tgs / webm) */
  skipped: number;
  platformMetadata: Record<string, unknown>;
}

export interface IPlatformAdapter {
  readonly platform: PlatformType;
  readonly displayName: string;
  readonly supportedImportFormats: ImageFormat[];

  scan(
    sourcePath: string,
    onProgress?: (done: number, total: number, label?: string) => void,
  ): Promise<PlatformImportResult>;
  canHandle(sourcePath: string): boolean;
}

/** Export presets — how stickers should be written for a destination platform. */
export type ExportPreset =
  | 'generic'
  | 'wechat'
  | 'qq'
  | 'telegram'
  | 'discord'
  | 'xiaohongshu'
  | 'weibo'
  | 'douyin'
  | 'bilibili'
  | 'dingtalk'
  | 'feishu'
  | 'whatsapp'
  | 'line'
  | 'slack';

export interface ExportPresetMeta {
  id: ExportPreset;
  displayName: string;
  description: string;
  /** Convert animated stickers to this format; static ones are written as PNG */
  animatedFormat: ImageFormat;
  staticFormat: ImageFormat;
  /** Max width/height in px (0 = keep original) */
  maxDimension: number;
  /** Max file size in bytes (0 = unlimited) */
  maxBytes: number;
  /** Stricter size limit for static stickers when the platform differs by animation (e.g. WhatsApp) */
  maxBytesStatic?: number;
  /** Keep the original bytes untouched */
  copyOriginal?: boolean;
}

export interface ExportRequest {
  stickerIds: string[];
  outputDir: string;
  preset: ExportPreset;
  /** Optional overrides */
  quality?: number;
}

export interface ExportItemResult {
  stickerId: string;
  name: string;
  ok: boolean;
  outputPath?: string;
  skipped?: boolean;
  message?: string;
}

export interface ExportSummary {
  total: number;
  exported: number;
  skipped: number;
  failed: number;
  outputDir: string;
  items: ExportItemResult[];
}

/** A local account/source discovered automatically on this computer. */
export interface LocalSourceInfo {
  platform: 'wechat' | 'qq';
  displayName: string;
  /** Directories that can be passed to import:start */
  paths: string[];
  /** Approximate number of stickers that can be imported */
  estimatedCount: number;
  /** Extra information for the UI (e.g. encrypted storage / login requirement) */
  note?: string;
  available: boolean;
}

/** A sticker folder discovered automatically on disk (wechat/qq known dirs or scanned folders). */
export interface DetectedStickerFolder {
  path: string;
  platform: PlatformType;
  displayName: string;
  count: number;
  source: 'wechat' | 'qq' | 'telegram' | 'discord' | 'scan';
  reason: string;
  /** True for auto-discovered logged-in WeChat / QQ directories */
  known?: boolean;
}

/** Resolved export destination for a preset (real platform folder when available). */
export interface ExportTargetInfo {
  preset: ExportPreset;
  /** Actual folder on this computer that will receive exported files */
  path: string;
  /** True when the folder is the real local sticker folder used by the platform app */
  isPlatformFolder: boolean;
  /** True when the platform's local folder was found on this computer */
  detected: boolean;
  /** How files are written into the target */
  mode: 'plain' | 'wechat4' | 'qq-personal';
  /** Human-readable explanation shown in the export dialog */
  note: string;
}

/** Result of copying a sticker to the clipboard and bringing WeChat/QQ to front. */
export interface SendToPlatformResult {
  ok: boolean;
  error?: string;
  /** Whether a running WeChat/QQ window was brought to the foreground */
  focused?: boolean;
  /** Extra guidance shown to the user */
  note?: string;
}

export interface BatchSendItemResult {
  stickerId: string;
  name: string;
  ok: boolean;
  error?: string;
}

/** Result of automatically pasting + sending multiple stickers into the current chat. */
export interface BatchSendResult {
  ok: boolean;
  error?: string;
  platform: 'wechat' | 'qq';
  total: number;
  sent: number;
  failed: number;
  /** Whether the target client window was brought to the foreground */
  focused: boolean;
  items: BatchSendItemResult[];
  note?: string;
}

/** Progress event emitted while a batch send is running. */
export interface BatchSendProgressEvent {
  platform: 'wechat' | 'qq';
  current: number;
  total: number;
  stickerId: string;
  name: string;
  ok: boolean;
  error?: string;
}

/** Result of preparing a temporary folder for QQ's built-in batch emoji import. */
export interface BatchImportStageResult {
  ok: boolean;
  error?: string;
  platform: 'qq' | 'wechat';
  /** Temporary staging folder (not an export/backup folder) */
  folderPath: string;
  count: number;
  skipped: number;
  copiedToClipboard: boolean;
}

/** Result of the experimental automatic QQ favorites import (clicks QQ's own 收藏→+ 导入窗口). */
export interface BatchAutoFavoriteResult {
  ok: boolean;
  error?: string;
  platform: 'qq' | 'wechat';
  /** Number of stickers the user selected */
  requested: number;
  /** Number of stickers actually accepted by QQ */
  added: number;
  /** True when QQ reported the favorites quota is full / too small */
  capacityLimited: boolean;
  /** How many QQ allows to add on this attempt (parsed from QQ's prompt), 0 if unknown/none */
  capacityAllowed: number;
  note?: string;
}

/**
 * Result of sending selected stickers into the currently open Douyin chat.
 * Douyin PC (8.8.1) has no local "import favorite sticker" entry, so StickerForge sends the
 * animated GIFs to the current chat; the user finishes collecting them on the phone (long-press
 * the received GIF → 添加到表情) or via Douyin's own right-click menu when available.
 */
export interface BatchDouyinSendResult {
  ok: boolean;
  error?: string;
  platform: 'douyin';
  requested: number;
  sent: number;
  failed: number;
  note?: string;
}
