import { adapterRegistry } from './adapter-registry';
import { GenericAdapter } from './generic.adapter';
import { WeChatAdapter } from './wechat.adapter';
import { TelegramAdapter } from './telegram.adapter';
import { QQAdapter } from './qq.adapter';
import { DiscordAdapter } from './discord.adapter';
import { SimpleFolderAdapter } from './simple-folder.adapter';
import { DouyinAdapter } from './douyin.adapter';
import { PLATFORM_META } from '@shared/constants/platforms';
import type { PlatformType } from '@shared/types/sticker';
import type { LocalSourceInfo } from '@shared/types/platform';

const SIMPLE_FOLDER_PLATFORMS: PlatformType[] = [
  'xiaohongshu', 'weibo', 'bilibili', 'dingtalk', 'feishu', 'whatsapp', 'line', 'slack',
];

let registered = false;

export function registerAdapters(): void {
  if (registered) return;
  registered = true;
  adapterRegistry.register(new GenericAdapter());
  adapterRegistry.register(new WeChatAdapter());
  adapterRegistry.register(new TelegramAdapter());
  adapterRegistry.register(new QQAdapter());
  adapterRegistry.register(new DiscordAdapter());
  adapterRegistry.register(new DouyinAdapter());
  for (const platform of SIMPLE_FOLDER_PLATFORMS) {
    const meta = PLATFORM_META[platform];
    adapterRegistry.register(new SimpleFolderAdapter(platform, meta.displayName, meta.keywords));
  }
}

/** Returns found local directories that most likely contain stickers for the platform. */
export function findDefaultPaths(platform: PlatformType): string[] {
  registerAdapters();
  switch (platform) {
    case 'wechat': return WeChatAdapter.findDefaultPaths();
    case 'qq': return QQAdapter.findDefaultPaths();
    case 'douyin': return DouyinAdapter.findDefaultPaths();
    default: return [];
  }
}

/** Discovers logged-in WeChat / QQ sticker sources on this computer with estimated counts. */
export function discoverLocalSources(): LocalSourceInfo[] {
  registerAdapters();
  const result: LocalSourceInfo[] = [];

  const wxPaths = WeChatAdapter.findDefaultPaths();
  if (wxPaths.length > 0) {
    const count = wxPaths.reduce((sum, p) => sum + WeChatAdapter.countStickers(p), 0);
    const isV4 = wxPaths.some((p) => p.replace(/\\/g, '/').toLowerCase().includes('/business/emoticon'));
    result.push({
      platform: 'wechat',
      displayName: '微信',
      paths: wxPaths,
      estimatedCount: count,
      available: count > 0,
      note: isV4
        ? '已找到微信 4.x 收藏表情原文件目录 business\\emoticon\\Persist（加密存储），导入时自动解密并将动态表情转为 GIF'
        : '已找到微信自定义表情目录',
    });
  } else {
    result.push({
      platform: 'wechat',
      displayName: '微信',
      paths: [],
      estimatedCount: 0,
      available: false,
      note: '未找到微信表情目录，请确认微信已在电脑上登录过',
    });
  }

  const qqPaths = QQAdapter.findDefaultPaths();
  if (qqPaths.length > 0) {
    const count = qqPaths.reduce((sum, p) => sum + QQAdapter.countStickers(p), 0);
    result.push({
      platform: 'qq',
      displayName: 'QQ',
      paths: qqPaths,
      estimatedCount: count,
      available: count > 0,
      note: '已找到 QQ 收藏表情原文件目录 personal_emoji\\Ori',
    });
  } else {
    result.push({
      platform: 'qq',
      displayName: 'QQ',
      paths: [],
      estimatedCount: 0,
      available: false,
      note: '未找到 QQ 收藏表情目录，请确认 QQ 已在电脑上登录过',
    });
  }
  return result;
}

export { adapterRegistry } from './adapter-registry';
export { BasePlatformAdapter } from './base.adapter';
