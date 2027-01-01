import React, { useCallback, useEffect, useRef } from 'react';
import { Button, Empty, Spin } from 'antd';
import { SmileOutlined, ImportOutlined } from '@ant-design/icons';
import StickerCard from './StickerCard';
import { useStickerStore } from '../../stores/sticker-store';
import { useUiStore } from '../../stores/ui-store';

interface Props {
  onOpen: (id: string) => void;
  onImport: () => void;
}

const StickerGrid: React.FC<Props> = ({ onOpen, onImport }) => {
  const { stickers, total, loading, loadingMore, selectedIds, selectSticker, loadMore } = useStickerStore();
  const viewMode = useUiStore(s => s.viewMode);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Infinite scroll
  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 800) {
      void loadMore();
    }
  }, [loadMore]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.addEventListener('scroll', handleScroll, { passive: true });
    return () => el.removeEventListener('scroll', handleScroll);
  }, [handleScroll, stickers.length]);

  if (loading && stickers.length === 0) {
    return (
      <div className="sticker-center">
        <Spin size="large" />
      </div>
    );
  }

  if (!loading && stickers.length === 0) {
    return (
      <div className="sticker-center">
        <Empty
          image={<SmileOutlined style={{ fontSize: 64, color: '#555' }} />}
          description={
            <div style={{ color: '#999' }}>
              <div style={{ marginBottom: 12 }}>还没有表情包</div>
              <Button type="primary" icon={<ImportOutlined />} onClick={onImport}>
                导入第一批表情包
              </Button>
              <div style={{ marginTop: 10, fontSize: 12, color: '#666' }}>
                也可以直接把图片或文件夹拖进窗口
              </div>
            </div>
          }
        />
      </div>
    );
  }

  return (
    <div className="sticker-scroll" ref={scrollRef}>
      {viewMode === 'grid' ? (
        <div className="sticker-grid">
          {stickers.map(sticker => (
            <StickerCard
              key={sticker.id}
              sticker={sticker}
              selected={selectedIds.includes(sticker.id)}
              onToggleSelect={(id) => selectSticker(id, true)}
              onOpen={onOpen}
            />
          ))}
        </div>
      ) : (
        <div className="sticker-list">
          <div className="sticker-list__head">
            <span style={{ width: 22 }} />
            <span style={{ width: 44 }} />
            <span style={{ flex: 1 }}>名称</span>
            <span style={{ width: 60 }}>格式</span>
            <span style={{ width: 90 }}>尺寸</span>
            <span style={{ width: 70 }}>类型</span>
            <span style={{ width: 80 }}>大小</span>
            <span style={{ width: 90 }}>使用次数</span>
          </div>
          {stickers.map(sticker => (
            <StickerCard
              key={sticker.id}
              sticker={sticker}
              listMode
              selected={selectedIds.includes(sticker.id)}
              onToggleSelect={(id) => selectSticker(id, true)}
              onOpen={onOpen}
            />
          ))}
        </div>
      )}

      <div className="sticker-footer">
        {loadingMore ? (
          <Spin size="small" />
        ) : stickers.length < total ? (
          <Button size="small" type="link" onClick={() => loadMore()}>
            加载更多（{stickers.length} / {total}）
          </Button>
        ) : (
          <span>{stickers.length > 0 ? `已显示全部 ${total} 个` : ''}</span>
        )}
      </div>
    </div>
  );
};

export default StickerGrid;
