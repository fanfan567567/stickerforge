import sharp from 'sharp';
import { readFileSync } from 'fs';
import type { FrameBuffer, ImageFormat, NormalizedSticker } from '@shared/types/sticker';
import { hashBuffer } from '../utils/hash';
import { detectFormat } from './format-detector';

export async function decodeStatic(buffer: Buffer): Promise<NormalizedSticker> {
  const metadata = await sharp(buffer).metadata();
  const { data, info } = await sharp(buffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const format = detectFormat(buffer) || 'png';

  const frame: FrameBuffer = {
    data,
    width: info.width,
    height: info.height,
    delayMs: 0,
  };

  return {
    frames: [frame],
    durationMs: 0,
    isAnimated: false,
    loopCount: 0,
    metadata: {
      originalFormat: format,
      originalPlatform: null,
      fileHash: hashBuffer(buffer),
    },
  };
}

export async function decodeStaticFromFile(filePath: string): Promise<NormalizedSticker> {
  const buffer = readFileSync(filePath);
  return decodeStatic(buffer);
}

export async function decodeGif(buffer: Buffer): Promise<NormalizedSticker> {
  const omggif = await import('omggif');
  const reader = new omggif.GifReader(new Uint8Array(buffer));
  const frameCount = reader.numFrames();
  const frames: FrameBuffer[] = [];

  // Read first frame to get canvas dimensions
  const firstFrameInfo = reader.frameInfo(0);

  for (let i = 0; i < frameCount; i++) {
    const frameInfo = reader.frameInfo(i);
    const pixels = new Uint8Array(firstFrameInfo.width * firstFrameInfo.height * 4);

    reader.decodeAndBlitFrameRGBA(i, pixels);

    frames.push({
      data: Buffer.from(pixels),
      width: firstFrameInfo.width,
      height: firstFrameInfo.height,
      delayMs: frameInfo.delay ? frameInfo.delay * 10 : 100,
    });
  }

  return {
    frames,
    durationMs: frames.reduce((sum, f) => sum + f.delayMs, 0),
    isAnimated: frameCount > 1,
    loopCount: reader.loopCount() || 0,
    metadata: {
      originalFormat: 'gif',
      originalPlatform: null,
      fileHash: hashBuffer(buffer),
    },
  };
}

export async function decodeGifFromFile(filePath: string): Promise<NormalizedSticker> {
  const buffer = readFileSync(filePath);
  return decodeGif(buffer);
}

export async function decodeAnimatedWebp(buffer: Buffer): Promise<NormalizedSticker> {
  const metadata = await sharp(buffer).metadata();
  const isAnimated = (metadata.pages || 1) > 1;

  if (!isAnimated) {
    return decodeStatic(buffer);
  }

  const pageCount = metadata.pages || 1;
  const frames: FrameBuffer[] = [];
  const delays = metadata.delay || [];

  for (let i = 0; i < pageCount; i++) {
    const { data, info } = await sharp(buffer, { page: i })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    frames.push({
      data,
      width: info.width,
      height: info.height,
      delayMs: delays[i] || 100,
    });
  }

  return {
    frames,
    durationMs: frames.reduce((sum, f) => sum + f.delayMs, 0),
    isAnimated: true,
    loopCount: metadata.loop || 0,
    metadata: {
      originalFormat: 'webp',
      originalPlatform: null,
      fileHash: hashBuffer(buffer),
    },
  };
}

export async function decodeAuto(buffer: Buffer): Promise<NormalizedSticker> {
  const format = detectFormat(buffer);

  switch (format) {
    case 'gif':
      return decodeGif(buffer);
    case 'webp':
      return decodeAnimatedWebp(buffer);
    case 'png':
    case 'apng':
      return decodeStatic(buffer);
    default:
      return decodeStatic(buffer);
  }
}

export async function decodeAutoFromFile(filePath: string): Promise<NormalizedSticker> {
  const buffer = readFileSync(filePath);
  return decodeAuto(buffer);
}
