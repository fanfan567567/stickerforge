import { existsSync } from 'fs';
import { basename, join } from 'path';
import { homedir } from 'os';
import { WeChatAdapter } from '../adapters/wechat.adapter';
import { QQAdapter } from '../adapters/qq.adapter';
import type { ExportPreset, ExportTargetInfo } from '@shared/types/platform';

function pathKey(p: string): string {
  return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
}

export function isWeChatV4PersistDir(dir: string): boolean {
  return pathKey(dir).endsWith('/business/emoticon/persist');
}

export function isQQPersonalOriDir(dir: string): boolean {
  const normalized = pathKey(dir);
  return normalized.endsWith('/emoji/personal_emoji/ori') || normalized.endsWith('/personal_emoji/ori');
}

/** Resolves the real local sticker folder for each platform preset on this computer. */
export function resolveExportTargets(): Record<ExportPreset, ExportTargetInfo> {
  const home = homedir();

  // --- WeChat: real business/emoticon/Persist folder (4.x) or CustomEmoticons (3.x) ---
  let wechatTarget: ExportTargetInfo;
  const wxPaths = WeChatAdapter.findDefaultPaths().filter(p => existsSync(p));
  const wxV4 = wxPaths.find(p => isWeChatV4PersistDir(p));
  const wxOld = wxPaths.find(p => /customemoticons$/i.test(p) || /customemotion$/i.test(p));
  if (wxV4) {
    wechatTarget = {
      preset: 'wechat',
      path: wxV4,
      isPlatformFolder: true,
      detected: true,
      mode: 'wechat4',
      note: '本机微信 4.x 的真实收藏表情原文件目录（business\\emoticon\\Persist），导出会按微信加密格式写入 Persist 原文件和 Thumb 缩略图；仅原文件备份，微信表情面板不会自动新增。',
    };
  } else if (wxOld) {
    wechatTarget = {
      preset: 'wechat',
      path: wxOld,
      isPlatformFolder: true,
      detected: true,
      mode: 'plain',
      note: '本机微信的真实自定义表情文件夹（CustomEmoticons），导出为 GIF / PNG 直接写入该文件夹。',
    };
  } else {
    wechatTarget = {
      preset: 'wechat',
      path: join(home, 'Downloads'),
      isPlatformFolder: false,
      detected: false,
      mode: 'plain',
      note: '未检测到本机微信收藏表情文件夹（请确认微信电脑版已登录过）。当前将导出到系统「下载」文件夹；登录微信后重新打开本窗口即可使用真实微信目录。',
    };
  }

  // --- QQ: real personal_emoji/Ori folder ---
  let qqTarget: ExportTargetInfo;
  const qqPaths = QQAdapter.findDefaultPaths().filter(p => existsSync(p));
  const qqOri = qqPaths.find(p => isQQPersonalOriDir(p)) || qqPaths.find(p => basename(p).toLowerCase() === 'ori');
  if (qqOri && isQQPersonalOriDir(qqOri)) {
    qqTarget = {
      preset: 'qq',
      path: qqOri,
      isPlatformFolder: true,
      detected: true,
      mode: 'qq-personal',
      note: '本机 QQ 的真实收藏表情原文件目录（personal_emoji\\Ori），导出会写入 MD5 原文件和同级 Thumb 缩略图；仅原文件备份，QQ 收藏列表由账号管理，不会自动新增。',
    };
  } else {
    qqTarget = {
      preset: 'qq',
      path: join(home, 'Downloads'),
      isPlatformFolder: false,
      detected: false,
      mode: 'plain',
      note: '未检测到本机 QQ 收藏表情文件夹（请确认 QQ 已登录过）。当前将导出到系统「下载」文件夹；登录 QQ 后重新打开本窗口即可使用真实 QQ 目录。',
    };
  }

  const genericTarget: ExportTargetInfo = {
    preset: 'generic',
    path: join(home, 'Pictures'),
    isPlatformFolder: false,
    detected: existsSync(join(home, 'Pictures')),
    mode: 'plain',
    note: '通用原图（保留原始格式与动画）导出到系统「图片」文件夹，不再创建软件专属文件夹。',
  };

  const telegramTarget: ExportTargetInfo = {
    preset: 'telegram',
    path: join(home, 'Downloads'),
    isPlatformFolder: false,
    detected: false,
    mode: 'plain',
    note: 'Telegram 桌面版没有可直接写入的本地贴纸明文字文件夹（贴纸保存在加密缓存/云端），已导出为 512px WebP 到系统「下载」文件夹，可手动上传到 Telegram 贴纸包。',
  };

  const discordTarget: ExportTargetInfo = {
    preset: 'discord',
    path: join(home, 'Downloads'),
    isPlatformFolder: false,
    detected: false,
    mode: 'plain',
    note: 'Discord 没有可直接写入的本机贴纸文件夹（贴纸保存在云端），已导出为 320px PNG/APNG 到系统「下载」文件夹，可手动上传到 Discord。',
  };

  const cloudTarget = (preset: ExportPreset, label: string, formatNote: string): ExportTargetInfo => ({
    preset,
    path: join(home, 'Downloads', 'StickerForge', label),
    isPlatformFolder: false,
    detected: false,
    mode: 'plain',
    note: `该平台不提供可直接写入的本地表情文件夹，已按 ${formatNote} 导出到系统「下载」\\StickerForge\\${label}，可在 ${label} 内手动添加 / 上传表情。`,
  });

  return {
    generic: genericTarget,
    wechat: wechatTarget,
    qq: qqTarget,
    xiaohongshu: cloudTarget('xiaohongshu', '小红书', '512px GIF / PNG（≤2MB）'),
    weibo: cloudTarget('weibo', '微博', '240px GIF / PNG（≤1MB）'),
    douyin: cloudTarget('douyin', '抖音', '360px GIF / PNG（≤1MB）'),
    bilibili: cloudTarget('bilibili', '哔哩哔哩', '360px GIF / PNG（≤1MB）'),
    dingtalk: cloudTarget('dingtalk', '钉钉', '240px GIF / PNG（≤512KB）'),
    feishu: cloudTarget('feishu', '飞书', '240px GIF / PNG（≤512KB）'),
    telegram: telegramTarget,
    whatsapp: cloudTarget('whatsapp', 'WhatsApp', '512px WebP（静态 ≤100KB / 动态 ≤500KB）'),
    line: cloudTarget('line', 'LINE', '320px PNG / APNG（≤1MB）'),
    slack: cloudTarget('slack', 'Slack', '128px PNG / GIF（≤128KB）'),
    discord: discordTarget,
  };
}

export function resolveExportTarget(preset: ExportPreset): ExportTargetInfo {
  const all = resolveExportTargets();
  return all[preset] || all.generic;
}
