import { existsSync, statSync, readdirSync } from 'fs';
import { join, basename, extname } from 'path';
import type { IPlatformAdapter, PlatformImportResult, ScannedFile } from '@shared/types/platform';
import type { PlatformType, ImageFormat } from '@shared/types/sticker';
import { detectFormatFromFile, SUPPORTED_IMAGE_FORMATS } from '../processing/format-detector';

const IMAGE_EXTENSIONS = new Set([
  '.gif', '.png', '.apng', '.webp', '.jpg', '.jpeg', '.bmp', '.tif', '.tiff', '.avif', '.webm', '.tgs',
]);
const IGNORED_DIRS = new Set(['node_modules', '.git', '$recycle.bin', 'system volume information']);
const MAX_DEPTH = 6;
const MAX_FILES = 20000;

export abstract class BasePlatformAdapter implements IPlatformAdapter {
  abstract readonly platform: PlatformType;
  abstract readonly displayName: string;
  abstract readonly supportedImportFormats: ImageFormat[];

  abstract scan(sourcePath: string): Promise<PlatformImportResult>;
  abstract canHandle(sourcePath: string): boolean;

  /** Recursively collects image files under the given paths. */
  protected scanPaths(sourcePaths: string[], formats: ImageFormat[]): PlatformImportResult {
    const files: ScannedFile[] = [];
    let skipped = 0;

    const visit = (target: string, depth: number): void => {
      if (files.length >= MAX_FILES) return;
      let stat;
      try {
        stat = statSync(target);
      } catch {
        return;
      }

      if (stat.isFile()) {
        const format = detectFormatFromFile(target);
        const ext = extname(target).toLowerCase();
        if (format && formats.includes(format)) {
          files.push({ path: target, filename: basename(target), format });
        } else if (format || IMAGE_EXTENSIONS.has(ext)) {
          skipped++;
        }
        return;
      }

      if (!stat.isDirectory() || depth > MAX_DEPTH) return;
      let entries;
      try {
        entries = readdirSync(target, { withFileTypes: true });
      } catch {
        return;
      }
      for (const entry of entries) {
        if (IGNORED_DIRS.has(entry.name.toLowerCase())) continue;
        if (entry.name.startsWith('.')) continue;
        visit(join(target, entry.name), depth + 1);
      }
    };

    for (const p of sourcePaths) {
      if (existsSync(p)) visit(p, 0);
    }

    return { files, skipped, platformMetadata: { sourceCount: sourcePaths.length } };
  }

  protected normalizeSources(sourcePath: string): string[] {
    if (sourcePath && existsSync(sourcePath)) return [sourcePath];
    return [];
  }
}

export { SUPPORTED_IMAGE_FORMATS };
