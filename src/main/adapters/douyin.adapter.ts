import { createHash } from 'crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, unlinkSync, writeFileSync, openSync, readSync, closeSync } from 'fs';
import { homedir, tmpdir } from 'os';
import { basename, extname, join, resolve } from 'path';
import { BasePlatformAdapter } from './base.adapter';
import type { IPlatformAdapter, PlatformImportResult } from '@shared/types/platform';
import type { ImageFormat, PlatformType } from '@shared/types/sticker';
import { detectFormatFromFile } from '../processing/format-detector';

const MIN_SIZE = 800;
const MAX_SIZE = 3_000_000;

/** Root folders of the Douyin Windows client caches (Electron/Chromium + TTNet). */
export function douyinCacheRoots(): string[] {
  const appData = process.env.APPDATA || join(homedir(), 'AppData', 'Roaming');
  return [
    join(appData, 'douyin', 'Cache', 'Cache_Data'),
    join(appData, 'douyin', 'TTNetCache', 'disk_cache'),
  ];
}

/** Where cached Douyin emojis are extracted as normal viewable image files. */
export function douyinExtractDir(): string {
  return join(tmpdir(), 'StickerForge-douyin-emojis');
}

function normKey(p: string): string {
  return resolve(p).replace(/[\\/]+$/, '').toLowerCase();
}

/**
 * Decides whether a raw cache file is a Douyin chat emoji / sticker image.
 * Douyin stores cached emoji images as raw files named `f_xxxxxx` without an extension:
 *  - animated GIF: square 48–512px, usually >= 8KB
 *  - static PNG: small square with alpha, 96–240px (excludes 256px UI icons / posters)
 *  - animated WebP (VP8X with animation flag) or small square alpha WebP
 * Other cached posters/avatars (JPG 323x430) and UI PNGs are rejected.
 */
export function classifyDouyinEmoji(head: Buffer, fileSize: number): ImageFormat | null {
  if (fileSize < MIN_SIZE || fileSize > MAX_SIZE || head.length < 26) return null;

  // GIF
  if (head.length >= 10 && head[0] === 0x47 && head[1] === 0x49 && head[2] === 0x46) {
    const w = head.readUInt16LE(6);
    const h = head.readUInt16LE(8);
    if (w >= 48 && w <= 512 && h >= 48 && h <= 512) {
      const ratio = w / h;
      if (ratio >= 0.65 && ratio <= 1.54 && fileSize >= 8000) return 'gif';
    }
    return null;
  }

  // PNG
  if (head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47) {
    const w = head.readUInt32BE(16);
    const h = head.readUInt32BE(20);
    const colorType = head[25];
    const hasAlpha = colorType === 4 || colorType === 6;
    if (!hasAlpha) return null;
    if (w < 96 || w > 240 || h < 96 || h > 240) return null;
    const ratio = w / h;
    if (ratio < 0.85 || ratio > 1.18) return null;
    return 'png';
  }

  // WebP
  if (head.length >= 30 && head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = head.toString('ascii', 12, 16);
    if (chunk === 'VP8X') {
      const flags = head[20];
      const animated = (flags & 0x02) !== 0;
      const hasAlpha = (flags & 0x10) !== 0;
      const w = 1 + head.readUIntLE(24, 3);
      const h = 1 + head.readUIntLE(27, 3);
      if (w < 48 || w > 512 || h < 48 || h > 512) return null;
      const ratio = w / h;
      if (animated && ratio >= 0.65 && ratio <= 1.54) return 'webp';
      if (!animated && hasAlpha && w >= 96 && w <= 240 && h >= 96 && h <= 240 && ratio >= 0.85 && ratio <= 1.18) return 'webp';
    }
  }
  return null;
}

function readHead(filePath: string): Buffer | null {
  try {
    const fd = openSync(filePath, 'r');
    const buf = Buffer.alloc(32);
    readSync(fd, buf, 0, 32, 0);
    closeSync(fd);
    return buf;
  } catch {
    return null;
  }
}

/**
 * Extracts Douyin cached emoji images into a real folder with proper extensions.
 * Returns the extracted file paths. Stale files from previous extractions are removed.
 */
