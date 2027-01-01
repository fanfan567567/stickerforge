import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Select, Button, Space, Progress, Alert, Typography, Tag, message, Empty } from 'antd';
import {
  FileImageOutlined,
  FolderOpenOutlined,
  SearchOutlined,
  DeleteOutlined,
  ImportOutlined,
  WechatOutlined,
  QqOutlined,
  ReloadOutlined,
  LoadingOutlined,
} from '@ant-design/icons';
import { PLATFORM_META, PLATFORM_ORDER } from '@shared/constants/platforms';
import type { PlatformType } from '@shared/types/sticker';
import type { ImportProgressEvent, ImportSummary } from '@shared/types/ipc';
import type { LocalSourceInfo } from '@shared/types/platform';
import { useUiStore } from '../../stores/ui-store';
import { useStickerStore } from '../../stores/sticker-store';
import { useCollectionStore } from '../../stores/collection-store';

interface Props {
  open: boolean;
  onClose: () => void;
  initialPaths?: string[];
  onImported?: () => void;
}

const ImportModal: React.FC<Props> = ({ open, onClose, initialPaths, onImported }) => {
  const settings = useUiStore(s => s.settings);
  const updateSettings = useUiStore(s => s.updateSettings);
  const refresh = useStickerStore(s => s.refresh);
  const fetchTree = useCollectionStore(s => s.fetchTree);

  const [platform, setPlatform] = useState<PlatformType>('generic');
  const [paths, setPaths] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<ImportProgressEvent | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [sources, setSources] = useState<LocalSourceInfo[]>([]);
  const [discovering, setDiscovering] = useState(false);
  const [activeSource, setActiveSource] = useState<string | null>(null);
  const pathsRef = useRef<string[]>([]);
  pathsRef.current = paths;

  const runDiscovery = async () => {
    setDiscovering(true);
    try {
      const found = await window.api.discoverLocalSources();
      setSources(Array.isArray(found) ? found : []);
    } catch {
      setSources([]);
    } finally {
      setDiscovering(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setSummary(null);
    setProgress(null);
    setRunning(false);
    setActiveSource(null);
    setPlatform(settings?.lastImportPlatform || 'generic');
    setPaths(initialPaths && initialPaths.length ? Array.from(new Set(initialPaths)) : []);
    void runDiscovery();
  }, [open, initialPaths]);

  useEffect(() => {
    if (!open) return;
    const off = window.api.onImportProgress((evt: ImportProgressEvent) => setProgress(evt));
    return () => off();
  }, [open]);

  const addPaths = (newPaths: string[]) => {
    if (!newPaths.length) return;
    setPaths(prev => Array.from(new Set([...prev, ...newPaths])));
  };

  const handlePickFiles = async () => {
    const files = await window.api.openFileDialog();
    if (files) addPaths(files);
  };

  const handlePickFolder = async () => {
    const folder = await window.api.openFolderDialog();
    if (folder) addPaths([folder]);
  };

  const handleAutoFind = async () => {
    const found = await window.api.findDefaultPaths(platform);
    if (found.length === 0) {
      message.info('没有在本机找到对应平台的默认表情目录，请手动选择文件夹');
      return;
    }
    addPaths(found);
    message.success(`找到 ${found.length} 个目录`);
  };

  const runImport = async (importPaths: string[], importPlatform: PlatformType, sourcePlatform: string | null) => {
    setRunning(true);
    setActiveSource(sourcePlatform);
    setSummary(null);
    setProgress({ current: 0, total: 0, imported: 0, duplicates: 0, failed: 0 });
    try {
      if (importPlatform !== settings?.lastImportPlatform) {
        void updateSettings({ lastImportPlatform: importPlatform });
      }
      const result = await window.api.importStickers(importPaths, importPlatform);
      setSummary(result);
      if (result.imported > 0) {
        await refresh();
        await fetchTree();
        onImported?.();
      }
    } catch (err: any) {
      message.error(err?.message || '导入失败');
    } finally {
      setRunning(false);
      setActiveSource(null);
    }
  };

  const handleQuickImport = async (source: LocalSourceInfo) => {
    if (running || !source.available || source.paths.length === 0) return;
    setPlatform(source.platform);
    await runImport(source.paths, source.platform, source.platform);
  };

  const handleStart = async () => {
    if (paths.length === 0) {
      message.warning('请先选择图片或文件夹');
      return;
    }
    await runImport(paths, platform, null);
  };

  const percent = useMemo(() => {
    if (!progress || !progress.total) return 0;
    return Math.min(100, Math.round((progress.current / progress.total) * 100));
  }, [progress]);

  const scanning = running && (!progress || !progress.total);
  const platformDesc = PLATFORM_META[platform]?.description;

  return (
    <Modal
      open={open}
      onCancel={() => { if (!running) onClose(); }}
      title="导入表情包"
      width={640}
      maskClosable={!running}
      footer={null}
      destroyOnClose
    >
      <div className="modal-section">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <Typography.Text strong>一键导入本机微信 / QQ 表情</Typography.Text>
          <Button
            type="text"
            size="small"
            icon={<ReloadOutlined spin={discovering} />}
            onClick={() => void runDiscovery()}
            disabled={running || discovering}
          >
            重新扫描
          </Button>
        </div>
        <div className="local-sources">
          {discovering && sources.length === 0 && (
            <div className="modal-hint"><LoadingOutlined /> 正在查找本机微信 / QQ 表情目录...</div>
          )}
          {!discovering && sources.length === 0 && (
            <div className="modal-hint">未检测到本机微信或 QQ 表情目录，可手动选择文件夹导入。</div>
          )}
          {sources.map(src => {
            const Icon = src.platform === 'wechat' ? WechatOutlined : QqOutlined;
            const isActive = activeSource === src.platform;
            return (
              <div
                key={src.platform}
                className={`local-source-card is-${src.platform}${src.available ? ' is-available' : ''}`}
              >
                <div className="local-source-card__icon"><Icon /></div>
                <div className="local-source-card__body">
                  <div className="local-source-card__title">
                    <span>{src.displayName} 表情</span>
                    {src.available && (
                      <span className="local-source-card__count">找到约 {src.estimatedCount} 个</span>
                    )}
                  </div>
                  <div className="local-source-card__note" title={src.paths.join('\n') || src.note}>
                    {src.note}
                  </div>
                </div>
                <Button
                  type="primary"
                  size="small"
                  icon={<ImportOutlined />}
                  loading={isActive}
                  disabled={!src.available || (running && !isActive)}
                  onClick={() => void handleQuickImport(src)}
                >
                  {isActive ? '导入中' : '一键导入'}
                </Button>
              </div>
            );
          })}
        </div>
      </div>

      <div className="modal-section">
        <Typography.Text strong>或手动选择来源</Typography.Text>
        <Select
          value={platform}
          onChange={v => setPlatform(v)}
          style={{ width: '100%', marginTop: 8 }}
          disabled={running}
          options={PLATFORM_ORDER.map(p => ({ value: p, label: PLATFORM_META[p].displayName }))}
        />
        <div className="modal-hint">{platformDesc}</div>
      </div>

      <div className="modal-section">
        <Typography.Text strong>选择图片或文件夹</Typography.Text>
        <Space wrap style={{ marginTop: 8 }}>
          <Button icon={<FileImageOutlined />} onClick={handlePickFiles} disabled={running}>选择图片文件</Button>
          <Button icon={<FolderOpenOutlined />} onClick={handlePickFolder} disabled={running}>选择文件夹</Button>
          {(platform === 'wechat' || platform === 'qq') && (
            <Button icon={<SearchOutlined />} onClick={handleAutoFind} disabled={running}>自动查找本机目录</Button>
          )}
        </Space>

        <div className="import-paths">
          {paths.length === 0 ? (
            <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="还没有选择文件（也可以直接把文件拖进主窗口）" />
          ) : (
            paths.map(p => (
              <div className="import-path" key={p}>
                <span className="import-path__text" title={p}>{p}</span>
                <Button
                  type="text"
                  size="small"
                  icon={<DeleteOutlined />}
                  disabled={running}
                  onClick={() => setPaths(prev => prev.filter(x => x !== p))}
                />
              </div>
            ))
          )}
        </div>
        <div className="modal-hint">
          支持的格式：GIF、PNG、APNG、WebP、JPG、BMP、TIFF、AVIF；重复的表情会自动跳过。
        </div>
      </div>

      {(running || progress) && (
        <div className="modal-section">
          <Progress percent={scanning ? 100 : percent} status={running ? 'active' : undefined} />
          <div className="modal-hint">
            {scanning && progress
              ? (progress.filename || '正在扫描来源...')
              : progress
                ? `已处理 ${progress.current} / ${progress.total || '?'} · 导入 ${progress.imported} · 重复 ${progress.duplicates} · 失败 ${progress.failed}`
                : ''}
            {!scanning && running && progress?.filename ? ` · ${progress.filename}` : ''}
          </div>
        </div>
      )}

      {summary && (
        <Alert
          style={{ marginTop: 8 }}
          type={summary.failed > 0 ? 'warning' : 'success'}
          showIcon
          message={
            <Space wrap size={4}>
              <span>导入完成：成功 <b>{summary.imported}</b> 个</span>
              {summary.duplicates > 0 && <Tag color="default">重复跳过 {summary.duplicates}</Tag>}
              {summary.skipped > 0 && <Tag color="default">不支持跳过 {summary.skipped}</Tag>}
              {summary.failed > 0 && <Tag color="error">失败 {summary.failed}</Tag>}
              {summary.cancelled && <Tag color="orange">已取消</Tag>}
            </Space>
          }
          description={
            summary.errors.length > 0 ? (
              <div className="import-errors">
                {summary.errors.slice(0, 8).map((e, i) => <div key={i}>{e}</div>)}
                {summary.errors.length > 8 && <div>... 还有 {summary.errors.length - 8} 条</div>}
              </div>
            ) : undefined
          }
        />
      )}

      <div className="modal-actions">
        {running ? (
          <Button onClick={() => window.api.cancelImport()}>取消导入</Button>
        ) : (
          <Button onClick={onClose}>关闭</Button>
        )}
        <Button
          type="primary"
          icon={<ImportOutlined />}
          onClick={handleStart}
          loading={running}
          disabled={paths.length === 0 || (!!summary && summary.imported > 0 && paths.length === 0)}
        >
          {summary ? '再导入一次' : '开始导入'}
        </Button>
      </div>
    </Modal>
  );
};

export default ImportModal;
