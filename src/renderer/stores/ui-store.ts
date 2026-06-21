import { create } from 'zustand';

interface UiState {
  sidebarCollapsed: boolean;
  viewMode: 'grid' | 'list';
  detailPanelOpen: boolean;
  detailStickerId: string | null;
  importDialogOpen: boolean;
  exportDialogOpen: boolean;
  importProgress: { current: number; total: number } | null;
  conversionProgress: { jobId: string; progress: number } | null;

  toggleSidebar: () => void;
  setViewMode: (mode: 'grid' | 'list') => void;
  openDetailPanel: (stickerId: string) => void;
  closeDetailPanel: () => void;
  setImportDialogOpen: (open: boolean) => void;
  setExportDialogOpen: (open: boolean) => void;
  setImportProgress: (p: { current: number; total: number } | null) => void;
  setConversionProgress: (p: { jobId: string; progress: number } | null) => void;
}

export const useUiStore = create<UiState>((set) => ({
  sidebarCollapsed: false,
  viewMode: 'grid',
  detailPanelOpen: false,
  detailStickerId: null,
  importDialogOpen: false,
  exportDialogOpen: false,
  importProgress: null,
  conversionProgress: null,

  toggleSidebar: () => set(s => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setViewMode: (mode) => set({ viewMode: mode }),
  openDetailPanel: (stickerId) => set({ detailPanelOpen: true, detailStickerId: stickerId }),
  closeDetailPanel: () => set({ detailPanelOpen: false, detailStickerId: null }),
  setImportDialogOpen: (open) => set({ importDialogOpen: open }),
  setExportDialogOpen: (open) => set({ exportDialogOpen: open }),
  setImportProgress: (p) => set({ importProgress: p }),
  setConversionProgress: (p) => set({ conversionProgress: p }),
}));
