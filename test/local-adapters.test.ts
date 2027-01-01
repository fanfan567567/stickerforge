import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdirSync, mkdtempSync, writeFileSync, rmSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { tmpdir } from 'os';
import { createCipheriv, createHash } from 'crypto';
import sharp from 'sharp';
import { WeChatAdapter } from '../src/main/adapters/wechat.adapter';
import { QQAdapter } from '../src/main/adapters/qq.adapter';
import { discoverLocalSources } from '../src/main/adapters';

const USER_DATA = join(tmpdir(), 'stickerforge-test-userdata');
const CODE = '41461335';
const WXID_DIR = 'wxid_test_abcd';
const WXID_CLEAN = 'wxid_test';

function encrypt(buf: Buffer, key: Buffer): Buffer {
  const c = createCipheriv('aes-128-cbc', key, key);
  return Buffer.concat([c.update(buf), c.final()]);
}

describe('local WeChat / QQ adapters', () => {
  let fakeHome: string;
  let wxEmoDir: string;
  let qqOriDir: string;
  let wxMd5: string;
  let pngBuf: Buffer;
  const oldProfile = process.env.USERPROFILE;
  const oldHome = process.env.HOME;

  beforeAll(async () => {
    fakeHome = mkdtempSync(join(tmpdir(), 'sf-home-'));
    process.env.USERPROFILE = fakeHome;
    process.env.HOME = fakeHome;

    // --- WeChat 4.x fake account ---
    wxEmoDir = join(fakeHome, 'Documents', 'xwechat_files', WXID_DIR, 'business', 'emoticon');
    mkdirSync(join(wxEmoDir, 'Persist', 'ff'), { recursive: true });
    mkdirSync(join(wxEmoDir, 'Thumb'), { recursive: true });
    // kvcomm code marker under mocked appData (USER_DATA/Tencent/...)
    const kvDir = join(USER_DATA, 'Tencent', 'xwechat', 'net', 'kvcomm');
    mkdirSync(kvDir, { recursive: true });
    writeFileSync(join(kvDir, `key_${CODE}_abc.statistic`), '');

    const key = createHash('md5').update(`${CODE}${WXID_CLEAN}EMOTICON`).digest().subarray(0, 16);
    pngBuf = await sharp({ create: { width: 48, height: 48, channels: 4, background: { r: 10, g: 200, b: 120, alpha: 1 } } })
      .png().toBuffer();
    wxMd5 = createHash('md5').update('wx-sticker-1').digest('hex');
    writeFileSync(join(wxEmoDir, 'Persist', 'ff', wxMd5), encrypt(pngBuf, key));
    const thumbBuf = await sharp({ create: { width: 24, height: 24, channels: 4, background: { r: 200, g: 10, b: 10, alpha: 1 } } })
      .png().toBuffer();
    writeFileSync(join(wxEmoDir, 'Thumb', `${wxMd5}.thumb`), encrypt(thumbBuf, key));

    // --- QQ NT fake account: Ori + Thumb + emoji-recv ---
    const emojiRoot = join(fakeHome, 'Documents', 'Tencent Files', '3212876057', 'nt_qq', 'nt_data', 'Emoji');
    qqOriDir = join(emojiRoot, 'personal_emoji', 'Ori');
    mkdirSync(qqOriDir, { recursive: true });
    mkdirSync(join(emojiRoot, 'personal_emoji', 'Thumb'), { recursive: true });
    mkdirSync(join(emojiRoot, 'emoji-recv'), { recursive: true });
    const jpgBuf = await sharp({ create: { width: 40, height: 40, channels: 3, background: { r: 80, g: 90, b: 200 } } })
      .jpeg().toBuffer();
    writeFileSync(join(qqOriDir, 'abc.jpg'), jpgBuf);
    writeFileSync(join(emojiRoot, 'personal_emoji', 'Thumb', 'abc.png'), pngBuf);
    writeFileSync(join(emojiRoot, 'emoji-recv', 'recv.jpg'), jpgBuf);
  });

  afterAll(() => {
    if (oldProfile === undefined) delete process.env.USERPROFILE;
    else process.env.USERPROFILE = oldProfile;
    if (oldHome === undefined) delete process.env.HOME;
    else process.env.HOME = oldHome;
    try { rmSync(fakeHome, { recursive: true, force: true }); } catch { /* ignore */ }
  });

  it('discovers WeChat 4.x and QQ NT folders', () => {
    expect(WeChatAdapter.findDefaultPaths()).toContain(join(wxEmoDir, 'Persist'));
    const qqPaths = QQAdapter.findDefaultPaths();
    expect(qqPaths).toContain(qqOriDir);
    expect(qqPaths.some(p => p.endsWith('personal_emoji') && !p.endsWith('Ori'))).toBe(false);
  });

  it('decrypts WeChat 4.x encrypted emoticons offline', async () => {
    const progress: number[] = [];
    const res = await new WeChatAdapter().scan(wxEmoDir, (done) => progress.push(done));
    expect(res.files).toHaveLength(1);
    const f = res.files[0];
    expect(f.format).toBe('png');
    expect(f.metadata?.md5).toBe(wxMd5);
    expect(existsSync(f.path)).toBe(true);
    expect(readFileSync(f.path).equals(pngBuf)).toBe(true);
    expect(progress.length).toBeGreaterThanOrEqual(1);
  });

  it('scans QQ personal_emoji without duplicating Ori/Thumb', async () => {
    const adapter = new QQAdapter();
    const a = await adapter.scan(qqOriDir);
    expect(a.files).toHaveLength(1);
    const b = await adapter.scan(join(fakeHome, 'Documents', 'Tencent Files', '3212876057', 'nt_qq', 'nt_data', 'Emoji', 'personal_emoji'));
    expect(b.files).toHaveLength(1);
    const c = await adapter.scan(join(fakeHome, 'Documents', 'Tencent Files'));
    expect(c.files).toHaveLength(1);
  });

  it('discoverLocalSources reports counts for both platforms', () => {
    const sources = discoverLocalSources();
    const wx = sources.find(s => s.platform === 'wechat');
    const qq = sources.find(s => s.platform === 'qq');
    expect(wx?.available).toBe(true);
    expect(wx?.estimatedCount).toBe(1);
    expect(qq?.available).toBe(true);
    expect(qq?.estimatedCount).toBe(1);
  });
});
