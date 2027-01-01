import { existsSync } from 'fs';
import { resolve } from 'path';

function normalize(p: string): string {
  return resolve(p).replace(/[\\/]+$/, '').toLowerCase();
}

/**
 * Clears stale or conflicting export directories:
 *  - empty / non-existent paths fall back to the default exports folder
 *  - the app's own exports root (or folders inside it) is cleared so the per-preset
 *    sub-folder (通用原图 / 微信QQ表情 / Telegram贴纸 / Discord贴纸) is always used.
 * Older versions (v1.1.0) wrote the exports root into `lastExportDir` on every export,
 * which made later versions export straight into `exports/` instead of `exports/通用原图`.
 */
export function sanitizeExportDir(dir: string | undefined, exportsRoot: string): string {
  const value = (dir || '').trim();
  if (!value) return '';
  if (!existsSync(value)) return '';
  const target = normalize(value);
  const root = normalize(exportsRoot);
  if (target === root || target.startsWith(root + '\\') || target.startsWith(root + '/')) return '';
  return value;
}
