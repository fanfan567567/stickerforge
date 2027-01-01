import { theme as antdTheme, type ThemeConfig } from 'antd';
import type { UiThemeId } from '@shared/types/settings';

export interface UiThemeMeta {
  id: UiThemeId;
  name: string;
  en: string;
  tagline: string;
  description: string;
  inspiredBy: string;
  isDark: boolean;
  primary: string;
  swatches: [string, string, string, string];
  preview: {
    appBg: string;
    panel: string;
    card: string;
    tile: string;
    accent: string;
    accent2: string;
    text: string;
    border: string;
  };
}

/**
 * Five popular web UI styles seen on large sites / design systems:
 * Apple Liquid Glass & Windows 11 Acrylic, Stripe / Linear / Vercel dark gradients,
 * Notion / Google minimal light, Apple / Samsung / Google bento grids, Gumroad / Figma
 * neo-brutalism. Each one is implemented as a full CSS variable palette + Ant Design tokens.
 */
export const UI_THEMES: UiThemeMeta[] = [
  {
    id: 'aurora',
    name: '极光暗夜',
    en: 'Aurora',
    tagline: '深色渐变 + 霓虹光晕',
    description: '深空底色叠紫/青极光渐变，卡片带柔和描边与发光焦点，适合长时间浏览大量表情。',
    inspiredBy: 'Stripe · Linear · Vercel 暗色官网',
    isDark: true,
    primary: '#7c5cff',
    swatches: ['#0b0b16', '#1a1a2e', '#7c5cff', '#22d3ee'],
    preview: { appBg: '#0b0b16', panel: '#141428', card: '#1d1d38', tile: '#26264a', accent: '#7c5cff', accent2: '#22d3ee', text: '#c3c7e8', border: '#3a3a68' },
  },
  {
    id: 'glass',
    name: '毛玻璃',
    en: 'Liquid Glass',
    tagline: '半透明磨砂 + 彩色背景',
    description: '彩色弥散背景上漂浮磨砂玻璃面板与卡片，大圆角、高模糊、细亮边，层次感强。',
    inspiredBy: 'Apple Liquid Glass · Windows 11 Acrylic',
    isDark: true,
    primary: '#38bdf8',
    swatches: ['#101a3a', '#38bdf8', '#f472b6', '#a78bfa'],
    preview: { appBg: 'linear-gradient(135deg,#0b1230,#1b2b63 48%,#3b1a68)', panel: 'rgba(255,255,255,0.14)', card: 'rgba(255,255,255,0.16)', tile: 'rgba(255,255,255,0.20)', accent: '#38bdf8', accent2: '#f472b6', text: '#f3f7ff', border: 'rgba(255,255,255,0.32)' },
  },
  {
    id: 'minimal',
    name: '极简白',
    en: 'Minimal',
    tagline: '留白 + 细线 + 克制蓝',
    description: '接近纯白的画布、1px 细边框和极淡阴影，信息清晰、专注内容，更接近效率工具。',
    inspiredBy: 'Notion · Google Workspace · Stripe Dashboard',
    isDark: false,
    primary: '#2563eb',
    swatches: ['#f7f7f5', '#ffffff', '#2563eb', '#e4e7ec'],
    preview: { appBg: '#f7f7f5', panel: '#ffffff', card: '#ffffff', tile: '#f2f4f7', accent: '#2563eb', accent2: '#e4e7ec', text: '#344054', border: '#e4e7ec' },
  },
  {
    id: 'bento',
    name: '便当盒',
    en: 'Bento',
    tagline: '暖色底 + 彩色圆角方块',
    description: '暖米色背景上的大圆角彩色卡片，像便当盒一样分格排布，活泼但依然整洁。',
    inspiredBy: 'Apple · Samsung · Google 便当盒布局',
    isDark: false,
    primary: '#ea580c',
    swatches: ['#f3efe6', '#ffffff', '#ea580c', '#0f766e'],
    preview: { appBg: '#f3efe6', panel: '#ffffff', card: '#fff1e6', tile: '#e6f7f4', accent: '#ea580c', accent2: '#0f766e', text: '#44403c', border: '#e6dfd3' },
  },
  {
    id: 'brutal',
    name: '新粗野',
    en: 'Neo-Brutal',
    tagline: '粗黑边 + 硬阴影 + 亮黄',
    description: '粗黑描边、偏移硬阴影和高饱和撞色，按钮像贴纸一样有冲击力，个性十足。',
    inspiredBy: 'Gumroad · Figma 风格新粗野主义',
    isDark: false,
    primary: '#111111',
    swatches: ['#fff8e7', '#ffd43b', '#ff90e8', '#111111'],
    preview: { appBg: '#fff8e7', panel: '#ffd43b', card: '#ffffff', tile: '#ff90e8', accent: '#ffd43b', accent2: '#111111', text: '#111111', border: '#111111' },
  },
];

export const DEFAULT_UI_THEME: UiThemeId = 'aurora';

export function getThemeMeta(id: UiThemeId): UiThemeMeta {
  return UI_THEMES.find(t => t.id === id) || UI_THEMES[0];
}

