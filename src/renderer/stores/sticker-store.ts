import { create } from 'zustand';
import type { Sticker, FilterOpts } from '@shared/types/sticker';

const PAGE_SIZE = 100;

interface StickerState {
  stickers: Sticker[];
  total: number;
  loading: boolean;
  loadingMore: boolean;
  selectedIds: string[];
  filter: FilterOpts;
  query: string;
  /** Increments whenever the data set changes, used to trigger re-renders in other views */
  revision: number;

  fetchStickers: (reset?: boolean) => Promise<void>;
  loadMore: () => Promise<void>;
  setFilter: (patch: Partial<FilterOpts>, reset?: boolean) => void;
  setQuery: (query: string) => Promise<void>;
  refresh: () => Promise<void>;
  selectSticker: (id: string, multi?: boolean) => void;
  setSelection: (ids: string[]) => void;
  selectAll: () => void;
  clearSelection: () => void;
  deleteStickers: (ids: string[]) => Promise<void>;
  removeSticker: (id: string) => void;
  updateLocalSticker: (sticker: Sticker) => void;
  resetFilters: () => void;
}

export const useStickerStore = create<StickerState>((set, get) => ({
  stickers: [],
  total: 0,
  loading: false,
  loadingMore: false,
  selectedIds: [],
  filter: { sortBy: 'recent' },
  query: '',
  revision: 0,

  fetchStickers: async (reset = true) => {
    const { filter, query, stickers, selectedIds } = get();
    if (reset) set({ loading: true });
    else set({ loadingMore: true });
    try {
      if (query.trim()) {
        const results = await window.api.searchStickers(query.trim(), filter);
        set({
          stickers: results,
          total: results.length,
          loading: false,
          loadingMore: false,
          revision: get().revision + 1,
        });
      } else {
        const offset = reset ? 0 : stickers.length;
        const result = await window.api.getStickers({ offset, limit: PAGE_SIZE, ...filter });
        const merged = reset ? result.items : [...stickers, ...result.items];
        const validIds = new Set(merged.map(s => s.id));
        set({
          stickers: merged,
          total: result.total,
          loading: false,
          loadingMore: false,
          selectedIds: reset ? selectedIds.filter(id => validIds.has(id)) : selectedIds,
          revision: get().revision + 1,
        });
      }
    } catch (err) {
      console.error('fetchStickers failed', err);
      set({ loading: false, loadingMore: false });
    }
  },

  loadMore: async () => {
    const { loading, loadingMore, stickers, total, query } = get();
    if (loading || loadingMore || query.trim()) return;
    if (stickers.length >= total) return;
    await get().fetchStickers(false);
  },

  setFilter: (patch, reset = true) => {
    set({ filter: { ...get().filter, ...patch } });
    if (reset) void get().fetchStickers(true);
  },

  resetFilters: () => {
    set({ filter: { sortBy: get().filter.sortBy || 'recent' }, query: '' });
    void get().fetchStickers(true);
  },

  setQuery: async (query) => {
    set({ query });
    await get().fetchStickers(true);
  },

  refresh: async () => {
    await get().fetchStickers(true);
  },

  selectSticker: (id, multi = false) => {
    const { selectedIds } = get();
    if (multi) {
      const next = selectedIds.includes(id)
        ? selectedIds.filter(s => s !== id)
        : [...selectedIds, id];
      set({ selectedIds: next });
    } else {
      set({ selectedIds: [id] });
    }
  },

  setSelection: (ids) => set({ selectedIds: ids }),
  selectAll: () => set({ selectedIds: get().stickers.map(s => s.id) }),
  clearSelection: () => set({ selectedIds: [] }),

  deleteStickers: async (ids) => {
    if (ids.length === 0) return;
    await window.api.deleteStickers(ids);
    const idSet = new Set(ids);
    const { stickers, total, selectedIds, revision } = get();
    set({
      stickers: stickers.filter(s => !idSet.has(s.id)),
      total: Math.max(0, total - (stickers.length - stickers.filter(s => !idSet.has(s.id)).length)),
      selectedIds: selectedIds.filter(id => !idSet.has(id)),
      revision: revision + 1,
    });
  },

  removeSticker: (id) => set({ selectedIds: get().selectedIds.filter(x => x !== id) }),

  updateLocalSticker: (sticker) => {
    set({
      stickers: get().stickers.map(s => (s.id === sticker.id ? sticker : s)),
    });
  },
}));
