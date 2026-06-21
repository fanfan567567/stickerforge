import type { IPlatformAdapter, PlatformImportResult, PlatformExportRequest } from '@shared/types/platform';
import type { PlatformType, ImageFormat } from '@shared/types/sticker';
import { decodeAutoFromFile } from '../processing/decoder';
import { encode } from '../processing/encoder';
import { existsSync, readFileSync, writeFileSync } from 'fs';
import { statSync, readdirSync } from 'fs';
import { join, basename, extname } from 'path';
import { FORMAT_META } from '@shared/constants/formats';

export abstract class BasePlatformAdapter implements IPlatformAdapter {
  abstract readonly platform: PlatformType;
  abstract readonly displayName: string;
  abstract readonly supportedImportFormats: ImageFormat[];
  abstract readonly supportedExportFormats: ImageFormat[];

  abstract import(sourcePath: string, options?: Record<string, unknown>): Promise<PlatformImportResult>;
  abstract export(req: PlatformExportRequest): Promise<string[]>;

  canHandle(sourcePath: string): boolean {
    if (!existsSync(sourcePath)) return false;
    const stat = statSync(sourcePath);
    if (stat.isDirectory()) {
      // Some adapters can detect platform-specific directory structures
      return false;
    }
    const ext = extname(sourcePath).toLowerCase();
    return this.supportedImportFormats.some(f => `.${f}` === ext || FORMAT_META[f]?.extension === ext);
  }

  async extractMetadata(filePath: string): Promise<Record<string, unknown>> {
    return { filename: basename(filePath), size: statSync(filePath).size };
  }

  protected async decodeFile(path: string) {
    return decodeAutoFromFile(path);
  }

  protected async saveSticker(
    sourcePath: string,
    outputDir: string,
    targetFormat: ImageFormat,
    filename: string,
  ): Promise<string> {
    const decoded = await decodeAutoFromFile(sourcePath);
    const buffer = await encode(decoded, targetFormat);
    const ext = FORMAT_META[targetFormat]?.extension || '.png';
    const outPath = join(outputDir, `${filename}${ext}`);
    writeFileSync(outPath, buffer);
    return outPath;
  }

  protected scanDirectory(dir: string, extensions: string[]): string[] {
    const results: string[] = [];
    const lowerExts = extensions.map(e => e.toLowerCase());

    try {
      const entries = readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        const fullPath = join(dir, entry.name);
        if (entry.isFile()) {
          const ext = extname(entry.name).toLowerCase();
          if (lowerExts.includes(ext) || lowerExts.length === 0) {
            results.push(fullPath);
          }
        } else if (entry.isDirectory()) {
          results.push(...this.scanDirectory(fullPath, extensions));
        }
      }
    } catch {
      // Skip inaccessible directories
    }

    return results;
  }
}
