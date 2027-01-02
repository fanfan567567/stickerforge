import React, { useEffect, useState } from 'react';
import { Typography, Card, Select, Slider, Button, Space, Tag, Descriptions, message } from 'antd';
import { FolderOpenOutlined, ReloadOutlined, InfoCircleOutlined, CheckCircleFilled, BgColorsOutlined } from '@ant-design/icons';
import { PLATFORM_META, PLATFORM_ORDER } from '@shared/constants/platforms';
import { normalizeThemeId } from '@shared/types/settings';
import type { ExportPreset, ExportTargetInfo } from '@shared/types/platform';
import { useUiStore } from '../stores/ui-store';
import { formatBytes, formatLabel } from '../utils/format';
import { UI_THEMES } from '../theme';

const SettingsPage: React.FC = () => {
  const { appInfo, settings, updateSettings, init } = useUiStore();
  const [stats, setStats] = useState<{ total: number; totalSize: number; animated: number; byFormat: Record<string, number> } | null>(null);
  const [exportTargets, setExportTargets] = useState<Partial<Record<ExportPreset, ExportTargetInfo>>>({});

  useEffect(() => {
    window.api.getStickerStats().then(setStats).catch(() => {});
  }, []);

  useEffect(() => {
    if (!settings) return;
    window.api.getExportTargets().then(res => setExportTargets(res || {})).catch(() => {});
  }, [settings?.defaultExportPreset]);

  const patch = async (partial: Parameters<typeof updateSettings>[0]) => {
    try {
      await updateSettings(partial);
    } catch (err: any) {
      message.error(err?.message || '保存设置失败');
    }
  };

  if (!settings) {
    return (
      <div className="page">
        <div className="page-body">
          <Card loading bordered={false} />
        </div>
      </div>
    );
  }

  const wechatTarget = exportTargets.wechat;
  const qqTarget = exportTargets.qq;

  return (
    <div className="page">
      <div className="page-title-row">
        <Typography.Title level={3} style={{ margin: 0 }}>设置</Typography.Title>
        <Button icon={<ReloadOutlined />} onClick={() => init()}>重新读取</Button>
      </div>

      <div className="page-body settings-scroll">
        <Space direction="vertical" size={16} style={{ width: '100%' }}>
          <Card
            title={<span><BgColorsOutlined style={{ marginRight: 6 }} />界面风格 · 5 种流行设计</span>}
            extra={<Tag color="blue">点击卡片立即切换</Tag>}
          >
            <div className="setting-desc" style={{ marginBottom: 10 }}>
              参考 Apple Liquid Glass、Stripe / Linear、Notion / Google、Apple Bento Grid 与 Gumroad 新粗野主义等大站常用风格，整套界面（背景、卡片、按钮、弹窗、侧边栏）会即时换肤并记住选择。标题栏右侧的小圆点也可以快速切换。
            </div>
            <div className="theme-grid">
              {UI_THEMES.map(t => {
                const active = normalizeThemeId(settings.theme) === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    className={`theme-card${active ? ' is-active' : ''}`}
                    onClick={() => patch({ theme: t.id })}
                    aria-pressed={active}
                  >
                    <div className="theme-card__preview" style={{ background: t.preview.appBg }}>
                      <div className="theme-card__preview-side" style={{ background: t.preview.panel, borderRight: `1px solid ${t.preview.border}` }}>
                        <div className="theme-card__preview-pill" style={{ background: t.preview.accent, width: '82%' }} />
                        <div className="theme-card__preview-pill" style={{ background: t.preview.text, opacity: 0.32, width: '68%' }} />
                        <div className="theme-card__preview-pill" style={{ background: t.preview.text, opacity: 0.32, width: '74%' }} />
                        <div className="theme-card__preview-pill" style={{ background: t.preview.text, opacity: 0.32, width: '56%' }} />
                      </div>
                      <div className="theme-card__preview-main">
                        <div className="theme-card__preview-bar" style={{ background: t.preview.text, opacity: 0.55 }} />
                        <div className="theme-card__preview-tiles">
                          {[t.preview.card, t.preview.tile, t.preview.card].map((bg, i) => (
                            <div
                              key={i}
                              className="theme-card__preview-tile"
                              style={{
                                background: bg,
                                border: t.id === 'brutal' ? '1.5px solid #111111' : `1px solid ${t.preview.border}`,
                                boxShadow: t.id === 'brutal' ? '2px 2px 0 #111111' : t.id === 'glass' ? '0 4px 10px rgba(0,0,0,0.18)' : 'none',
                                backdropFilter: t.id === 'glass' ? 'blur(6px)' : undefined,
                              }}
                            >
                              <span
                                className="theme-card__preview-dot"
                                style={{
                                  background: i === 1 ? t.preview.accent : t.preview.accent2,
                                  opacity: t.id === 'brutal' ? 1 : 0.85,
                                }}
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                    <div className="theme-card__head">
                      <span className="theme-card__name">{t.name}</span>
                      <span className="theme-card__en">{t.en}</span>
                    </div>
                    <div className="theme-card__tagline">{t.tagline}</div>
                    <div className="theme-card__desc">{t.description}</div>
                    <div className="theme-card__head" style={{ alignItems: 'center' }}>
                      <span className="theme-card__source">灵感：{t.inspiredBy}</span>
                      {active && <span className="theme-card__active-badge"><CheckCircleFilled />使用中</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </Card>

          <Card title="导入与发送">
            <div className="setting-row">
              <div>
                <div className="setting-label">默认导入平台</div>
                <div className="setting-desc">打开导入窗口时默认选中的来源平台</div>
              </div>
              <Select
                style={{ width: 220 }}
                value={settings.lastImportPlatform}
                onChange={v => patch({ lastImportPlatform: v })}
                options={PLATFORM_ORDER.map(p => ({ value: p, label: PLATFORM_META[p].displayName }))}
              />
            </div>
            <div className="setting-row">
              <div>
                <div className="setting-label">发送与收藏</div>
                <div className="setting-desc">
                  已移除「导出 / 发送到文件夹」功能。现在在表情库勾选一个或多个表情后，可直接用「发送到微信 / 发送到 QQ」批量发到当前聊天；也可用「批量添加到表情」通过 QQ 自带的批量导入一次性加入收藏表情。
                </div>
              </div>
            </div>
          </Card>

          <Card title="图片质量">
            <div className="setting-row">
              <div>
                <div className="setting-label">WebP 质量：{settings.webpQuality}</div>
                <div className="setting-desc">数值越高画质越好、体积越大</div>
              </div>
              <Slider
                style={{ width: 260 }}
                min={30}
                max={100}
                value={settings.webpQuality}
                onChange={v => useUiStore.setState(s => ({ settings: s.settings ? { ...s.settings, webpQuality: v } : s.settings }))}
                onChangeComplete={v => patch({ webpQuality: v })}
              />
            </div>
            <div className="setting-row">
              <div>
                <div className="setting-label">JPEG 质量：{settings.jpegQuality}</div>
                <div className="setting-desc">用于 JPG 静态表情转换</div>
              </div>
              <Slider
                style={{ width: 260 }}
                min={30}
                max={100}
                value={settings.jpegQuality}
                onChange={v => useUiStore.setState(s => ({ settings: s.settings ? { ...s.settings, jpegQuality: v } : s.settings }))}
                onChangeComplete={v => patch({ jpegQuality: v })}
              />
            </div>
          </Card>

          <Card title="本机微信 / QQ 收藏表情文件夹（仅用于自动检测导入）">
            <div className="setting-desc" style={{ marginBottom: 8 }}>这些是客户端真实保存收藏表情原文件的目录；软件只读取它们来导入表情库，不会向这里导出或发送文件。</div>
            <Descriptions column={1} size="small">
              <Descriptions.Item label="微信">
                <Space wrap>
                  <span className="mono" style={{ wordBreak: 'break-all' }}>{wechatTarget?.path || '未检测到'}</span>
                  <Tag color={wechatTarget?.isPlatformFolder ? 'green' : 'orange'}>
                    {wechatTarget?.isPlatformFolder ? '真实表情原文件目录' : '未检测到'}
                  </Tag>
                  {wechatTarget?.path && (
                    <Button size="small" icon={<FolderOpenOutlined />} onClick={() => window.api.openPath(wechatTarget.path)}>打开</Button>
                  )}
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label="QQ">
                <Space wrap>
                  <span className="mono" style={{ wordBreak: 'break-all' }}>{qqTarget?.path || '未检测到'}</span>
                  <Tag color={qqTarget?.isPlatformFolder ? 'green' : 'orange'}>
                    {qqTarget?.isPlatformFolder ? '真实表情原文件目录' : '未检测到'}
                  </Tag>
                  {qqTarget?.path && (
                    <Button size="small" icon={<FolderOpenOutlined />} onClick={() => window.api.openPath(qqTarget.path)}>打开</Button>
                  )}
                </Space>
              </Descriptions.Item>
            </Descriptions>
          </Card>

          <Card title="本地数据">
            <Descriptions column={1} size="small">
              <Descriptions.Item label="数据目录">
                <Space>
                  <span className="mono">{appInfo?.dataPath || '-'}</span>
                  <Button size="small" icon={<FolderOpenOutlined />} onClick={() => appInfo && window.api.openPath(appInfo.dataPath)}>打开</Button>
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label="表情包统计">
                {stats ? (
                  <Space wrap>
                    <span>共 {stats.total} 个 · 动图 {stats.animated} 个 · 占用 {formatBytes(stats.totalSize)}</span>
                    {Object.entries(stats.byFormat).map(([f, n]) => (
                      <Tag key={f}>{formatLabel(f)} × {String(n)}</Tag>
                    ))}
                  </Space>
                ) : '-'}
              </Descriptions.Item>
            </Descriptions>
          </Card>

          <Card title={<span><InfoCircleOutlined style={{ marginRight: 6 }} />关于 StickerForge</span>}>
            <Descriptions column={1} size="small">
              <Descriptions.Item label="版本">v{appInfo?.version || '1.11.2'}</Descriptions.Item>
              <Descriptions.Item label="功能">
                表情包导入 / 自动检测平台真实文件夹 / 分类 / 标签 / 制作表情（配字、纯文字斗图）/ 格式转换 / 批量直发微信·QQ / 批量添加到 QQ 收藏表情（支持实验性一键自动添加）
              </Descriptions.Item>
              <Descriptions.Item label="支持格式">GIF · PNG · APNG · WebP · JPG · BMP · TIFF · AVIF</Descriptions.Item>
              <Descriptions.Item label="数据存储">所有表情包和数据库仅保存在本机，不联网、不上传</Descriptions.Item>
              <Descriptions.Item label="快捷键">F12 打开调试面板；导入页可直接把图片或文件夹拖进窗口</Descriptions.Item>
            </Descriptions>
          </Card>
        </Space>
      </div>
    </div>
  );
};

export default SettingsPage;
