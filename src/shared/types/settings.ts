import type { ImageFormat } from './sticker';

export interface AppSettings {
  theme: 'dark' | 'light';
  defaultExportPreset: 'generic' | 'wechat' | 'telegram' | 'discord';
  jpegQuality: number;
  webpQuality: number;
  lastImportPlatform: 'generic' | 'wechat' | 'qq' | 'telegram' | 'discord';
  lastExportDir: string;
}

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'dark',
  defaultExportPreset: 'generic',
  jpegQuality: 85,
  webpQuality: 80,
  lastImportPlatform: 'generic',
  lastExportDir: '',
};

export type { ImageFormat };
