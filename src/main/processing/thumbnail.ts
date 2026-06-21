import sharp from 'sharp';
import { writeFileSync, readFileSync } from 'fs';
import type { NormalizedSticker } from '@shared/types/sticker';
import { getThumbnailDir } from '../utils/paths';
import { join } from 'path';

const THUMBNAIL_SIZE = 256;

export async function generateThumbnail(
  sticker: NormalizedSticker,
  stickerId: string,
): Promise<string> {
  const frame = sticker.frames[0];
  const outputDir = getThumbnailDir(stickerId);
  const outputPath = join(outputDir, `${stickerId}.jpg`);

  await sharp(frame.data, {
    raw: { width: frame.width, height: frame.height, channels: 4 },
  })
    .resize(THUMBNAIL_SIZE, THUMBNAIL_SIZE, {
      fit: 'inside',
      withoutEnlargement: true,
    })
    .flatten({ background: { r: 30, g: 30, b: 30 } })
    .jpeg({ quality: 75 })
    .toFile(outputPath);

  return outputPath;
}

export async function generateThumbnailFromFile(
  filePath: string,
  stickerId: string,
): Promise<string> {
  const outputDir = getThumbnailDir(stickerId);
  const outputPath = join(outputDir, `${stickerId}.jpg`);

  await sharp(filePath)
    .resize(THUMBNAIL_SIZE, THUMBNAIL_SIZE, {
      fit: 'inside',
      withoutEnlargement: true,
    })
    .flatten({ background: { r: 30, g: 30, b: 30 } })
    .jpeg({ quality: 75 })
    .toFile(outputPath);

  return outputPath;
}
