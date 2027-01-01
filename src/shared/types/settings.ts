import type { ImageFormat, PlatformType } from './sticker';
import type { ExportPreset } from './platform';

/**
 * Five UI styles inspired by patterns used across popular large websites / design systems:
 *  - aurora  : dark aurora gradients (Stripe / Linear / Vercel style hero glow)
 *  - glass   : frosted glass layers (Apple Liquid Glass / Windows 11 Acrylic)
 *  - minimal : clean light minimalism (Notion / Google Workspace / Stripe Dashboard)
 *  - bento   : warm bento-box tiles (Apple / Samsung / Google feature bento)
 *  - brutal  : neo-brutalist bold borders & hard shadows (Gumroad / Figma style)
 */
export const UI_THEME_IDS = ['aurora', 'glass', 'minimal', 'bento', 'brutal'] as const;
export type UiThemeId = typeof UI_THEME_IDS[number];

/** Legacy values ('dark' / 'light' / unknown) are mapped onto the new five themes. */
export function normalizeThemeId(value: unknown): UiThemeId {
  if (value === 'light') return 'minimal';
  if (typeof value === 'string' && (UI_THEME_IDS as readonly string[]).includes(value)) {
    return value as UiThemeId;
  }
  return 'aurora';
}

export interface AppSettings {
  theme: UiThemeId;
  defaultExportPreset: ExportPreset;
  jpegQuality: number;
  webpQuality: number;
  lastImportPlatform: PlatformType;
  lastExportDir: string;
  /** Internal: whether legacy auto-saved export dirs have been cleared (v1.2.1+) */
  exportDirMigrated?: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'aurora',
  defaultExportPreset: 'generic',
  jpegQuality: 85,
  webpQuality: 80,
  lastImportPlatform: 'generic',
  lastExportDir: '',
};

export type { ImageFormat };
