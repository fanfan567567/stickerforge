import type { ImageFormat } from './sticker';

export interface AppSettings {
  general: GeneralSettings;
  processing: ProcessingSettings;
  storage: StorageSettings;
}

export interface GeneralSettings {
  language: 'zh-CN' | 'en-US';
  theme: 'light' | 'dark' | 'system';
  startMinimized: boolean;
  closeToTray: boolean;
}

export interface ProcessingSettings {
  defaultOutputFormat: ImageFormat;
  jpegQuality: number;
  gifColors: number;
  gifDithering: boolean;
  apngCompressionLevel: number;
  webpQuality: number;
  resizeMaxWidth: number;
  resizeMaxHeight: number;
  workerCount: number;
}

export interface StorageSettings {
  dataPath: string;
  maxCacheSizeMB: number;
  autoCleanTempDays: number;
}

export const DEFAULT_SETTINGS: AppSettings = {
  general: {
    language: 'zh-CN',
    theme: 'dark',
    startMinimized: false,
    closeToTray: true,
  },
  processing: {
    defaultOutputFormat: 'png',
    jpegQuality: 85,
    gifColors: 256,
    gifDithering: true,
    apngCompressionLevel: 6,
    webpQuality: 80,
    resizeMaxWidth: 0,
    resizeMaxHeight: 0,
    workerCount: 0,
  },
  storage: {
    dataPath: '',
    maxCacheSizeMB: 500,
    autoCleanTempDays: 7,
  },
};
