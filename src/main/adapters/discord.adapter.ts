import { existsSync, statSync } from 'fs';
import { basename } from 'path';
import { BasePlatformAdapter } from './base.adapter';
import type { PlatformImportResult } from '@shared/types/platform';
import type { ImageFormat, PlatformType } from '@shared/types/sticker';
import { detectFormatFromFile } from '../processing/format-detector';

export class DiscordAdapter extends BasePlatformAdapter {
  readonly platform: PlatformType = 'discord';
  readonly displayName = 'Discord';
  readonly supportedImportFormats: ImageFormat[] = ['apng', 'png', 'gif'];

  async scan(sourcePath: string): Promise<PlatformImportResult> {
    return this.scanPaths(this.normalizeSources(sourcePath), this.supportedImportFormats);
  }

  canHandle(sourcePath: string): boolean {
    if (!existsSync(sourcePath)) return false;
    try {
      if (statSync(sourcePath).isDirectory()) {
        return basename(sourcePath).toLowerCase().includes('discord');
      }
    } catch { /* ignore */ }
    return false;
  }
}
