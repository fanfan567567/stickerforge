import type { Database } from 'sql.js';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join } from 'path';
import { StickerRepository } from '../db/repositories/sticker.repo';
import { decodeAutoFromFile } from '../processing/decoder';
import { encode, outputExtension } from '../processing/encoder';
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

  async export(req: ExportRequest): Promise<ExportSummary> {
    const preset = EXPORT_PRESETS[req.preset] || EXPORT_PRESETS.generic;
    const outputDir = req.outputDir;
    if (!outputDir) throw new Error('未指定导出目录');
    if (!existsSync(outputDir)) mkdirSync(outputDir, { recursive: true });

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

        const result = await this.exportOne(sticker, req, outputDir, usedNames);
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

  private uniqueName(base: string, ext: string, used: Set<string>): string {
    let candidate = `${base}${ext}`;
    let n = 2;
    while (used.has(candidate.toLowerCase())) {
      candidate = `${base}_${n}${ext}`;
      n++;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  }

  private async exportOne(
    sticker: Sticker,
    req: ExportRequest,
    outputDir: string,
    usedNames: Set<string>,
  ): Promise<ExportItemResult> {
    const preset = EXPORT_PRESETS[req.preset] || EXPORT_PRESETS.generic;
    const baseName = sanitizeFilename(sticker.name);

    // 1) Generic / copy original bytes
    if (preset.copyOriginal) {
      const ext = sticker.filePath.match(/\.[^.\\/]+$/)?.[0] || FORMAT_META[sticker.format]?.extension || '.png';
      const filename = this.uniqueName(baseName, ext, usedNames);
      const outputPath = join(outputDir, filename);
      writeFileSync(outputPath, readFileSync(sticker.filePath));
      return { stickerId: sticker.id, name: sticker.name, ok: true, outputPath };
    }

    // 2) Platform-specific conversion
    const isTelegram = req.preset === 'telegram';
    const animated = sticker.isAnimated && !isTelegram;
    const targetFormat: ImageFormat = animated ? preset.animatedFormat : preset.staticFormat;
    const ext = outputExtension(targetFormat);
    const filename = this.uniqueName(baseName, ext, usedNames);
    const outputPath = join(outputDir, filename);

    const source = await decodeAutoFromFile(sticker.filePath);
    let maxDim: number | undefined = preset.maxDimension || undefined;
    let quality = req.quality ?? (targetFormat === 'webp' ? 85 : targetFormat === 'gif' ? 80 : targetFormat === 'jpg' ? 88 : undefined);
    let buffer = await encode(source, targetFormat, {
      quality,
      maxWidth: maxDim,
      maxHeight: maxDim,
      preserveAnimation: animated,
    });

    // 3) Enforce max file size (Telegram / Discord: 512KB)
    if (preset.maxBytes > 0 && buffer.length > preset.maxBytes) {
      const lossy = targetFormat === 'webp' || targetFormat === 'gif' || targetFormat === 'jpg';
      let attempts = 0;
      while (buffer.length > preset.maxBytes && attempts < 10) {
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

    writeFileSync(outputPath, buffer);
    const overLimit = preset.maxBytes > 0 && buffer.length > preset.maxBytes;
    return {
      stickerId: sticker.id,
      name: sticker.name,
      ok: true,
      outputPath,
      message: overLimit
        ? `已导出，但文件 ${(buffer.length / 1024).toFixed(0)}KB 仍超过平台 ${(preset.maxBytes / 1024).toFixed(0)}KB 限制`
        : undefined,
    };
  }
}
