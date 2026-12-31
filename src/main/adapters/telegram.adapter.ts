import { existsSync, statSync } from 'fs';
import { basename } from 'path';
import { BasePlatformAdapter } from './base.adapter';
import type { PlatformImportResult } from '@shared/types/platform';
import type { ImageFormat, PlatformType } from '@shared/types/sticker';
import { detectFormatFromFile } from '../processing/format-detector';

export class TelegramAdapter extends BasePlatformAdapter {
  readonly platform: PlatformType = 'telegram';
  readonly displayName = 'Telegram';
  /** TGS / WebM (video stickers) are recognised but skipped because they cannot be decoded offline. */
  readonly supportedImportFormats: ImageFormat[] = ['webp', 'png', 'gif'];

  /** Extracts emoji associations from Telegram's filename convention: emoji__author.webp */
  private extractEmoji(filename: string): string[] {
    try {
      const name = filename.replace(/\.[^.]+$/, '');
      const emojiPart = name.split('__')[0];
      if (!emojiPart) return [];
      return [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(emojiPart)]
        .map(s => s.segment)
        .filter(s => s.trim() && !/[a-zA-Z0-9_]/.test(s))
        .slice(0, 10);
    } catch {
      return [];
    }
  }

  async scan(sourcePath: string): Promise<PlatformImportResult> {
    const result = this.scanPaths(this.normalizeSources(sourcePath), this.supportedImportFormats);
    for (const file of result.files) {
      const emojiTags = this.extractEmoji(file.filename);
      if (emojiTags.length > 0) file.metadata = { emojiTags };
    }
    return result;
  }

  canHandle(sourcePath: string): boolean {
    if (!existsSync(sourcePath)) return false;
    try {
      if (statSync(sourcePath).isDirectory()) {
        const lower = basename(sourcePath).toLowerCase();
        return lower.includes('telegram') || lower.includes('sticker');
      }
    } catch { /* ignore */ }
    const format = detectFormatFromFile(sourcePath);
    return format === 'webp' || format === 'tgs' || format === 'webm';
  }
}
