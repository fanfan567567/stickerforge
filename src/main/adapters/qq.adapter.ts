import { join, basename } from 'path';
import { existsSync, readFileSync, statSync } from 'fs';
import { homedir } from 'os';
import { BasePlatformAdapter } from './base.adapter';
import type { PlatformImportResult, PlatformExportRequest, ImportedSticker } from '@shared/types/platform';
import type { ImageFormat, PlatformType } from '@shared/types/sticker';
import { detectFormat } from '../processing/format-detector';

export class QQAdapter extends BasePlatformAdapter {
  readonly platform: PlatformType = 'qq';
  readonly displayName = 'QQ';
  readonly supportedImportFormats: ImageFormat[] = ['gif', 'png', 'jpg', 'jpeg'];
  readonly supportedExportFormats: ImageFormat[] = ['gif', 'png'];

  getDefaultQQPaths(): string[] {
    const home = homedir();
    const paths: string[] = [];

    if (process.platform === 'win32') {
      // Common QQ data locations
      const qqBases = [
        join(home, 'Documents', 'Tencent Files'),
        join(home, 'AppData', 'Roaming', 'Tencent', 'QQ'),
        join(home, 'AppData', 'Roaming', 'QQ'),
      ];
      for (const base of qqBases) {
        if (existsSync(base)) {
          const { readdirSync } = require('fs');
          try {
            const entries = readdirSync(base);
            for (const entry of entries) {
              const imageDir = join(base, entry, 'Image');
              const customFaceDir = join(base, entry, 'CustomFace');
              if (existsSync(imageDir)) paths.push(imageDir);
              if (existsSync(customFaceDir)) paths.push(customFaceDir);
            }
          } catch {}
        }
      }
    }

    return paths;
  }

  async import(sourcePath: string): Promise<PlatformImportResult> {
    const stickers: ImportedSticker[] = [];
    const extras: ImportedSticker[] = [];

    let actualPath = sourcePath;
    if (!sourcePath || !existsSync(sourcePath)) {
      const qqPaths = this.getDefaultQQPaths();
      if (qqPaths.length > 0) {
        actualPath = qqPaths[0];
      } else {
        return { stickers: [], extras: [], platformMetadata: { error: 'No QQ sticker directory found' } };
      }
    }

    const stat = statSync(actualPath);
    if (!stat.isDirectory()) {
      return { stickers: [], extras: [], platformMetadata: { error: 'Not a valid directory' } };
    }

    // QQ stores images often without extensions
    const files = this.scanDirectory(actualPath, []);
    for (const filePath of files) {
      try {
        const buffer = readFileSync(filePath);
        const format = detectFormat(buffer);

        if (format && ['gif', 'png', 'jpg', 'jpeg'].includes(format)) {
          stickers.push({
            buffer,
            filename: basename(filePath),
            format,
            metadata: { sourcePath: filePath },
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
      platformMetadata: { sourceDir: actualPath },
    };
  }

  async export(req: PlatformExportRequest): Promise<string[]> {
    const results: string[] = [];
    for (const stickerId of req.stickerIds) {
      results.push(join(req.outputDir, `qq_${stickerId}.gif`));
    }
    return results;
  }

  override canHandle(sourcePath: string): boolean {
    if (!existsSync(sourcePath)) return false;
    const basenameLower = basename(sourcePath).toLowerCase();
    return basenameLower.includes('qq') || basenameLower.includes('tencent');
  }
}
