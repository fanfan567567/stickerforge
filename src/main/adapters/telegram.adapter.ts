import { join, basename } from 'path';
import { existsSync, readFileSync, statSync } from 'fs';
import { BasePlatformAdapter } from './base.adapter';
import type { PlatformImportResult, PlatformExportRequest, ImportedSticker } from '@shared/types/platform';
import type { ImageFormat, PlatformType } from '@shared/types/sticker';
import { detectFormat } from '../processing/format-detector';

export class TelegramAdapter extends BasePlatformAdapter {
  readonly platform: PlatformType = 'telegram';
  readonly displayName = 'Telegram';
  readonly supportedImportFormats: ImageFormat[] = ['webp', 'png', 'tgs', 'webm', 'gif'];
  readonly supportedExportFormats: ImageFormat[] = ['webp', 'png', 'webm'];

  async import(sourcePath: string): Promise<PlatformImportResult> {
    const stickers: ImportedSticker[] = [];
    const extras: ImportedSticker[] = [];

    const stat = statSync(sourcePath);
    const paths: string[] = [];

    if (stat.isDirectory()) {
      paths.push(...this.scanDirectory(sourcePath, ['.webp', '.png', '.tgs', '.webm']));
    } else {
      paths.push(sourcePath);
    }

    for (const filePath of paths) {
      try {
        const buffer = readFileSync(filePath);
        const ext = basename(filePath).toLowerCase();
        let format: ImageFormat = 'webp';

        if (ext.endsWith('.tgs')) {
          format = 'tgs';
        } else if (ext.endsWith('.webm')) {
          format = 'webm';
        } else {
          const detected = detectFormat(buffer);
          if (detected) format = detected;
        }

        // Extract emoji associations from filename (Telegram naming: emoji_emoji__author.webp)
        const name = basename(filePath, ext.match(/\.\w+$/)?.[0] || '');
        const emojiPart = name.split('__')[0];
        const emojiTags = [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(emojiPart)]
          .map(s => s.segment)
          .slice(0, 10);

        stickers.push({
          buffer,
          filename: basename(filePath),
          format,
          metadata: {
            sourcePath: filePath,
            emojiTags,
            telegramFilename: basename(filePath),
          },
        });
      } catch {
        // skip unreadable
      }
    }

    return {
      stickers,
      extras,
      platformMetadata: { totalFiles: paths.length },
    };
  }

  async export(req: PlatformExportRequest): Promise<string[]> {
    const results: string[] = [];
    const format = (req.options.format as ImageFormat) || 'webp';

    for (const stickerId of req.stickerIds) {
      const ext = format === 'webm' ? '.webm' : '.webp';
      results.push(join(req.outputDir, `telegram_${stickerId}${ext}`));
    }
    return results;
  }

  override canHandle(sourcePath: string): boolean {
    if (!existsSync(sourcePath)) return false;
    const stat = statSync(sourcePath);
    const basenameLower = basename(sourcePath).toLowerCase();

    if (stat.isDirectory()) {
      return basenameLower.includes('telegram') || basenameLower.includes('sticker');
    }

    return ['.webp', '.tgs', '.webm'].some(ext => basenameLower.endsWith(ext));
  }
}
