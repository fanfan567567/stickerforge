import type { Database } from 'sql.js';
import { ConversionRepository } from '../db/repositories/conversion.repo';
import { convertFile } from '../processing/pipeline';
import type { ConversionRequest, ConversionResult, ConversionProgress } from '@shared/types/conversion';
import type { ImageFormat } from '@shared/types/sticker';
import { saveDb } from '../db';

export class ConversionService {
  private repo: ConversionRepository;
  private progressCallbacks: Array<(p: ConversionProgress) => void> = [];
  private activeJobs: Map<string, boolean> = new Map();

  constructor(db: Database) {
    this.repo = new ConversionRepository(db);
  }

  onProgress(callback: (p: ConversionProgress) => void): () => void {
    this.progressCallbacks.push(callback);
    return () => {
      this.progressCallbacks = this.progressCallbacks.filter(c => c !== callback);
    };
  }

  async startConversion(sourcePath: string, stickerId: string, targetFormat: ImageFormat, options?: Record<string, unknown>): Promise<ConversionResult> {
    const record = this.repo.create({
      stickerId,
      sourceFormat: 'png',
      targetFormat,
      sourcePath,
      optionsJson: JSON.stringify(options || {}),
    });

    this.activeJobs.set(record.id, true);

    const startTime = Date.now();

    try {
      this.repo.updateStatus(record.id, { status: 'processing' });
      this.emitProgress({ jobId: record.id, status: 'processing', progress: 0, stickerId });

      const { buffer, outputFormat } = await convertFile(sourcePath, targetFormat, {
        ...options,
        quality: options?.quality as number | undefined,
      });

      if (!this.activeJobs.get(record.id)) {
        this.repo.updateStatus(record.id, { status: 'failed', errorMessage: 'Cancelled' });
        return { ...record, status: 'failed', errorMessage: 'Cancelled' };
      }

      const { writeFileSync, statSync } = require('fs');
      const { join } = require('path');
      const { getStickerDir } = require('../utils/paths');
      const outputDir = getStickerDir(stickerId);
      const ext = `.${outputFormat}`;
      const outputPath = join(outputDir, `conv_${record.id}${ext}`);
      writeFileSync(outputPath, buffer);

      const fileSizeBefore = record.fileSizeBefore;
      const fileSizeAfter = statSync(outputPath).size;

      this.repo.updateStatus(record.id, {
        status: 'completed',
        resultPath: outputPath,
        fileSizeBefore,
        fileSizeAfter,
        conversionTimeMs: Date.now() - startTime,
      });

      this.emitProgress({ jobId: record.id, status: 'completed', progress: 1, stickerId });
      saveDb();

      return this.repo.findById(record.id) || record;
    } catch (err: any) {
      this.repo.updateStatus(record.id, {
        status: 'failed',
        errorMessage: err?.message || 'Unknown error',
        conversionTimeMs: Date.now() - startTime,
      });

      this.emitProgress({ jobId: record.id, status: 'failed', progress: 0, stickerId });
      saveDb();
      throw err;
    } finally {
      this.activeJobs.delete(record.id);
    }
  }

  cancelConversion(jobId: string): void {
    this.activeJobs.set(jobId, false);
  }

  getHistory(opts?: { offset: number; limit: number }) {
    return this.repo.findAll(opts || { offset: 0, limit: 50 });
  }

  private emitProgress(p: ConversionProgress): void {
    for (const cb of this.progressCallbacks) {
      cb(p);
    }
  }
}
