import React, { useEffect, useState } from 'react';
import { Typography, Card, Select, Slider, Button, Space, Tag, Descriptions, message } from 'antd';
import { FolderOpenOutlined, ReloadOutlined, InfoCircleOutlined } from '@ant-design/icons';
import { PLATFORM_META, PLATFORM_ORDER, EXPORT_PRESETS, EXPORT_PRESET_ORDER } from '@shared/constants/platforms';
import type { ExportPreset, ExportTargetInfo } from '@shared/types/platform';
import { useUiStore } from '../stores/ui-store';
import { formatBytes, formatLabel } from '../utils/format';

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

  const currentTarget = exportTargets[settings.defaultExportPreset];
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
          <Card title="导入与导出">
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
                <div className="setting-label">默认导出方案</div>
                <div className="setting-desc">导出窗口默认选中的目标平台</div>
              </div>
              <Select
                style={{ width: 220 }}
                value={settings.defaultExportPreset}
                onChange={v => patch({ defaultExportPreset: v })}
                options={EXPORT_PRESET_ORDER.map(p => ({ value: p, label: EXPORT_PRESETS[p].displayName }))}
              />
            </div>

            <div className="setting-row">
              <div style={{ minWidth: 0 }}>
                <div className="setting-label">
                  默认导出位置
                  {currentTarget?.isPlatformFolder && <Tag color="green" style={{ marginLeft: 8 }}>本机真实平台目录</Tag>}
                </div>
                <div className="setting-desc" style={{ wordBreak: 'break-all' }}>
                  {currentTarget?.path || '正在读取本机平台表情文件夹...'}
                </div>
                {currentTarget?.isPlatformFolder && (
                  <div className="setting-desc">文件导出到平台原文件目录仅用于备份；要在微信 / QQ 中直接使用，请勾选一个或多个表情后点「发送到微信 / QQ」，软件会逐个自动粘贴并回车发送到当前聊天，发送后右键图片「添加到表情」即可收藏。</div>
                )}
              </div>
              <Space>
                <Button
                  onClick={() => currentTarget?.path && window.api.openPath(currentTarget.path)}
                  disabled={!currentTarget?.path}
                >
                  打开文件夹
                </Button>
              </Space>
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
                <div className="setting-desc">用于 JPG 静态表情导出</div>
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

          <Card title="本机平台表情文件夹">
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
              <Descriptions.Item label="版本">v{appInfo?.version || '1.6.0'}</Descriptions.Item>
              <Descriptions.Item label="功能">
                表情包导入 / 自动检测平台真实文件夹 / 分类 / 标签 / 格式转换 / 微信·QQ·Telegram·Discord 规格导出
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
