import { describe, it, expect } from 'vitest';
import { classifyDouyinEmoji } from '../src/main/adapters/douyin.adapter';

function gif(w: number, h: number, size = 9000): Buffer {
  const b = Buffer.alloc(size, 0);
  b.write('GIF89a', 0, 'ascii');
  b.writeUInt16LE(w, 6);
  b.writeUInt16LE(h, 8);
  return b;
}
function png(w: number, h: number, colorType = 6, size = 1200): Buffer {
  const b = Buffer.alloc(size, 1);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  b[24] = 8;
  b[25] = colorType;
  return b;
}
function animatedWebp(w: number, h: number, size = 5000): Buffer {
  const b = Buffer.alloc(size, 0);
  b.write('RIFF', 0, 'ascii');
  b.writeUInt32LE(size - 8, 4);
  b.write('WEBP', 8, 'ascii');
  b.write('VP8X', 12, 'ascii');
  b.writeUInt32LE(10, 16);
  b[20] = 0x12; // animation + alpha
  b.writeUIntLE(w - 1, 24, 3);
  b.writeUIntLE(h - 1, 27, 3);
  return b;
}

describe('Douyin cached emoji classification', () => {
  it('accepts square animated GIF/WebP and small alpha PNG emojis', () => {
    expect(classifyDouyinEmoji(gif(100, 100), 9000)).toBe('gif');
    expect(classifyDouyinEmoji(png(144, 144), 1200)).toBe('png');
    expect(classifyDouyinEmoji(png(200, 200), 1200)).toBe('png');
    expect(classifyDouyinEmoji(animatedWebp(240, 240), 5000)).toBe('webp');
  });

  it('rejects UI icons, posters and non-square images', () => {
    expect(classifyDouyinEmoji(png(256, 246), 1200)).toBeNull();
    expect(classifyDouyinEmoji(png(384, 333), 1200)).toBeNull();
    expect(classifyDouyinEmoji(png(144, 144, 2), 1200)).toBeNull();
    expect(classifyDouyinEmoji(gif(100, 400), 9000)).toBeNull();
    const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(2000, 1)]);
    expect(classifyDouyinEmoji(jpg, 2003)).toBeNull();
  });
});
