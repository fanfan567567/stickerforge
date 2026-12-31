import { existsSync, readdirSync } from 'fs';
import { join, basename } from 'path';
import { homedir } from 'os';
import { BasePlatformAdapter } from './base.adapter';
import type { PlatformImportResult } from '@shared/types/platform';
import type { ImageFormat, PlatformType } from '@shared/types/sticker';

export class WeChatAdapter extends BasePlatformAdapter {
  readonly platform: PlatformType = 'wechat';
  readonly displayName = '微信';
  readonly supportedImportFormats: ImageFormat[] = ['gif', 'png', 'jpg', 'jpeg'];

  /** Best-effort discovery of local WeChat custom sticker folders. */
  static findDefaultPaths(): string[] {
    const home = homedir();
    const candidates: string[] = [];
    const roots = [
      join(home, 'Documents', 'WeChat Files'),
      join(home, 'Documents', 'xwechat_files'),
      join(home, 'Documents', 'WeChat Files', 'All Users'),
    ];
    if (process.platform === 'darwin') {
      roots.push(join(home, 'Library', 'Containers', 'com.tencent.xinWeChat', 'Data'));
    }
    for (const root of [join(home, 'Documents', 'WeChat Files'), join(home, 'Documents', 'xwechat_files')]) {
      if (!existsSync(root)) continue;
      try {
        for (const entry of readdirSync(root, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          const dir = join(root, entry.name);
          for (const sub of ['CustomEmoticons', join('FileStorage', 'CustomEmotion')]) {
            const p = join(dir, sub);
            if (existsSync(p)) candidates.push(p);
          }
        }
      } catch { /* ignore */ }
    }
    if (process.platform === 'darwin') {
      // macOS stores encrypted emoticons; still offer the directory if present
      const mac = join(home, 'Library', 'Containers', 'com.tencent.xinWeChat', 'Data', 'Library', 'Application Support', 'com.tencent.xinWeChat');
      if (existsSync(mac)) candidates.push(mac);
    }
    return [...new Set(candidates)];
  }

  /** Expands a parent WeChat Files directory into its CustomEmoticons folders. */
  private expandSources(sourcePath: string): string[] {
    const name = basename(sourcePath).toLowerCase();
    if (name === 'wechat files' || name === 'xwechat_files') {
      const found: string[] = [];
      try {
        for (const entry of readdirSync(sourcePath, { withFileTypes: true })) {
          if (!entry.isDirectory()) continue;
          const custom = join(sourcePath, entry.name, 'CustomEmoticons');
          if (existsSync(custom)) found.push(custom);
          const fileStorage = join(sourcePath, entry.name, 'FileStorage', 'CustomEmotion');
          if (existsSync(fileStorage)) found.push(fileStorage);
        }
      } catch { /* ignore */ }
      if (found.length > 0) return found;
    }
    return this.normalizeSources(sourcePath);
  }

  async scan(sourcePath: string): Promise<PlatformImportResult> {
    const sources = this.expandSources(sourcePath);
    return this.scanPaths(sources, this.supportedImportFormats);
  }

  canHandle(sourcePath: string): boolean {
    const lower = basename(sourcePath).toLowerCase();
    return lower.includes('wechat') || lower.includes('customemoticons');
  }
}
