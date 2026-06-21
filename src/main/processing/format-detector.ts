import type { ImageFormat } from '@shared/types/sticker';
import { MAGIC_BYTES } from '@shared/constants/formats';

export function detectFormat(buffer: Buffer): ImageFormat | null {
  for (const [format, signatures] of Object.entries(MAGIC_BYTES)) {
    for (const sig of signatures) {
      if (buffer.length < sig.length) continue;
      let match = true;
      for (let i = 0; i < sig.length; i++) {
        if (buffer[i] !== sig[i]) { match = false; break; }
      }
      if (match) return format as ImageFormat;
    }
  }
  return null;
}

export function detectFormatFromFile(filePath: string): ImageFormat | null {
  const { readFileSync } = require('fs');
  const fd = readFileSync(filePath);
  // check only first 32 bytes
  const header = Buffer.alloc(Math.min(32, fd.length));
  fd.copy(header, 0, 0, header.length);
  return detectFormat(header);
}

export function isAnimatedFormat(format: ImageFormat): boolean {
  return ['gif', 'apng', 'webp', 'webm', 'tgs', 'avif'].includes(format);
}