export function getAntdTheme(id: UiThemeId): ThemeConfig {
  switch (id) {
    case 'glass':
      return {
        algorithm: antdTheme.darkAlgorithm,
        token: {
          colorPrimary: '#38bdf8',
          colorInfo: '#38bdf8',
          colorLink: '#7dd3fc',
          colorBgLayout: '#0e1630',
          colorBgContainer: 'rgba(255, 255, 255, 0.11)',
          colorBgElevated: 'rgba(22, 34, 68, 0.92)',
          colorBgSpotlight: 'rgba(22, 34, 68, 0.95)',
          colorBorder: 'rgba(255, 255, 255, 0.22)',
          colorBorderSecondary: 'rgba(255, 255, 255, 0.12)',
          colorText: '#f3f7ff',
          colorTextSecondary: 'rgba(226, 236, 255, 0.78)',
          colorTextTertiary: 'rgba(210, 224, 255, 0.55)',
          borderRadius: 16,
          controlHeight: 36,
        },
        components: {
          Button: { borderRadius: 14, fontWeight: 600 },
          Card: { borderRadiusLG: 22 },
          Modal: { borderRadiusLG: 24, contentBg: 'rgba(20, 31, 62, 0.82)', headerBg: 'transparent' },
          Menu: { darkItemBg: 'transparent', darkSubMenuItemBg: 'transparent', darkItemSelectedBg: 'rgba(56, 189, 248, 0.24)', darkItemSelectedColor: '#ffffff', itemBorderRadius: 12 },
        },
      };
    case 'minimal':
      return {
        algorithm: antdTheme.defaultAlgorithm,
        token: {
          colorPrimary: '#2563eb',
          colorInfo: '#2563eb',
          colorLink: '#2563eb',
          colorBgLayout: '#f7f7f5',
          colorBgContainer: '#ffffff',
          colorBgElevated: '#ffffff',
          colorBorder: '#e4e7ec',
          colorBorderSecondary: '#eef0f3',
          colorText: '#101828',
          colorTextSecondary: '#475467',
          colorTextTertiary: '#667085',
          borderRadius: 8,
          controlHeight: 34,
        },
        components: {
          Button: { borderRadius: 8, primaryShadow: '0 1px 2px rgba(16,24,40,0.12)' },
          Card: { borderRadiusLG: 10 },
          Modal: { borderRadiusLG: 12 },
          Menu: { itemBg: 'transparent', subMenuItemBg: 'transparent', itemSelectedBg: 'rgba(37, 99, 235, 0.10)', itemSelectedColor: '#1d4ed8', itemBorderRadius: 8 },
        },
      };
    case 'bento':
      return {
        algorithm: antdTheme.defaultAlgorithm,
        token: {
          colorPrimary: '#ea580c',
          colorInfo: '#ea580c',
          colorLink: '#c2410c',
          colorBgLayout: '#f3efe6',
          colorBgContainer: '#ffffff',
          colorBgElevated: '#ffffff',
          colorBorder: '#e5ded1',
          colorBorderSecondary: '#efe9de',
          colorText: '#1c1917',
          colorTextSecondary: '#57534e',
          colorTextTertiary: '#78716c',
          borderRadius: 14,
          controlHeight: 38,
        },
        components: {
          Button: { borderRadius: 999, fontWeight: 600 },
          Card: { borderRadiusLG: 20 },
          Modal: { borderRadiusLG: 24 },
          Menu: { itemBg: 'transparent', subMenuItemBg: 'transparent', itemSelectedBg: 'rgba(234, 88, 12, 0.12)', itemSelectedColor: '#c2410c', itemBorderRadius: 14 },
        },
      };
    case 'brutal':
      return {
        algorithm: antdTheme.defaultAlgorithm,
        token: {
          colorPrimary: '#111111',
          colorInfo: '#2563eb',
          colorLink: '#111111',
          colorBgLayout: '#fff8e7',
          colorBgContainer: '#ffffff',
          colorBgElevated: '#ffffff',
          colorBorder: '#111111',
          colorBorderSecondary: '#111111',
          colorText: '#111111',
          colorTextSecondary: '#2f2f2f',
          colorTextTertiary: '#555555',
          borderRadius: 6,
          controlHeight: 36,
        },
        components: {
          Button: { borderRadius: 6, fontWeight: 700, primaryShadow: 'none' },
          Card: { borderRadiusLG: 10 },
          Modal: { borderRadiusLG: 12 },
          Menu: { itemBg: 'transparent', subMenuItemBg: 'transparent', itemSelectedBg: '#ffd43b', itemSelectedColor: '#111111', itemBorderRadius: 6, itemColor: '#111111' },
        },
      };
    case 'aurora':
    default:
      return {
        algorithm: antdTheme.darkAlgorithm,
        token: {
          colorPrimary: '#7c5cff',
          colorInfo: '#22d3ee',
          colorLink: '#9d8cff',
          colorBgLayout: '#0b0b16',
          colorBgContainer: '#141425',
          colorBgElevated: '#1a1a2f',
          colorBorder: '#2c2c4a',
          colorBorderSecondary: '#232340',
          colorText: '#eef0ff',
          colorTextSecondary: '#b8bce0',
          colorTextTertiary: '#7e83b0',
          borderRadius: 14,
          controlHeight: 36,
        },
        components: {
          Button: { borderRadius: 12, fontWeight: 600 },
          Card: { borderRadiusLG: 16 },
          Modal: { borderRadiusLG: 20, contentBg: '#161628', headerBg: 'transparent' },
          Menu: { darkItemBg: 'transparent', darkSubMenuItemBg: 'transparent', darkItemSelectedBg: 'rgba(124, 92, 255, 0.24)', darkItemSelectedColor: '#ffffff', itemBorderRadius: 10 },
        },
      };
  }
}
