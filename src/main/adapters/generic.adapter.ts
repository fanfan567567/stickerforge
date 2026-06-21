import { join, basename } from 'path';
import { existsSync, statSync } from 'fs';
import { BasePlatformAdapter } from './base.adapter';
import type { PlatformImportResult, PlatformExportRequest, ImportedSticker } from '@shared/types/platform';
import type { ImageFormat, PlatformType } from '@shared/types/sticker';
import { detectFormatFromFile } from '../processing/format-detector';
import { FORMAT_META } from '@shared/constants/formats';
import { readFileSync } from 'fs';

export class GenericAdapter extends BasePlatformAdapter {
  readonly platform: PlatformType = 'generic';
  readonly displayName = '通用';
  readonly supportedImportFormats: ImageFormat[] = ['gif', 'png', 'jpg', 'jpeg', 'webp', 'bmp', 'tiff', 'avif'];
  readonly supportedExportFormats: ImageFormat[] = ['png', 'jpg', 'webp', 'gif'];

  async import(sourcePath: string): Promise<PlatformImportResult> {
    const stickers: ImportedSticker[] = [];
    const extras: ImportedSticker[] = [];

    const stat = statSync(sourcePath);

    const paths: string[] = [];
    if (stat.isDirectory()) {
      paths.push(...this.scanDirectory(sourcePath, ['.gif', '.png', '.jpg', '.jpeg', '.webp', '.bmp', '.tiff', '.avif']));
    } else {
      paths.push(sourcePath);
    }

    for (const filePath of paths) {
      try {
        const format = detectFormatFromFile(filePath);
        if (!format || !(format in FORMAT_META)) {
          extras.push(this.createImportEntry(filePath, format || 'png'));
          continue;
        }

        const buffer = readFileSync(filePath);
        stickers.push({
          buffer,
          filename: basename(filePath),
          format,
          metadata: { sourcePath: filePath },
        });
      } catch {
        // Skip unreadable files
      }
    }

    return { stickers, extras, platformMetadata: { totalFiles: paths.length } };
  }

  async export(req: PlatformExportRequest): Promise<string[]> {
    const results: string[] = [];
    for (const stickerId of req.stickerIds) {
      const outputPath = join(req.outputDir, `sticker_${stickerId}.png`);
      results.push(outputPath);
    }
    return results;
  }

  override canHandle(sourcePath: string): boolean {
    if (!existsSync(sourcePath)) return false;
    const stat = statSync(sourcePath);
    if (stat.isDirectory()) return true;
    const format = detectFormatFromFile(sourcePath);
    return format !== null && format !== 'tgs' && format !== 'webm';
  }

  private createImportEntry(path: string, format: ImageFormat): ImportedSticker {
    return {
      buffer: readFileSync(path),
      filename: basename(path),
      format,
      metadata: { sourcePath: path },
    };
  }
}
