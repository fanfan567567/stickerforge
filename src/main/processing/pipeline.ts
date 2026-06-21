import { decodeAutoFromFile, decodeAuto } from './decoder';
import { encode, type EncodeOptions } from './encoder';
import { generateThumbnail, generateThumbnailFromFile } from './thumbnail';
import { hashFile } from '../utils/hash';
import type { ImageFormat, NormalizedSticker } from '@shared/types/sticker';
import type { ConversionResult } from '@shared/types/conversion';
import { getStickerDir } from '../utils/paths';
import { join } from 'path';
import { writeFileSync } from 'fs';
import { FORMAT_META } from '@shared/constants/formats';

export interface ImportResult {
  normalized: NormalizedSticker;
  thumbnailPath: string;
  filePath: string;
  fileHash: string;
  fileSize: number;
}

export async function importFile(
  sourcePath: string,
  stickerId: string,
): Promise<ImportResult> {
  const normalized = await decodeAutoFromFile(sourcePath);
  const thumbnailPath = await generateThumbnailFromFile(sourcePath, stickerId);

  // Save the sticker file
  const outputDir = getStickerDir(stickerId);
  const format = normalized.metadata.originalFormat;
  const ext = FORMAT_META[format]?.extension || '.png';
  const outputPath = join(outputDir, `${stickerId}${ext}`);

  // If source is already a supported format, just copy it; otherwise re-encode
  const buffer = await encode(normalized, format);

  writeFileSync(outputPath, buffer);
  const fileHash = hashFile(outputPath);
  const { statSync } = require('fs');
  const fileSize = statSync(outputPath).size;

  return {
    normalized,
    thumbnailPath,
    filePath: outputPath,
    fileHash,
    fileSize,
  };
}

export async function convertFile(
  sourcePath: string,
  targetFormat: ImageFormat,
  opts?: EncodeOptions,
): Promise<{ buffer: Buffer; outputFormat: ImageFormat }> {
  const normalized = await decodeAutoFromFile(sourcePath);
  const buffer = await encode(normalized, targetFormat, opts);
  return { buffer, outputFormat: targetFormat };
}
