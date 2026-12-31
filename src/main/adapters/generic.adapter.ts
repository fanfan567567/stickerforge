import { existsSync, statSync } from 'fs';
import { BasePlatformAdapter } from './base.adapter';
import type { PlatformImportResult } from '@shared/types/platform';
import type { ImageFormat, PlatformType } from '@shared/types/sticker';
import { detectFormatFromFile } from '../processing/format-detector';

export class GenericAdapter extends BasePlatformAdapter {
  readonly platform: PlatformType = 'generic';
  readonly displayName = '通用';
  readonly supportedImportFormats: ImageFormat[] = ['gif', 'png', 'apng', 'webp', 'jpg', 'jpeg', 'bmp', 'tiff', 'avif'];

  async scan(sourcePath: string): Promise<PlatformImportResult> {
    return this.scanPaths(this.normalizeSources(sourcePath), this.supportedImportFormats);
  }

  canHandle(sourcePath: string): boolean {
    if (!existsSync(sourcePath)) return false;
    try {
      if (statSync(sourcePath).isDirectory()) return true;
    } catch {
      return false;
    }
    return detectFormatFromFile(sourcePath) !== null;
  }
}
