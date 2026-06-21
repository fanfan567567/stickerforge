import { create } from 'zustand';
import type { Sticker, PaginatedResult, FilterOpts } from '@shared/types/sticker';

interface StickerState {
  stickers: Sticker[];
  total: number;
  loading: boolean;
  selectedIds: string[];
  filter: FilterOpts;
  offset: number;
  limit: number;

  fetchStickers: () => Promise<void>;
  loadMore: () => Promise<void>;
  searchStickers: (query: string) => Promise<void>;
  setFilter: (filter: Partial<FilterOpts>) => void;
  selectSticker: (id: string, multi?: boolean) => void;
  selectAll: () => void;
  clearSelection: () => void;
  deleteStickers: (ids: string[]) => Promise<void>;
  refresh: () => Promise<void>;
}

export const useStickerStore = create<StickerState>((set, get) => ({
  stickers: [],
  total: 0,
  loading: false,
  selectedIds: [],
  filter: {},
  offset: 0,
  limit: 50,

  fetchStickers: async () => {
    set({ loading: true, offset: 0 });
    try {
      const result: PaginatedResult<Sticker> = await window.api.getStickers({
        offset: 0,
        limit: get().limit,
        ...get().filter,
      });
      set({ stickers: result.items, total: result.total, loading: false });
    } catch {
      set({ loading: false });
    }
  },

  loadMore: async () => {
    const { offset, limit, stickers, filter, loading } = get();
    if (loading || stickers.length >= get().total) return;
    set({ loading: true });
    try {
      const result: PaginatedResult<Sticker> = await window.api.getStickers({
        offset: offset + limit,
        limit,
        ...filter,
      });
      set({
        stickers: [...stickers, ...result.items],
        total: result.total,
        offset: offset + limit,
        loading: false,
      });
    } catch {
      set({ loading: false });
    }
  },

  searchStickers: async (query: string) => {
    set({ loading: true });
    try {
      const results = await window.api.searchStickers(query);
      set({ stickers: results, total: results.length, loading: false });
    } catch {
      set({ loading: false });
    }
  },

  setFilter: (filter: Partial<FilterOpts>) => {
    set({ filter: { ...get().filter, ...filter } });
    get().fetchStickers();
  },

  selectSticker: (id: string, multi = false) => {
    const { selectedIds } = get();
    if (multi) {
      const newIds = selectedIds.includes(id)
        ? selectedIds.filter(s => s !== id)
        : [...selectedIds, id];
      set({ selectedIds: newIds });
    } else {
      set({ selectedIds: selectedIds.includes(id) && selectedIds.length === 1 ? [] : [id] });
    }
  },

  selectAll: () => {
    set({ selectedIds: get().stickers.map(s => s.id) });
  },

  clearSelection: () => set({ selectedIds: [] }),

  deleteStickers: async (ids: string[]) => {
    await window.api.deleteStickers(ids);
    get().refresh();
  },

  refresh: () => get().fetchStickers(),
}));
