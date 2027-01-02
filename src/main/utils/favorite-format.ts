import { copyFileSync, writeFileSync } from 'fs';
import { extname } from 'path';
import { convertFile } from '../processing/pipeline';
import type { ImageFormat } from '@shared/types/sticker';

export interface FavoriteStickerSource {
  filePath: string;
  format?: ImageFormat;
  isAnimated?: boolean;
  frameCount?: number;
}

/**
 * True when a sticker's original bytes already are a GIF file. Such files can be copied as-is to
 * keep every frame and the original timing; everything else is re-encoded below.
 */
export function isOriginalGif(s: FavoriteStickerSource): boolean {
  return extname(s.filePath).toLowerCase() === '.gif' || s.format === 'gif';
}

/**
 * True when the sticker can contain multiple frames even if its extension isn't .gif (animated
 * WebP / APNG, including older imports that stored APNG bytes under a .png name).
 */
export function looksAnimated(s: FavoriteStickerSource): boolean {
  return !!s.isAnimated || (s.frameCount || 0) > 1 || s.format === 'apng' || s.format === 'webp';
}

/**
 * Writes a sticker as a real GIF at outPath while PRESERVING animation. Dynamic WebP / APNG are
 * decoded frame-by-frame and re-encoded as a multi-frame GIF (previous versions used sharp's
 * still-image path, which silently produced a one-frame GIF so QQ/WeChat saved a static sticker).
 */
export async function writeStickerAsGif(s: FavoriteStickerSource, outPath: string): Promise<void> {
  if (isOriginalGif(s)) {
    copyFileSync(s.filePath, outPath);
    return;
  }
  const { buffer } = await convertFile(s.filePath, 'gif', {
    preserveAnimation: looksAnimated(s),
    quality: 90,
  });
  writeFileSync(outPath, buffer);
}
