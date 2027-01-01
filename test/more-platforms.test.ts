import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { adapterRegistry, registerAdapters } from '../src/main/adapters';
import { PLATFORM_META, PLATFORM_ORDER, EXPORT_PRESETS, EXPORT_PRESET_ORDER } from '../src/shared/constants/platforms';
import { resolveExportTargets } from '../src/main/services/export-targets';

const NEW_PLATFORMS = ['xiaohongshu', 'weibo', 'douyin', 'bilibili', 'dingtalk', 'feishu', 'whatsapp', 'line', 'slack'] as const;

describe('popular platform options (v1.5.0)', () => {
  let root: string;

  beforeAll(() => {
    registerAdapters();
    root = mkdtempSync(join(tmpdir(), 'sf-platforms-'));
    mkdirSync(join(root, '微博表情包'), { recursive: true });
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(120, 1)]);
    writeFileSync(join(root, '微博表情包', '1.png'), png);
    writeFileSync(join(root, '微博表情包', '2.gif'), Buffer.from('GIF89a' + '0'.repeat(64)));
  });

  afterAll(() => {
    try { rmSync(root, { recursive: true, force: true }); } catch { /* ignore */ }
  });

  it('registers import adapters and metadata for every new platform', () => {
    for (const p of NEW_PLATFORMS) {
      expect(PLATFORM_ORDER).toContain(p);
      expect(EXPORT_PRESET_ORDER).toContain(p);
      expect(PLATFORM_META[p].displayName.length).toBeGreaterThan(0);
      expect(EXPORT_PRESETS[p].maxDimension).toBeGreaterThan(0);
      const adapter = adapterRegistry.get(p);
      expect(adapter).toBeTruthy();
      expect(adapter!.platform).toBe(p);
    }
  });

  it('scans a platform-named folder with the platform adapter', async () => {
    const adapter = adapterRegistry.get('weibo')!;
    const res = await adapter.scan(join(root, '微博表情包'));
    expect(res.files).toHaveLength(2);
    for (const f of res.files) expect(f.format).toBeTruthy();
  });

  it('resolves export destinations for new platforms', () => {
    const targets = resolveExportTargets();
    for (const p of NEW_PLATFORMS) {
      expect(targets[p]).toBeTruthy();
      expect(targets[p].path.toLowerCase()).toContain('stickerforge');
      expect(targets[p].isPlatformFolder).toBe(false);
    }
  });
});
