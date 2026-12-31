import { create } from 'zustand';
import type { AppSettings } from '@shared/types/settings';
import type { AppInfo } from '@shared/types/ipc';

interface UiState {
  viewMode: 'grid' | 'list';
  appInfo: AppInfo | null;
  settings: AppSettings | null;

  init: () => Promise<void>;
  setViewMode: (mode: 'grid' | 'list') => void;
  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
}

export const useUiStore = create<UiState>((set, get) => ({
  viewMode: 'grid',
  appInfo: null,
  settings: null,

  init: async () => {
    try {
      const [appInfo, settings] = await Promise.all([
        window.api.getAppInfo(),
        window.api.getSettings(),
      ]);
      set({ appInfo, settings });
    } catch (err) {
      console.error('init failed', err);
    }
  },

  setViewMode: (mode) => set({ viewMode: mode }),

  updateSettings: async (partial) => {
    const next = await window.api.updateSettings(partial);
    set({ settings: next });
  },
}));

export function useSettings(): AppSettings | null {
  return useUiStore(s => s.settings);
}
