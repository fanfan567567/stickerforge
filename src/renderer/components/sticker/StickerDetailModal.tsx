import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Input, Descriptions, Button, Space, Select, Popconfirm, Tag, message, Typography } from 'antd';
import {
  CopyOutlined,
  SaveOutlined,
  FolderOpenOutlined,
  DeleteOutlined,
  CheckOutlined,
  WechatOutlined,
  QqOutlined,
} from '@ant-design/icons';
import type { Sticker } from '@shared/types/sticker';
import type { Tag as TagType } from '@shared/types/tag';
import { PLATFORM_META } from '@shared/constants/platforms';
import { useStickerStore } from '../../stores/sticker-store';
import { useCollectionStore } from '../../stores/collection-store';
import { formatBytes, formatDateTime, formatDuration, formatLabel, mediaUrl } from '../../utils/format';

interface Props {
  stickerId: string | null;
  onClose: () => void;
}

const StickerDetailModal: React.FC<Props> = ({ stickerId, onClose }) => {
  const [sticker, setSticker] = useState<Sticker | null>(null);
  const [name, setName] = useState('');
  const [allTags, setAllTags] = useState<TagType[]>([]);
  const [tagNames, setTagNames] = useState<string[]>([]);
  const [collectionIds, setCollectionIds] = useState<string[]>([]);
  const [savingName, setSavingName] = useState(false);
  const [sendingTo, setSendingTo] = useState<'wechat' | 'qq' | null>(null);

  const { deleteStickers, updateLocalSticker } = useStickerStore();
  const { collections, fetchTree, addStickers, removeStickers } = useCollectionStore();

  useEffect(() => {
    if (!stickerId) return;
    let alive = true;
    (async () => {
      try {
        const [s, tags, myTags, myCollections, allTagsList] = await Promise.all([
          window.api.getStickerById(stickerId),
          window.api.getTags(),
          window.api.getStickerTags(stickerId),
          window.api.getStickerCollections(stickerId),
          window.api.getTags(),
        ]);
        if (!alive) return;
        setSticker(s);
        setName(s?.name || '');
        setAllTags(allTagsList);
        setTagNames(myTags.map(t => t.name));
        setCollectionIds(myCollections);
        setAllTags(tags);
        void fetchTree();
      } catch (err) {
        console.error(err);
      }
    })();
    return () => { alive = false; };
  }, [stickerId]);

  const previewSrc = sticker ? `${mediaUrl(sticker.id)}?t=${sticker.updatedAt}` : '';
  const tagOptions = useMemo(() => allTags.map(t => ({ value: t.name, label: t.name })), [allTags]);
  const collectionOptions = useMemo(
    () => collections.map(c => ({ value: c.id, label: c.name })),
    [collections],
  );

  const handleSaveName = async () => {
    if (!sticker) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed === sticker.name) { setName(sticker.name); return; }
    setSavingName(true);
    try {
      const updated = await window.api.updateSticker(sticker.id, { name: trimmed });
      if (updated) {
        setSticker(updated);
        updateLocalSticker(updated);
        message.success('名称已保存');
      }
    } finally {
      setSavingName(false);
    }
  };

  const handleTagsChange = async (names: string[]) => {
    if (!sticker) return;
    setTagNames(names);
    try {
      const ids: string[] = [];
      for (const n of names) {
        const trimmed = n.trim();
        if (!trimmed) continue;
        const existing = allTags.find(t => t.name.toLowerCase() === trimmed.toLowerCase());
        if (existing) ids.push(existing.id);
        else {
          const created = await window.api.createTag({ name: trimmed });
          ids.push(created.id);
          setAllTags(prev => [...prev, created]);
        }
      }
      await window.api.setStickerTags(sticker.id, ids);
    } catch (err: any) {
      message.error(err?.message || '设置标签失败');
    }
  };

  const handleCollectionsChange = async (next: string[]) => {
    if (!sticker) return;
    const added = next.filter(id => !collectionIds.includes(id));
    const removed = collectionIds.filter(id => !next.includes(id));
    setCollectionIds(next);
    try {
      for (const cid of added) await window.api.addStickersToCollection([sticker.id], cid);
      for (const cid of removed) await window.api.removeStickersFromCollection([sticker.id], cid);
      await fetchTree();
    } catch (err: any) {
      message.error(err?.message || '更新合集失败');
    }
  };

  const handleCopy = async () => {
    if (!sticker) return;
    const res = await window.api.copyStickerImage(sticker.id);
    if (res.ok) {
      message.success('已复制到剪贴板，可直接粘贴到聊天窗口');
      const fresh = await window.api.getStickerById(sticker.id);
      if (fresh) { setSticker(fresh); updateLocalSticker(fresh); }
      void useStickerStore.getState().refresh();
    } else {
      message.error(res.error || '复制失败');
    }
  };

  const handleSendTo = async (target: 'wechat' | 'qq') => {
    if (!sticker) return;
    setSendingTo(target);
    try {
      const res = await window.api.sendStickerToPlatform(sticker.id, target);
      if (res.ok) {
        if (res.focused) message.success(res.note || '已复制并切换窗口，按 Ctrl+V 粘贴发送');
        else message.info({ content: res.note || '已复制到剪贴板，请在聊天窗口粘贴', duration: 5 });
        const fresh = await window.api.getStickerById(sticker.id);
        if (fresh) { setSticker(fresh); updateLocalSticker(fresh); }
        void useStickerStore.getState().refresh();
      } else {
        message.error(res.error || '发送失败');
      }
    } catch (err: any) {
      message.error(err?.message || '发送失败');
    } finally {
      setSendingTo(null);
    }
  };

  const handleSaveAs = async () => {
    if (!sticker) return;
    const res = await window.api.saveStickerAs(sticker.id);
    if (res.ok) message.success('已另存为文件');
    else if (!res.canceled) message.error(res.error || '保存失败');
  };

  const handleDelete = async () => {
    if (!sticker) return;
    await deleteStickers([sticker.id]);
    message.success('已删除');
    onClose();
  };

  return (
    <Modal
      open={!!stickerId}
      onCancel={onClose}
      footer={null}
      width={760}
      title={null}
      destroyOnClose
      centered
    >
      {!sticker ? (
        <div style={{ height: 320, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#888' }}>
          加载中...
        </div>
      ) : (
        <div className="detail-layout">
          <div className="detail-preview">
            <img src={previewSrc} alt={sticker.name} draggable={false} />
            {sticker.isAnimated && <div className="detail-preview__badge">动图 {sticker.frameCount} 帧</div>}
          </div>

          <div className="detail-info">
            <Typography.Title level={4} style={{ marginTop: 0, marginBottom: 12 }}>
              表情详情
            </Typography.Title>

            <div className="detail-field">
              <label>名称</label>
              <div style={{ display: 'flex', gap: 8 }}>
                <Input
                  value={name}
                  onChange={e => setName(e.target.value)}
                  onPressEnter={handleSaveName}
                  maxLength={80}
                />
                <Button
                  icon={<CheckOutlined />}
                  onClick={handleSaveName}
                  loading={savingName}
                  disabled={name.trim() === sticker.name}
                >
                  保存
                </Button>
              </div>
            </div>

            <div className="detail-field">
              <label>标签</label>
              <Select
                mode="tags"
                style={{ width: '100%' }}
                placeholder="输入标签后回车，例如：猫猫、无语、打工人"
                value={tagNames}
                options={tagOptions}
                onChange={handleTagsChange}
                tokenSeparators={[',', '，']}
              />
            </div>

            <div className="detail-field">
              <label>所属合集</label>
              <Select
                mode="multiple"
                style={{ width: '100%' }}
                placeholder="添加到合集..."
                value={collectionIds}
                options={collectionOptions}
                onChange={handleCollectionsChange}
                optionFilterProp="label"
              />
            </div>

            <Descriptions size="small" column={2} style={{ marginTop: 8 }}>
              <Descriptions.Item label="格式"><Tag>{formatLabel(sticker.format)}</Tag></Descriptions.Item>
              <Descriptions.Item label="尺寸">{sticker.width} × {sticker.height}</Descriptions.Item>
              <Descriptions.Item label="帧数">{sticker.frameCount}</Descriptions.Item>
              <Descriptions.Item label="时长">{formatDuration(sticker.durationMs)}</Descriptions.Item>
              <Descriptions.Item label="大小">{formatBytes(sticker.fileSize)}</Descriptions.Item>
              <Descriptions.Item label="来源">{sticker.sourcePlatform ? (PLATFORM_META[sticker.sourcePlatform]?.displayName || sticker.sourcePlatform) : '本地'}</Descriptions.Item>
              <Descriptions.Item label="使用次数">{sticker.usageCount || 0} 次</Descriptions.Item>
              <Descriptions.Item label="最近使用">{formatDateTime(sticker.lastUsedAt)}</Descriptions.Item>
              <Descriptions.Item label="导入时间" span={2}>{formatDateTime(sticker.createdAt)}</Descriptions.Item>
              {sticker.originalName && (
                <Descriptions.Item label="原始文件" span={2}>{sticker.originalName}</Descriptions.Item>
              )}
            </Descriptions>

            <Space wrap style={{ marginTop: 16 }}>
              <Button
                type="primary"
                icon={<WechatOutlined />}
                loading={sendingTo === 'wechat'}
                onClick={() => handleSendTo('wechat')}
              >
                发送到微信
              </Button>
              <Button
                type="primary"
                icon={<QqOutlined />}
                loading={sendingTo === 'qq'}
                onClick={() => handleSendTo('qq')}
                style={{ background: '#3b82f6' }}
              >
                发送到 QQ
              </Button>
              <Button icon={<CopyOutlined />} onClick={handleCopy}>复制图片</Button>
              <Button icon={<SaveOutlined />} onClick={handleSaveAs}>另存为</Button>
              <Button icon={<FolderOpenOutlined />} onClick={() => window.api.revealSticker(sticker.id)}>
                打开位置
              </Button>
              <Popconfirm title="确定删除这个表情包？" description="会同时删除本地保存的文件" onConfirm={handleDelete}>
                <Button danger icon={<DeleteOutlined />}>删除</Button>
              </Popconfirm>
            </Space>
            <div className="modal-hint" style={{ marginTop: 8 }}>
              发送到微信 / QQ：自动把表情图片复制到剪贴板并切到对应窗口，在聊天框按 Ctrl+V 即可发送（每次发送会计入使用次数）。
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
};

export default StickerDetailModal;
