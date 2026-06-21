import React, { useRef, useCallback } from 'react';
import { useVirtualizer } from '@tanstack/react-virtual';
import { Empty, Spin } from 'antd';
import { SmileOutlined } from '@ant-design/icons';
import StickerCard from './StickerCard';
import { useStickerStore } from '../../stores/sticker-store';
import { useUiStore } from '../../stores/ui-store';

const CARD_SIZE = 200;
const GAP = 12;
const CONTAINER_PADDING = 16;

const StickerGrid: React.FC = () => {
  const parentRef = useRef<HTMLDivElement>(null);
  const { stickers, total, loading, selectedIds, selectSticker } = useStickerStore();
  const { openDetailPanel } = useUiStore();

  // Calculate columns based on container width
  const containerWidth = parentRef.current?.clientWidth || 800;
  const availableWidth = containerWidth - CONTAINER_PADDING * 2;
  const columns = Math.max(2, Math.floor(availableWidth / (CARD_SIZE + GAP)));
  const cardActualWidth = (availableWidth - GAP * (columns - 1)) / columns;
  const rows = Math.ceil(stickers.length / columns);

  const virtualizer = useVirtualizer({
    count: rows,
    getScrollElement: () => parentRef.current,
    estimateSize: () => cardActualWidth + 44, // card + info bar
    overscan: 2,
  });

  const handleCardClick = useCallback((id: string) => {
    openDetailPanel(id);
  }, [openDetailPanel]);

  const handleSelect = useCallback((id: string, multi: boolean) => {
    selectSticker(id, multi);
  }, [selectSticker]);

  if (loading && stickers.length === 0) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
        <Spin size="large" />
      </div>
    );
  }

  if (!loading && stickers.length === 0) {
    return (
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
        <Empty
          image={<SmileOutlined style={{ fontSize: 64, color: '#444' }} />}
          description="暂无表情包，点击导入按钮或拖拽文件夹开始使用"
        />
      </div>
    );
  }

  return (
    <div
      ref={parentRef}
      style={{ height: '100%', overflow: 'auto', padding: CONTAINER_PADDING }}
    >
      <div
        style={{
          height: `${virtualizer.getTotalSize()}px`,
          width: '100%',
          position: 'relative',
        }}
      >
        {virtualizer.getVirtualItems().map((virtualRow) => (
          <div
            key={virtualRow.key}
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width: '100%',
              height: `${virtualRow.size}px`,
              transform: `translateY(${virtualRow.start}px)`,
              display: 'flex',
              gap: GAP,
            }}
          >
            {Array.from({ length: columns }).map((_, colIndex) => {
              const stickerIndex = virtualRow.index * columns + colIndex;
              const sticker = stickers[stickerIndex];
              if (!sticker) return <div key={colIndex} style={{ width: cardActualWidth, flexShrink: 0 }} />;

              return (
                <div key={sticker.id} style={{ width: cardActualWidth, flexShrink: 0 }}>
                  <StickerCard
                    sticker={sticker}
                    selected={selectedIds.includes(sticker.id)}
                    onSelect={handleSelect}
                    onClick={handleCardClick}
                  />
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {stickers.length < total && (
        <div style={{ textAlign: 'center', padding: 16 }}>
          <span style={{ color: '#666', fontSize: 12 }}>
            {stickers.length} / {total}
          </span>
        </div>
      )}
    </div>
  );
};

export default StickerGrid;
