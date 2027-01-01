import type { Database } from 'sql.js';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { dirname, join } from 'path';
import { createCipheriv, createHash } from 'crypto';
import sharp from 'sharp';
import { StickerRepository } from '../db/repositories/sticker.repo';
import { decodeAutoFromFile } from '../processing/decoder';
import { encode, outputExtension } from '../processing/encoder';
import { WeChatAdapter } from '../adapters/wechat.adapter';
import { isQQPersonalOriDir, isWeChatV4PersistDir } from './export-targets';
import { EXPORT_PRESETS } from '@shared/constants/platforms';
import { FORMAT_META } from '@shared/constants/formats';
import type { ExportRequest, ExportSummary, ExportItemResult } from '@shared/types/platform';
import type { Sticker, ImageFormat } from '@shared/types/sticker';

function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[\\/:*?"<>|\r\n\t]/g, '_')
    .replace(/\.+$/, '')
    .trim()
    .slice(0, 60);
  return cleaned || 'sticker';
}

function encryptWeChat4(buf: Buffer, key: Buffer): Buffer {
  const cipher = createCipheriv('aes-128-cbc', key, key);
  return Buffer.concat([cipher.update(buf), cipher.final()]);
}

type SpecialMode =
  | { kind: 'qq'; thumbDir: string }
  | { kind: 'wechat4'; persistDir: string; thumbDir: string; key: Buffer };

export class ExportService {
  private repo: StickerRepository;
  private progressCallbacks: Array<(p: { current: number; total: number; name?: string }) => void> = [];

  constructor(db: Database) {
    this.repo = new StickerRepository(db);
  }

  onProgress(cb: (p: { current: number; total: number; name?: string }) => void): () => void {
    this.progressCallbacks.push(cb);
    return () => {
      this.progressCallbacks = this.progressCallbacks.filter(c => c !== cb);
    };
  }

  private emit(current: number, total: number, name?: string): void {
    for (const cb of this.progressCallbacks) cb({ current, total, name });
  }

  /** Detects when the export destination is a real platform-native sticker folder. */
  private resolveSpecialMode(preset: string, outputDir: string): SpecialMode | null {
    if (preset === 'qq' && isQQPersonalOriDir(outputDir)) {
      return { kind: 'qq', thumbDir: join(dirname(outputDir), 'Thumb') };
    }
    if (preset === 'wechat' && isWeChatV4PersistDir(outputDir)) {
      const target = WeChatAdapter.resolveV4Target(outputDir);
      if (!target) {
        throw new Error('未能获取微信表情加密密钥，无法写入微信真实表情目录：请确认微信已在本机登录过，或在表情详情中点「发送到微信」');
      }
      return { kind: 'wechat4', persistDir: target.persistDir, thumbDir: target.thumbDir, key: target.key };
    }
    return null;
  }

  async export(req: ExportRequest): Promise<ExportSummary> {
    const preset = EXPORT_PRESETS[req.preset] || EXPORT_PRESETS.generic;
    const outputDir = req.outputDir;
    if (!outputDir) throw new Error('未指定导出目录');
    if (!existsSync(outputDir)) mkdirSync(outputDir, { recursive: true });

    const special = this.resolveSpecialMode(req.preset, outputDir);

    const found = this.repo.findByIds(req.stickerIds);
    const map = new Map(found.map(s => [s.id, s]));
    const ordered = req.stickerIds.map(id => map.get(id)).filter((s): s is Sticker => !!s);

    const items: ExportItemResult[] = [];
    const usedNames = new Set<string>();
    let exported = 0, skipped = 0, failed = 0;

    for (let i = 0; i < ordered.length; i++) {
      const sticker = ordered[i];
      this.emit(i, ordered.length, sticker.name);
      try {
        if (!existsSync(sticker.filePath)) {
          failed++;
          items.push({ stickerId: sticker.id, name: sticker.name, ok: false, message: '原始文件不存在' });
          continue;
        }

        const result = await this.exportOne(sticker, req, outputDir, usedNames, special);
        items.push(result);
        if (result.ok) {
          exported++;
          if (result.skipped) skipped++;
        } else {
          failed++;
        }
      } catch (err: any) {
        failed++;
        items.push({ stickerId: sticker.id, name: sticker.name, ok: false, message: err?.message || '导出失败' });
      }
    }
    this.emit(ordered.length, ordered.length);

    // Missing ids (deleted meanwhile) count as failed
    const missing = req.stickerIds.length - ordered.length;
    if (missing > 0) failed += missing;

    return {
      total: req.stickerIds.length,
      exported,
      skipped,
      failed,
      outputDir,
      items,
    };
  }

