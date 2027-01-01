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
  xiaohongshu: {
    type: 'xiaohongshu',
    displayName: '小红书',
    description: '小红书表情包 / 评论配图：可导入本地图片文件夹并标记为小红书来源，导出为 GIF / PNG（512px，≤2MB）',
    keywords: ['小红书', 'xiaohongshu', 'rednote'],
  },
  weibo: {
    type: 'weibo',
    displayName: '微博',
    description: '微博表情包 / 配图：可导入本地文件夹，导出为微博常用的 240px GIF / PNG（≤1MB）',
    keywords: ['微博', 'weibo'],
  },
  douyin: {
    type: 'douyin',
    displayName: '抖音',
    description: '抖音表情包 / 评论配图：可导入本地文件夹，导出为 360px GIF / PNG（≤1MB）',
    keywords: ['抖音', 'douyin', 'tiktok'],
  },
  bilibili: {
    type: 'bilibili',
    displayName: '哔哩哔哩',
    description: '哔哩哔哩（B站）表情包 / 评论区配图：可导入本地文件夹，导出为 360px GIF / PNG（≤1MB）',
    keywords: ['哔哩哔哩', 'bilibili', 'b站'],
  },
  dingtalk: {
    type: 'dingtalk',
    displayName: '钉钉',
    description: '钉钉表情包 / 工作群斗图：可导入本地文件夹，导出为 240px GIF / PNG（≤512KB）',
    keywords: ['钉钉', 'dingtalk'],
  },
  feishu: {
    type: 'feishu',
    displayName: '飞书',
    description: '飞书表情包 / 工作群斗图：可导入本地文件夹，导出为 240px GIF / PNG（≤512KB）',
    keywords: ['飞书', 'feishu', 'lark'],
  },
  telegram: {
    type: 'telegram',
    displayName: 'Telegram',
    description: 'Telegram 贴纸包目录（WebP，文件名可解析对应 emoji）',
    keywords: ['telegram', 'sticker'],
  },
  whatsapp: {
    type: 'whatsapp',
    displayName: 'WhatsApp',
    description: 'WhatsApp 贴纸：512px WebP，静态 ≤100KB、动态 ≤500KB，可导入本地贴纸文件夹',
    keywords: ['whatsapp'],
  },
  line: {
    type: 'line',
    displayName: 'LINE',
    description: 'LINE 贴纸：PNG / APNG 动图，最大边 320px，≤1MB',
    keywords: ['line表情', 'line贴纸', 'line stickers', 'line_sticker', 'linesticker'],
  },
  slack: {
    type: 'slack',
    displayName: 'Slack',
    description: 'Slack 自定义表情：128px PNG / GIF，≤128KB',
    keywords: ['slack'],
  },
  discord: {
    type: 'discord',
    displayName: 'Discord',
    description: 'Discord 贴纸目录（PNG / APNG / GIF）',
    keywords: ['discord'],
  },
};

export const PLATFORM_ORDER: PlatformType[] = [
  'generic', 'wechat', 'qq', 'xiaohongshu', 'weibo', 'douyin', 'bilibili',
  'dingtalk', 'feishu', 'telegram', 'whatsapp', 'line', 'slack', 'discord',
];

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
    description: 'GIF/PNG，写入本机微信加密原文件目录（仅原文件备份，不会自动新增到微信表情面板）',
    animatedFormat: 'gif',
    staticFormat: 'png',
    maxDimension: 0,
    maxBytes: 0,
  },
  qq: {
    id: 'qq',
    displayName: 'QQ 收藏表情',
    description: 'GIF/PNG，按 QQ 规则写入本机 personal_emoji\\Ori（仅原文件备份，不会自动新增到 QQ 收藏）',
    animatedFormat: 'gif',
    staticFormat: 'png',
    maxDimension: 0,
    maxBytes: 0,
  },
  xiaohongshu: {
    id: 'xiaohongshu',
    displayName: '小红书',
    description: 'GIF / PNG，最大边 512px，≤2MB，适配小红书评论区 / 私信表情',
    animatedFormat: 'gif',
    staticFormat: 'png',
    maxDimension: 512,
    maxBytes: 2 * 1024 * 1024,
  },
  weibo: {
    id: 'weibo',
    displayName: '微博',
    description: 'GIF / PNG，240px，≤1MB，适配微博表情包',
    animatedFormat: 'gif',
    staticFormat: 'png',
    maxDimension: 240,
    maxBytes: 1024 * 1024,
  },
  douyin: {
    id: 'douyin',
    displayName: '抖音',
    description: 'GIF / PNG，360px，≤1MB，适配抖音评论 / 私信表情',
    animatedFormat: 'gif',
    staticFormat: 'png',
    maxDimension: 360,
    maxBytes: 1024 * 1024,
  },
  bilibili: {
    id: 'bilibili',
    displayName: '哔哩哔哩',
    description: 'GIF / PNG，360px，≤1MB，适配 B 站评论区表情',
    animatedFormat: 'gif',
    staticFormat: 'png',
    maxDimension: 360,
    maxBytes: 1024 * 1024,
  },
  dingtalk: {
    id: 'dingtalk',
    displayName: '钉钉',
    description: 'GIF / PNG，240px，≤512KB，适配钉钉聊天表情',
    animatedFormat: 'gif',
    staticFormat: 'png',
    maxDimension: 240,
    maxBytes: 512 * 1024,
  },
  feishu: {
    id: 'feishu',
    displayName: '飞书',
    description: 'GIF / PNG，240px，≤512KB，适配飞书聊天表情',
    animatedFormat: 'gif',
    staticFormat: 'png',
    maxDimension: 240,
    maxBytes: 512 * 1024,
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
  whatsapp: {
    id: 'whatsapp',
    displayName: 'WhatsApp 贴纸',
    description: '512px WebP，静态 ≤100KB / 动态 ≤500KB，适配 WhatsApp 贴纸',
    animatedFormat: 'webp',
    staticFormat: 'webp',
    maxDimension: 512,
    maxBytes: 500 * 1024,
    maxBytesStatic: 100 * 1024,
  },
  line: {
    id: 'line',
    displayName: 'LINE 贴纸',
    description: 'PNG / APNG 动图，最大边 320px，≤1MB，适配 LINE 贴纸规格',
    animatedFormat: 'apng',
    staticFormat: 'png',
    maxDimension: 320,
    maxBytes: 1024 * 1024,
  },
  slack: {
    id: 'slack',
    displayName: 'Slack 表情',
    description: '128px PNG / GIF，≤128KB，适配 Slack 自定义表情',
    animatedFormat: 'gif',
    staticFormat: 'png',
    maxDimension: 128,
    maxBytes: 128 * 1024,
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

export const EXPORT_PRESET_ORDER: ExportPreset[] = [
  'generic', 'wechat', 'qq', 'xiaohongshu', 'weibo', 'douyin', 'bilibili',
  'dingtalk', 'feishu', 'telegram', 'whatsapp', 'line', 'slack', 'discord',
];

/** Legacy names from older versions; kept only for cleaning up old settings/tests. */
export const EXPORT_PRESET_FOLDERS: Record<ExportPreset, string> = {
  generic: '通用原图',
  wechat: '微信QQ表情',
  qq: 'QQ收藏表情',
  xiaohongshu: '小红书',
  weibo: '微博',
  douyin: '抖音',
  bilibili: '哔哩哔哩',
  dingtalk: '钉钉',
  feishu: '飞书',
  telegram: 'Telegram贴纸',
  whatsapp: 'WhatsApp贴纸',
  line: 'LINE贴纸',
  slack: 'Slack表情',
  discord: 'Discord贴纸',
};
