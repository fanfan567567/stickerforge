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

  scan(sourcePath: string): Promise<PlatformImportResult>;
  canHandle(sourcePath: string): boolean;
}

/** Export presets — how stickers should be written for a destination platform. */
export type ExportPreset = 'generic' | 'wechat' | 'telegram' | 'discord';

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
