import type { PlatformType, ImageFormat, Sticker } from './sticker';

export interface ImportProgressEvent {
  current: number;
  total: number;
  filename?: string;
  imported: number;
  duplicates: number;
  failed: number;
}

export interface ImportSummary {
  total: number;
  imported: number;
  duplicates: number;
  failed: number;
  skipped: number;
  importedIds: string[];
  errors: string[];
  cancelled: boolean;
}

export interface ExportProgressEvent {
  current: number;
  total: number;
  name?: string;
}

export interface ConvertRequest {
  stickerId: string;
  targetFormat: ImageFormat;
  options?: {
    quality?: number;
    maxWidth?: number;
    maxHeight?: number;
    preserveAnimation?: boolean;
    loopCount?: number;
  };
  /** Directory to write the converted file into. Defaults to the app's exports/convert folder. */
  outputDir?: string;
}

export interface ConvertResultItem {
  stickerId: string;
  name: string;
  ok: boolean;
  outputPath?: string;
  outputFormat?: ImageFormat;
  /** Local protocol URL used by the renderer to preview the converted file in-app. */
  previewUrl?: string;
  /** Whether the converted result really has multiple frames. */
  isAnimated?: boolean;
  /** Number of frames in the converted result (1 for static images). */
  frameCount?: number;
  sizeBefore?: number;
  sizeAfter?: number;
  elapsedMs?: number;
  error?: string;
}

export interface AppInfo {
  version: string;
  platform: string;
  dataPath: string;
  exportsPath: string;
}

/** Source image data for the sticker creator (canvas-safe data URL). */
export interface StickerImageData {
  ok: boolean;
  dataUrl?: string;
  name?: string;
  isAnimated?: boolean;
  error?: string;
}

export interface CreateStickerResult {
  ok: boolean;
  sticker?: Sticker;
  error?: string;
}

export type { PlatformType };
