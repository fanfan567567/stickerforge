import { existsSync, readdirSync, statSync } from 'fs';
import type { Dirent } from 'fs';
import { basename, join, resolve } from 'path';
import { homedir } from 'os';
import { WeChatAdapter } from './wechat.adapter';
import { QQAdapter } from './qq.adapter';
import { DouyinAdapter } from './douyin.adapter';
import { PLATFORM_META } from '@shared/constants/platforms';
import type { DetectedStickerFolder } from '@shared/types/platform';
import type { PlatformType } from '@shared/types/sticker';

const IMAGE_EXT_RE = /\.(gif|png|apng|webp|jpe?g|bmp|avif)$/i;
/** Folder names that strongly suggest a sticker / emoji collection. */
const STICKER_NAME_HINT_RE = /(表情|表情包|贴纸|斗图|emoji|emoticon|sticker|stickers|meme|memes|reaction|gif)/i;

const SKIP_DIR_NAMES = new Set([
  'node_modules', '.git', '.svn', '.hg', '$recycle.bin', 'system volume information',
  'windows', 'program files', 'program files (x86)', 'programdata', 'appdata',
  'application data', 'local settings', 'tencent files', 'wechat files', 'xwechat_files',
  '.cache', '__pycache__', 'venv', '.venv', 'dist', 'build',
]);

function normKey(p: string): string {
  return resolve(p).replace(/[\\/]+$/, '').toLowerCase();
}

function isSkippedDir(dir: string): boolean {
  const base = basename(dir).toLowerCase();
  if (SKIP_DIR_NAMES.has(base)) return true;
  if (base.startsWith('.')) return true;
  return false;
}

/** Guesses which platform a folder belongs to from its path. */
export function guessPlatformFromPath(dir: string): PlatformType {
  const lower = dir.replace(/\\/g, '/').toLowerCase();
  if (/(^|\/)telegram[^/]*(\/|$)/.test(lower) || lower.includes('telegram desktop')) return 'telegram';
  if (/(^|\/)discord[^/]*(\/|$)/.test(lower)) return 'discord';
  if (lower.includes('xwechat_files') || lower.includes('wechat files') || lower.includes('customemoticons') || lower.includes('customemotion') || lower.includes('emoticon')) return 'wechat';
  if (lower.includes('personal_emoji') || lower.includes('customface') || lower.includes('nt_qq') || lower.includes('tencent files')) return 'qq';
  if (/小红书|xiaohongshu|rednote/.test(lower)) return 'xiaohongshu';
  if (/微博|weibo/.test(lower)) return 'weibo';
  if (/抖音|douyin|tiktok/.test(lower)) return 'douyin';
  if (/哔哩哔哩|b站|bilibili/.test(lower)) return 'bilibili';
  if (/钉钉|dingtalk/.test(lower)) return 'dingtalk';
  if (/飞书|feishu|lark/.test(lower)) return 'feishu';
  if (/whatsapp/.test(lower)) return 'whatsapp';
  if (/(^|[^a-z])line([^a-z]|$)|line表情|line贴纸|line ?stickers?|line_sticker/.test(lower)) return 'line';
  if (/(^|[^a-z])slack([^a-z]|$)/.test(lower)) return 'slack';
  return 'generic';
}

function countImagesFlat(dir: string, limit = 5000): number {
  let count = 0;
  try {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      if (count >= limit) break;
      if (e.isDirectory()) continue;
      const p = join(dir, e.name);
      try {
        if (IMAGE_EXT_RE.test(e.name) && statSync(p).size > 16) count++;
      } catch { /* ignore */ }
    }
  } catch { /* ignore */ }
  return count;
}

/** Counts images inside a folder tree (used when a folder name says it contains stickers). */
function countImagesRecursive(dir: string, depth: number, budget: { n: number }, limit = 5000): number {
  if (depth > 2 || budget.n >= limit) return 0;
  let count = 0;
  let entries: Dirent[];
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return 0;
  }
  for (const e of entries) {
    if (budget.n >= limit) break;
    const p = join(dir, e.name);
    if (e.isDirectory()) {
      if (isSkippedDir(p)) continue;
      count += countImagesRecursive(p, depth + 1, budget, limit);
    } else {
      try {
        if (IMAGE_EXT_RE.test(e.name) && statSync(p).size > 16) {
          count++;
          budget.n++;
        }
      } catch { /* ignore */ }
    }
  }
  return count;
}

