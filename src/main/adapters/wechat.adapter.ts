import {
  existsSync,
  readdirSync,
  statSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
} from 'fs';
import { join, basename, dirname, resolve } from 'path';
import { homedir } from 'os';
import { app } from 'electron';
import { createHash, createDecipheriv } from 'crypto';
import { spawn } from 'child_process';
import { BasePlatformAdapter } from './base.adapter';
import type { PlatformImportResult, ScannedFile } from '@shared/types/platform';
import type { ImageFormat, PlatformType } from '@shared/types/sticker';

/** Magic prefixes of decrypted WeChat emoticon files. */
const MAGICS: Array<{ bytes: Buffer; format: ImageFormat | 'wxgf' }> = [
  { bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47]), format: 'png' },
  { bytes: Buffer.from('GIF8'), format: 'gif' },
  { bytes: Buffer.from([0xff, 0xd8, 0xff]), format: 'jpg' },
  { bytes: Buffer.from('RIFF'), format: 'webp' },
  { bytes: Buffer.from('wxgf'), format: 'wxgf' },
];

function detectDecrypted(buf: Buffer): ImageFormat | 'wxgf' | null {
  for (const m of MAGICS) {
    if (buf.length >= m.bytes.length && buf.subarray(0, m.bytes.length).equals(m.bytes)) return m.format;
  }
  return null;
}

function md5(data: string | Buffer): string {
  return createHash('md5').update(data).digest('hex');
}

function isHex32(name: string): boolean {
  return /^[0-9a-f]{32}$/i.test(name);
}

function runFfmpeg(args: string[], timeoutMs = 30000): Promise<boolean> {
  return new Promise((resolvePromise) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolvePromise(ok);
    };
    try {
      const child = spawn(process.env.STICKERFORGE_FFMPEG || 'ffmpeg', args, { windowsHide: true });
      const timer = setTimeout(() => {
        try { child.kill('SIGKILL'); } catch { /* ignore */ }
        finish(false);
      }, timeoutMs);
      child.on('error', () => { clearTimeout(timer); finish(false); });
      child.on('close', (code) => { clearTimeout(timer); finish(code === 0); });
    } catch {
      finish(false);
    }
  });
}

export class WeChatAdapter extends BasePlatformAdapter {
  readonly platform: PlatformType = 'wechat';
  readonly displayName = '微信';
  readonly supportedImportFormats: ImageFormat[] = ['gif', 'png', 'jpg', 'jpeg'];

  /** Best-effort discovery of local WeChat custom sticker folders (3.x and 4.x). */
  static findDefaultPaths(): string[] {
    const home = homedir();
    const candidates: string[] = [];
    const roots = [
      join(home, 'Documents', 'WeChat Files'),
      join(home, 'Documents', 'xwechat_files'),
    ];
    for (const root of roots) {
      if (!existsSync(root)) continue;
      try {
        for (const entry of readdirSync(root, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          if (entry.name.toLowerCase() === 'all_users' || entry.name.toLowerCase() === 'backup') continue;
          const dir = join(root, entry.name);
          // WeChat 4.x stores the actual encrypted sticker files under business/emoticon/Persist.
          const v4Persist = join(dir, 'business', 'emoticon', 'Persist');
          if (existsSync(v4Persist)) candidates.push(v4Persist);
          for (const sub of ['CustomEmoticons', join('FileStorage', 'CustomEmotion')]) {
            const p = join(dir, sub);
            if (existsSync(p)) candidates.push(p);
          }
        }
      } catch { /* ignore */ }
    }
    return [...new Set(candidates)];
  }

  /** Rough count of stickers that can be imported from a discovered directory. */
  static countStickers(sourcePath: string): number {
    try {
      const resolved = this.resolveAccount(sourcePath);
      if (!resolved) return 0;
      if (!resolved.isV4) {
        return this.countImageFiles(resolved.emoDir);
      }
      let count = 0;
      for (const sub of ['Persist', 'PersistStore']) {
        count += this.countEmoticonFiles(join(resolved.emoDir, sub));
      }
      return count;
    } catch {
      return 0;
    }
  }

  private static countImageFiles(dir: string): number {
    let count = 0;
    const walk = (d: string, depth: number) => {
      if (depth > 4) return;
      for (const e of readdirSync(d, { withFileTypes: true })) {
        if (e.isDirectory()) walk(join(d, e.name), depth + 1);
        else if (/\.(gif|png|jpe?g|webp)$/i.test(e.name)) count++;
      }
    };
    if (existsSync(dir)) walk(dir, 0);
    return count;
  }

  private static countEmoticonFiles(dir: string): number {
    if (!existsSync(dir)) return 0;
    let count = 0;
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (e.isDirectory()) count += this.countEmoticonFiles(join(dir, e.name));
      else if (isHex32(e.name) && statSync(join(dir, e.name)).size > 32) count++;
    }
    return count;
  }

