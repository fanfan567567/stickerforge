import React, { useState } from 'react';
import { Card, Tag, Typography, Checkbox } from 'antd';
import { PlayCircleOutlined, FileImageOutlined } from '@ant-design/icons';
import type { Sticker } from '@shared/types/sticker';
import { FORMAT_META } from '@shared/constants/formats';

interface Props {
  sticker: Sticker;
  selected: boolean;
  onSelect: (id: string, multi: boolean) => void;
  onClick: (id: string) => void;
}

const StickerCard: React.FC<Props> = ({ sticker, selected, onSelect, onClick }) => {
  const [imgError, setImgError] = useState(false);

  const handleCheckbox = (e: React.MouseEvent) => {
    e.stopPropagation();
    onSelect(sticker.id, true);
  };

  const formatLabel = FORMAT_META[sticker.format]?.extension?.toUpperCase() || sticker.format.toUpperCase();

  return (
    <div
      style={{
        position: 'relative',
        borderRadius: 8,
        overflow: 'hidden',
        background: '#1f1f1f',
        border: selected ? '2px solid #1677ff' : '2px solid transparent',
        cursor: 'pointer',
        transition: 'all 0.15s',
      }}
      onClick={() => onClick(sticker.id)}
    >
      {/* Thumbnail */}
      <div style={{ width: '100%', aspectRatio: '1', overflow: 'hidden', background: '#141414', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {imgError ? (
          <FileImageOutlined style={{ fontSize: 40, color: '#444' }} />
        ) : (
          <img
            src={`sticker://thumbnails/${sticker.id.slice(0, 2)}/${sticker.id}.jpg`}
            alt={sticker.name}
            style={{ width: '100%', height: '100%', objectFit: 'contain' }}
            onError={() => setImgError(true)}
            loading="lazy"
          />
        )}
        {sticker.isAnimated && (
          <div style={{ position: 'absolute', top: 4, right: 4, background: 'rgba(0,0,0,0.7)', borderRadius: 4, padding: '2px 6px' }}>
            <PlayCircleOutlined style={{ fontSize: 12, color: '#fff' }} />
          </div>
        )}
      </div>

      {/* Info bar */}
      <div style={{ padding: '4px 8px 8px' }}>
        <Typography.Text
          ellipsis
          style={{ fontSize: 12, color: '#ccc', display: 'block', marginBottom: 4 }}
        >
          {sticker.name}
        </Typography.Text>
        <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
          <Tag color="default" style={{ fontSize: 10, lineHeight: '16px', margin: 0 }}>
            {formatLabel}
          </Tag>
          {sticker.width > 0 && (
            <Typography.Text style={{ fontSize: 10, color: '#666' }}>
              {sticker.width}x{sticker.height}
            </Typography.Text>
          )}
        </div>
      </div>

      {/* Selection checkbox */}
      <div
        style={{
          position: 'absolute',
          top: 4,
          left: 4,
          opacity: selected ? 1 : 0,
          transition: 'opacity 0.15s',
        }}
        onClick={handleCheckbox}
      >
        <Checkbox checked={selected} />
      </div>
    </div>
  );
};

export default React.memo(StickerCard);
