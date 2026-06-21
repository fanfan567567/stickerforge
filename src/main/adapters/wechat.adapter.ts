import { join, basename } from 'path';
import { existsSync, readFileSync, statSync } from 'fs';
import { homedir } from 'os';
import { BasePlatformAdapter } from './base.adapter';
import type { PlatformImportResult, PlatformExportRequest, ImportedSticker } from '@shared/types/platform';
import type { ImageFormat, PlatformType } from '@shared/types/sticker';
import { detectFormat } from '../processing/format-detector';

export class WeChatAdapter extends BasePlatformAdapter {
  readonly platform: PlatformType = 'wechat';
  readonly displayName = '微信';
  readonly supportedImportFormats: ImageFormat[] = ['gif', 'png', 'jpg', 'jpeg'];
  readonly supportedExportFormats: ImageFormat[] = ['gif', 'png'];

  getDefaultWeChatPaths(): string[] {
    const home = homedir();
    const paths: string[] = [];

    if (process.platform === 'win32') {
      // Windows: Scan for WeChat Files directories
      const wechatBase = join(home, 'Documents', 'WeChat Files');
      if (existsSync(wechatBase)) {
        const { readdirSync } = require('fs');
        try {
          const entries = readdirSync(wechatBase);
          for (const entry of entries) {
            const customEmoticons = join(wechatBase, entry, 'CustomEmoticons');
            if (existsSync(customEmoticons)) {
              paths.push(customEmoticons);
            }
          }
        } catch {}
      }
    } else if (process.platform === 'darwin') {
      const macPath = join(home, 'Library', 'Containers', 'com.tencent.xinWeChat', 'Data', 'Library', 'Application Support', 'com.tencent.xinWeChat');
      if (existsSync(macPath)) {
        const { readdirSync } = require('fs');
        try {
          const entries = readdirSync(macPath);
          for (const entry of entries) {
            if (entry.includes('CustomEmoticon') || entry.includes('Sticker')) {
              paths.push(join(macPath, entry));
            }
          }
        } catch {}
      }
    }

    return paths;
  }

  async import(sourcePath: string): Promise<PlatformImportResult> {
    const stickers: ImportedSticker[] = [];
    const extras: ImportedSticker[] = [];

    // Get actual source path - if not specified, try auto-detect
    let actualPath = sourcePath;
    if (!sourcePath || !existsSync(sourcePath)) {
      const wechatPaths = this.getDefaultWeChatPaths();
      if (wechatPaths.length > 0) {
        actualPath = wechatPaths[0];
      } else {
        return { stickers: [], extras: [], platformMetadata: { error: 'No WeChat sticker directory found' } };
      }
    }

    const stat = statSync(actualPath);
    if (!stat.isDirectory()) {
      return { stickers: [], extras: [], platformMetadata: { error: 'Not a valid WeChat sticker directory' } };
    }

    const files = this.scanDirectory(actualPath, []);
    for (const filePath of files) {
      try {
        const buffer = readFileSync(filePath);
        const format = detectFormat(buffer);

        if (format && ['gif', 'png', 'jpg', 'jpeg'].includes(format)) {
          stickers.push({
            buffer,
            filename: basename(filePath),
            format,
            metadata: {
              sourcePath: filePath,
              wechatFilename: basename(filePath),
            },
          });
        } else {
          extras.push({
            buffer,
            filename: basename(filePath),
            format: format || 'png',
            metadata: { sourcePath: filePath },
          });
        }
      } catch {
        // skip unreadable
      }
    }

    return {
      stickers,
      extras,
      platformMetadata: { sourceDir: actualPath, totalFiles: files.length },
    };
  }

  async export(req: PlatformExportRequest): Promise<string[]> {
    const results: string[] = [];
    for (const stickerId of req.stickerIds) {
      results.push(join(req.outputDir, `wechat_${stickerId}.gif`));
    }
    return results;
  }

  override canHandle(sourcePath: string): boolean {
    if (!existsSync(sourcePath)) return false;
    const basenameLower = basename(sourcePath).toLowerCase();
    return basenameLower.endsWith('customemoticons') || basenameLower.includes('wechat');
  }
}