  /** Resolves a source path into the account directory and emoticon root. */
  private static resolveAccount(sourcePath: string): { accountDir: string; emoDir: string; isV4: boolean } | null {
    let p = resolve(sourcePath);
    for (let i = 0; i < 6; i++) {
      const v4 = join(p, 'business', 'emoticon');
      if (existsSync(v4)) return { accountDir: p, emoDir: v4, isV4: true };
      const old1 = join(p, 'CustomEmoticons');
      if (existsSync(old1)) return { accountDir: p, emoDir: old1, isV4: false };
      const old2 = join(p, 'FileStorage', 'CustomEmotion');
      if (existsSync(old2)) return { accountDir: p, emoDir: old2, isV4: false };
      const parent = dirname(p);
      if (parent === p) break;
      p = parent;
    }
    return null;
  }

  /** Collects source directories from a root folder or an account folder. */
  private static expandToAccounts(sourcePath: string): Array<{ accountDir: string; emoDir: string; isV4: boolean }> {
    const direct = this.resolveAccount(sourcePath);
    if (direct) return [direct];
    const found: Array<{ accountDir: string; emoDir: string; isV4: boolean }> = [];
    try {
      for (const entry of readdirSync(sourcePath, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const r = this.resolveAccount(join(sourcePath, entry.name));
        if (r) found.push(r);
      }
    } catch { /* ignore */ }
    return found;
  }

  canHandle(sourcePath: string): boolean {
    const lower = basename(sourcePath).toLowerCase();
    const full = sourcePath.replace(/\\/g, '/').toLowerCase();
    return lower.includes('wechat') || lower.includes('xwechat') || lower.includes('customemoticons')
      || lower === 'emoticon' || lower === 'persist' || full.includes('/business/emoticon');
  }

  async scan(
    sourcePath: string,
    onProgress?: (done: number, total: number, label?: string) => void,
  ): Promise<PlatformImportResult> {
    const accounts = WeChatAdapter.expandToAccounts(sourcePath);
    const files: ScannedFile[] = [];
    let skipped = 0;
    let sawV4 = false;
    for (const account of accounts) {
      if (account.isV4) {
        sawV4 = true;
        const r = await this.scanV4(account.accountDir, account.emoDir, files.length, onProgress);
        files.push(...r.files);
        skipped += r.skipped;
      } else {
        const r = this.scanPaths([account.emoDir], this.supportedImportFormats);
        files.push(...r.files);
        skipped += r.skipped;
      }
    }
    if (accounts.length === 0) {
      const r = this.scanPaths([sourcePath], this.supportedImportFormats);
      files.push(...r.files);
      skipped += r.skipped;
    }
    return { files, skipped, platformMetadata: { sourceCount: accounts.length, format: sawV4 ? 'wechat4' : 'wechat3' } };
  }

  /** Reads kvcomm "code" candidates on disk (used to derive the emoticon AES key). */
  private static collectKvcommCodes(): string[] {
    const codes = new Set<string>();
    const scanKvDir = (dir: string) => {
      try {
        for (const f of readdirSync(dir)) {
          const m = f.match(/^key_(\d+)_/);
          if (m) codes.add(m[1]);
        }
      } catch { /* ignore */ }
    };
    const roots: string[] = [];
    try {
      roots.push(join(app.getPath('appData'), 'Tencent', 'xwechat'));
    } catch { /* ignore */ }
    roots.push(join(homedir(), 'AppData', 'Roaming', 'Tencent', 'xwechat'));
    const visited = new Set<string>();
    const walk = (dir: string, depth: number) => {
      if (depth < 0 || visited.has(dir)) return;
      visited.add(dir);
      let entries;
      try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
      if (basename(dir) === 'kvcomm') {
        scanKvDir(dir);
        return;
      }
      for (const e of entries) {
        if (!e.isDirectory()) continue;
        if (e.name === 'kvcomm') scanKvDir(join(dir, e.name));
        else if (depth > 0) walk(join(dir, e.name), depth - 1);
      }
    };
    for (const r of roots) if (existsSync(r)) walk(r, 4);
    return [...codes];
  }

  /** Derives the emoticon key from kvcomm codes and verifies it against a file header. */
  private static findKey(accountDir: string, sampleFiles: string[]): Buffer | null {
    const codes = WeChatAdapter.collectKvcommCodes();
    if (codes.length === 0) return null;
    const dirName = basename(accountDir);
    const clean = dirName.replace(/_[0-9a-fA-F]{4}$/, '');
    const wxids = [...new Set([clean, dirName])];
    const heads: Buffer[] = [];
    for (const f of sampleFiles.slice(0, 3)) {
      try {
        const buf = readFileSync(f);
        if (buf.length >= 16) heads.push(buf.subarray(0, 16));
      } catch { /* ignore */ }
    }
    for (const code of codes) {
      for (const wxid of wxids) {
        const key = createHash('md5').update(`${code}${wxid}EMOTICON`).digest().subarray(0, 16);
        for (const head of heads) {
          try {
            const d = createDecipheriv('aes-128-cbc', key, key);
            d.setAutoPadding(false);
            const out = Buffer.concat([d.update(head), d.final()]);
            if (detectDecrypted(out)) return key;
          } catch { /* try next */ }
        }
      }
    }
    return null;
  }

  /**
   * Resolves the real WeChat 4.x storage directories and AES key for exporting into
   * `<account>\business\emoticon\Persist` (originals) and `Thumb` (previews).
   */
  static resolveV4Target(sourcePath: string): {
    accountDir: string;
    emoDir: string;
    persistDir: string;
    thumbDir: string;
    key: Buffer;
  } | null {
    try {
      const resolved = WeChatAdapter.resolveAccount(sourcePath);
      if (!resolved || !resolved.isV4) return null;
      const persistDir = join(resolved.emoDir, 'Persist');
      const thumbDir = join(resolved.emoDir, 'Thumb');
      if (!existsSync(persistDir)) return null;
      const samples: string[] = [];
      const collect = (dir: string, depth: number) => {
        if (depth > 4 || samples.length >= 3) return;
        let entries;
        try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return; }
        for (const e of entries) {
          if (samples.length >= 3) break;
          const p = join(dir, e.name);
          if (e.isDirectory()) collect(p, depth + 1);
          else if (isHex32(e.name)) {
            try { if (statSync(p).size >= 32) samples.push(p); } catch { /* ignore */ }
          }
        }
      };
      collect(persistDir, 0);
      if (samples.length === 0) return null;
      const key = WeChatAdapter.findKey(resolved.accountDir, samples);
      if (!key) return null;
      return { accountDir: resolved.accountDir, emoDir: resolved.emoDir, persistDir, thumbDir, key };
    } catch {
      return null;
    }
  }

