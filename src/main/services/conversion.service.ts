import type { Database } from 'sql.js';
import { writeFileSync, existsSync, mkdirSync, statSync } from 'fs';
import { join } from 'path';
import { ConversionRepository } from '../db/repositories/conversion.repo';
import { convertFile } from '../processing/pipeline';
import { outputExtension } from '../processing/encoder';
import { PATHS } from '../utils/paths';
import { saveDb } from '../db';
import type { ConversionProgress } from '@shared/types/conversion';
import type { ConvertRequest, ConvertResultItem } from '@shared/types/ipc';
import type { Sticker } from '@shared/types/sticker';

function sanitizeFilename(name: string): string {
  const cleaned = name.replace(/[\\/:*?"<>|\r\n\t]/g, '_').replace(/\.+$/, '').trim().slice(0, 60);
  return cleaned || 'sticker';
}

function uniquePath(dir: string, base: string, ext: string): string {
  let candidate = join(dir, `${base}${ext}`);
  let n = 2;
  while (existsSync(candidate)) {
    candidate = join(dir, `${base}_${n}${ext}`);
    n++;
  }
  return candidate;
}

export class ConversionService {
  private repo: ConversionRepository;
  private progressCallbacks: Array<(p: ConversionProgress) => void> = [];

  constructor(db: Database) {
    this.repo = new ConversionRepository(db);
  }

  onProgress(callback: (p: ConversionProgress) => void): () => void {
    this.progressCallbacks.push(callback);
    return () => {
      this.progressCallbacks = this.progressCallbacks.filter(c => c !== callback);
    };
  }

  private emit(p: ConversionProgress): void {
    for (const cb of this.progressCallbacks) {
      try { cb(p); } catch { /* ignore */ }
    }
  }

  async convert(sticker: Sticker, req: ConvertRequest): Promise<ConvertResultItem> {
    const startTime = Date.now();
    const record = this.repo.create({
      stickerId: sticker.id,
      sourceFormat: sticker.format,
      targetFormat: req.targetFormat,
      sourcePath: sticker.filePath,
      optionsJson: JSON.stringify(req.options || {}),
    });

    try {
      if (!existsSync(sticker.filePath)) throw new Error('原始文件不存在');

      this.repo.updateStatus(record.id, { status: 'processing' });
      this.emit({ jobId: record.id, status: 'processing', progress: 0.1, stickerId: sticker.id });

      const opts = req.options || {};
      const { buffer, outputFormat } = await convertFile(sticker.filePath, req.targetFormat, {
        quality: opts.quality,
        maxWidth: opts.maxWidth || undefined,
        maxHeight: opts.maxHeight || undefined,
        preserveAnimation: opts.preserveAnimation !== false,
        loopCount: opts.loopCount,
      });

      const outputDir = req.outputDir && req.outputDir.trim() ? req.outputDir : join(PATHS.exports, 'convert');
      if (!existsSync(outputDir)) mkdirSync(outputDir, { recursive: true });

      const ext = outputExtension(outputFormat);
      const outputPath = uniquePath(outputDir, sanitizeFilename(sticker.name), ext);
      writeFileSync(outputPath, buffer);

      const elapsed = Date.now() - startTime;
      this.repo.updateStatus(record.id, {
        status: 'completed',
        resultPath: outputPath,
        fileSizeBefore: sticker.fileSize,
        fileSizeAfter: statSync(outputPath).size,
        conversionTimeMs: elapsed,
      });
      saveDb();
      this.emit({ jobId: record.id, status: 'completed', progress: 1, stickerId: sticker.id });

      return {
        stickerId: sticker.id,
        name: sticker.name,
        ok: true,
        outputPath,
        outputFormat,
        sizeBefore: sticker.fileSize,
        sizeAfter: statSync(outputPath).size,
        elapsedMs: elapsed,
      };
    } catch (err: any) {
      this.repo.updateStatus(record.id, {
        status: 'failed',
        errorMessage: err?.message || '未知错误',
        conversionTimeMs: Date.now() - startTime,
      });
      saveDb();
      this.emit({ jobId: record.id, status: 'failed', progress: 0, stickerId: sticker.id });
      return {
        stickerId: sticker.id,
        name: sticker.name,
        ok: false,
        error: err?.message || '转换失败',
        elapsedMs: Date.now() - startTime,
      };
    }
  }

  getHistory(opts?: { offset: number; limit: number }) {
    return this.repo.findAll(opts || { offset: 0, limit: 50 });
  }
}
