import type { PlatformType } from '../types/sticker';
import type { ExportPreset, ExportPresetMeta } from '../types/platform';

export interface PlatformMeta {
  type: PlatformType;
  displayName: string;
  description: string;
  /** Folder names that hint the import directory belongs to this platform */
  keywords: string[];
}

export const PLATFORM_META: Record<PlatformType, PlatformMeta> = {
  generic: {
    type: 'generic',
    displayName: '通用图片',
    description: '任意图片 / 动图文件或文件夹（PNG / GIF / WebP / APNG / JPG 等）',
    keywords: [],
  },
  wechat: {
    type: 'wechat',
    displayName: '微信',
    description: '微信 4.x 收藏表情（原文件在 business\\emoticon\\Persist，加密存储，导入时自动解密，动态 wxgf 转为 GIF）',
    keywords: ['customemoticons', 'wechat', 'xwechat_files', 'business', 'emoticon', 'persist'],
  },
  qq: {
    type: 'qq',
    displayName: 'QQ',
    description: 'QQ 收藏表情（原文件在 nt_qq\\nt_data\\Emoji\\personal_emoji\\Ori，旧版为 CustomFace）',
    keywords: ['customface', 'qq', 'tencent', 'personal_emoji', 'nt_qq'],
  },
  telegram: {
    type: 'telegram',
    displayName: 'Telegram',
    description: 'Telegram 贴纸包目录（WebP，文件名可解析对应 emoji）',
    keywords: ['telegram', 'sticker'],
  },
  discord: {
    type: 'discord',
    displayName: 'Discord',
    description: 'Discord 贴纸目录（PNG / APNG / GIF）',
    keywords: ['discord'],
  },
};

export const PLATFORM_ORDER: PlatformType[] = ['generic', 'wechat', 'qq', 'telegram', 'discord'];

export const EXPORT_PRESETS: Record<ExportPreset, ExportPresetMeta> = {
  generic: {
    id: 'generic',
    displayName: '通用原图',
    description: '原样复制，保留原始格式与动画，适合备份或发给朋友',
    animatedFormat: 'gif',
    staticFormat: 'png',
    maxDimension: 0,
    maxBytes: 0,
    copyOriginal: true,
  },
  wechat: {
    id: 'wechat',
    displayName: '微信',
    description: '动图转 GIF、静态转 PNG，写入本机微信真实收藏表情目录（4.x 按 Persist/Thumb 加密格式写入）',
    animatedFormat: 'gif',
    staticFormat: 'png',
    maxDimension: 0,
    maxBytes: 0,
  },
  qq: {
    id: 'qq',
    displayName: 'QQ 收藏表情',
    description: '动图转 GIF、静态转 PNG，写入本机 QQ 真实收藏表情目录 personal_emoji\\Ori，并生成 Thumb 缩略图',
    animatedFormat: 'gif',
    staticFormat: 'png',
    maxDimension: 0,
    maxBytes: 0,
  },
  telegram: {
    id: 'telegram',
    displayName: 'Telegram 贴纸',
    description: '512px WebP 静态贴纸，≤512KB，含透明通道',
    animatedFormat: 'webp',
    staticFormat: 'webp',
    maxDimension: 512,
    maxBytes: 512 * 1024,
  },
  discord: {
    id: 'discord',
    displayName: 'Discord 贴纸',
    description: '320px PNG / APNG，≤512KB，适配 Discord 贴纸规格',
    animatedFormat: 'apng',
    staticFormat: 'png',
    maxDimension: 320,
    maxBytes: 512 * 1024,
  },
};

export const EXPORT_PRESET_ORDER: ExportPreset[] = ['generic', 'wechat', 'qq', 'telegram', 'discord'];

/** Legacy names from older versions; kept only for cleaning up old settings/tests. */
export const EXPORT_PRESET_FOLDERS: Record<ExportPreset, string> = {
  generic: '通用原图',
  wechat: '微信QQ表情',
  qq: 'QQ收藏表情',
  telegram: 'Telegram贴纸',
  discord: 'Discord贴纸',
};
