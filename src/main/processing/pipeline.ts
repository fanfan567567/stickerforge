import { readFileSync, writeFileSync, statSync } from 'fs';
import { join } from 'path';
import { decodeAuto, decodeAutoFromFile } from './decoder';
import { encode, outputExtension, type EncodeOptions } from './encoder';
import { generateThumbnail } from './thumbnail';
import { detectFormat } from './format-detector';
import { hashBuffer } from '../utils/hash';
import { getStickerDir } from '../utils/paths';
import type { ImageFormat, NormalizedSticker } from '@shared/types/sticker';
import { FORMAT_META } from '@shared/constants/formats';

export interface ImportResult {
  normalized: NormalizedSticker;
  thumbnailPath: string;
  filePath: string;
  fileHash: string;
  fileSize: number;
  format: ImageFormat;
}

/**
 * Imports a sticker file: keeps the original bytes untouched (preserving animation
 * and quality), decodes metadata for previews, and stores a thumbnail.
 */
export async function importFile(
  sourcePath: string,
  stickerId: string,
): Promise<ImportResult> {
  const buffer = readFileSync(sourcePath);
  const format = detectFormat(buffer);
  if (!format || !(format in FORMAT_META)) {
    throw new Error('不支持的文件格式');
  }

  const normalized = await decodeAuto(buffer);
  normalized.metadata.originalFilename = sourcePath.split(/[\\/]/).pop() || undefined;

  const outputDir = getStickerDir(stickerId);
  const ext = FORMAT_META[format]?.extension || '.png';
  const outputPath = join(outputDir, `${stickerId}${ext}`);
  writeFileSync(outputPath, buffer);

  const thumbnailPath = await generateThumbnail(normalized, stickerId);

  return {
    normalized,
    thumbnailPath,
    filePath: outputPath,
    fileHash: hashBuffer(buffer),
    fileSize: statSync(outputPath).size,
    format,
  };
}

export async function convertFile(
  sourcePath: string,
  targetFormat: ImageFormat,
  opts?: EncodeOptions,
): Promise<{ buffer: Buffer; outputFormat: ImageFormat; source: NormalizedSticker }> {
  const source = await decodeAutoFromFile(sourcePath);
  const buffer = await encode(source, targetFormat, opts);
  return { buffer, outputFormat: targetFormat, source };
}

export { outputExtension };
