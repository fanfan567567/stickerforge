import { openSync, readSync, closeSync, statSync } from 'fs';
import type { ImageFormat } from '@shared/types/sticker';

/** Formats that the app can decode, preview and convert. */
export const SUPPORTED_IMAGE_FORMATS: ImageFormat[] = [
  'gif', 'png', 'apng', 'webp', 'jpg', 'jpeg', 'bmp', 'tiff', 'avif',
];

/** Formats that are recognised but not supported (skipped on import). */
export const UNSUPPORTED_FORMATS: ImageFormat[] = ['webm', 'tgs'];

function hasPngChunk(buffer: Buffer, type: string): boolean {
  // Walk PNG chunks looking for acTL (APNG animation control)
  let offset = 8;
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const chunkType = buffer.toString('ascii', offset + 4, offset + 8);
    if (chunkType === type) return true;
    if (chunkType === 'IDAT' || chunkType === 'IEND') return false;
    offset += 12 + length;
    if (length > buffer.length) break;
  }
  return false;
}

export function detectFormat(buffer: Buffer): ImageFormat | null {
  if (!buffer || buffer.length < 4) return null;

  // GIF
  if (buffer.length >= 6 && buffer.toString('ascii', 0, 4) === 'GIF8') return 'gif';
  // PNG / APNG
  if (buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return hasPngChunk(buffer, 'acTL') ? 'apng' : 'png';
  }
  // WebP
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return 'webp';
  }
  // JPEG
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpg';
  // BMP
  if (buffer[0] === 0x42 && buffer[1] === 0x4d) return 'bmp';
  // TIFF
  if (
    (buffer[0] === 0x49 && buffer[1] === 0x49 && buffer[2] === 0x2a && buffer[3] === 0x00) ||
    (buffer[0] === 0x4d && buffer[1] === 0x4d && buffer[2] === 0x00 && buffer[3] === 0x2a)
  ) {
    return 'tiff';
  }
  // ISO BMFF (AVIF)
  if (buffer.length >= 12 && buffer.toString('ascii', 4, 8) === 'ftyp') {
    const brand = buffer.toString('ascii', 8, 12);
    if (brand === 'avif' || brand === 'avis') return 'avif';
  }
  // EBML / WebM
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) return 'webm';
  // gzip (Lottie .tgs)
  if (buffer[0] === 0x1f && buffer[1] === 0x8b) return 'tgs';

  return null;
}

/** Reads only the head of the file (fast even for huge directories). */
export function detectFormatFromFile(filePath: string): ImageFormat | null {
  let fd: number | null = null;
  try {
    const size = statSync(filePath).size;
    if (size < 4) return null;
    const readLen = Math.min(size, 16 * 1024);
    const header = Buffer.alloc(readLen);
    fd = openSync(filePath, 'r');
    readSync(fd, header, 0, readLen, 0);
    return detectFormat(header);
  } catch {
    return null;
  } finally {
    if (fd !== null) {
      try { closeSync(fd); } catch { /* ignore */ }
    }
  }
}

export function isAnimatedFormat(format: ImageFormat): boolean {
  return ['gif', 'apng', 'webp', 'avif'].includes(format);
}

export function isSupportedImageFormat(format: ImageFormat | null): format is ImageFormat {
  return !!format && SUPPORTED_IMAGE_FORMATS.includes(format);
}
