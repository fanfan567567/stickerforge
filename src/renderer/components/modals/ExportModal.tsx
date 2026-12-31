import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Radio, Button, Input, Progress, Alert, Typography, Tag, Space, message, Tooltip } from 'antd';
import { FolderOpenOutlined, ExportOutlined, CheckCircleOutlined } from '@ant-design/icons';
import { EXPORT_PRESETS, EXPORT_PRESET_ORDER } from '@shared/constants/platforms';
import type { ExportPreset, ExportSummary } from '@shared/types/platform';
import type { ExportProgressEvent } from '@shared/types/ipc';
import { useUiStore } from '../../stores/ui-store';

interface Props {
  open: boolean;
  onClose: () => void;
  stickerIds: string[];
}

const ExportModal: React.FC<Props> = ({ open, onClose, stickerIds }) => {
  const settings = useUiStore(s => s.settings);
  const appInfo = useUiStore(s => s.appInfo);
  const updateSettings = useUiStore(s => s.updateSettings);

  const [preset, setPreset] = useState<ExportPreset>('generic');
  const [outputDir, setOutputDir] = useState('');
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<ExportProgressEvent | null>(null);
  const [summary, setSummary] = useState<ExportSummary | null>(null);

  useEffect(() => {
    if (!open) return;
    setPreset(settings?.defaultExportPreset || 'generic');
    setOutputDir(settings?.lastExportDir || appInfo?.exportsPath || '');
    setRunning(false);
    setProgress(null);
    setSummary(null);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const off = window.api.onExportProgress((evt: ExportProgressEvent) => setProgress(evt));
    return () => off();
  }, [open]);

  const pickDir = async () => {
    const dir = await window.api.openFolderDialog(outputDir || undefined);
    if (dir) setOutputDir(dir);
  };

  const handleExport = async () => {
    if (!outputDir.trim()) {
      message.warning('请先选择导出目录');
      return;
    }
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
      if (result.failed === 0) message.success(`已导出 ${result.exported} 个文件`);
    } catch (err: any) {
      message.error(err?.message || '导出失败');
    } finally {
      setRunning(false);
    }
  };

  const percent = useMemo(() => {
    if (!progress || !progress.total) return 0;
    return Math.round((progress.current / progress.total) * 100);
  }, [progress]);

  const problems = summary?.items.filter(i => !i.ok || i.message) || [];

  return (
    <Modal
      open={open}
      onCancel={() => { if (!running) onClose(); }}
      title={`导出 ${stickerIds.length} 个表情包`}
      width={620}
      maskClosable={!running}
      footer={null}
      destroyOnClose
    >
      <div className="modal-section">
        <Typography.Text strong>1. 选择目标平台</Typography.Text>
        <Radio.Group
          value={preset}
          onChange={e => setPreset(e.target.value)}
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
        <Typography.Text strong>2. 导出到</Typography.Text>
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
          <Input value={outputDir} onChange={e => setOutputDir(e.target.value)} placeholder="选择导出目录" disabled={running} />
          <Button icon={<FolderOpenOutlined />} onClick={pickDir} disabled={running}>浏览</Button>
        </div>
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
              {summary.skipped > 0 && <Tag>其中标记 {summary.skipped}</Tag>}
              {summary.failed > 0 && <Tag color="error">失败 {summary.failed}</Tag>}
            </Space>
          }
          description={
            <div>
              <div style={{ marginBottom: 6, wordBreak: 'break-all' }}>目录：{summary.outputDir}</div>
              {problems.length > 0 && (
                <div className="import-errors">
                  {problems.slice(0, 6).map((p, i) => (
                    <div key={i}>{p.name}：{p.message || '导出失败'}</div>
                  ))}
                  {problems.length > 6 && <div>... 还有 {problems.length - 6} 条</div>}
                </div>
              )}
              <Button
                size="small"
                icon={<FolderOpenOutlined />}
                style={{ marginTop: 8 }}
                onClick={() => window.api.openPath(summary.outputDir)}
              >
                打开导出文件夹
              </Button>
            </div>
          }
        />
      )}

      <div className="modal-actions">
        {running ? (
          <Button onClick={onClose} disabled>导出中...</Button>
        ) : (
          <Button onClick={onClose}>关闭</Button>
        )}
        <Tooltip title={!outputDir ? '请先选择导出目录' : ''}>
          <Button
            type="primary"
            icon={<ExportOutlined />}
            onClick={handleExport}
            loading={running}
            disabled={!outputDir || stickerIds.length === 0}
          >
            {summary ? '再导出一次' : `导出 ${stickerIds.length} 个`}
          </Button>
        </Tooltip>
      </div>
    </Modal>
  );
};

export default ExportModal;
