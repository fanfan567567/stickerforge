import sharp from 'sharp';
import type { NormalizedSticker } from '@shared/types/sticker';
import { getThumbnailDir } from '../utils/paths';
import { join } from 'path';

const THUMBNAIL_SIZE = 320;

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
    .flatten({ background: { r: 34, g: 34, b: 38 } })
    .jpeg({ quality: 82 })
    .toFile(outputPath);

  return outputPath;
}
