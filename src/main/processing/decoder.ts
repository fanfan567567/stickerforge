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

// ---------------------------------------------------------------------------
// APNG decoder (pure JS demuxer + sharp per-frame PNG decoding + compositing)
// sharp/libvips treats APNG as a single PNG, so animated PNGs need their own
// frame parser to keep every frame during conversion.
// ---------------------------------------------------------------------------

const APNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const APNG_CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function apngCrc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = APNG_CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function apngPngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(apngCrc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

interface ApngRawFrame {
  width: number;
  height: number;
  x: number;
  y: number;
  delayNum: number;
  delayDen: number;
  dispose: number;
  blend: number;
  idat: Buffer[];
}

interface ApngParsed {
  ihdr: Buffer;
  palette: Buffer | null;
  trns: Buffer | null;
  numFrames: number;
  numPlays: number;
  frames: ApngRawFrame[];
}

function parseApng(buffer: Buffer): ApngParsed | null {
  if (buffer.length < 8 || !buffer.subarray(0, 8).equals(APNG_SIGNATURE)) return null;

  let offset = 8;
  let ihdr: Buffer | null = null;
  let palette: Buffer | null = null;
  let trns: Buffer | null = null;
  let numFrames = 0;
  let numPlays = 0;
  const frames: ApngRawFrame[] = [];
  const idatBeforeFctl: Buffer[] = [];
  let current: ApngRawFrame | null = null;

  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    if (offset + 12 + length > buffer.length) break;
    const type = buffer.toString('ascii', offset + 4, offset + 8);
    const data = buffer.subarray(offset + 8, offset + 8 + length);
    offset += 12 + length;

    if (type === 'IHDR') {
      ihdr = Buffer.from(data);
    } else if (type === 'acTL') {
      if (data.length >= 8) {
        numFrames = data.readUInt32BE(0);
        numPlays = data.readUInt32BE(4);
      }
    } else if (type === 'PLTE') {
      palette = Buffer.from(data);
    } else if (type === 'tRNS') {
      trns = Buffer.from(data);
    } else if (type === 'fcTL') {
      if (data.length < 26) continue;
      current = {
        width: data.readUInt32BE(4),
        height: data.readUInt32BE(8),
        x: data.readUInt32BE(12),
        y: data.readUInt32BE(16),
        delayNum: data.readUInt16BE(20),
        delayDen: data.readUInt16BE(22),
        dispose: data.readUInt8(24),
        blend: data.readUInt8(25),
        idat: [],
      };
      frames.push(current);
    } else if (type === 'IDAT') {
      if (current) current.idat.push(Buffer.from(data));
      else idatBeforeFctl.push(Buffer.from(data));
    } else if (type === 'fdAT') {
      if (current && data.length > 4) current.idat.push(Buffer.from(data.subarray(4)));
    } else if (type === 'IEND') {
      break;
    }
  }

  if (!ihdr || !numFrames || frames.length === 0) return null;
  // Default image is standalone when fcTL appears after IDAT; if the first
  // animation frame has no fdAT payload, fall back to the default image.
  if (frames[0].idat.length === 0 && idatBeforeFctl.length > 0) {
    frames[0] = { ...frames[0], idat: idatBeforeFctl };
  }

  return { ihdr, palette, trns, numFrames, numPlays, frames };
}

function compositeFrame(
  canvas: Buffer,
  canvasWidth: number,
  canvasHeight: number,
  frame: Buffer,
  frameWidth: number,
  frameHeight: number,
  xOffset: number,
  yOffset: number,
  blend: number,
): void {
  for (let sy = 0; sy < frameHeight; sy++) {
    const dy = yOffset + sy;
    if (dy < 0 || dy >= canvasHeight) continue;
    for (let sx = 0; sx < frameWidth; sx++) {
      const dx = xOffset + sx;
      if (dx < 0 || dx >= canvasWidth) continue;
      const si = (sy * frameWidth + sx) * 4;
      const di = (dy * canvasWidth + dx) * 4;
      const sa = frame[si + 3];

      if (blend === 0 || sa === 255) {
        // SOURCE: replace the destination pixel (including alpha)
        canvas[di] = frame[si];
        canvas[di + 1] = frame[si + 1];
        canvas[di + 2] = frame[si + 2];
        canvas[di + 3] = sa;
      } else if (sa > 0) {
        // OVER: standard straight-alpha compositing
        const srcA = sa / 255;
        const dstA = canvas[di + 3] / 255;
        const outA = srcA + dstA * (1 - srcA);
        if (outA > 0) {
          canvas[di] = Math.round((frame[si] * srcA + canvas[di] * dstA * (1 - srcA)) / outA);
          canvas[di + 1] = Math.round((frame[si + 1] * srcA + canvas[di + 1] * dstA * (1 - srcA)) / outA);
          canvas[di + 2] = Math.round((frame[si + 2] * srcA + canvas[di + 2] * dstA * (1 - srcA)) / outA);
          canvas[di + 3] = Math.round(outA * 255);
        }
      }
    }
  }
}

