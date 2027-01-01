import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { detectStickerFolders, guessPlatformFromPath } from '../src/main/adapters/folder-scanner';

describe('sticker folder auto detection', () => {
  let root: string;
  const png = Buffer.alloc(128, 1);
  const gif = Buffer.from('GIF89a' + '0'.repeat(64));

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), 'sf-scan-'));
    // 1) Chinese named folder with nested pack folders
    const emojiRoot = join(root, '表情包', '日常');
    mkdirSync(emojiRoot, { recursive: true });
    mkdirSync(join(root, '表情包', '猫咪'), { recursive: true });
    writeFileSync(join(emojiRoot, 'a.png'), png);
    writeFileSync(join(emojiRoot, 'b.png'), png);
    writeFileSync(join(emojiRoot, 'c.png'), png);
    writeFileSync(join(root, '表情包', '猫咪', 'd.gif'), gif);
    // 2) Telegram-named pack folder
    const tg = join(root, 'telegram_stickers');
    mkdirSync(tg, { recursive: true });
    writeFileSync(join(tg, '1.webp'), png);
    writeFileSync(join(tg, '2.webp'), png);
    // 3) Unnamed folder with several animated images
    const random = join(root, 'random-pics');
    mkdirSync(random, { recursive: true });
    for (let i = 0; i < 4; i++) writeFileSync(join(random, `p${i}.gif`), gif);
    // 3b) Unnamed folder with only static photos should not be flagged
    const photos = join(root, 'screenshots');
    mkdirSync(photos, { recursive: true });
    for (let i = 0; i < 6; i++) writeFileSync(join(photos, `s${i}.png`), png);
    // 4) Empty folder should not be listed
    mkdirSync(join(root, 'empty-folder'), { recursive: true });
    // 5) Deep nested folder with a hint name
    const memes = join(root, 'nested', 'deep', 'memes');
    mkdirSync(memes, { recursive: true });
    writeFileSync(join(memes, 'm1.jpg'), png);
  });

  afterAll(() => {
    try { rmSync(root, { recursive: true, force: true }); } catch { /* ignore */ }
  });

  it('detects sticker folders across platforms with counts and reasons', () => {
    const found = detectStickerFolders({ includeLocalSources: false, scanRoots: [root], maxDepth: 4 });
    const paths = found.map(f => f.path);
    const emoji = found.find(f => f.path === join(root, '表情包'));
    expect(emoji).toBeTruthy();
    expect(emoji?.count).toBe(4);
    expect(emoji?.platform).toBe('generic');

    const tg = found.find(f => f.path === join(root, 'telegram_stickers'));
    expect(tg?.platform).toBe('telegram');
    expect(tg?.count).toBe(2);

    const random = found.find(f => f.path === join(root, 'random-pics'));
    expect(random?.count).toBe(4);

    const memes = found.find(f => f.path === join(root, 'nested', 'deep', 'memes'));
    expect(memes?.count).toBe(1);

    expect(paths.some(p => p.includes('empty-folder'))).toBe(false);
    // Static-photo-only unnamed folders are not reported as sticker packs
    expect(paths.some(p => p.includes('screenshots'))).toBe(false);
    // Should not also report nested children of an already-detected sticker folder
    expect(paths.some(p => p.endsWith(join('表情包', '日常')))).toBe(false);
  });

  it('filters detected folders by platform option', () => {
    const tgOnly = detectStickerFolders({ platform: 'telegram', includeLocalSources: false, scanRoots: [root] });
    expect(tgOnly.length).toBe(1);
    expect(tgOnly[0].platform).toBe('telegram');

    const discordOnly = detectStickerFolders({ platform: 'discord', includeLocalSources: false, scanRoots: [root] });
    expect(discordOnly.length).toBe(0);

    const wechatOnly = detectStickerFolders({ platform: 'wechat', includeLocalSources: false, scanRoots: [root] });
    expect(wechatOnly.length).toBe(0);
  });

  it('guesses platforms from folder paths', () => {
    expect(guessPlatformFromPath('C:/Users/me/Documents/xwechat_files/wxid_x/business/emoticon')).toBe('wechat');
    expect(guessPlatformFromPath('C:/Users/me/Documents/Tencent Files/123/nt_qq/nt_data/Emoji/personal_emoji/Ori')).toBe('qq');
    expect(guessPlatformFromPath('D:/packs/Telegram Desktop/stickers')).toBe('telegram');
    expect(guessPlatformFromPath('D:/packs/Discord Stickers')).toBe('discord');
    expect(guessPlatformFromPath('D:/我的表情包')).toBe('generic');
    expect(guessPlatformFromPath('D:/素材/小红书表情包')).toBe('xiaohongshu');
    expect(guessPlatformFromPath('D:/素材/微博斗图')).toBe('weibo');
    expect(guessPlatformFromPath('D:/素材/抖音表情')).toBe('douyin');
    expect(guessPlatformFromPath('D:/素材/哔哩哔哩表情包')).toBe('bilibili');
    expect(guessPlatformFromPath('D:/素材/钉钉表情')).toBe('dingtalk');
    expect(guessPlatformFromPath('D:/素材/飞书表情')).toBe('feishu');
    expect(guessPlatformFromPath('D:/packs/WhatsApp Stickers')).toBe('whatsapp');
    expect(guessPlatformFromPath('D:/packs/LINE Stickers')).toBe('line');
    expect(guessPlatformFromPath('D:/packs/Slack Emoji')).toBe('slack');
  });
});
