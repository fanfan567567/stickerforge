import React, { useState } from 'react';
import { Checkbox, Tooltip } from 'antd';
import { PlayCircleFilled } from '@ant-design/icons';
import type { Sticker } from '@shared/types/sticker';
import { formatBytes, formatLabel, thumbUrl } from '../../utils/format';

interface Props {
  sticker: Sticker;
  selected: boolean;
  onToggleSelect: (id: string) => void;
  onOpen: (id: string) => void;
  listMode?: boolean;
}

const StickerCard: React.FC<Props> = ({ sticker, selected, onToggleSelect, onOpen, listMode }) => {
  const [imgError, setImgError] = useState(false);

  if (listMode) {
    return (
      <div className={`sticker-row${selected ? ' is-selected' : ''}`} onClick={() => onOpen(sticker.id)}>
        <Checkbox
          checked={selected}
          onClick={e => e.stopPropagation()}
          onChange={() => onToggleSelect(sticker.id)}
        />
        <div className="sticker-row__thumb">
          {imgError ? <span className="sticker-card__fallback">?</span> : (
            <img src={thumbUrl(sticker.id)} alt={sticker.name} onError={() => setImgError(true)} loading="lazy" />
          )}
        </div>
        <div className="sticker-row__name" title={sticker.name}>{sticker.name}</div>
        <div className="sticker-row__meta">{formatLabel(sticker.format)}</div>
        <div className="sticker-row__meta">
          {sticker.width}×{sticker.height}
        </div>
        <div className="sticker-row__meta">{sticker.isAnimated ? `${sticker.frameCount} 帧` : '静态'}</div>
        <div className="sticker-row__meta">{formatBytes(sticker.fileSize)}</div>
        <div className="sticker-row__meta sticker-row__usage" title={`已使用 ${sticker.usageCount || 0} 次`}>
          使用 {sticker.usageCount || 0} 次
        </div>
      </div>
    );
  }

  return (
    <div
      className={`sticker-card${selected ? ' is-selected' : ''}`}
      onClick={() => onOpen(sticker.id)}
    >
      <div className="sticker-card__thumb">
        {imgError ? (
          <span className="sticker-card__fallback">无法预览</span>
        ) : (
          <img
            src={thumbUrl(sticker.id)}
            alt={sticker.name}
            onError={() => setImgError(true)}
            loading="lazy"
            draggable={false}
          />
        )}
        <div className="sticker-card__check" onClick={e => e.stopPropagation()}>
          <Checkbox checked={selected} onChange={() => onToggleSelect(sticker.id)} />
        </div>
        {sticker.isAnimated && (
          <div className="sticker-card__anim" title={`动图 · ${sticker.frameCount} 帧`}>
            <PlayCircleFilled />
          </div>
        )}
      </div>
      <div className="sticker-card__info">
        <Tooltip title={sticker.name} mouseEnterDelay={0.6}>
          <div className="sticker-card__name">{sticker.name}</div>
        </Tooltip>
        <div className="sticker-card__meta">
          <span className="sticker-card__tag">{formatLabel(sticker.format)}</span>
          <span>{formatBytes(sticker.fileSize)}</span>
          <span className="sticker-card__usage" title={`已使用 ${sticker.usageCount || 0} 次`}>
            {sticker.usageCount > 0 ? `用 ${sticker.usageCount} 次` : '未用'}
          </span>
        </div>
      </div>
    </div>
  );
};

export default React.memo(StickerCard);
