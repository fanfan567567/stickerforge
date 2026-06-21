import { join, basename } from 'path';
import { existsSync, readFileSync, statSync } from 'fs';
import { BasePlatformAdapter } from './base.adapter';
import type { PlatformImportResult, PlatformExportRequest, ImportedSticker } from '@shared/types/platform';
import type { ImageFormat, PlatformType } from '@shared/types/sticker';
import { detectFormat } from '../processing/format-detector';

const DISCORD_DIMENSIONS = 320;
const DISCORD_MAX_SIZE = 512 * 1024; // 512KB for standard stickers

export class DiscordAdapter extends BasePlatformAdapter {
  readonly platform: PlatformType = 'discord';
  readonly displayName = 'Discord';
  readonly supportedImportFormats: ImageFormat[] = ['apng', 'png', 'gif'];
  readonly supportedExportFormats: ImageFormat[] = ['apng', 'png'];

  async import(sourcePath: string): Promise<PlatformImportResult> {
    const stickers: ImportedSticker[] = [];
    const extras: ImportedSticker[] = [];

    const stat = statSync(sourcePath);
    const paths: string[] = [];

    if (stat.isDirectory()) {
      paths.push(...this.scanDirectory(sourcePath, ['.png', '.apng', '.gif']));
    } else {
      paths.push(sourcePath);
    }

    for (const filePath of paths) {
      try {
        const buffer = readFileSync(filePath);
        const format = detectFormat(buffer);

        if (format && ['apng', 'png', 'gif'].includes(format)) {
          stickers.push({
            buffer,
            filename: basename(filePath),
            format,
            metadata: {
              sourcePath: filePath,
              dimensions: { width: 0, height: 0 },
            },
          });
        } else {
          extras.push({
            buffer,
            filename: basename(filePath),
            format: format || 'png',
            metadata: { sourcePath: filePath },
          });
        }
      } catch {
        // skip
      }
    }

    return {
      stickers,
      extras,
      platformMetadata: { totalFiles: paths.length, maxSize: DISCORD_MAX_SIZE },
    };
  }

  async export(req: PlatformExportRequest): Promise<string[]> {
    const results: string[] = [];
    const format = (req.options.format as ImageFormat) || 'apng';

    for (const stickerId of req.stickerIds) {
      const ext = format === 'apng' ? '.png' : '.png';
      results.push(join(req.outputDir, `discord_${stickerId}${ext}`));
    }
    return results;
  }

  override canHandle(sourcePath: string): boolean {
    if (!existsSync(sourcePath)) return false;
    const basenameLower = basename(sourcePath).toLowerCase();
    return basenameLower.includes('discord');
  }

  static getDiscordConstraints() {
    return {
      width: DISCORD_DIMENSIONS,
      height: DISCORD_DIMENSIONS,
      maxSize: DISCORD_MAX_SIZE,
    };
  }
}
