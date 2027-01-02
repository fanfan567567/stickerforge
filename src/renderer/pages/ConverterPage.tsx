import React, { useMemo, useState } from 'react';
import {
  Typography, Card, Select, Button, Slider, InputNumber, message, Table, Tag, Space, Input, Switch, Alert,
} from 'antd';
import { SwapOutlined, PlayCircleOutlined, FolderOpenOutlined, CheckCircleOutlined, CloseCircleOutlined } from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useStickerStore } from '../stores/sticker-store';
import { useUiStore } from '../stores/ui-store';
import type { ImageFormat } from '@shared/types/sticker';
import type { ConvertResultItem } from '@shared/types/ipc';
import { formatBytes, formatLabel } from '../utils/format';

const FORMAT_OPTIONS: { value: ImageFormat; label: string }[] = [
  { value: 'gif', label: 'GIF（动图，微信/QQ 通用）' },
  { value: 'webp', label: 'WebP（支持透明与动图）' },
  { value: 'apng', label: 'APNG（高清动图）' },
  { value: 'png', label: 'PNG（静态，只保留第一帧）' },
  { value: 'jpg', label: 'JPEG（静态，有损，只保留第一帧）' },
];

const ConverterPage: React.FC = () => {
  const navigate = useNavigate();
  const { stickers, selectedIds, clearSelection } = useStickerStore();
  const appInfo = useUiStore(s => s.appInfo);
  const settings = useUiStore(s => s.settings);

  const [targetFormat, setTargetFormat] = useState<ImageFormat>('gif');
  const [quality, setQuality] = useState(80);
  const [maxWidth, setMaxWidth] = useState<number>(0);
  const [maxHeight, setMaxHeight] = useState<number>(0);
  const [preserveAnimation, setPreserveAnimation] = useState(true);
  const [outputDir, setOutputDir] = useState('');
  const [running, setRunning] = useState(false);
  const [doneCount, setDoneCount] = useState(0);
  const [results, setResults] = useState<ConvertResultItem[]>([]);

  const selectedStickers = useMemo(
    () => stickers.filter(s => selectedIds.includes(s.id)),
    [stickers, selectedIds],
  );

  const isLossless = targetFormat === 'png';
  const isStaticTarget = targetFormat === 'png' || targetFormat === 'jpg';

  const pickDir = async () => {
    const dir = await window.api.openFolderDialog(outputDir || appInfo?.exportsPath);
    if (dir) setOutputDir(dir);
  };

  const handleConvert = async () => {
    if (selectedIds.length === 0) {
      message.warning('请先在表情包库勾选要转换的表情包');
      return;
    }
    setRunning(true);
    setResults([]);
    setDoneCount(0);
    const collected: ConvertResultItem[] = [];

    for (const id of selectedIds) {
      const sticker = stickers.find(s => s.id === id);
      try {
        const result = await window.api.convertSticker({
          stickerId: id,
          targetFormat,
          outputDir: outputDir.trim() || undefined,
          options: {
            quality: isLossless ? undefined : quality,
            maxWidth: maxWidth || undefined,
            maxHeight: maxHeight || undefined,
            preserveAnimation,
          },
        });
        collected.push(result);
      } catch (err: any) {
        collected.push({
          stickerId: id,
          name: sticker?.name || id,
          ok: false,
          error: err?.message || '转换失败',
        });
      }
      setResults([...collected]);
      setDoneCount(collected.length);
    }

    setRunning(false);
    const ok = collected.filter(r => r.ok).length;
    const failed = collected.length - ok;
    if (failed === 0) message.success(`转换完成，共 ${ok} 个`);
    else message.warning(`转换完成：成功 ${ok} 个，失败 ${failed} 个`);
  };

  const effectiveQuality = targetFormat === 'webp' ? Math.max(quality, 0) : quality;

  return (
    <div className="page">
      <div className="page-title-row">
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>格式转换</Typography.Title>
          <Typography.Text type="secondary">
            把已勾选的表情包批量转换为 GIF / WebP / APNG / PNG / JPEG；未勾选时请先回表情包库选择
          </Typography.Text>
        </div>
        {selectedIds.length > 0 && (
          <Button type="link" onClick={() => { clearSelection(); setResults([]); }}>清空已选</Button>
        )}
      </div>

      <div className="page-body">
        <div className="converter-grid">
          <Card title="转换设置">
            <Space direction="vertical" style={{ width: '100%' }} size="middle">
              <div>
                <Typography.Text>目标格式</Typography.Text>
                <Select
                  value={targetFormat}
                  onChange={v => setTargetFormat(v)}
                  options={FORMAT_OPTIONS}
                  style={{ width: '100%', marginTop: 6 }}
                />
              </div>

              {targetFormat !== 'png' && targetFormat !== 'apng' && (
                <div>
                  <Typography.Text>质量：{quality}</Typography.Text>
                  <Slider value={quality} onChange={setQuality} min={10} max={100} marks={{ 25: '25', 50: '50', 75: '75', 100: '100' }} />
                </div>
              )}

              <div style={{ display: 'flex', gap: 12 }}>
                <div style={{ flex: 1 }}>
                  <Typography.Text>最大宽度（px，0 为不限）</Typography.Text>
                  <InputNumber
                    value={maxWidth}
                    onChange={v => setMaxWidth(Number(v) || 0)}
                    min={0}
                    max={2048}
                    style={{ width: '100%', marginTop: 6 }}
                  />
                </div>
                <div style={{ flex: 1 }}>
                  <Typography.Text>最大高度（px，0 为不限）</Typography.Text>
                  <InputNumber
                    value={maxHeight}
                    onChange={v => setMaxHeight(Number(v) || 0)}
                    min={0}
                    max={2048}
                    style={{ width: '100%', marginTop: 6 }}
                  />
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Switch checked={preserveAnimation && !isStaticTarget} onChange={setPreserveAnimation} disabled={isStaticTarget} />
                <Typography.Text type={isStaticTarget ? 'secondary' : undefined}>
                  保留动画（关闭后只保留第一帧）
                </Typography.Text>
              </div>

              {isStaticTarget && (
                <Alert
                  type="info"
                  showIcon
                  message="PNG / JPEG 是静态格式，转换后不会动"
                  description="动图只保留第一帧。想保留动画请把目标格式选为 GIF、WebP 或 APNG；APNG 画质最好、GIF 微信/QQ 通用性最好。"
                />
              )}

              <div>
                <Typography.Text>输出目录（留空则保存到软件默认导出目录）</Typography.Text>
                <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
                  <Input value={outputDir} onChange={e => setOutputDir(e.target.value)} placeholder={appInfo ? `${appInfo.exportsPath}\\convert` : '默认目录'} />
                  <Button icon={<FolderOpenOutlined />} onClick={pickDir}>浏览</Button>
                </div>
              </div>

              <Button
                type="primary"
                icon={<SwapOutlined />}
                onClick={handleConvert}
                loading={running}
                disabled={selectedIds.length === 0}
                block
                size="large"
              >
                {selectedIds.length === 0 ? '请先勾选表情包' : `转换 ${selectedIds.length} 个表情包 → ${formatLabel(targetFormat)}`}
              </Button>

              {selectedIds.length === 0 && (
                <Button type="link" onClick={() => navigate('/')} style={{ padding: 0 }}>
                  去表情包库勾选 →
                </Button>
              )}
            </Space>
          </Card>

          <Card
            title={`转换结果${running ? `（${doneCount}/${selectedIds.length}）` : results.length ? `（${results.filter(r => r.ok).length}/${results.length} 成功）` : ''}`}
          >
            {results.length === 0 ? (
              <div className="converter-empty">
                <PlayCircleOutlined style={{ fontSize: 40, marginBottom: 12 }} />
                <Typography.Paragraph type="secondary">
                  在表情包库勾选表情包，选择目标格式后点击「转换」
                </Typography.Paragraph>
              </div>
            ) : (
              <>
                {results.some(r => !r.ok) && (
                  <Alert
                    type="warning"
                    showIcon
                    style={{ marginBottom: 10 }}
                    message={`${results.filter(r => !r.ok).length} 个转换失败`}
                    description={results.filter(r => !r.ok).slice(0, 3).map(r => `${r.name}：${r.error}`).join('；')}
                  />
                )}
                <Table
                  dataSource={results}
                  rowKey="stickerId"
                  size="small"
                  pagination={false}
                  scroll={{ y: 420 }}
                  columns={[
                    { title: '表情包', dataIndex: 'name', key: 'name', ellipsis: true },
                    {
                      title: '状态', dataIndex: 'ok', key: 'ok', width: 82,
                      render: (ok: boolean) => ok
                        ? <Tag color="green" icon={<CheckCircleOutlined />}>成功</Tag>
                        : <Tag color="red" icon={<CloseCircleOutlined />}>失败</Tag>,
                    },
                    {
                      title: '输出', key: 'out', width: 180,
                      render: (_: any, r: ConvertResultItem) => r.ok && r.outputPath ? (
                        <div>
                          <div className="result-size">{formatBytes(r.sizeBefore)} → {formatBytes(r.sizeAfter)}</div>
                          <Space size={4}>
                            <Button size="small" type="link" onClick={() => window.api.showItem(r.outputPath!)}>打开位置</Button>
                            <Button size="small" type="link" onClick={() => window.api.openPath(outputDir.trim() || appInfo?.exportsPath + '\\convert' || '')}>目录</Button>
                          </Space>
                        </div>
                      ) : (
                        <span className="result-error" title={r.error}>{r.error || '-'}</span>
                      ),
                    },
                  ]}
                />
              </>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
};

export default ConverterPage;