  private decryptFile(filePath: string, key: Buffer): Buffer | null {
    try {
      const data = readFileSync(filePath);
      const d = createDecipheriv('aes-128-cbc', key, key);
      const out = Buffer.concat([d.update(data), d.final()]);
      return out;
    } catch {
      return null;
    }
  }

  /** Converts a decrypted wxgf (WeChat HEVC animation) stream into an animated GIF. */
  private async wxgfToGif(wxgfPath: string, outGif: string): Promise<boolean> {
    try {
      const data = readFileSync(wxgfPath);
      const vps = data.indexOf(Buffer.from([0x00, 0x00, 0x00, 0x01, 0x40, 0x01]));
      const sps = data.indexOf(Buffer.from([0x00, 0x00, 0x00, 0x01, 0x42, 0x01]));
      const cuts = [vps, sps].filter((n) => n >= 0);
      const start = cuts.length > 0 ? Math.min(...cuts) : 0;
      const h265Path = `${wxgfPath}.h265`;
      writeFileSync(h265Path, data.subarray(start));
      const ok = await runFfmpeg([
        '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'hevc', '-i', h265Path,
        '-vf', 'split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse',
        '-loop', '0', outGif,
      ]);
      try { rmSync(h265Path, { force: true }); } catch { /* ignore */ }
      if (ok && existsSync(outGif) && statSync(outGif).size > 100) return true;
      try { rmSync(outGif, { force: true }); } catch { /* ignore */ }
      return false;
    } catch {
      return false;
    }
  }

