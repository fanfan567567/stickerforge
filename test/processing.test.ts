import { describe, it, expect, beforeAll } from 'vitest';
import { mkdtempSync, writeFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import sharp from 'sharp';
import { detectFormat } from '../src/main/processing/format-detector';
import { decodeAuto, decodeGif } from '../src/main/processing/decoder';
import { encode, outputExtension } from '../src/main/processing/encoder';
import { importFile } from '../src/main/processing/pipeline';
import type { NormalizedSticker, FrameBuffer } from '../src/shared/types/sticker';

function makeSolidFrame(w: number, h: number, r: number, g: number, b: number, a = 255): FrameBuffer {
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    data[i * 4] = r;
    data[i * 4 + 1] = g;
    data[i * 4 + 2] = b;
    data[i * 4 + 3] = a;
  }
  return { data, width: w, height: h, delayMs: 120 };
}

function makeAnimatedSticker(): NormalizedSticker {
  const frames = [
    makeSolidFrame(64, 48, 255, 0, 0),
    makeSolidFrame(64, 48, 0, 255, 0),
    makeSolidFrame(64, 48, 0, 0, 255),
  ];
  return {
    frames,
    durationMs: 360,
    isAnimated: true,
    loopCount: 0,
    metadata: { originalFormat: 'png', originalPlatform: null, fileHash: 'test' },
  };
}

describe('format detection', () => {
  it('detects common formats and distinguishes APNG from PNG', async () => {
    const png = await sharp({ create: { width: 8, height: 8, channels: 4, background: { r: 1, g: 2, b: 3, alpha: 1 } } }).png().toBuffer();
    const jpg = await sharp(png).jpeg().toBuffer();
    const apng = await encode(makeAnimatedSticker(), 'apng');
    const gif = await encode(makeAnimatedSticker(), 'gif');
    const webp = await encode(makeAnimatedSticker(), 'webp');

    expect(detectFormat(png)).toBe('png');
    expect(detectFormat(jpg)).toBe('jpg');
    expect(detectFormat(apng)).toBe('apng');
    expect(detectFormat(gif)).toBe('gif');
    expect(detectFormat(webp)).toBe('webp');
    expect(detectFormat(Buffer.from('not an image'))).toBeNull();
    expect(outputExtension('apng')).toBe('.apng');
  });
});

describe('decoding', () => {
  it('decodes GIF frames with delays', async () => {
    const gif = await encode(makeAnimatedSticker(), 'gif');
    const decoded = decodeGif(gif);
    expect(decoded.frames.length).toBe(3);
    expect(decoded.frames[0].width).toBe(64);
    expect(decoded.frames[0].height).toBe(48);
    expect(decoded.isAnimated).toBe(true);
    expect(decoded.durationMs).toBeGreaterThan(0);
  });

  it('decodes animated WebP pages', async () => {
    const webp = await encode(makeAnimatedSticker(), 'webp');
    const decoded = await decodeAuto(webp);
    expect(decoded.frames.length).toBe(3);
    expect(decoded.isAnimated).toBe(true);
    expect(decoded.frames[1].data[0]).toBe(0);
    expect(decoded.frames[1].data[1]).toBe(255);
  });

  it('decodes every APNG frame with the right pixels and delays', async () => {
    const apng = await encode(makeAnimatedSticker(), 'apng');
    const decoded = await decodeAuto(apng);
    expect(decoded.isAnimated).toBe(true);
    expect(decoded.frames.length).toBe(3);
    expect([decoded.frames[0].data[0], decoded.frames[0].data[1], decoded.frames[0].data[2]]).toEqual([255, 0, 0]);
    expect([decoded.frames[1].data[0], decoded.frames[1].data[1], decoded.frames[1].data[2]]).toEqual([0, 255, 0]);
    expect([decoded.frames[2].data[0], decoded.frames[2].data[1], decoded.frames[2].data[2]]).toEqual([0, 0, 255]);
    expect(decoded.frames.every(f => f.delayMs === 120)).toBe(true);
    expect(decoded.durationMs).toBe(360);
  });

  it('decodes static PNG and JPG', async () => {
    const png = await sharp({ create: { width: 32, height: 24, channels: 4, background: { r: 10, g: 20, b: 30, alpha: 1 } } }).png().toBuffer();
    const jpg = await sharp(png).jpeg().toBuffer();
    const a = await decodeAuto(png);
    const b = await decodeAuto(jpg);
    expect(a.frames[0].width).toBe(32);
    expect(b.frames[0].height).toBe(24);
    expect(a.isAnimated).toBe(false);
  });
});

describe('encoding', () => {
  it('round-trips animation to GIF, WebP and APNG', async () => {
    const sticker = makeAnimatedSticker();

    const gif = await encode(sticker, 'gif');
    expect(detectFormat(gif)).toBe('gif');
    expect(decodeGif(gif).frames.length).toBe(3);

    const webp = await encode(sticker, 'webp');
    expect(detectFormat(webp)).toBe('webp');
    expect((await decodeAuto(webp)).frames.length).toBe(3);

    const apng = await encode(sticker, 'apng');
    expect(detectFormat(apng)).toBe('apng');
    expect((await decodeAuto(apng)).frames.length).toBe(3);

    // converting APNG back to GIF / WebP must still contain every frame
    const fromApng = await decodeAuto(apng);
    const gifFromApng = await encode(fromApng, 'gif', { preserveAnimation: true });
    expect(decodeGif(gifFromApng).frames.length).toBe(3);
    const webpFromApng = await encode(fromApng, 'webp', { preserveAnimation: true });
    expect((await decodeAuto(webpFromApng)).frames.length).toBe(3);

    // static targets collapse to one frame
    const png = await encode(sticker, 'png');
    expect(detectFormat(png)).toBe('png');
    const jpg = await encode(sticker, 'jpg');
    expect(detectFormat(jpg)).toBe('jpg');
  });

  it('applies max dimensions', async () => {
    const sticker = makeAnimatedSticker();
    const resized = await encode(sticker, 'png', { maxWidth: 32, maxHeight: 32 });
    const decoded = await decodeAuto(resized);
    expect(decoded.frames[0].width).toBe(32);
    expect(decoded.frames[0].height).toBe(24);
  });
});

describe('import pipeline', () => {
  let dir: string;
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), 'sf-import-'));
  });

  it('imports original bytes, generates thumbnail and metadata', async () => {
    const gifBuf = await encode(makeAnimatedSticker(), 'gif');
    const src = join(dir, 'dancing-cat.gif');
    writeFileSync(src, gifBuf);

    const result = await importFile(src, 'abcdef12-0000-7000-8000-000000000001');
    expect(existsSync(result.filePath)).toBe(true);
    expect(existsSync(result.thumbnailPath)).toBe(true);
    expect(result.format).toBe('gif');
    expect(result.fileHash).toHaveLength(16);
    expect(result.normalized.isAnimated).toBe(true);
    expect(result.normalized.frames.length).toBe(3);
  });

  it('rejects unsupported content', async () => {
    const src = join(dir, 'bad.bin');
    writeFileSync(src, Buffer.from('hello world'));
    await expect(importFile(src, 'bad-id')).rejects.toThrow();
  });
});
