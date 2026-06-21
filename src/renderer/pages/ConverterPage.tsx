import React, { useState } from 'react';
import { Typography, Card, Select, Button, Space, Slider, InputNumber, message, Table, Tag } from 'antd';
import { SwapOutlined, PlayCircleOutlined } from '@ant-design/icons';
import { useStickerStore } from '../stores/sticker-store';
import type { ImageFormat } from '@shared/types/sticker';
import { FORMAT_META } from '@shared/constants/formats';

const FORMAT_OPTIONS: { value: ImageFormat; label: string }[] = [
  { value: 'png', label: 'PNG (静态)' },
  { value: 'gif', label: 'GIF (动画)' },
  { value: 'webp', label: 'WebP (支持动画)' },
  { value: 'apng', label: 'APNG (动画PNG)' },
  { value: 'jpg', label: 'JPEG (静态)' },
];

const ConverterPage: React.FC = () => {
  const { stickers, selectedIds, fetchStickers } = useStickerStore();
  const [targetFormat, setTargetFormat] = useState<ImageFormat>('webp');
  const [quality, setQuality] = useState(80);
  const [maxWidth, setMaxWidth] = useState(0);
  const [maxHeight, setMaxHeight] = useState(0);
  const [converting, setConverting] = useState(false);
  const [results, setResults] = useState<Array<{ id: string; name: string; status: string }>>([]);

  const handleConvert = async () => {
    const ids = selectedIds.length > 0 ? selectedIds : stickers.slice(0, 10).map(s => s.id);
    if (ids.length === 0) {
      message.warning('请先选择表情包');
      return;
    }

    setConverting(true);
    const newResults: Array<{ id: string; name: string; status: string }> = [];

    for (const id of ids) {
      const sticker = stickers.find(s => s.id === id);
      const result = await window.api.startConversion({
        stickerId: id,
        sourcePath: sticker?.filePath || '',
        targetFormat,
        options: { quality, maxWidth: maxWidth || undefined, maxHeight: maxHeight || undefined },
      });

      newResults.push({
        id,
        name: sticker?.name || id,
        status: result?.error ? `失败: ${result.error}` : '完成',
      });
      setResults([...newResults]);
    }

    setConverting(false);
    message.success('转换完成');
    fetchStickers();
  };

  return (
    <div>
      <Typography.Title level={3}>格式转换</Typography.Title>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
        <Card title="转换设置">
          <Space direction="vertical" style={{ width: '100%' }} size="middle">
            <div>
              <Typography.Text>目标格式</Typography.Text>
              <Select
                value={targetFormat}
                onChange={setTargetFormat}
                options={FORMAT_OPTIONS}
                style={{ width: '100%', marginTop: 4 }}
              />
            </div>

            <div>
              <Typography.Text>质量: {quality}</Typography.Text>
              <Slider
                value={quality}
                onChange={setQuality}
                min={10}
                max={100}
                marks={{ 25: '25', 50: '50', 75: '75', 100: '100' }}
              />
            </div>

            <div style={{ display: 'flex', gap: 12 }}>
              <div>
                <Typography.Text>最大宽度</Typography.Text>
                <InputNumber
                  value={maxWidth}
                  onChange={v => setMaxWidth(v || 0)}
                  placeholder="不限"
                  min={0}
                  max={4096}
                  style={{ width: '100%', marginTop: 4 }}
                />
              </div>
              <div>
                <Typography.Text>最大高度</Typography.Text>
                <InputNumber
                  value={maxHeight}
                  onChange={v => setMaxHeight(v || 0)}
                  placeholder="不限"
                  min={0}
                  max={4096}
                  style={{ width: '100%', marginTop: 4 }}
                />
              </div>
            </div>

            <Button
              type="primary"
              icon={<SwapOutlined />}
              onClick={handleConvert}
              loading={converting}
              block
              size="large"
            >
              转换 {selectedIds.length > 0 ? selectedIds.length : Math.min(stickers.length, 10)} 个表情包
            </Button>
          </Space>
        </Card>

        <Card title="转换结果">
          {results.length === 0 ? (
            <div style={{ textAlign: 'center', padding: 40, color: '#666' }}>
              <PlayCircleOutlined style={{ fontSize: 36, marginBottom: 12 }} />
              <Typography.Paragraph type="secondary">
                选择表情包并设置目标格式，开始转换
              </Typography.Paragraph>
            </div>
          ) : (
            <Table
              dataSource={results}
              columns={[
                { title: '表情包', dataIndex: 'name', key: 'name', ellipsis: true },
                {
                  title: '状态', dataIndex: 'status', key: 'status',
                  render: (s: string) => (
                    <Tag color={s === '完成' ? 'green' : 'red'}>{s}</Tag>
                  ),
                },
              ]}
              size="small"
              pagination={false}
              rowKey="id"
            />
          )}
        </Card>
      </div>

      <Card style={{ marginTop: 16 }}>
        <Typography.Text type="secondary">
          已选择 {selectedIds.length} 个表情包 | 共 {stickers.length} 个 | 格式转换支持：GIF ↔ WebP ↔ APNG ↔ PNG ↔ JPEG
        </Typography.Text>
      </Card>
    </div>
  );
};

export default ConverterPage;