  private uniqueName(base: string, ext: string, used: Set<string>, outputDir: string): string {
    let candidate = `${base}${ext}`;
    let n = 2;
    while (used.has(candidate.toLowerCase()) || existsSync(join(outputDir, candidate))) {
      candidate = `${base}_${n}${ext}`;
      n++;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  }

  private async buildThumbnail(buffer: Buffer, size: number): Promise<Buffer | null> {
    try {
      return await sharp(buffer, { animated: false })
        .resize(size, size, { fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer();
    } catch {
      return null;
    }
  }

  private async exportOne(
    sticker: Sticker,
    req: ExportRequest,
    outputDir: string,
    usedNames: Set<string>,
    special: SpecialMode | null,
  ): Promise<ExportItemResult> {
    const preset = EXPORT_PRESETS[req.preset] || EXPORT_PRESETS.generic;
    const baseName = sanitizeFilename(sticker.name);

    // 1) Generic / copy original bytes
    if (preset.copyOriginal) {
      const ext = sticker.filePath.match(/\.[^.\\/]+$/)?.[0] || FORMAT_META[sticker.format]?.extension || '.png';
      const filename = this.uniqueName(baseName, ext, usedNames, outputDir);
      const outputPath = join(outputDir, filename);
      writeFileSync(outputPath, readFileSync(sticker.filePath));
      return { stickerId: sticker.id, name: sticker.name, ok: true, outputPath };
    }

    // 2) Platform-specific conversion
    const isTelegram = req.preset === 'telegram';
    const animated = sticker.isAnimated && !isTelegram;
    const targetFormat: ImageFormat = animated ? preset.animatedFormat : preset.staticFormat;
    const ext = outputExtension(targetFormat);
    const maxBytes = !animated && preset.maxBytesStatic ? preset.maxBytesStatic : preset.maxBytes;

    const source = await decodeAutoFromFile(sticker.filePath);
    let maxDim: number | undefined = preset.maxDimension || undefined;
    let quality = req.quality ?? (targetFormat === 'webp' ? 85 : targetFormat === 'gif' ? 80 : targetFormat === 'jpg' ? 88 : undefined);
    let buffer = await encode(source, targetFormat, {
      quality,
      maxWidth: maxDim,
      maxHeight: maxDim,
      preserveAnimation: animated,
    });

    // 3) Enforce max file size (Telegram / Discord / WhatsApp / chat emoji limits)
    if (maxBytes > 0 && buffer.length > maxBytes) {
      const lossy = targetFormat === 'webp' || targetFormat === 'gif' || targetFormat === 'jpg';
      let attempts = 0;
      while (buffer.length > maxBytes && attempts < 10) {
        attempts++;
        if (lossy && (quality ?? 85) > 35) {
          quality = Math.max(35, (quality ?? 85) - 15);
        } else if (maxDim && maxDim > 64) {
          maxDim = Math.max(64, Math.round(maxDim * 0.8));
        } else {
          break;
        }
        buffer = await encode(source, targetFormat, {
          quality,
          maxWidth: maxDim,
          maxHeight: maxDim,
          preserveAnimation: animated,
        });
      }
    }

    // 4) QQ NT personal_emoji: MD5-named original + PNG thumbnail in sibling Thumb folder.
    //    QQ stores all originals (GIF / PNG / JPG) as `<MD5>.jpg`, regardless of real image format.
    if (special?.kind === 'qq') {
      const md5 = createHash('md5').update(buffer).digest('hex').toUpperCase();
      const outputPath = join(outputDir, `${md5}.jpg`);
      if (existsSync(outputPath)) {
        return { stickerId: sticker.id, name: sticker.name, ok: true, outputPath, skipped: true };
      }
      mkdirSync(outputDir, { recursive: true });
      mkdirSync(special.thumbDir, { recursive: true });
      writeFileSync(outputPath, buffer);
      const thumb = await this.buildThumbnail(buffer, 240);
      if (thumb) writeFileSync(join(special.thumbDir, `${md5}.png`), thumb);
      return { stickerId: sticker.id, name: sticker.name, ok: true, outputPath };
    }

    // 5) WeChat 4.x encrypted storage: AES-128-CBC file named by plaintext MD5 under Persist/xx,
    //    encrypted thumbnail under Thumb/xx/<md5>.thumb (same layout as WeChat itself).
    if (special?.kind === 'wechat4') {
      const md5 = createHash('md5').update(buffer).digest('hex');
      const sub = md5.slice(0, 2);
      const outputPath = join(special.persistDir, sub, md5);
      const thumbPath = join(special.thumbDir, sub, `${md5}.thumb`);
      if (existsSync(outputPath)) {
        return { stickerId: sticker.id, name: sticker.name, ok: true, outputPath, skipped: true };
      }
      mkdirSync(dirname(outputPath), { recursive: true });
      mkdirSync(dirname(thumbPath), { recursive: true });
      writeFileSync(outputPath, encryptWeChat4(buffer, special.key));
      const thumb = (await this.buildThumbnail(buffer, 200)) || buffer;
      writeFileSync(thumbPath, encryptWeChat4(thumb, special.key));
      return { stickerId: sticker.id, name: sticker.name, ok: true, outputPath };
    }

    // 6) Plain platform conversion output
    const filename = this.uniqueName(baseName, ext, usedNames, outputDir);
    const outputPath = join(outputDir, filename);
    writeFileSync(outputPath, buffer);
    const overLimit = maxBytes > 0 && buffer.length > maxBytes;
    return {
      stickerId: sticker.id,
      name: sticker.name,
      ok: true,
      outputPath,
      message: overLimit
        ? `已导出，但文件 ${(buffer.length / 1024).toFixed(0)}KB 仍超过平台 ${(maxBytes / 1024).toFixed(0)}KB 限制`
        : undefined,
    };
  }
}
