import { describe, it, expect, beforeAll } from 'vitest';
import { mkdtempSync, writeFileSync, existsSync, rmSync, mkdirSync, statSync, readFileSync, readdirSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { createCipheriv, createDecipheriv, createHash } from 'crypto';
import sharp from 'sharp';
import { v7 as uuidv7 } from 'uuid';
import { getDb, saveDb } from '../src/main/db';
import { ensureDirs, PATHS } from '../src/main/utils/paths';
import { StickerService } from '../src/main/services/sticker.service';
import { CollectionService } from '../src/main/services/collection.service';
import { ImportService } from '../src/main/services/import.service';
import { ExportService } from '../src/main/services/export.service';
import { ConversionService } from '../src/main/services/conversion.service';
import { registerAdapters } from '../src/main/adapters';
import { detectFormatFromFile } from '../src/main/processing/format-detector';

const USER_DATA = join(tmpdir(), 'stickerforge-test-userdata');

describe('services end-to-end', () => {
  let srcDir: string;
  let outDir: string;
  let stickerService: StickerService;
  let collectionService: CollectionService;
  let importService: ImportService;
  let exportService: ExportService;
  let conversionService: ConversionService;
  let importedIds: string[] = [];

  beforeAll(async () => {
    rmSync(join(USER_DATA, 'stickerforge'), { recursive: true, force: true });
    const db = await getDb();
    ensureDirs();
    registerAdapters();
    stickerService = new StickerService(db);
    collectionService = new CollectionService(db);
    importService = new ImportService(db);
    exportService = new ExportService(db);
    conversionService = new ConversionService(db);

    srcDir = mkdtempSync(join(tmpdir(), 'sf-src-'));
    outDir = mkdtempSync(join(tmpdir(), 'sf-out-'));

    // png
    await sharp({ create: { width: 80, height: 80, channels: 4, background: { r: 250, g: 200, b: 50, alpha: 1 } } })
      .png().toFile(join(srcDir, 'happy.png'));
    // gif (animated 2 frames)
    const frames = await Promise.all([
      sharp({ create: { width: 60, height: 60, channels: 4, background: { r: 255, g: 0, b: 0, alpha: 1 } } }).png().toBuffer(),
      sharp({ create: { width: 60, height: 60, channels: 4, background: { r: 0, g: 0, b: 255, alpha: 1 } } }).png().toBuffer(),
    ]);
    const gifBuf = await sharp(frames, { join: { animated: true } }).gif({ delay: [100, 100], loop: 0 }).toBuffer();
    writeFileSync(join(srcDir, 'dance.gif'), gifBuf);
    // webp static
    await sharp({ create: { width: 50, height: 40, channels: 4, background: { r: 20, g: 120, b: 220, alpha: 1 } } })
      .webp().toFile(join(srcDir, 'ok.webp'));
    // jpg
    await sharp({ create: { width: 90, height: 90, channels: 4, background: { r: 30, g: 30, b: 30, alpha: 1 } } })
      .jpeg().toFile(join(srcDir, 'dark.jpg'));
    // junk file should be skipped
    writeFileSync(join(srcDir, 'readme.txt'), 'hello');
  });

  it('imports a folder, dedupes and tracks progress', async () => {
    const events: number[] = [];
    importService.onProgress(e => events.push(e.current));
    const summary = await importService.importFromPaths([srcDir], 'generic');
    expect(summary.total).toBe(4);
    expect(summary.imported).toBe(4);
    expect(summary.duplicates).toBe(0);
    expect(summary.failed).toBe(0);
    expect(summary.importedIds).toHaveLength(4);
    expect(events.length).toBeGreaterThanOrEqual(4);
    importedIds = summary.importedIds;

    // re-import → all duplicates
    const again = await importService.importFromPaths([srcDir], 'generic');
    expect(again.imported).toBe(0);
    expect(again.duplicates).toBe(4);

    const stats = stickerService.getStickerStats();
    expect(stats.total).toBe(4);
    expect(stats.animated).toBe(1);

    const gif = stickerService.getStickers({ offset: 0, limit: 10 }).items.find(s => s.name === 'dance');
    expect(gif?.isAnimated).toBe(true);
    expect(gif?.frameCount).toBe(2);
    expect(existsSync(gif!.filePath)).toBe(true);
    expect(existsSync(gif!.thumbnailPath)).toBe(true);
    expect(stickerService.getStickerById(gif!.id)?.format).toBe('gif');
  });

  it('filters by search, format, animation and tags', async () => {
    expect(stickerService.searchStickers('happy').length).toBe(1);
    const animated = stickerService.getStickers({ offset: 0, limit: 10, isAnimated: true });
    expect(animated.total).toBe(1);
    const pngs = stickerService.getStickers({ offset: 0, limit: 10, format: 'png' });
    expect(pngs.total).toBe(1);

    const first = importedIds[0];
    const tag = stickerService.createTag({ name: '猫猫' });
    const same = stickerService.createTag({ name: '猫猫' });
    expect(same.id).toBe(tag.id);
    stickerService.setStickerTags(first, [tag.id]);
    expect(stickerService.getStickerTags(first).map(t => t.name)).toContain('猫猫');
    expect(stickerService.getStickers({ offset: 0, limit: 10, tagId: tag.id }).total).toBe(1);
  });

  it('manages collections with sticker membership', async () => {
    const parent = collectionService.createCollection({ name: '常用' });
    const child = collectionService.createCollection({ name: '猫猫', parentId: parent.id });
    collectionService.addStickersToCollection(importedIds.slice(0, 2), child.id);

    const tree = collectionService.getCollectionTree();
    expect(tree).toHaveLength(1);
    expect(tree[0].children[0].stickerCount).toBe(2);

    const inChild = stickerService.getStickers({ offset: 0, limit: 10, collectionId: child.id });
    expect(inChild.total).toBe(2);

    collectionService.removeStickersFromCollection([importedIds[0]], child.id);
    expect(stickerService.getStickers({ offset: 0, limit: 10, collectionId: child.id }).total).toBe(1);

    collectionService.updateCollection(child.id, { name: '猫猫2' });
    expect(collectionService.getCollectionTree()[0].children[0].name).toBe('猫猫2');

    // deleting parent cascades to children
    collectionService.deleteCollection(parent.id);
    expect(collectionService.getCollections()).toHaveLength(0);
    saveDb();
  });

  it('exports with platform presets', async () => {
    const genericDir = join(outDir, 'generic');
    const generic = await exportService.export({ stickerIds: importedIds, outputDir: genericDir, preset: 'generic' });
    expect(generic.exported).toBe(4);
    expect(generic.failed).toBe(0);
    for (const item of generic.items) expect(existsSync(item.outputPath!)).toBe(true);

    const wechatDir = join(outDir, 'wechat');
    const wechat = await exportService.export({ stickerIds: importedIds, outputDir: wechatDir, preset: 'wechat' });
    expect(wechat.exported).toBe(4);
    for (const item of wechat.items) {
      const fmt = detectFormatFromFile(item.outputPath!);
      expect(['gif', 'png', 'jpg', 'jpeg']).toContain(fmt);
    }

    const tgDir = join(outDir, 'telegram');
    const tg = await exportService.export({ stickerIds: importedIds, outputDir: tgDir, preset: 'telegram' });
    expect(tg.exported).toBe(4);
    for (const item of tg.items) {
      expect(detectFormatFromFile(item.outputPath!)).toBe('webp');
      expect(statSync(item.outputPath!).size).toBeLessThanOrEqual(512 * 1024);
    }

    const dcDir = join(outDir, 'discord');
    const dc = await exportService.export({ stickerIds: importedIds, outputDir: dcDir, preset: 'discord' });
    expect(dc.exported).toBe(4);
    for (const item of dc.items) {
      const fmt = detectFormatFromFile(item.outputPath!);
      expect(['png', 'apng']).toContain(fmt);
      expect(statSync(item.outputPath!).size).toBeLessThanOrEqual(512 * 1024);
    }

    // Popular platforms added in v1.5.0
    const xhsDir = join(outDir, 'xiaohongshu');
    const xhs = await exportService.export({ stickerIds: importedIds, outputDir: xhsDir, preset: 'xiaohongshu' });
    expect(xhs.exported).toBe(4);
    for (const item of xhs.items) {
      expect(['gif', 'png']).toContain(detectFormatFromFile(item.outputPath!));
      expect(statSync(item.outputPath!).size).toBeLessThanOrEqual(2 * 1024 * 1024);
    }

    const waDir = join(outDir, 'whatsapp');
    const wa = await exportService.export({ stickerIds: importedIds, outputDir: waDir, preset: 'whatsapp' });
    expect(wa.exported).toBe(4);
    for (const item of wa.items) {
      expect(detectFormatFromFile(item.outputPath!)).toBe('webp');
      expect(statSync(item.outputPath!).size).toBeLessThanOrEqual(500 * 1024);
    }

    const lineDir = join(outDir, 'line');
    const line = await exportService.export({ stickerIds: importedIds, outputDir: lineDir, preset: 'line' });
    expect(line.exported).toBe(4);
    for (const item of line.items) {
      expect(['png', 'apng']).toContain(detectFormatFromFile(item.outputPath!));
      expect(statSync(item.outputPath!).size).toBeLessThanOrEqual(1024 * 1024);
    }

    const slackDir = join(outDir, 'slack');
    const slack = await exportService.export({ stickerIds: importedIds, outputDir: slackDir, preset: 'slack' });
    expect(slack.exported).toBe(4);
    for (const item of slack.items) {
      expect(['png', 'gif']).toContain(detectFormatFromFile(item.outputPath!));
      expect(statSync(item.outputPath!).size).toBeLessThanOrEqual(128 * 1024);
    }
  });

  it('exports into real QQ personal_emoji and WeChat 4.x Persist/Thumb folders', async () => {
    const stickerIds = stickerService.getStickers({ offset: 0, limit: 10 }).items.map(s => s.id);
    expect(stickerIds.length).toBeGreaterThan(0);

    // --- QQ: personal_emoji/Ori + sibling Thumb ---
    const qqEmojiRoot = join(outDir, 'qq-home', 'nt_qq', 'nt_data', 'Emoji', 'personal_emoji');
    const qqOri = join(qqEmojiRoot, 'Ori');
    const qqThumb = join(qqEmojiRoot, 'Thumb');
    mkdirSync(qqOri, { recursive: true });
    const qqRes = await exportService.export({ stickerIds: [stickerIds[0]], outputDir: qqOri, preset: 'qq' });
    expect(qqRes.failed).toBe(0);
    expect(qqRes.exported).toBe(1);
    const qqFile = readdirSync(qqOri).find(n => /^[0-9A-F]{32}\.jpg$/.test(n));
    expect(qqFile).toBeTruthy();
    const qqMd5 = qqFile!.split('.')[0];
    const qqFmt = detectFormatFromFile(join(qqOri, qqFile!));
    expect(['gif', 'png']).toContain(qqFmt);
    expect(existsSync(join(qqThumb, `${qqMd5}.png`))).toBe(true);
    // Re-exporting the same sticker should skip instead of duplicating
    const qqAgain = await exportService.export({ stickerIds: [stickerIds[0]], outputDir: qqOri, preset: 'qq' });
    expect(qqAgain.skipped).toBe(1);

    // --- WeChat 4.x: encrypted Persist/xx/<md5> + Thumb/xx/<md5>.thumb ---
    const code = '41461335';
    const wxAccount = join(outDir, 'xwechat_files', 'wxid_test_abcd');
    const wxEmo = join(wxAccount, 'business', 'emoticon');
    const wxPersist = join(wxEmo, 'Persist');
    mkdirSync(join(wxPersist, '00'), { recursive: true });
    mkdirSync(join(wxEmo, 'Thumb', '00'), { recursive: true });
    const kvDir = join(USER_DATA, 'Tencent', 'xwechat', 'net', 'kvcomm');
    mkdirSync(kvDir, { recursive: true });
    writeFileSync(join(kvDir, `key_${code}_svc.statistic`), '');
    const key = createHash('md5').update(`${code}wxid_testEMOTICON`).digest().subarray(0, 16);
    const samplePng = await sharp({ create: { width: 32, height: 32, channels: 4, background: { r: 1, g: 2, b: 3, alpha: 1 } } }).png().toBuffer();
    const sampleMd5 = createHash('md5').update(samplePng).digest('hex');
    const c = createCipheriv('aes-128-cbc', key, key);
    writeFileSync(join(wxPersist, '00', sampleMd5), Buffer.concat([c.update(samplePng), c.final()]));

    const wxRes = await exportService.export({ stickerIds: [stickerIds[0]], outputDir: wxPersist, preset: 'wechat' });
    expect(wxRes.failed).toBe(0);
    expect(wxRes.exported).toBe(1);
    const exportedPath = wxRes.items[0].outputPath!;
    expect(exportedPath.startsWith(wxPersist)).toBe(true);
    const md5 = exportedPath.slice(exportedPath.lastIndexOf('\\') + 1);
    expect(md5).toMatch(/^[0-9a-f]{32}$/);
    const enc = readFileSync(exportedPath);
    const d = createDecipheriv('aes-128-cbc', key, key);
    const plain = Buffer.concat([d.update(enc), d.final()]);
    expect(createHash('md5').update(plain).digest('hex')).toBe(md5);
    const isPng = plain.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
    const isGif = plain.subarray(0, 4).toString('latin1') === 'GIF8';
    expect(isPng || isGif).toBe(true);
    const thumbPath = join(wxEmo, 'Thumb', md5.slice(0, 2), `${md5}.thumb`);
    expect(existsSync(thumbPath)).toBe(true);
    const td = createDecipheriv('aes-128-cbc', key, key);
    const thumbPlain = Buffer.concat([td.update(readFileSync(thumbPath)), td.final()]);
    expect(thumbPlain.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))).toBe(true);
  });

  it('converts formats and returns output file', async () => {
    const pngSticker = stickerService.getStickers({ offset: 0, limit: 10, format: 'png' }).items[0];
    const res = await conversionService.convert(pngSticker, {
      stickerId: pngSticker.id,
      targetFormat: 'gif',
      outputDir: join(outDir, 'convert'),
      options: { maxWidth: 40, maxHeight: 40 },
    });
    expect(res.ok).toBe(true);
    expect(res.outputFormat).toBe('gif');
    expect(existsSync(res.outputPath!)).toBe(true);
    expect(detectFormatFromFile(res.outputPath!)).toBe('gif');
    expect(res.sizeAfter).toBeGreaterThan(0);
  });

  it('shows newly imported stickers first by default and sorts by usage when requested', async () => {
    stickerService.recordUsage([importedIds[2]]);
    stickerService.recordUsage([importedIds[2], importedIds[1]]);
    const byDefault = stickerService.getStickers({ offset: 0, limit: 10 });
    const recent = stickerService.getStickers({ offset: 0, limit: 10, sortBy: 'recent' });
    expect(recent.items).toHaveLength(4);
    expect(byDefault.items.map(s => s.id)).toEqual(recent.items.map(s => s.id));

    const byUsage = stickerService.getStickers({ offset: 0, limit: 10, sortBy: 'usage' });
    expect(byUsage.items[0].id).toBe(importedIds[2]);
    expect(byUsage.items[0].usageCount).toBe(2);
    expect(byUsage.items[0].lastUsedAt).toBeTruthy();
    expect(byUsage.items[1].id).toBe(importedIds[1]);
    expect(byUsage.items[1].usageCount).toBe(1);
    expect(byUsage.items[3].usageCount).toBe(0);
    saveDb();
  });

  it('deletes stickers and removes files from disk', async () => {
    const target = stickerService.getStickerById(importedIds[0])!;
    stickerService.deleteStickers([importedIds[0]]);
    expect(stickerService.getStickerById(importedIds[0])).toBeNull();
    expect(existsSync(target.filePath)).toBe(false);
    expect(existsSync(target.thumbnailPath)).toBe(false);
    expect(stickerService.getStickerStats().total).toBe(3);
  });
});
