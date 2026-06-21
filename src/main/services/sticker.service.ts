import type { Database } from 'sql.js';
import { StickerRepository } from '../db/repositories/sticker.repo';
import { TagRepository } from '../db/repositories/tag.repo';
import { importFile } from '../processing/pipeline';
import type { Sticker, CreateStickerDTO, PaginationOpts, FilterOpts, PaginatedResult } from '@shared/types/sticker';
import type { Tag, CreateTagDTO } from '@shared/types/tag';
import type { ConversionRequest, ConversionResult } from '@shared/types/conversion';
import type { Collection } from '@shared/types/collection';
import { v7 as uuidv7 } from 'uuid';

export class StickerService {
  private stickerRepo: StickerRepository;
  private tagRepo: TagRepository;

  constructor(db: Database) {
    this.stickerRepo = new StickerRepository(db);
    this.tagRepo = new TagRepository(db);
  }

  // Sticker CRUD
  getStickers(opts: PaginationOpts & FilterOpts): PaginatedResult<Sticker> {
    return this.stickerRepo.findAll(opts);
  }

  getStickerById(id: string): Sticker | null {
    return this.stickerRepo.findById(id);
  }

  updateSticker(id: string, data: { name?: string; metadataJson?: string }): Sticker | null {
    return this.stickerRepo.update(id, data);
  }

  deleteStickers(ids: string[]): void {
    this.stickerRepo.deleteMany(ids);
  }

  searchStickers(query: string, opts?: FilterOpts): Sticker[] {
    return this.stickerRepo.search(query, opts);
  }

  getStickerStats() {
    return this.stickerRepo.getStats();
  }

  // Import
  async importSticker(sourcePath: string): Promise<Sticker> {
    const id = uuidv7();
    const result = await importFile(sourcePath, id);
    const name = result.normalized.metadata.originalFilename || `sticker_${id.slice(0, 8)}`;

    const dto: CreateStickerDTO = {
      name,
      filePath: result.filePath,
      originalName: result.normalized.metadata.originalFilename || null,
      format: result.normalized.metadata.originalFormat,
      width: result.normalized.frames[0].width,
      height: result.normalized.frames[0].height,
      isAnimated: result.normalized.isAnimated,
      frameCount: result.normalized.frames.length,
      durationMs: result.normalized.durationMs,
      fileSize: result.fileSize,
      thumbnailPath: result.thumbnailPath,
      sourcePlatform: result.normalized.metadata.originalPlatform,
      fileHash: result.fileHash,
    };

    return this.stickerRepo.create(dto);
  }

  // Tags
  getTags(): Tag[] {
    return this.tagRepo.findAll();
  }

  createTag(data: CreateTagDTO): Tag {
    return this.tagRepo.create(data);
  }

  deleteTag(id: string): void {
    this.tagRepo.delete(id);
  }

  setStickerTags(stickerId: string, tagIds: string[]): void {
    this.tagRepo.setForSticker(stickerId, tagIds);
  }

  getStickerTags(stickerId: string): Tag[] {
    return this.tagRepo.getForSticker(stickerId);
  }
}
