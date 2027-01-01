import type { ImageFormat } from '@shared/types/sticker';

export function formatBytes(bytes: number | null | undefined): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}

export function formatDuration(ms: number | null | undefined): string {
  if (!ms || ms <= 0) return '-';
  if (ms < 1000) return `${ms} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '-';
  try {
    const d = new Date(iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z');
    if (isNaN(d.getTime())) return iso;
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch {
    return iso;
  }
}

export function formatLabel(format: ImageFormat | string): string {
  const f = String(format).toLowerCase();
  if (f === 'jpeg') return 'JPG';
  return f.toUpperCase();
}

export const thumbUrl = (id: string) => `sticker://thumb/${id}`;
export const mediaUrl = (id: string) => `sticker://media/${id}`;

export const FORMAT_FILTER_OPTIONS = [
  { value: '', label: '全部格式' },
  { value: 'gif', label: 'GIF' },
  { value: 'png', label: 'PNG' },
  { value: 'apng', label: 'APNG' },
  { value: 'webp', label: 'WebP' },
  { value: 'jpg', label: 'JPG' },
];

export const ANIMATED_FILTER_OPTIONS = [
  { value: '', label: '全部类型' },
  { value: 'animated', label: '动图' },
  { value: 'static', label: '静态' },
];

export const PLATFORM_FILTER_OPTIONS = [
  { value: '', label: '全部平台' },
  { value: 'wechat', label: '微信' },
  { value: 'qq', label: 'QQ' },
  { value: 'xiaohongshu', label: '小红书' },
  { value: 'weibo', label: '微博' },
  { value: 'douyin', label: '抖音' },
  { value: 'bilibili', label: '哔哩哔哩' },
  { value: 'dingtalk', label: '钉钉' },
  { value: 'feishu', label: '飞书' },
  { value: 'telegram', label: 'Telegram' },
  { value: 'whatsapp', label: 'WhatsApp' },
  { value: 'line', label: 'LINE' },
  { value: 'slack', label: 'Slack' },
  { value: 'discord', label: 'Discord' },
  { value: 'generic', label: '通用图片' },
];

export const SORT_OPTIONS = [
  { value: 'recent', label: '最近导入' },
  { value: 'usage', label: '按使用次数' },
  { value: 'oldest', label: '最早导入' },
  { value: 'name', label: '按名称' },
  { value: 'size', label: '按文件大小' },
];
