/**
 * Converts resources/icon.png into a Windows .ico (resources/icon.ico)
 * with classic BMP entries (16..128) and a PNG entry (256) so NSIS and rcedit accept it.
 * Run: node scripts/make-ico.cjs
 */
const sharp = require('sharp');
const path = require('path');
const fs = require('fs');

const SIZES = [16, 24, 32, 48, 64, 128, 256];

function toBmpEntry(rgba, size) {
  const header = Buffer.alloc(40);
  const andRow = Math.ceil(size / 32) * 4;
  const pixelBytes = size * size * 4;
  const maskBytes = andRow * size;
  header.writeUInt32LE(40, 0); // header size
  header.writeInt32LE(size, 4);
  header.writeInt32LE(size * 2, 8); // height includes mask
  header.writeUInt16LE(1, 12);
  header.writeUInt16LE(32, 14);
  header.writeUInt32LE(0, 16);
  header.writeUInt32LE(pixelBytes + maskBytes, 20);
  const pixels = Buffer.alloc(pixelBytes);
  let o = 0;
  // bottom-up BGRA
  for (let y = size - 1; y >= 0; y--) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      pixels[o++] = rgba[i + 2];
      pixels[o++] = rgba[i + 1];
      pixels[o++] = rgba[i];
      pixels[o++] = rgba[i + 3];
    }
  }
  const mask = Buffer.alloc(maskBytes); // all 0 => alpha used
  return Buffer.concat([header, pixels, mask]);
}

async function main() {
  const pngPath = path.resolve(__dirname, '..', 'resources', 'icon.png');
  const icoPath = path.resolve(__dirname, '..', 'resources', 'icon.ico');
  const entries = [];
  for (const size of SIZES) {
    if (size === 256) {
      const png = await sharp(pngPath).resize(size, size).png().toBuffer();
      entries.push({ size, data: png, isPng: true });
    } else {
      const { data } = await sharp(pngPath).resize(size, size).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      entries.push({ size, data: toBmpEntry(data, size), isPng: false });
    }
  }
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(entries.length, 4);
  let offset = 6 + entries.length * 16;
  const dir = [];
  for (const e of entries) {
    const b = Buffer.alloc(16);
    b.writeUInt8(e.size >= 256 ? 0 : e.size, 0);
    b.writeUInt8(e.size >= 256 ? 0 : e.size, 1);
    b.writeUInt8(0, 2);
    b.writeUInt8(0, 3);
    b.writeUInt16LE(1, 4);
    b.writeUInt16LE(32, 6);
    b.writeUInt32LE(e.data.length, 8);
    b.writeUInt32LE(offset, 12);
    offset += e.data.length;
    dir.push(b);
  }
  fs.writeFileSync(icoPath, Buffer.concat([header, ...dir, ...entries.map(e => e.data)]));
  console.log('ico written to', icoPath, 'bytes', offset);
}

main().catch(err => { console.error(err); process.exit(1); });
