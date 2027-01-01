import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { blobToBase64, extForMime } from './image';
import type { MobileSticker } from './db';

export type ShareOutcome = 'shared' | 'cancelled' | 'downloaded';

/**
 * Sends a sticker through Android's system share sheet (WeChat / QQ / friends...).
 * The file is written to app cache and exposed via Capacitor's FileProvider.
 */
export async function shareSticker(sticker: MobileSticker): Promise<ShareOutcome> {
  const ext = extForMime(sticker.mime);
  const fileName = `sticker-${sticker.id}.${ext}`;
  if (Capacitor.isNativePlatform()) {
    const base64 = await blobToBase64(sticker.blob);
    const written = await Filesystem.writeFile({
      path: `shared/${fileName}`,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    });
    try {
      await Share.share({
        title: sticker.name || '表情包',
        files: [written.uri],
        dialogTitle: '发送到微信 / QQ',
      });
      return 'shared';
    } catch (err: any) {
      const msg = String(err?.message || err || '').toLowerCase();
      if (msg.includes('cancel')) return 'cancelled';
      throw err;
    }
  }
  // Browser fallback (mobile web / development)
  const file = new File([sticker.blob], `${sticker.name || 'sticker'}.${ext}`, { type: sticker.mime || 'image/png' });
  const nav = navigator as any;
  if (nav.canShare && nav.canShare({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: sticker.name || '表情包', text: '来自 StickerForge 的表情包' });
      return 'shared';
    } catch (err: any) {
      if (String(err?.name || '').toLowerCase().includes('abort')) return 'cancelled';
      throw err;
    }
  }
  const url = URL.createObjectURL(sticker.blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${sticker.name || 'sticker'}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return 'downloaded';
}
