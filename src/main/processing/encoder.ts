import sharp from 'sharp';
import type { Sharp } from 'sharp';
import type { NormalizedSticker, ImageFormat, FrameBuffer } from '@shared/types/sticker';
import { FORMAT_META } from '@shared/constants/formats';

export interface EncodeOptions {
  quality?: number;
  maxWidth?: number;
  maxHeight?: number;
  preserveAnimation?: boolean;
  loopCount?: number;
}

interface RawFrame {
  data: Buffer;
  width: number;
  height: number;
  delayMs: number;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function prepareFrames(sticker: NormalizedSticker, opts?: EncodeOptions): Promise<RawFrame[]> {
  const preserve = opts?.preserveAnimation !== false && sticker.isAnimated;
  const source = preserve ? sticker.frames : sticker.frames.slice(0, 1);
  const maxW = opts?.maxWidth || 0;
  const maxH = opts?.maxHeight || 0;
  const out: RawFrame[] = [];

  for (const frame of source) {
    if (!maxW && !maxH) {
      out.push({ data: frame.data, width: frame.width, height: frame.height, delayMs: frame.delayMs });
      continue;
    }
    const { data, info } = await sharp(frame.data, {
      raw: { width: frame.width, height: frame.height, channels: 4 },
    })
      .resize({ width: maxW || undefined, height: maxH || undefined, fit: 'inside', withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    out.push({ data, width: info.width, height: info.height, delayMs: frame.delayMs });
  }
  return out;
}

function rawToSharp(frame: RawFrame): Sharp {
  return sharp(frame.data, { raw: { width: frame.width, height: frame.height, channels: 4 } });
}

// ---------------------------------------------------------------------------
// PNG / JPEG / WebP (static)
// ---------------------------------------------------------------------------

async function encodePngFrame(frame: RawFrame, level = 9): Promise<Buffer> {
  return rawToSharp(frame).png({ compressionLevel: level }).toBuffer();
}

export async function encodeToPng(sticker: NormalizedSticker, opts?: EncodeOptions): Promise<Buffer> {
  const frames = await prepareFrames({ ...sticker, isAnimated: false }, opts);
  return encodePngFrame(frames[0]);
}

async function encodeToJpeg(sticker: NormalizedSticker, opts?: EncodeOptions): Promise<Buffer> {
  const frames = await prepareFrames({ ...sticker, isAnimated: false }, opts);
  return rawToSharp(frames[0])
    .flatten({ background: { r: 255, g: 255, b: 255 } })
    .jpeg({ quality: opts?.quality || 85, mozjpeg: true })
    .toBuffer();
}

async function encodeToWebp(sticker: NormalizedSticker, opts?: EncodeOptions): Promise<Buffer> {
  const frames = await prepareFrames(sticker, opts);
  const quality = opts?.quality || 80;

  if (frames.length <= 1) {
    return rawToSharp(frames[0]).webp({ quality, effort: 4 }).toBuffer();
  }

  // Animated WebP: encode every frame as PNG then join into a multi-page WebP
  const pngs = await Promise.all(frames.map(f => encodePngFrame(f, 3)));
  const delays = frames.map(f => Math.max(20, Math.round(f.delayMs || 100)));
  const loop = opts?.loopCount ?? sticker.loopCount ?? 0;
  return sharp(pngs, { join: { animated: true } })
    .webp({ quality, delay: delays, loop, effort: 4 })
    .toBuffer();
}

// ---------------------------------------------------------------------------
// GIF
// ---------------------------------------------------------------------------

async function encodeToGif(sticker: NormalizedSticker, opts?: EncodeOptions): Promise<Buffer> {
  const nodeRequire = (await import('module')).createRequire(__filename);
  const GIFEncoder = nodeRequire('gif-encoder-2');
  const frames = await prepareFrames(sticker, opts);
  if (frames.length === 0) throw new Error('没有可编码的帧');

  const width = frames[0].width;
  const height = frames[0].height;
  const encoder = new GIFEncoder(width, height, 'neuquant', true);

  const quality = opts?.quality ?? 80;
  encoder.setQuality(Math.max(1, Math.round(30 - (quality / 100) * 29)));
  encoder.setRepeat(opts?.loopCount ?? sticker.loopCount ?? 0);
  encoder.start();

  for (const frame of frames) {
    encoder.setDelay(Math.max(20, Math.round(frame.delayMs || 100)));
    encoder.addFrame(frame.data);
  }

  encoder.finish();
  return Buffer.from(encoder.out.getData());
}

// ---------------------------------------------------------------------------
// APNG (pure JS muxer on top of sharp PNG frames)
// ---------------------------------------------------------------------------

const CRC_TABLE = (() => {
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

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function parsePng(png: Buffer): { ihdr: Buffer; idat: Buffer } {
  if (png.length < 8 || png[0] !== 0x89 || png.toString('ascii', 1, 4) !== 'PNG') {
    throw new Error('无效的 PNG 帧');
  }
  let offset = 8;
  let ihdr: Buffer | null = null;
  const idats: Buffer[] = [];
  while (offset + 8 <= png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString('ascii', offset + 4, offset + 8);
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') ihdr = Buffer.from(data);
    else if (type === 'IDAT') idats.push(Buffer.from(data));
    else if (type === 'IEND') break;
    offset += 12 + length;
  }
  if (!ihdr) throw new Error('PNG 缺少 IHDR');
  return { ihdr, idat: Buffer.concat(idats) };
}

function buildApng(frames: RawFrame[], pngs: Buffer[], loopCount: number): Buffer {
  const total = frames.length;
  const { ihdr, idat } = parsePng(pngs[0]);
  const width = ihdr.readUInt32BE(0);
  const height = ihdr.readUInt32BE(4);
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const parts: Buffer[] = [signature, pngChunk('IHDR', ihdr)];

  // acTL: number of frames + number of plays (0 = infinite)
  const actl = Buffer.alloc(8);
  actl.writeUInt32BE(total, 0);
  actl.writeUInt32BE(loopCount > 0 ? loopCount : 0, 4);
  parts.push(pngChunk('acTL', actl));

  let seq = 0;
  const makeFctl = (frame: RawFrame) => {
    const b = Buffer.alloc(26);
    b.writeUInt32BE(seq++, 0);
    b.writeUInt32BE(width, 4);
    b.writeUInt32BE(height, 8);
    b.writeUInt32BE(0, 12);
    b.writeUInt32BE(0, 16);
    const delay = Math.max(1, Math.round(frame.delayMs || 100));
    b.writeUInt16BE(Math.min(65535, delay), 20); // delay_num (ms)
    b.writeUInt16BE(1000, 22);                    // delay_den
    b.writeUInt8(0, 24);                          // dispose_op: none
    b.writeUInt8(0, 25);                          // blend_op: source
    return pngChunk('fcTL', b);
  };

  if (total <= 1) {
    parts.push(pngChunk('IDAT', idat));
  } else {
    parts.push(makeFctl(frames[0]));
    parts.push(pngChunk('IDAT', idat));
    for (let i = 1; i < total; i++) {
      const { idat: frameIdat } = parsePng(pngs[i]);
      // APNG requires strictly increasing sequence numbers: fcTL first, then fdAT.
      parts.push(makeFctl(frames[i]));
      const seqBuf = Buffer.alloc(4);
      seqBuf.writeUInt32BE(seq++, 0);
      parts.push(pngChunk('fdAT', Buffer.concat([seqBuf, frameIdat])));
    }
  }

  parts.push(pngChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}

async function encodeToApng(sticker: NormalizedSticker, opts?: EncodeOptions): Promise<Buffer> {
  const frames = await prepareFrames(sticker, opts);
  if (frames.length <= 1) {
    return encodeToPng({ ...sticker, isAnimated: false }, opts);
  }
  const pngs: Buffer[] = [];
  for (const f of frames) {
    pngs.push(await encodePngFrame(f, 6));
  }
  const loop = opts?.loopCount ?? sticker.loopCount ?? 0;
  return buildApng(frames, pngs, loop);
}

// ---------------------------------------------------------------------------
// Entry
// ---------------------------------------------------------------------------

export function outputExtension(format: ImageFormat): string {
  return FORMAT_META[format]?.extension || '.png';
}

export async function encode(
  sticker: NormalizedSticker,
  targetFormat: ImageFormat,
  opts?: EncodeOptions,
): Promise<Buffer> {
  switch (targetFormat) {
    case 'png':
      return encodeToPng(sticker, opts);
    case 'apng':
      return encodeToApng(sticker, opts);
    case 'jpg':
    case 'jpeg':
      return encodeToJpeg(sticker, opts);
    case 'webp':
      return encodeToWebp(sticker, opts);
    case 'gif':
      return encodeToGif(sticker, opts);
    default:
      return encodeToPng(sticker, opts);
  }
}
