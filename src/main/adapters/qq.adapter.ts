import { existsSync, readdirSync, statSync } from 'fs';
import { join, basename } from 'path';
import { homedir } from 'os';
import { BasePlatformAdapter } from './base.adapter';
import type { PlatformImportResult } from '@shared/types/platform';
import type { ImageFormat, PlatformType } from '@shared/types/sticker';

const QQ_EMOJI_SUBDIRS = [
  join('nt_qq', 'nt_data', 'Emoji', 'personal_emoji', 'Ori'),
  join('nt_qq', 'nt_data', 'Emoji', 'personal_emoji'),
  'CustomFace',
  join('Image', 'CustomFace'),
];

export class QQAdapter extends BasePlatformAdapter {
  readonly platform: PlatformType = 'qq';
  readonly displayName = 'QQ';
  readonly supportedImportFormats: ImageFormat[] = ['gif', 'png', 'jpg', 'jpeg'];

  static findDefaultPaths(): string[] {
    if (process.platform !== 'win32' && process.platform !== 'linux' && process.platform !== 'darwin') return [];
    const home = homedir();
    const bases = [
      join(home, 'Documents', 'Tencent Files'),
      join(home, 'AppData', 'Roaming', 'Tencent', 'QQ'),
    ];
    const found: string[] = [];
    for (const base of bases) {
      if (!existsSync(base)) continue;
      try {
        for (const entry of readdirSync(base, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          // New QQ (NT) stores favorites under nt_qq/nt_data/Emoji/personal_emoji/Ori;
          // old QQ uses <uin>/CustomFace.
          for (const sub of QQ_EMOJI_SUBDIRS) {
            const p = join(base, entry.name, sub);
            if (existsSync(p)) found.push(p);
          }
        }
      } catch { /* ignore */ }
    }
    // de-dupe: if personal_emoji/Ori exists, skip the parent personal_emoji listing
    return [...new Set(found)].filter((p, _i, all) => {
      if (basename(p) !== 'personal_emoji') return true;
      return !all.includes(join(p, 'Ori'));
    });
  }

  /** Resolves a QQ source path to the folder that actually holds the original images. */
  private static resolveDir(sourcePath: string): string {
    if (basename(sourcePath) === 'personal_emoji') {
      const ori = join(sourcePath, 'Ori');
      if (existsSync(ori)) return ori;
    }
    return sourcePath;
  }

  static countStickers(sourcePath: string): number {
    try {
      const dir = this.resolveDir(sourcePath);
      let count = 0;
      const walk = (d: string, depth: number) => {
        if (depth > 4) return;
        for (const e of readdirSync(d, { withFileTypes: true })) {
          const p = join(d, e.name);
          if (e.isDirectory()) {
            if (e.name.toLowerCase() === 'thumb') continue;
            walk(p, depth + 1);
          } else if (/\.(gif|png|jpe?g|webp)$/i.test(e.name) && statSync(p).size > 16) {
            count++;
          }
        }
      };
      if (existsSync(dir)) walk(dir, 0);
      return count;
    } catch {
      return 0;
    }
  }

  private expandSources(sourcePath: string): string[] {
    const name = basename(sourcePath).toLowerCase();
    if (name === 'tencent files' || name === 'qq' || name === 'personal_emoji') {
      const found: string[] = [];
      try {
        if (name === 'personal_emoji') {
          const ori = join(sourcePath, 'Ori');
          if (existsSync(ori)) return [ori];
          return [sourcePath];
        }
        for (const entry of readdirSync(sourcePath, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          for (const sub of QQ_EMOJI_SUBDIRS) {
            const p = join(sourcePath, entry.name, sub);
            if (existsSync(p)) found.push(p);
          }
        }
      } catch { /* ignore */ }
      if (found.length > 0) {
        return [...new Set(found)].filter((p, _i, all) => {
          if (basename(p) !== 'personal_emoji') return true;
          return !all.includes(join(p, 'Ori'));
        });
      }
    }
    return this.normalizeSources(QQAdapter.resolveDir(sourcePath));
  }

  async scan(sourcePath: string): Promise<PlatformImportResult> {
    return this.scanPaths(this.expandSources(sourcePath), this.supportedImportFormats);
  }

  canHandle(sourcePath: string): boolean {
    const lower = basename(sourcePath).toLowerCase();
    return lower.includes('qq') || lower.includes('tencent') || lower.includes('customface') || lower.includes('personal_emoji');
  }
}
