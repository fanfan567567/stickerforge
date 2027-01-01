import type { Database } from 'sql.js';
import { readFileSync } from 'fs';
import { v7 as uuidv7 } from 'uuid';
import { StickerService } from './sticker.service';
import { adapterRegistry } from '../adapters';
import { hashBuffer } from '../utils/hash';
import { saveDb } from '../db';
import type { PlatformType } from '@shared/types/sticker';
import type { ImportProgressEvent, ImportSummary } from '@shared/types/ipc';
import type { ScannedFile } from '@shared/types/platform';

export class ImportService {
  private stickerService: StickerService;
  private progressCallbacks: Array<(p: ImportProgressEvent) => void> = [];
  private cancelled = false;

  constructor(db: Database) {
    this.stickerService = new StickerService(db);
  }

  onProgress(callback: (p: ImportProgressEvent) => void): () => void {
    this.progressCallbacks.push(callback);
    return () => {
      this.progressCallbacks = this.progressCallbacks.filter(c => c !== callback);
    };
  }

  cancel(): void {
    this.cancelled = true;
  }

  private emit(evt: ImportProgressEvent): void {
    for (const cb of this.progressCallbacks) {
      try { cb({ ...evt }); } catch { /* ignore listener errors */ }
    }
  }

  async importFromPaths(paths: string[], platform: PlatformType = 'generic'): Promise<ImportSummary> {
    this.cancelled = false;
    const adapter = adapterRegistry.get(platform) || adapterRegistry.get('generic')!;

    const summary: ImportSummary = {
      total: 0, imported: 0, duplicates: 0, failed: 0, skipped: 0,
      importedIds: [], errors: [], cancelled: false,
    };

    // 1) Scan sources (WeChat/QQ adapters may decrypt or convert files while scanning)
    const files: ScannedFile[] = [];
    for (const p of paths) {
      try {
        this.emit({ current: 0, total: 0, filename: '正在扫描来源...', imported: 0, duplicates: 0, failed: 0 });
        const result = await adapter.scan(p, (done, total, label) => {
          this.emit({ current: done, total, filename: label, imported: 0, duplicates: 0, failed: 0 });
        });
        files.push(...result.files);
        summary.skipped += result.skipped;
      } catch (err: any) {
        summary.errors.push(`${p}: ${err?.message || '扫描失败'}`);
      }
    }
    summary.total = files.length;
    this.emit({ current: 0, total: summary.total, imported: 0, duplicates: 0, failed: 0 });

    // 2) Import one by one
    const seenHashes = new Set<string>();
    for (let i = 0; i < files.length; i++) {
      if (this.cancelled) {
        summary.cancelled = true;
        break;
      }
      const file = files[i];
      try {
        const buffer = readFileSync(file.path);
        const hash = hashBuffer(buffer);
        if (seenHashes.has(hash) || this.stickerService.findByHash(hash)) {
          summary.duplicates++;
        } else {
          const id = uuidv7();
          await this.stickerService.importSticker(file.path, id, platform, file.metadata);
          seenHashes.add(hash);
          summary.imported++;
          summary.importedIds.push(id);
        }
      } catch (err: any) {
        summary.failed++;
        if (summary.errors.length < 30) {
          summary.errors.push(`${file.filename}: ${err?.message || '导入失败'}`);
        }
      }

      this.emit({
        current: i + 1,
        total: summary.total,
        filename: file.filename,
        imported: summary.imported,
        duplicates: summary.duplicates,
        failed: summary.failed,
      });

      if ((i + 1) % 20 === 0) saveDb();
    }

    saveDb();
    return summary;
  }
}
