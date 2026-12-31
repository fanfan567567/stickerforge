import { existsSync, readdirSync } from 'fs';
import { join, basename } from 'path';
import { homedir } from 'os';
import { BasePlatformAdapter } from './base.adapter';
import type { PlatformImportResult } from '@shared/types/platform';
import type { ImageFormat, PlatformType } from '@shared/types/sticker';

export class QQAdapter extends BasePlatformAdapter {
  readonly platform: PlatformType = 'qq';
  readonly displayName = 'QQ';
  readonly supportedImportFormats: ImageFormat[] = ['gif', 'png', 'jpg', 'jpeg'];

  static findDefaultPaths(): string[] {
    if (process.platform !== 'win32') return [];
    const home = homedir();
    const bases = [
      join(home, 'Documents', 'Tencent Files'),
      join(home, 'Documents', 'Tencent Files', 'All Users'),
      join(home, 'AppData', 'Roaming', 'Tencent', 'QQ'),
    ];
    const found: string[] = [];
    for (const base of bases) {
      if (!existsSync(base)) continue;
      try {
        for (const entry of readdirSync(base, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          // New QQ (NT) stores custom faces under nt_qq/nt_data/Emoji/...; old QQ uses <uin>/CustomFace
          for (const sub of ['CustomFace', join('Image', 'CustomFace'), join('nt_qq', 'nt_data', 'Emoji', 'personal_emoji'), join('nt_qq', 'nt_data', 'Emoji')]) {
            const p = join(base, entry.name, sub);
            if (existsSync(p)) found.push(p);
          }
        }
      } catch { /* ignore */ }
    }
    return [...new Set(found)];
  }

  private expandSources(sourcePath: string): string[] {
    const name = basename(sourcePath).toLowerCase();
    if (name === 'tencent files' || name === 'qq') {
      const found: string[] = [];
      try {
        for (const entry of readdirSync(sourcePath, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          for (const sub of ['CustomFace', join('Image', 'CustomFace')]) {
            const p = join(sourcePath, entry.name, sub);
            if (existsSync(p)) found.push(p);
          }
        }
      } catch { /* ignore */ }
      if (found.length > 0) return found;
    }
    return this.normalizeSources(sourcePath);
  }

  async scan(sourcePath: string): Promise<PlatformImportResult> {
    return this.scanPaths(this.expandSources(sourcePath), this.supportedImportFormats);
  }

  canHandle(sourcePath: string): boolean {
    const lower = basename(sourcePath).toLowerCase();
    return lower.includes('qq') || lower.includes('tencent') || lower.includes('customface');
  }
}
