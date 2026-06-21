import { adapterRegistry } from './adapter-registry';
import { GenericAdapter } from './generic.adapter';
import { WeChatAdapter } from './wechat.adapter';
import { TelegramAdapter } from './telegram.adapter';
import { QQAdapter } from './qq.adapter';
import { DiscordAdapter } from './discord.adapter';

export function registerAdapters(): void {
  adapterRegistry.register(new GenericAdapter());
  adapterRegistry.register(new WeChatAdapter());
  adapterRegistry.register(new TelegramAdapter());
  adapterRegistry.register(new QQAdapter());
  adapterRegistry.register(new DiscordAdapter());
}

export { adapterRegistry } from './adapter-registry';
export { BasePlatformAdapter } from './base.adapter';
