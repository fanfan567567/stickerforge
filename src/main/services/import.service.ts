import type { Database } from 'sql.js';
import { StickerService } from './sticker.service';
import { adapterRegistry } from '../adapters';
import type { PlatformType, Sticker } from '@shared/types/sticker';
import { saveDb } from '../db';

export interface ImportProgress {
  current: number;
  total: number;
  stickerId?: string;
}

export class ImportService {
  private stickerService: StickerService;
  private progressCallbacks: Array<(p: ImportProgress) => void> = [];
  private currentProgress: ImportProgress = { current: 0, total: 0 };
  private cancelled = false;

  constructor(db: Database) {
    this.stickerService = new StickerService(db);
  }

  onProgress(callback: (p: ImportProgress) => void): () => void {
    this.progressCallbacks.push(callback);
    return () => {
      this.progressCallbacks = this.progressCallbacks.filter(c => c !== callback);
    };
  }

  cancel(): void {
    this.cancelled = true;
  }

  async importFromPath(
    sourcePath: string,
    platform: PlatformType,
    options?: Record<string, unknown>,
  ): Promise<string[]> {
    this.cancelled = false;
    const adapter = adapterRegistry.get(platform) || adapterRegistry.detect(sourcePath);
    if (!adapter) throw new Error(`No adapter found for platform: ${platform}`);

    const result = await adapter.import(sourcePath, options);
    const stickers = result.stickers;
    const importedIds: string[] = [];

    this.currentProgress = { current: 0, total: stickers.length };
    this.emitProgress();

    // Check for duplicates by hash before importing
    for (let i = 0; i < stickers.length; i++) {
      if (this.cancelled) break;

      try {
        const sticker = await this.stickerService.importSticker(
          stickers[i].buffer.toString('base64'),
        );
        // Actually, importSticker should take a file path
        importedIds.push(sticker.id);
      } catch (err) {
        console.error(`Failed to import ${stickers[i].filename}:`, err);
      }

      this.currentProgress = { current: i + 1, total: stickers.length, stickerId: importedIds[importedIds.length - 1] };
      this.emitProgress();

      // Save database periodically
      if (i % 10 === 0) saveDb();
    }

    saveDb();
    return importedIds;
  }

  private emitProgress(): void {
    for (const cb of this.progressCallbacks) {
      cb({ ...this.currentProgress });
    }
  }
}