export function extractDouyinCachedEmojis(): string[] {
  const roots = douyinCacheRoots().filter((r) => existsSync(r));
  const outDir = douyinExtractDir();
  if (roots.length === 0) return [];
  try {
    mkdirSync(outDir, { recursive: true });
  } catch {
    return [];
  }

  const seen = new Set<string>();
  const outFiles: string[] = [];
  for (const root of roots) {
    let names: string[] = [];
    try { names = readdirSync(root); } catch { continue; }
    for (const name of names) {
      const p = join(root, name);
      let st;
      try { st = statSync(p); } catch { continue; }
      if (!st.isFile()) continue;
      const head = readHead(p);
      if (!head) continue;
      const format = classifyDouyinEmoji(head, st.size);
      if (!format) continue;
      let buf: Buffer;
      try { buf = readFileSync(p); } catch { continue; }
      const md5 = createHash('md5').update(buf).digest('hex');
      if (seen.has(md5)) continue;
      seen.add(md5);
      const dest = join(outDir, `douyin_${md5.slice(0, 12)}.${format}`);
      try {
        const exists = existsSync(dest) && statSync(dest).size === buf.length;
        if (!exists) writeFileSync(dest, buf);
        outFiles.push(dest);
      } catch { /* ignore one broken file */ }
      if (outFiles.length >= 500) break;
    }
  }

  // Remove previously extracted files that no longer exist in the cache.
  const keep = new Set(outFiles.map((p) => basename(p).toLowerCase()));
  try {
    for (const name of readdirSync(outDir)) {
      if (!/^douyin_[a-f0-9]+\.(gif|png|webp)$/i.test(name)) continue;
      if (!keep.has(name.toLowerCase())) {
        try { unlinkSync(join(outDir, name)); } catch { /* ignore */ }
      }
    }
  } catch { /* ignore */ }

  return outFiles;
}

/**
 * Douyin Windows client does not expose a user-visible "favorite stickers" folder like QQ/WeChat.
 * Its chat emojis/stickers are cached without extensions under %APPDATA%\douyin\Cache*.
 * This adapter detects the client cache, extracts emoji-like cached images into a real folder,
 * and imports them tagged as `douyin`.
 */
export class DouyinAdapter extends BasePlatformAdapter implements IPlatformAdapter {
  readonly platform: PlatformType = 'douyin';
  readonly displayName = '抖音';
  readonly supportedImportFormats: ImageFormat[] = ['gif', 'png', 'webp'];

  async scan(sourcePath: string): Promise<PlatformImportResult> {
    let target = sourcePath;
    if (!target || normKey(target) === normKey(douyinExtractDir()) || !existsSync(target)) {
      const fresh = extractDouyinCachedEmojis();
      if (fresh.length > 0) target = douyinExtractDir();
    }
    return this.scanPaths(this.normalizeSources(target), this.supportedImportFormats);
  }

  canHandle(sourcePath: string): boolean {
    if (!existsSync(sourcePath)) return false;
    const lower = sourcePath.replace(/\\/g, '/').toLowerCase();
    if (lower.includes('douyin') || lower.includes('抖音') || lower.includes('stickerforge-douyin-emojis')) return true;
    try {
      if (statSync(sourcePath).isDirectory()) return false;
    } catch {
      return false;
    }
    const format = detectFormatFromFile(sourcePath);
    return !!format && this.supportedImportFormats.includes(format);
  }

  /**
   * Detection entry: if the Douyin cache has emoji-like images, extract them and return the
   * extracted folder (so the UI shows a real, viewable folder with the correct count).
   */
  static findDefaultPaths(): string[] {
    const roots = douyinCacheRoots().filter((r) => existsSync(r));
    if (roots.length === 0) return [];
    const files = extractDouyinCachedEmojis();
    return files.length > 0 ? [douyinExtractDir()] : [];
  }

  static countStickers(dir: string): number {
    let count = 0;
    try {
      for (const e of readdirSync(dir, { withFileTypes: true })) {
        if (!e.isFile()) continue;
        const ext = extname(e.name).toLowerCase();
        if (ext === '.gif' || ext === '.png' || ext === '.webp') {
          try { if (statSync(join(dir, e.name)).size > 16) count++; } catch { /* ignore */ }
        }
      }
    } catch { /* ignore */ }
    return count;
  }
}
