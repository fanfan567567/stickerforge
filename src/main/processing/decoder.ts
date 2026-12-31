import sharp from 'sharp';
import { createRequire } from 'module';
import type { FrameBuffer, ImageFormat, NormalizedSticker } from '@shared/types/sticker';
import { hashBuffer } from '../utils/hash';
import { detectFormat } from './format-detector';

const nodeRequire = createRequire(__filename);

const MAX_FRAMES = 1500;
const DEFAULT_DELAY_MS = 100;

function finalize(
  frames: FrameBuffer[],
  loopCount: number,
  format: ImageFormat,
  buffer: Buffer,
): NormalizedSticker {
  const durationMs = frames.reduce((sum, f) => sum + (f.delayMs || 0), 0);
  return {
    frames,
    durationMs,
    isAnimated: frames.length > 1,
    loopCount,
    metadata: {
      originalFormat: format,
      originalPlatform: null,
      fileHash: hashBuffer(buffer),
    },
  };
}

export async function decodeStatic(buffer: Buffer): Promise<NormalizedSticker> {
  const format = detectFormat(buffer) || 'png';
  const { data, info } = await sharp(buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const frame: FrameBuffer = {
    data,
    width: info.width,
    height: info.height,
    delayMs: 0,
  };
  return finalize([frame], 0, format === 'apng' ? 'apng' : format, buffer);
}

export function decodeGif(buffer: Buffer): NormalizedSticker {
  const omggif = nodeRequire('omggif') as any;
  const reader = new omggif.GifReader(buffer);
  const width: number = reader.width;
  const height: number = reader.height;
  const total = Math.min(reader.numFrames(), MAX_FRAMES);
  const frames: FrameBuffer[] = [];

  for (let i = 0; i < total; i++) {
    const info = reader.frameInfo(i);
    const pixels = new Uint8Array(width * height * 4);
    reader.decodeAndBlitFrameRGBA(i, pixels);
    frames.push({
      data: Buffer.from(pixels.buffer, pixels.byteOffset, pixels.byteLength),
      width,
      height,
      delayMs: info.delay ? info.delay * 10 : DEFAULT_DELAY_MS,
    });
  }

  if (frames.length === 0) {
    throw new Error('GIF 文件不包含任何帧');
  }
  const loop = typeof reader.loopCount() === 'number' ? reader.loopCount() : 0;
  return finalize(frames, loop, 'gif', buffer);
}

export async function decodeAnimatedWebp(buffer: Buffer): Promise<NormalizedSticker> {
  const meta = await sharp(buffer, { animated: true }).metadata();
  const pages = meta.pages || 1;

  if (pages <= 1) {
    const { data, info } = await sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    return finalize(
      [{ data, width: info.width, height: info.height, delayMs: 0 }],
      0,
      'webp',
      buffer,
    );
  }

  const frameTotal = Math.min(pages, MAX_FRAMES);
  const delays: number[] = Array.isArray(meta.delay) ? meta.delay : [];
  const frames: FrameBuffer[] = [];

  for (let i = 0; i < frameTotal; i++) {
    const { data, info } = await sharp(buffer, { page: i, pages: 1, animated: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    frames.push({
      data,
      width: info.width,
      height: info.height,
      delayMs: delays[i] || DEFAULT_DELAY_MS,
    });
  }

  return finalize(frames, typeof meta.loop === 'number' ? meta.loop : 0, 'webp', buffer);
}

export async function decodeAuto(buffer: Buffer): Promise<NormalizedSticker> {
  const format = detectFormat(buffer);
  if (!format) {
    throw new Error('无法识别的图片格式');
  }
  if (format === 'webm' || format === 'tgs') {
    throw new Error(`暂不支持解析 ${format.toUpperCase()} 格式`);
  }

  switch (format) {
    case 'gif':
      return decodeGif(buffer);
    case 'webp':
      return decodeAnimatedWebp(buffer);
    default:
      // png / apng / jpg / bmp / tiff / avif → first frame via sharp
      return decodeStatic(buffer);
  }
}

export async function decodeAutoFromFile(filePath: string): Promise<NormalizedSticker> {
  const { readFileSync } = await import('fs');
  return decodeAuto(readFileSync(filePath));
}

export type { NormalizedSticker };
