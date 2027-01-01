import type { Database } from 'sql.js';
import { unlinkSync, existsSync } from 'fs';
import { resolve, sep } from 'path';
import { StickerRepository } from '../db/repositories/sticker.repo';
import { TagRepository } from '../db/repositories/tag.repo';
import { importFile } from '../processing/pipeline';
import { PATHS } from '../utils/paths';
import type { Sticker, CreateStickerDTO, PaginationOpts, FilterOpts, PaginatedResult, PlatformType } from '@shared/types/sticker';
import type { Tag, CreateTagDTO } from '@shared/types/tag';

function safeUnlink(filePath: string | null | undefined): void {
  if (!filePath) return;
  try {
    const resolved = resolve(filePath);
    const base = resolve(PATHS.base);
    if (resolved.startsWith(base + sep) && existsSync(resolved)) {
      unlinkSync(resolved);
    }
  } catch { /* ignore */ }
}

export class StickerService {
  readonly stickerRepo: StickerRepository;
  private tagRepo: TagRepository;

  constructor(db: Database) {
    this.stickerRepo = new StickerRepository(db);
    this.tagRepo = new TagRepository(db);
  }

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
    const stickers = this.stickerRepo.findByIds(ids);
    this.stickerRepo.deleteMany(ids);
    for (const s of stickers) {
      safeUnlink(s.filePath);
      safeUnlink(s.thumbnailPath);
    }
  }

  searchStickers(query: string, opts?: FilterOpts): Sticker[] {
    return this.stickerRepo.search(query, opts);
  }

  getStickerStats() {
    return this.stickerRepo.getStats();
  }

  findByHash(hash: string): Sticker | null {
    return this.stickerRepo.findByHash(hash);
  }

  /** Records that the stickers were used (copied / sent / exported). */
  recordUsage(ids: string[]): void {
    this.stickerRepo.incrementUsage(ids);
  }

  // Import
  async importSticker(
    sourcePath: string,
    id: string,
    platform?: PlatformType,
    metadata?: Record<string, unknown>,
  ): Promise<Sticker> {
    const result = await importFile(sourcePath, id);
    const normalized = result.normalized;
    const originalFilename = normalized.metadata.originalFilename || sourcePath.split(/[\\/]/).pop() || '';
    const name = originalFilename.replace(/\.[^.]+$/, '').trim() || `表情_${id.slice(-4)}`;

    const dto: CreateStickerDTO & { id: string } = {
      id,
      name,
      filePath: result.filePath,
      originalName: originalFilename || undefined,
      format: result.format,
      width: normalized.frames[0].width,
      height: normalized.frames[0].height,
      isAnimated: normalized.isAnimated,
      frameCount: normalized.frames.length,
      durationMs: normalized.isAnimated ? normalized.durationMs : undefined,
      fileSize: result.fileSize,
      thumbnailPath: result.thumbnailPath,
      sourcePlatform: platform && platform !== 'generic' ? platform : undefined,
      fileHash: result.fileHash,
      metadataJson: JSON.stringify({ ...(metadata || {}), originalFilename }),
    };

    return this.stickerRepo.create(dto);
  }

  // Tags
  getTags(): Tag[] {
    return this.tagRepo.findAll();
  }

  createTag(data: CreateTagDTO): Tag {
    const existing = this.tagRepo.findByName(data.name.trim());
    if (existing) return existing;
    return this.tagRepo.create({ ...data, name: data.name.trim() });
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
