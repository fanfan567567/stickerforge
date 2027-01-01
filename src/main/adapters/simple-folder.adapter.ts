import { existsSync, statSync } from 'fs';
import { basename } from 'path';
import { BasePlatformAdapter } from './base.adapter';
import type { PlatformImportResult } from '@shared/types/platform';
import type { ImageFormat, PlatformType } from '@shared/types/sticker';
import { detectFormatFromFile } from '../processing/format-detector';

/**
 * Folder-based adapter for platforms that keep their stickers as regular image files
 * (either in a user-selected folder or a synced/exported directory).
 * It scans every supported image recursively and tags the stickers with the platform.
 */
export class SimpleFolderAdapter extends BasePlatformAdapter {
  readonly platform: PlatformType;
  readonly displayName: string;
  readonly supportedImportFormats: ImageFormat[] = ['gif', 'png', 'apng', 'webp', 'jpg', 'jpeg', 'bmp', 'tiff', 'avif'];
  private readonly keywords: string[];

  constructor(platform: PlatformType, displayName: string, keywords: string[]) {
    super();
    this.platform = platform;
    this.displayName = displayName;
    this.keywords = keywords.map(k => k.toLowerCase());
  }

  async scan(sourcePath: string): Promise<PlatformImportResult> {
    return this.scanPaths(this.normalizeSources(sourcePath), this.supportedImportFormats);
  }

  canHandle(sourcePath: string): boolean {
    if (!existsSync(sourcePath)) return false;
    try {
      if (statSync(sourcePath).isDirectory()) {
        const lower = basename(sourcePath).toLowerCase();
        return this.keywords.some(k => lower.includes(k));
      }
    } catch { /* ignore */ }
    const format = detectFormatFromFile(sourcePath);
    return !!format && this.supportedImportFormats.includes(format);
  }
}
