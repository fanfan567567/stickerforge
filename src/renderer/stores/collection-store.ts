import { create } from 'zustand';
import type { Collection, CollectionTreeNode } from '@shared/types/collection';

interface CollectionState {
  collections: Collection[];
  tree: CollectionTreeNode[];
  loading: boolean;

  fetchCollections: () => Promise<void>;
  fetchTree: () => Promise<void>;
  createCollection: (data: any) => Promise<void>;
  updateCollection: (id: string, data: any) => Promise<void>;
  deleteCollection: (id: string) => Promise<void>;
  addStickers: (stickerIds: string[], collectionId: string) => Promise<void>;
  removeStickers: (stickerIds: string[], collectionId: string) => Promise<void>;
}

export const useCollectionStore = create<CollectionState>((set, get) => ({
  collections: [],
  tree: [],
  loading: false,

  fetchCollections: async () => {
    set({ loading: true });
    try {
      const collections = await window.api.getCollections();
      set({ collections, loading: false });
    } catch {
      set({ loading: false });
    }
  },

  fetchTree: async () => {
    try {
      const tree = await window.api.getCollectionTree();
      set({ tree });
    } catch {}
  },

  createCollection: async (data: any) => {
    await window.api.createCollection(data);
    get().fetchTree();
    get().fetchCollections();
  },

  updateCollection: async (id: string, data: any) => {
    await window.api.updateCollection(id, data);
    get().fetchTree();
    get().fetchCollections();
  },

  deleteCollection: async (id: string) => {
    await window.api.deleteCollection(id);
    get().fetchTree();
    get().fetchCollections();
  },

  addStickers: async (stickerIds: string[], collectionId: string) => {
    await window.api.addStickersToCollection(stickerIds, collectionId);
  },

  removeStickers: async (stickerIds: string[], collectionId: string) => {
    await window.api.removeStickersFromCollection(stickerIds, collectionId);
  },
}));
