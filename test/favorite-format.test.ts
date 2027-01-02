import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, readFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { encode } from '../src/main/processing/encoder';
import { decodeAuto } from '../src/main/processing/decoder';
import { writeStickerAsGif } from '../src/main/utils/favorite-format';
import type { NormalizedSticker, FrameBuffer } from '../src/shared/types/sticker';

function solid(w: number, h: number, r: number, g: number, b: number): FrameBuffer {
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = r; data[i * 4 + 1] = g; data[i * 4 + 2] = b; data[i * 4 + 3] = 255;
  }
  return { data, width: w, height: h, delayMs: 110 };
}

function animated(): NormalizedSticker {
  return {
    frames: [solid(48, 40, 255, 0, 0), solid(48, 40, 0, 255, 0), solid(48, 40, 0, 0, 255), solid(48, 40, 255, 255, 0)],
    durationMs: 440,
    isAnimated: true,
    loopCount: 0,
    metadata: { originalFormat: 'png', originalPlatform: null, fileHash: 'test' },
  };
}

describe('favorite staging keeps animations', () => {
  it('converts animated WebP to a multi-frame GIF', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sf-fav-'));
    const src = join(dir, 'anim.webp');
    const out = join(dir, 'anim.gif');
    writeFileSync(src, await encode(animated(), 'webp'));
    await writeStickerAsGif({ filePath: src, format: 'webp', isAnimated: true }, out);
    const decoded = await decodeAuto(readFileSync(out));
    expect(decoded.frames.length).toBe(4);
    expect(decoded.isAnimated).toBe(true);
  });

  it('converts animated APNG (even when stored as .png) to a multi-frame GIF', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sf-fav-'));
    const src = join(dir, 'anim.png');
    const out = join(dir, 'anim.gif');
    writeFileSync(src, await encode(animated(), 'apng'));
    await writeStickerAsGif({ filePath: src, format: 'png', isAnimated: true }, out);
    const decoded = await decodeAuto(readFileSync(out));
    expect(decoded.frames.length).toBe(4);
    expect(decoded.isAnimated).toBe(true);
  });

  it('copies an original GIF untouched', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sf-fav-'));
    const src = join(dir, 'orig.gif');
    const out = join(dir, 'copy.gif');
    const bytes = await encode(animated(), 'gif');
    writeFileSync(src, bytes);
    await writeStickerAsGif({ filePath: src, format: 'gif', isAnimated: true }, out);
    expect(readFileSync(out).equals(bytes)).toBe(true);
    expect((await decodeAuto(readFileSync(out))).frames.length).toBe(4);
  });
});
