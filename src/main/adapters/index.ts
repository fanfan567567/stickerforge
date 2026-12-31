import { adapterRegistry } from './adapter-registry';
import { GenericAdapter } from './generic.adapter';
import { WeChatAdapter } from './wechat.adapter';
import { TelegramAdapter } from './telegram.adapter';
import { QQAdapter } from './qq.adapter';
import { DiscordAdapter } from './discord.adapter';
import type { PlatformType } from '@shared/types/sticker';

let registered = false;

export function registerAdapters(): void {
  if (registered) return;
  registered = true;
  adapterRegistry.register(new GenericAdapter());
  adapterRegistry.register(new WeChatAdapter());
  adapterRegistry.register(new TelegramAdapter());
  adapterRegistry.register(new QQAdapter());
  adapterRegistry.register(new DiscordAdapter());
}

/** Returns found local directories that most likely contain stickers for the platform. */
export function findDefaultPaths(platform: PlatformType): string[] {
  registerAdapters();
  switch (platform) {
    case 'wechat': return WeChatAdapter.findDefaultPaths();
    case 'qq': return QQAdapter.findDefaultPaths();
    default: return [];
  }
}

export { adapterRegistry } from './adapter-registry';
export { BasePlatformAdapter } from './base.adapter';
