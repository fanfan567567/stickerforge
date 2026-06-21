import type { PlatformType } from '../types/sticker';
import type { IPlatformAdapter } from '../types/platform';

export interface PlatformMeta {
  type: PlatformType;
  displayName: string;
  icon: string;
  description: string;
  defaultExportFormats: string[];
}

export const PLATFORM_META: Record<PlatformType, PlatformMeta> = {
  wechat: {
    type: 'wechat',
    displayName: '微信',
    icon: 'wechat',
    description: '微信自定义表情包目录',
    defaultExportFormats: ['gif', 'png'],
  },
  telegram: {
    type: 'telegram',
    displayName: 'Telegram',
    icon: 'telegram',
    description: 'Telegram 贴纸 (WebP/TGS/WebM)',
    defaultExportFormats: ['webp', 'png', 'webm'],
  },
  qq: {
    type: 'qq',
    displayName: 'QQ',
    icon: 'qq',
    description: 'QQ 表情包目录',
    defaultExportFormats: ['gif', 'png'],
  },
  discord: {
    type: 'discord',
    displayName: 'Discord',
    icon: 'discord',
    description: 'Discord 贴纸 (APNG/PNG)',
    defaultExportFormats: ['apng', 'png'],
  },
  generic: {
    type: 'generic',
    displayName: '通用',
    icon: 'generic',
    description: '通用图片文件导入',
    defaultExportFormats: ['png', 'gif', 'webp'],
  },
};