function clearRect(
  canvas: Buffer,
  canvasWidth: number,
  canvasHeight: number,
  xOffset: number,
  yOffset: number,
  rectWidth: number,
  rectHeight: number,
): void {
  const x0 = Math.max(0, xOffset);
  const y0 = Math.max(0, yOffset);
  const x1 = Math.min(canvasWidth, xOffset + rectWidth);
  const y1 = Math.min(canvasHeight, yOffset + rectHeight);
  for (let y = y0; y < y1; y++) {
    const start = (y * canvasWidth + x0) * 4;
    const end = (y * canvasWidth + x1) * 4;
    if (end > start) canvas.fill(0, start, end);
  }
}

export async function decodeApng(buffer: Buffer): Promise<NormalizedSticker> {
  const parsed = parseApng(buffer);
  if (!parsed) {
    return decodeStatic(buffer);
  }
  const canvasWidth = parsed.ihdr.readUInt32BE(0);
  const canvasHeight = parsed.ihdr.readUInt32BE(4);
  const total = Math.min(parsed.frames.length, MAX_FRAMES);
  let canvas = Buffer.alloc(canvasWidth * canvasHeight * 4);
  const frames: FrameBuffer[] = [];

  for (let i = 0; i < total; i++) {
    const f = parsed.frames[i];
    if (!f.idat.length) continue;

    const pngParts: Buffer[] = [APNG_SIGNATURE, apngPngChunk('IHDR', parsed.ihdr)];
    if (parsed.palette) pngParts.push(apngPngChunk('PLTE', parsed.palette));
    if (parsed.trns) pngParts.push(apngPngChunk('tRNS', parsed.trns));
    pngParts.push(apngPngChunk('IDAT', Buffer.concat(f.idat)));
    pngParts.push(apngPngChunk('IEND', Buffer.alloc(0)));
    const framePng = Buffer.concat(pngParts);

    const { data, info } = await sharp(framePng)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const prevCanvas = f.dispose === 2 ? Buffer.from(canvas) : null;
    const blend = f.blend === 1 ? 1 : 0;
    compositeFrame(canvas, canvasWidth, canvasHeight, data, info.width, info.height, f.x, f.y, blend);

    const delayDen = f.delayDen || 100;
    const delayMs = f.delayNum > 0 ? Math.max(1, (f.delayNum * 1000) / delayDen) : DEFAULT_DELAY_MS;
    frames.push({
      data: Buffer.from(canvas),
      width: canvasWidth,
      height: canvasHeight,
      delayMs,
    });

    if (f.dispose === 1) {
      clearRect(canvas, canvasWidth, canvasHeight, f.x, f.y, f.width, f.height);
    } else if (f.dispose === 2 && prevCanvas) {
      canvas = prevCanvas;
    }
  }

  if (frames.length === 0) {
    return decodeStatic(buffer);
  }
  return finalize(frames, parsed.numPlays || 0, 'apng', buffer);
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
    case 'apng':
      return decodeApng(buffer);
    default:
      // png / jpg / bmp / tiff / avif → first frame via sharp
      return decodeStatic(buffer);
  }
}

export async function decodeAutoFromFile(filePath: string): Promise<NormalizedSticker> {
  const { readFileSync } = await import('fs');
  return decodeAuto(readFileSync(filePath));
}

export type { NormalizedSticker };