  private async scanV4(
    accountDir: string,
    emoDir: string,
    _baseOffset: number,
    onProgress?: (done: number, total: number, label?: string) => void,
  ): Promise<{ files: ScannedFile[]; skipped: number }> {
    interface Entry { md5: string; path: string }
    const listDir = (sub: string, wantThumb: boolean): Entry[] => {
      const root = join(emoDir, sub);
      const out: Entry[] = [];
      const walk = (d: string) => {
        let entries;
        try { entries = readdirSync(d, { withFileTypes: true }); } catch { return; }
        for (const e of entries) {
          const p = join(d, e.name);
          if (e.isDirectory()) { walk(p); continue; }
          const isThumb = e.name.endsWith('.thumb');
          if (isThumb !== wantThumb) continue;
          const name = isThumb ? e.name.slice(0, -6) : e.name;
          if (isHex32(name)) {
            try { if (statSync(p).size >= 32) out.push({ md5: name.toLowerCase(), path: p }); } catch { /* ignore */ }
          }
        }
      };
      if (existsSync(root)) walk(root);
      return out;
    };

    const mainEntries: Entry[] = [];
    const seenMd5 = new Set<string>();
    for (const sub of ['Persist', 'PersistStore']) {
      for (const e of listDir(sub, false)) {
        if (!seenMd5.has(e.md5)) { seenMd5.add(e.md5); mainEntries.push(e); }
      }
    }
    const thumbMap = new Map<string, Entry>();
    for (const sub of ['Thumb', 'ThumbStore']) {
      for (const e of listDir(sub, true)) if (!thumbMap.has(e.md5)) thumbMap.set(e.md5, e);
    }
    const total = mainEntries.length;
    if (total === 0) return { files: [], skipped: 0 };

    const key = WeChatAdapter.findKey(accountDir, mainEntries.map((e) => e.path));
    if (!key) {
      // Encrypted 4.x storage but unable to derive the key (e.g. WeChat never logged in on this PC)
      throw new Error('未能获取微信表情解密密钥：请确认微信已在本机登录过，然后重试');
    }

    const tempRoot = join(app.getPath('temp'), 'stickerforge-wechat');
    try { rmSync(tempRoot, { recursive: true, force: true }); } catch { /* ignore */ }
    mkdirSync(tempRoot, { recursive: true });

    const files: ScannedFile[] = [];
    let skipped = 0;
    let done = 0;
    let next = 0;
    const CONCURRENCY = 4;

    const processOne = async (entry: Entry): Promise<void> => {
      try {
        const dec = this.decryptFile(entry.path, key);
        if (!dec) { skipped++; return; }
        const fmt = detectDecrypted(dec);
        const baseName = `微信表情_${entry.md5.slice(0, 8)}`;
        if (!fmt) { skipped++; return; }

        if (fmt === 'wxgf') {
          const wxgfPath = join(tempRoot, `${entry.md5}.wxgf`);
          writeFileSync(wxgfPath, dec);
          const gifPath = join(tempRoot, `${baseName}.gif`);
          const ok = await this.wxgfToGif(wxgfPath, gifPath);
          try { rmSync(wxgfPath, { force: true }); } catch { /* ignore */ }
          if (ok) {
            files.push({ path: gifPath, filename: `${baseName}.gif`, format: 'gif', metadata: { source: 'wechat', md5: entry.md5, convertedFrom: 'wxgf' } });
            return;
          }
          // fallback: decrypted thumbnail as static sticker
          const thumb = thumbMap.get(entry.md5);
          if (thumb) {
            const thumbDec = this.decryptFile(thumb.path, key);
            const thumbFmt = thumbDec ? detectDecrypted(thumbDec) : null;
            if (thumbDec && (thumbFmt === 'png' || thumbFmt === 'jpg')) {
              const outPath = join(tempRoot, `${baseName}.${thumbFmt}`);
              writeFileSync(outPath, thumbDec);
              files.push({ path: outPath, filename: `${baseName}.${thumbFmt}`, format: thumbFmt, metadata: { source: 'wechat', md5: entry.md5, fallback: 'thumb' } });
              return;
            }
          }
          skipped++;
          return;
        }

        const outPath = join(tempRoot, `${baseName}.${fmt === 'jpg' ? 'jpg' : fmt}`);
        writeFileSync(outPath, dec);
        files.push({ path: outPath, filename: `${baseName}.${fmt === 'jpg' ? 'jpg' : fmt}`, format: fmt, metadata: { source: 'wechat', md5: entry.md5 } });
      } catch {
        skipped++;
      }
    };

    const worker = async (): Promise<void> => {
      while (true) {
        const idx = next++;
        if (idx >= total) return;
        const entry = mainEntries[idx];
        await processOne(entry);
        done++;
        onProgress?.(done, total, '正在解密并转换微信表情');
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, total) }, () => worker()));

    // stable order by md5
    files.sort((a, b) => String(a.metadata?.md5).localeCompare(String(b.metadata?.md5)));
    return { files, skipped };
  }
}