export interface DetectFoldersOptions {
  /** Only return folders for this platform (from the import dialog's platform option). */
  platform?: PlatformType;
  /** Include logged-in WeChat / QQ sticker directories (default true). */
  includeLocalSources?: boolean;
  /** Override roots scanned recursively (used by tests). */
  scanRoots?: string[];
  /** Maximum recursion depth from each root (default 4). */
  maxDepth?: number;
  /** Maximum number of directories visited (default 3000). */
  maxDirs?: number;
  /** Time budget for the recursive scan in ms (default 4500). */
  deadlineMs?: number;
}

/**
 * Automatically detects where sticker folders live on this computer:
 *  - logged-in WeChat / QQ sticker directories (exact known locations)
 *  - folders under Desktop / Documents / Downloads / Pictures (and custom roots) whose name or
 *    contents indicate a sticker collection (generic / Telegram / Discord packs, etc.)
 */
export function detectStickerFolders(opts: DetectFoldersOptions = {}): DetectedStickerFolder[] {
  const includeLocal = opts.includeLocalSources !== false;
  const results: DetectedStickerFolder[] = [];
  const seen = new Set<string>();
  const knownPaths: string[] = [];

  const pushResult = (item: DetectedStickerFolder) => {
    const key = normKey(item.path);
    if (seen.has(key) || item.count <= 0) return;
    seen.add(key);
    results.push(item);
  };

  if (includeLocal) {
    for (const p of WeChatAdapter.findDefaultPaths()) {
      knownPaths.push(p);
      const count = WeChatAdapter.countStickers(p);
      const isV4 = p.replace(/\\/g, '/').toLowerCase().includes('/business/emoticon');
      pushResult({
        path: p,
        platform: 'wechat',
        displayName: PLATFORM_META.wechat.displayName,
        count,
        source: 'wechat',
        reason: isV4
          ? '微信 4.x 收藏表情原文件目录（Persist，加密存储，导入时自动解密）'
          : '微信自定义表情目录（CustomEmoticons）',
        known: true,
      });
    }
    for (const p of QQAdapter.findDefaultPaths()) {
      knownPaths.push(p);
      const count = QQAdapter.countStickers(p);
      pushResult({
        path: p,
        platform: 'qq',
        displayName: PLATFORM_META.qq.displayName,
        count,
        source: 'qq',
        reason: 'QQ 收藏表情原文件目录（personal_emoji\\Ori）',
        known: true,
      });
    }
    // Douyin PC has no user-visible favorites folder; extract cached emoji images from its client cache.
    for (const p of DouyinAdapter.findDefaultPaths()) {
      knownPaths.push(p);
      const count = DouyinAdapter.countStickers(p);
      pushResult({
        path: p,
        platform: 'douyin',
        displayName: PLATFORM_META.douyin.displayName,
        count,
        source: 'scan',
        reason: '抖音客户端缓存里已加载的表情/贴纸（已自动提取；没打开过的收藏需先在抖音私信表情面板翻一遍）',
        known: true,
      });
    }
  }

  const knownKeys = knownPaths.map(normKey);
  const insideKnown = (dir: string) => {
    const key = normKey(dir);
    return knownKeys.some(k => key === k || key.startsWith(k + '\\') || key.startsWith(k + '/') || k.startsWith(key + '\\') || k.startsWith(key + '/'));
  };

  const home = homedir();
  const roots = opts.scanRoots ?? [
    join(home, 'Desktop'),
    join(home, 'Documents'),
    join(home, 'Downloads'),
    join(home, 'Pictures'),
  ];
  const maxDepth = opts.maxDepth ?? 4;
  const maxDirs = opts.maxDirs ?? 3000;
  const deadline = Date.now() + (opts.deadlineMs ?? 4500);
  const visited = new Set<string>();
  let visitedCount = 0;
  const stack: Array<{ dir: string; depth: number }> = [];

  const enqueue = (dir: string, depth: number) => {
    const key = normKey(dir);
    if (visited.has(key)) return;
    if (insideKnown(dir)) return;
    if (isSkippedDir(dir)) return;
    stack.push({ dir, depth });
  };

  for (const root of roots) {
    if (!existsSync(root)) continue;
    try {
      if (!statSync(root).isDirectory()) continue;
    } catch { continue; }
    enqueue(root, 0);
  }

  while (stack.length > 0 && Date.now() <= deadline && visitedCount < maxDirs) {
    const { dir, depth } = stack.pop()!;
    const key = normKey(dir);
    if (visited.has(key)) continue;
    visited.add(key);
    visitedCount++;

    let entries: Dirent[];
    try {
      entries = readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }

    let directImages = 0;
    let directAnimated = 0;
    const subdirs: string[] = [];
    for (const e of entries) {
      if (e.isDirectory()) {
        subdirs.push(join(dir, e.name));
      } else if (IMAGE_EXT_RE.test(e.name)) {
        try {
          if (statSync(join(dir, e.name)).size > 16) {
            directImages++;
            if (/\.(gif|webp|apng)$/i.test(e.name)) directAnimated++;
          }
        } catch { /* ignore */ }
      }
    }

    const name = basename(dir);
    const lowerName = name.toLowerCase();
    const rootHint = STICKER_NAME_HINT_RE.test(name);
    const isScanRootLike = ['desktop', 'documents', 'downloads', 'pictures', 'onedrive'].includes(lowerName);
    const guessed = guessPlatformFromPath(dir);
    let count = 0;
    let reason = '';
    let recognised = false;

    if (rootHint) {
      count = countImagesRecursive(dir, 0, { n: 0 });
      recognised = count > 0;
      if (count > 0) reason = `文件夹名包含「${name}」，检测到 ${count} 张表情图片`;
    } else if (!isScanRootLike && ((guessed !== 'generic' && directImages >= 1) || directAnimated >= 3)) {
      count = directImages;
      recognised = true;
      reason = `检测到 ${count} 张图片（其中 ${directAnimated} 个动态图），可能是表情包文件夹`;
    }

    if (count > 0) {
      const platform = guessed;
      const source: DetectedStickerFolder['source'] =
        platform === 'wechat' ? 'wechat' : platform === 'qq' ? 'qq' : platform === 'telegram' ? 'telegram' : platform === 'discord' ? 'discord' : 'scan';
      pushResult({
        path: dir,
        platform,
        displayName: PLATFORM_META[platform].displayName,
        count,
        source,
        reason,
      });
      // A folder recognised as a sticker collection is reported as a whole; no need to also list sub-folders.
      if (recognised) continue;
    }

    if (depth < maxDepth) {
      for (const sub of subdirs) enqueue(sub, depth + 1);
    }
  }

  // Also check top-level folders directly inside the home directory (e.g. C:\Users\me\表情包).
  if (!opts.scanRoots && Date.now() <= deadline) {
    try {
      for (const e of readdirSync(home, { withFileTypes: true })) {
        if (!e.isDirectory()) continue;
        const p = join(home, e.name);
        if (roots.some(r => normKey(r) === normKey(p))) continue;
        if (isSkippedDir(p) || insideKnown(p)) continue;
        const hint = STICKER_NAME_HINT_RE.test(e.name);
        if (!hint) continue;
        const count = countImagesRecursive(p, 0, { n: 0 });
        if (count > 0) {
          const platform = guessPlatformFromPath(p);
          pushResult({
            path: p,
            platform,
            displayName: PLATFORM_META[platform].displayName,
            count,
            source: platform === 'wechat' ? 'wechat' : platform === 'qq' ? 'qq' : platform === 'telegram' ? 'telegram' : platform === 'discord' ? 'discord' : 'scan',
            reason: `文件夹名包含「${e.name}」，检测到 ${count} 张表情图片`,
          });
        }
      }
    } catch { /* ignore */ }
  }

  const filtered = opts.platform ? results.filter(r => r.platform === opts.platform) : results;
  return filtered.sort((a, b) => {
    if (!!b.known !== !!a.known) return b.known ? 1 : -1;
    return b.count - a.count;
  });
}
