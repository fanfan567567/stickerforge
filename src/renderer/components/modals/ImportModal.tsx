import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Select, Button, Space, Progress, Alert, Typography, Tag, message, Empty, Checkbox, Radio } from 'antd';
import {
  FileImageOutlined,
  FolderOpenOutlined,
  SearchOutlined,
  DeleteOutlined,
  ImportOutlined,
  WechatOutlined,
  QqOutlined,
  SendOutlined,
  GlobalOutlined,
  ReloadOutlined,
  LoadingOutlined,
  BookOutlined,
  WeiboOutlined,
  VideoCameraOutlined,
  PlayCircleOutlined,
  DingtalkOutlined,
  RocketOutlined,
  WhatsAppOutlined,
  MessageOutlined,
  SlackOutlined,
} from '@ant-design/icons';
import { PLATFORM_META, PLATFORM_ORDER } from '@shared/constants/platforms';
import type { PlatformType } from '@shared/types/sticker';
import type { ImportProgressEvent, ImportSummary } from '@shared/types/ipc';
import type { DetectedStickerFolder } from '@shared/types/platform';
import { useUiStore } from '../../stores/ui-store';
import { useStickerStore } from '../../stores/sticker-store';
import { useCollectionStore } from '../../stores/collection-store';

interface Props {
  open: boolean;
  onClose: () => void;
  initialPaths?: string[];
  onImported?: () => void;
}

const PLATFORM_ICONS: Record<PlatformType, React.ReactNode> = {
  generic: <FileImageOutlined />,
  wechat: <WechatOutlined />,
  qq: <QqOutlined />,
  telegram: <SendOutlined />,
  discord: <GlobalOutlined />,
  xiaohongshu: <BookOutlined />,
  weibo: <WeiboOutlined />,
  douyin: <VideoCameraOutlined />,
  bilibili: <PlayCircleOutlined />,
  dingtalk: <DingtalkOutlined />,
  feishu: <RocketOutlined />,
  whatsapp: <WhatsAppOutlined />,
  line: <MessageOutlined />,
  slack: <SlackOutlined />,
};

const PLATFORM_COLORS: Record<PlatformType, string> = {
  generic: 'default',
  wechat: 'green',
  qq: 'blue',
  telegram: 'geekblue',
  discord: 'purple',
  xiaohongshu: 'magenta',
  weibo: 'orange',
  douyin: 'volcano',
  bilibili: 'cyan',
  dingtalk: 'blue',
  feishu: 'geekblue',
  whatsapp: 'green',
  line: 'lime',
  slack: 'purple',
};

const emptySummary = (): ImportSummary => ({
  total: 0, imported: 0, duplicates: 0, failed: 0, skipped: 0,
  importedIds: [], errors: [], cancelled: false,
});

function mergeSummary(a: ImportSummary, b: ImportSummary): ImportSummary {
  return {
    total: a.total + b.total,
    imported: a.imported + b.imported,
    duplicates: a.duplicates + b.duplicates,
    failed: a.failed + b.failed,
    skipped: a.skipped + b.skipped,
    importedIds: [...a.importedIds, ...b.importedIds],
    errors: [...a.errors, ...b.errors].slice(0, 30),
    cancelled: a.cancelled || b.cancelled,
  };
}

