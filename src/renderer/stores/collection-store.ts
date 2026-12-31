import { create } from 'zustand';
import type { Collection, CollectionTreeNode, CreateCollectionDTO, UpdateCollectionDTO } from '@shared/types/collection';

interface CollectionState {
  collections: Collection[];
  tree: CollectionTreeNode[];
  loading: boolean;

  fetchCollections: () => Promise<void>;
  fetchTree: () => Promise<void>;
  createCollection: (data: CreateCollectionDTO) => Promise<Collection>;
  updateCollection: (id: string, data: UpdateCollectionDTO) => Promise<void>;
  deleteCollection: (id: string) => Promise<void>;
  addStickers: (stickerIds: string[], collectionId: string) => Promise<void>;
  removeStickers: (stickerIds: string[], collectionId: string) => Promise<void>;
}

export const useCollectionStore = create<CollectionState>((set, get) => ({
  collections: [],
  tree: [],
  loading: false,

  fetchCollections: async () => {
    try {
      const collections = await window.api.getCollections();
      set({ collections });
    } catch { /* ignore */ }
  },

  fetchTree: async () => {
    set({ loading: true });
    try {
      const [tree, collections] = await Promise.all([
        window.api.getCollectionTree(),
        window.api.getCollections(),
      ]);
      set({ tree, collections, loading: false });
    } catch {
      set({ loading: false });
    }
  },

  createCollection: async (data) => {
    const created = await window.api.createCollection(data);
    await get().fetchTree();
    return created;
  },

  updateCollection: async (id, data) => {
    await window.api.updateCollection(id, data);
    await get().fetchTree();
  },

  deleteCollection: async (id) => {
    await window.api.deleteCollection(id);
    await get().fetchTree();
  },

  addStickers: async (stickerIds, collectionId) => {
    await window.api.addStickersToCollection(stickerIds, collectionId);
    await get().fetchTree();
  },

  removeStickers: async (stickerIds, collectionId) => {
    await window.api.removeStickersFromCollection(stickerIds, collectionId);
    await get().fetchTree();
  },
}));
