import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Radio, Button, Input, Progress, Alert, Typography, Tag, Space, message, Tooltip } from 'antd';
import { FolderOpenOutlined, ExportOutlined, CheckCircleOutlined, RollbackOutlined, WechatOutlined, QqOutlined } from '@ant-design/icons';
import { EXPORT_PRESETS, EXPORT_PRESET_ORDER } from '@shared/constants/platforms';
import type { ExportPreset, ExportSummary, ExportTargetInfo } from '@shared/types/platform';
import type { ExportProgressEvent } from '@shared/types/ipc';
import { useUiStore } from '../../stores/ui-store';

interface Props {
  open: boolean;
  onClose: () => void;
  stickerIds: string[];
}

const ExportModal: React.FC<Props> = ({ open, onClose, stickerIds }) => {
  const settings = useUiStore(s => s.settings);
  const updateSettings = useUiStore(s => s.updateSettings);

  const [preset, setPreset] = useState<ExportPreset>('generic');
  const [targets, setTargets] = useState<Partial<Record<ExportPreset, ExportTargetInfo>>>({});
  const [targetsLoading, setTargetsLoading] = useState(false);
  // Empty = use the real local platform folder resolved on this computer.
  const [customDir, setCustomDir] = useState('');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<ExportProgressEvent | null>(null);
  const [summary, setSummary] = useState<ExportSummary | null>(null);
  const [sending, setSending] = useState<'wechat' | 'qq' | null>(null);

  useEffect(() => {
    if (!open) return;
    setPreset(settings?.defaultExportPreset || 'generic');
    setCustomDir('');
    setRunning(false);
    setProgress(null);
    setSummary(null);
    setTargetsLoading(true);
    window.api.getExportTargets()
      .then(res => setTargets(res || {}))
      .catch(() => setTargets({}))
      .finally(() => setTargetsLoading(false));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const off = window.api.onExportProgress((evt: ExportProgressEvent) => setProgress(evt));
    return () => off();
  }, [open]);

  const target = targets[preset];
  const defaultDir = target?.path || '';
  const outputDir = customDir || defaultDir;
  const isCustomDir = !!customDir.trim() && customDir.trim() !== defaultDir;

  const pickDir = async () => {
    const dir = await window.api.openFolderDialog(outputDir || undefined);
    if (dir) setCustomDir(dir);
  };

  const handlePresetChange = (next: ExportPreset) => {
    setPreset(next);
    setCustomDir('');
    setSummary(null);
  };

  const handleExport = async () => {
    setRunning(true);
    setSummary(null);
    setProgress({ current: 0, total: stickerIds.length });
    try {
      const result = await window.api.exportStickers({
        stickerIds,
        outputDir: outputDir.trim(),
        preset,
      });
      setSummary(result);
      if (preset !== settings?.defaultExportPreset) void updateSettings({ defaultExportPreset: preset });
      if (result.exported > 0) {
        if (result.failed === 0) {
          const backupOnly = preset === 'wechat' || preset === 'qq';
          message.success({
            content: backupOnly
              ? `已备份 ${result.exported} 个原文件到：${result.outputDir}（不会自动加入收藏；请点下方「发送到微信 / 发送到 QQ」使用）`
              : `已导出 ${result.exported} 个文件到：${result.outputDir}`,
            duration: backupOnly ? 6 : 5,
          });
        } else {
          message.warning(`已导出 ${result.exported} 个，失败 ${result.failed} 个，位置：${result.outputDir}`);
        }
      } else if (result.failed > 0) {
        message.error(`导出失败：${result.failed} 个文件未能写入，请检查导出文件夹权限`);
      }
    } catch (err: any) {
      message.error(err?.message || '导出失败');
    } finally {
      setRunning(false);
    }
  };

  const handleSendTo = async (target: 'wechat' | 'qq') => {
    if (stickerIds.length !== 1) return;
    setSending(target);
    try {
      const res = await window.api.sendStickerToPlatform(stickerIds[0], target);
      if (res.ok) {
        if (res.focused) message.success({ content: res.note || '已复制并切换窗口，按 Ctrl+V 粘贴', duration: 5 });
        else message.info({ content: res.note || '已复制到剪贴板，请在聊天窗口粘贴', duration: 5 });
      } else {
        message.error(res.error || '发送失败');
      }
    } catch (err: any) {
      message.error(err?.message || '发送失败');
    } finally {
      setSending(null);
    }
  };

  const percent = useMemo(() => {
    if (!progress || !progress.total) return 0;
    return Math.min(100, Math.round((progress.current / progress.total) * 100));
  }, [progress]);

  const failedItems = summary?.items.filter(i => !i.ok) || [];
  const hints = summary?.items.filter(i => i.ok && i.message) || [];

  return (
    <Modal
      open={open}
      onCancel={() => { if (!running) onClose(); }}
      title={`导出 ${stickerIds.length} 个表情包`}
      width={660}
      styles={{ body: { maxHeight: '68vh', overflowY: 'auto', paddingRight: 6 } }}
      maskClosable={!running}
      footer={null}
      destroyOnClose
    >
      <div className="modal-section">
        <Typography.Text strong>1. 选择目标平台</Typography.Text>
        <Radio.Group
          value={preset}
          onChange={e => handlePresetChange(e.target.value)}
          disabled={running}
          style={{ width: '100%', marginTop: 8 }}
        >
          <div className="export-presets">
            {EXPORT_PRESET_ORDER.map(id => {
              const meta = EXPORT_PRESETS[id];
              return (
                <Radio key={id} value={id} className={`export-preset${preset === id ? ' is-active' : ''}`}>
                  <div className="export-preset__title">{meta.displayName}</div>
                  <div className="export-preset__desc">{meta.description}</div>
                </Radio>
              );
            })}
          </div>
        </Radio.Group>
      </div>

      <div className="modal-section">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Typography.Text strong>2. 仅备份到本机真实表情文件夹（不会加入平台收藏）</Typography.Text>
          {target?.isPlatformFolder && <Tag color="green">本机真实平台目录</Tag>}
          {(preset === 'wechat' || preset === 'qq') && <Tag color="orange">仅原文件备份，QQ / 微信不会显示</Tag>}
          {target && !target.isPlatformFolder && <Tag color="orange">未检测到平台目录，使用系统文件夹</Tag>}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <Input
            value={outputDir}
            onChange={e => setCustomDir(e.target.value)}
            placeholder={targetsLoading ? '正在读取本机平台表情文件夹...' : '请选择导出文件夹'}
            disabled={running}
          />
          <Button icon={<FolderOpenOutlined />} onClick={pickDir} disabled={running}>浏览</Button>
          <Tooltip title={defaultDir ? `恢复为平台默认文件夹：${defaultDir}` : '恢复默认文件夹'}>
            <Button icon={<RollbackOutlined />} onClick={() => setCustomDir('')} disabled={running || !customDir} />
          </Tooltip>
        </div>
        <div className="modal-hint" style={{ wordBreak: 'break-all' }}>
          {targetsLoading
            ? '正在检查本机微信 / QQ 等平台的表情包文件夹...'
            : isCustomDir
              ? `当前使用自定义文件夹。点右侧恢复按钮可回到${target ? `「${EXPORT_PRESETS[preset].displayName}」` : ''}的真实文件夹：${defaultDir}`
              : (target?.note || '将导出到本机对应平台的表情包文件夹。')}
        </div>
        {target?.isPlatformFolder && target.mode === 'wechat4' && (
          <div className="modal-hint" style={{ marginTop: 4, color: '#d9a441' }}>
            注意：微信 4.x 收藏表情由加密数据库管理，仅把文件写进 Persist 文件夹微信不会显示；请在下方点「发送到微信」，在聊天框按 Ctrl+V 粘贴后右键图片选「添加到表情」。
          </div>
        )}
        {target?.isPlatformFolder && target.mode === 'qq-personal' && (
          <div className="modal-hint" style={{ marginTop: 4, color: '#d9a441' }}>
            注意：QQ 收藏表情列表由 QQ 账号管理，仅把文件放进 Ori 文件夹 QQ 不会显示或使用；请在下方点「发送到 QQ」，在聊天框按 Ctrl+V 粘贴（GIF 保持动画）后右键图片选「添加到表情」。
          </div>
        )}
      </div>

      {(running || progress) && (
        <div className="modal-section">
          <Progress percent={percent} status={running ? 'active' : undefined} />
          <div className="modal-hint">
            {progress ? `${progress.current} / ${progress.total}${progress.name ? ` · ${progress.name}` : ''}` : ''}
          </div>
        </div>
      )}

      {summary && (
        <Alert
          style={{ marginTop: 8 }}
          type={summary.failed > 0 ? 'warning' : 'success'}
          showIcon
          icon={<CheckCircleOutlined />}
          message={
            <Space wrap size={4}>
              <span>导出完成：<b>{summary.exported}</b> 个文件</span>
              {summary.skipped > 0 && <Tag>其中已存在 {summary.skipped}</Tag>}
              {summary.failed > 0 && <Tag color="error">失败 {summary.failed}</Tag>}
            </Space>
          }
          description={
            <div>
              <div style={{ marginBottom: 6, wordBreak: 'break-all' }}>文件夹：{summary.outputDir}</div>
              {failedItems.length > 0 && (
                <div className="import-errors">
                  {failedItems.slice(0, 6).map((p, i) => (
                    <div key={i}>{p.name}：{p.message || '导出失败'}</div>
                  ))}
                  {failedItems.length > 6 && <div>... 还有 {failedItems.length - 6} 条</div>}
                </div>
              )}
              {hints.length > 0 && (
                <div className="modal-hint">
                  {hints.slice(0, 4).map((p, i) => <div key={i}>{p.name}：{p.message}</div>)}
                </div>
              )}
              <Space style={{ marginTop: 8 }}>
                <Button
                  size="small"
                  type="primary"
                  icon={<FolderOpenOutlined />}
                  onClick={() => window.api.openPath(summary.outputDir)}
                >
                  打开导出文件夹
                </Button>
                <Button
                  size="small"
                  icon={<FolderOpenOutlined />}
                  onClick={() => {
                    const firstOut = summary.items.find(i => i.ok && i.outputPath)?.outputPath;
                    if (firstOut) void window.api.showItem(firstOut);
                    else void window.api.openPath(summary.outputDir);
                  }}
                >
                  定位到文件
                </Button>
              </Space>
            </div>
          }
        />
      )}

      {stickerIds.length === 1 && (
        <div className="modal-section" style={{ marginTop: 4 }}>
          <Typography.Text strong>想直接在微信 / QQ 里发送或收藏？用这里</Typography.Text>
          <div className="modal-hint" style={{ marginBottom: 8 }}>
            点按钮后会自动复制到剪贴板（GIF 保持动画）并切到对应聊天窗口：在聊天框按 Ctrl+V 粘贴 → 发送后右键图片选「添加到表情」，即可保存到微信 / QQ 收藏表情。
          </div>
          <Space wrap>
            <Button icon={<WechatOutlined />} loading={sending === 'wechat'} disabled={!!sending || running} onClick={() => void handleSendTo('wechat')}>
              发送到微信
            </Button>
            <Button icon={<QqOutlined />} loading={sending === 'qq'} disabled={!!sending || running} onClick={() => void handleSendTo('qq')}>
              发送到 QQ
            </Button>
          </Space>
        </div>
      )}
      {stickerIds.length > 1 && (
        <div className="modal-section" style={{ marginTop: 4 }}>
          <div className="modal-hint">
            「发送到微信 / 发送到 QQ」一次处理 1 个表情；请单独选中一个表情后点「发送」。
          </div>
        </div>
      )}

      <div className="modal-actions">
        {running ? (
          <Button onClick={onClose} disabled>导出中...</Button>
        ) : (
          <Button onClick={onClose}>关闭</Button>
        )}
        <Tooltip title={stickerIds.length === 0 ? '请先选择表情包' : ''}>
          <Button
            type="primary"
            icon={<ExportOutlined />}
            onClick={handleExport}
            loading={running}
            disabled={stickerIds.length === 0 || !outputDir.trim()}
          >
            {(preset === 'wechat' || preset === 'qq')
              ? (summary ? '再备份一次' : `仅备份 ${stickerIds.length} 个`)
              : (summary ? '再导出一次' : `导出 ${stickerIds.length} 个`)}
          </Button>
        </Tooltip>
      </div>
    </Modal>
  );
};

export default ExportModal;