const ImportModal: React.FC<Props> = ({ open, onClose, initialPaths, onImported }) => {
  const settings = useUiStore(s => s.settings);
  const updateSettings = useUiStore(s => s.updateSettings);
  const refresh = useStickerStore(s => s.refresh);
  const fetchTree = useCollectionStore(s => s.fetchTree);

  const [platform, setPlatform] = useState<PlatformType>('generic');
  const [platformFilter, setPlatformFilter] = useState<'all' | PlatformType>('all');
  const [paths, setPaths] = useState<string[]>([]);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<ImportProgressEvent | null>(null);
  const [summary, setSummary] = useState<ImportSummary | null>(null);
  const [folders, setFolders] = useState<DetectedStickerFolder[]>([]);
  const [detecting, setDetecting] = useState(false);
  const [selectedFolders, setSelectedFolders] = useState<string[]>([]);
  const [activeSource, setActiveSource] = useState<string | null>(null);
  const [detectScope, setDetectScope] = useState<'all' | PlatformType>('all');
  const pathsRef = useRef<string[]>([]);
  pathsRef.current = paths;

  const runDetection = async (scope: 'all' | PlatformType = 'all') => {
    setDetecting(true);
    setDetectScope(scope);
    try {
      const found = await window.api.detectStickerFolders(scope === 'all' ? undefined : scope);
      const list = Array.isArray(found) ? found : [];
      setFolders(list);
      setSelectedFolders(prev => prev.filter(p => list.some(f => f.path === p)));
    } catch {
      setFolders([]);
    } finally {
      setDetecting(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setSummary(null);
    setProgress(null);
    setRunning(false);
    setActiveSource(null);
    setFolders([]);
    setSelectedFolders([]);
    setPlatformFilter('all');
    setPlatform(settings?.lastImportPlatform || 'generic');
    setPaths(initialPaths && initialPaths.length ? Array.from(new Set(initialPaths)) : []);
    void runDetection('all');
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

  const refreshLibrary = async () => {
    await refresh();
    await fetchTree();
    onImported?.();
  };

  const runImport = async (importPaths: string[], importPlatform: PlatformType, sourceKey: string | null) => {
    setRunning(true);
    setActiveSource(sourceKey);
    setSummary(null);
    setProgress({ current: 0, total: 0, imported: 0, duplicates: 0, failed: 0 });
    try {
      if (importPlatform !== settings?.lastImportPlatform) {
        void updateSettings({ lastImportPlatform: importPlatform });
      }
      const result = await window.api.importStickers(importPaths, importPlatform);
      setSummary(result);
      if (result.imported > 0) await refreshLibrary();
    } catch (err: any) {
      message.error(err?.message || '导入失败');
    } finally {
      setRunning(false);
      setActiveSource(null);
    }
  };

  const handleImportFolder = async (folder: DetectedStickerFolder) => {
    if (running || folder.count <= 0) return;
    setPlatform(folder.platform);
    await runImport([folder.path], folder.platform, `folder:${folder.path}`);
  };

  const handleImportSelected = async () => {
    const selected = filteredFolders.filter(f => selectedFolders.includes(f.path));
    if (running || selected.length === 0) return;
    setRunning(true);
    setActiveSource('multi');
    setSummary(null);
    setProgress({ current: 0, total: 0, imported: 0, duplicates: 0, failed: 0 });
    let acc = emptySummary();
    try {
      for (const folder of selected) {
        setActiveSource(`folder:${folder.path}`);
        try {
          const result = await window.api.importStickers([folder.path], folder.platform);
          acc = mergeSummary(acc, result);
          setSummary(acc);
          if (result.imported > 0) await refreshLibrary();
        } catch (err: any) {
          acc = mergeSummary(acc, { ...emptySummary(), failed: 1, errors: [`${folder.path}: ${err?.message || '导入失败'}`] });
          setSummary(acc);
        }
      }
      if (acc.imported > 0) {
        message.success(`已从 ${selected.length} 个文件夹导入 ${acc.imported} 个表情包`);
        setSelectedFolders([]);
      }
    } finally {
      setRunning(false);
      setActiveSource(null);
    }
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

  const filteredFolders = useMemo(
    () => (platformFilter === 'all' ? folders : folders.filter(f => f.platform === platformFilter)),
    [folders, platformFilter],
  );

  const selectedVisible = filteredFolders.filter(f => selectedFolders.includes(f.path));
  const allVisibleSelected = filteredFolders.length > 0 && selectedVisible.length === filteredFolders.length;
  const someVisibleSelected = selectedVisible.length > 0 && !allVisibleSelected;

  const toggleFolder = (path: string, checked: boolean) => {
    setSelectedFolders(prev => (checked ? Array.from(new Set([...prev, path])) : prev.filter(p => p !== path)));
  };

  const toggleAllVisible = (checked: boolean) => {
    const visiblePaths = filteredFolders.map(f => f.path);
    setSelectedFolders(prev => (checked
      ? Array.from(new Set([...prev, ...visiblePaths]))
      : prev.filter(p => !visiblePaths.includes(p))));
  };

  return (
    <Modal
      open={open}
      onCancel={() => { if (!running) onClose(); }}
      title="导入表情包"
      width={700}
      styles={{ body: { maxHeight: '70vh', overflowY: 'auto', paddingRight: 6 } }}
      maskClosable={!running}
      footer={null}
      destroyOnClose
    >
      <div className="modal-section">
        <Typography.Text strong>1. 选择表情包平台选项</Typography.Text>
        <Radio.Group
          value={platform}
          onChange={e => setPlatform(e.target.value)}
          disabled={running}
          style={{ width: '100%', marginTop: 8 }}
        >
          <div className="platform-options">
            {PLATFORM_ORDER.map(p => (
              <Radio key={p} value={p} className={`platform-option${platform === p ? ' is-active' : ''}`}>
                <span className={`platform-option__icon is-${p}`}>{PLATFORM_ICONS[p]}</span>
                <span>{PLATFORM_META[p].displayName}</span>
              </Radio>
            ))}
          </div>
        </Radio.Group>
        <div className="modal-hint">{platformDesc}</div>
      </div>

      <div className="modal-section">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
          <Typography.Text strong>2. 自动检测表情包在哪个文件夹</Typography.Text>
          <Space wrap size={6}>
            <Button
              type="primary"
              size="small"
              icon={<SearchOutlined />}
              loading={detecting && detectScope === 'all'}
              onClick={() => void runDetection('all')}
              disabled={running || (detecting && detectScope !== 'all')}
            >
              自动检测全部文件夹
            </Button>
            <Button
              size="small"
              icon={<SearchOutlined />}
              loading={detecting && detectScope === platform}
              onClick={() => void runDetection(platform)}
              disabled={running || (detecting && detectScope !== platform)}
            >
              只检测{PLATFORM_META[platform].displayName}
            </Button>
          </Space>
        </div>

        <div className="detect-filter-row">
          <span className="modal-hint">显示平台：</span>
          <Select
            size="small"
            value={platformFilter}
            onChange={v => setPlatformFilter(v)}
            style={{ width: 150 }}
            options={[
              { value: 'all', label: '全部平台' },
              ...PLATFORM_ORDER.map(p => ({ value: p, label: PLATFORM_META[p].displayName })),
            ]}
          />
          {!detecting && (
            <span className="modal-hint">
              共检测到 {folders.length} 个文件夹{platformFilter !== 'all' ? `，当前平台 ${filteredFolders.length} 个` : ''}
            </span>
          )}
        </div>

        <div className="detected-folders">
          {detecting && folders.length === 0 && (
            <div className="modal-hint"><LoadingOutlined /> 正在检测表情包所在的文件夹，请稍候...</div>
          )}
          {!detecting && folders.length === 0 && (
            <div className="modal-hint">
              没有自动检测到表情包文件夹。可以切换上方平台选项后点「只检测{PLATFORM_META[platform].displayName}」，或手动选择文件夹。
            </div>
          )}
          {!detecting && folders.length > 0 && filteredFolders.length === 0 && (
            <div className="modal-hint">
              没有检测到「{PLATFORM_META[platformFilter as PlatformType].displayName}」平台的文件夹，可切回「全部平台」或点击「只检测{PLATFORM_META[platform].displayName}」。
            </div>
          )}
          {filteredFolders.map(folder => {
            const checked = selectedFolders.includes(folder.path);
            const isActive = activeSource === `folder:${folder.path}`;
            return (
              <div key={folder.path} className={`detected-folder is-${folder.platform}${checked ? ' is-checked' : ''}`}>
                <Checkbox
                  checked={checked}
                  onChange={e => toggleFolder(folder.path, e.target.checked)}
                  disabled={running}
                />
                <div className="detected-folder__body">
                  <div className="detected-folder__head">
                    <Tag color={PLATFORM_COLORS[folder.platform]}>{folder.displayName}</Tag>
                    <span className="detected-folder__count">约 {folder.count} 个</span>
                    {folder.known && <Tag color="green">自动发现</Tag>}
                  </div>
                  <div className="detected-folder__path" title={folder.path}>{folder.path}</div>
                  <div className="detected-folder__reason" title={folder.reason}>{folder.reason}</div>
                </div>
                <Space direction="vertical" size={4}>
                  <Button
                    size="small"
                    type="primary"
                    icon={<ImportOutlined />}
                    loading={isActive}
                    disabled={running && !isActive}
                    onClick={() => void handleImportFolder(folder)}
                  >
                    {isActive ? '导入中' : '导入'}
                  </Button>
                  <Button
                    size="small"
                    icon={<FolderOpenOutlined />}
                    disabled={running}
                    onClick={() => void window.api.openPath(folder.path)}
                  >
                    打开
                  </Button>
                </Space>
              </div>
            );
          })}
        </div>

        {filteredFolders.length > 0 && (
          <div className="detected-folders__actions">
            <Checkbox
              checked={allVisibleSelected}
              indeterminate={someVisibleSelected}
              onChange={e => toggleAllVisible(e.target.checked)}
              disabled={running}
            >
              全选当前列表（{selectedVisible.length} / {filteredFolders.length}）
            </Checkbox>
            <Button
              type="primary"
              icon={<ImportOutlined />}
              loading={activeSource === 'multi'}
              disabled={selectedVisible.length === 0 || (running && activeSource !== 'multi')}
              onClick={() => void handleImportSelected()}
            >
              导入选中的 {selectedVisible.length} 个文件夹
            </Button>
          </div>
        )}
      </div>

      <div className="modal-section">
        <Typography.Text strong>3. 或手动选择图片 / 文件夹</Typography.Text>
        <Space wrap style={{ marginTop: 8 }}>
          <Button icon={<FileImageOutlined />} onClick={handlePickFiles} disabled={running}>选择图片文件</Button>
          <Button icon={<FolderOpenOutlined />} onClick={handlePickFolder} disabled={running}>选择文件夹</Button>
          <Button icon={<ReloadOutlined />} onClick={() => void runDetection('all')} disabled={running || detecting}>
            重新检测全部
          </Button>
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
          手动选择的文件会按上方选中的平台（{PLATFORM_META[platform].displayName}）导入。支持的格式：GIF、PNG、APNG、WebP、JPG、BMP、TIFF、AVIF；重复的表情会自动跳过。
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
          disabled={paths.length === 0}
        >
          {summary ? '再导入一次' : '导入手动选择的项目'}
        </Button>
      </div>
    </Modal>
  );
};

export default ImportModal;
