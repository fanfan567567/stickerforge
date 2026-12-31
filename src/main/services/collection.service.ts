import type { Database } from 'sql.js';
import { CollectionRepository } from '../db/repositories/collection.repo';
import type { Collection, CreateCollectionDTO, UpdateCollectionDTO, CollectionTreeNode } from '@shared/types/collection';

export class CollectionService {
  private repo: CollectionRepository;

  constructor(db: Database) {
    this.repo = new CollectionRepository(db);
  }

  getCollections(): Collection[] {
    return this.repo.findAll();
  }

  getCollectionTree(): CollectionTreeNode[] {
    return this.repo.getTree();
  }

  createCollection(data: CreateCollectionDTO): Collection {
    return this.repo.create(data);
  }

  updateCollection(id: string, data: UpdateCollectionDTO): Collection | null {
    return this.repo.update(id, data);
  }

  deleteCollection(id: string): void {
    this.repo.delete(id);
  }

  addStickersToCollection(stickerIds: string[], collectionId: string): void {
    this.repo.addStickers(stickerIds, collectionId);
  }

  removeStickersFromCollection(stickerIds: string[], collectionId: string): void {
    this.repo.removeStickers(stickerIds, collectionId);
  }

  getStickerCollectionIds(stickerId: string): string[] {
    return this.repo.getStickerCollectionIds(stickerId);
  }

  getStickerIds(collectionId: string): string[] {
    return this.repo.getStickerIds(collectionId);
  }
}
