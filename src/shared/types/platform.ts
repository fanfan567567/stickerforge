import type { ImageFormat, NormalizedSticker } from './sticker';

export type PlatformType = 'wechat' | 'telegram' | 'qq' | 'discord' | 'generic';

export interface PlatformImportResult {
  stickers: ImportedSticker[];
  extras: ImportedSticker[];
  platformMetadata: Record<string, unknown>;
}

export interface ImportedSticker {
  buffer: Buffer;
  filename: string;
  format: ImageFormat;
  metadata: Record<string, unknown>;
}

export interface PlatformExportRequest {
  stickerIds: string[];
  outputDir: string;
  options: Record<string, unknown>;
}

export interface IPlatformAdapter {
  readonly platform: PlatformType;
  readonly displayName: string;
  readonly supportedImportFormats: ImageFormat[];
  readonly supportedExportFormats: ImageFormat[];

  import(sourcePath: string, options?: Record<string, unknown>): Promise<PlatformImportResult>;
  export(req: PlatformExportRequest): Promise<string[]>;
  canHandle(sourcePath: string): boolean;
  extractMetadata(filePath: string): Promise<Record<string, unknown>>;
}
