import type { IPlatformAdapter } from '@shared/types/platform';
import type { PlatformType } from '@shared/types/sticker';

class AdapterRegistry {
  private adapters: Map<PlatformType, IPlatformAdapter> = new Map();

  register(adapter: IPlatformAdapter): void {
    this.adapters.set(adapter.platform, adapter);
  }

  get(type: PlatformType): IPlatformAdapter | undefined {
    return this.adapters.get(type);
  }

  detect(filePath: string): IPlatformAdapter | null {
    for (const adapter of this.adapters.values()) {
      if (adapter.canHandle(filePath)) {
        return adapter;
      }
    }
    return this.adapters.get('generic') || null;
  }

  listAll(): IPlatformAdapter[] {
    return Array.from(this.adapters.values());
  }

  getSupportedPlatforms(): PlatformType[] {
    return Array.from(this.adapters.keys());
  }
}

export const adapterRegistry = new AdapterRegistry();
