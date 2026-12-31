import React, { useEffect, useState } from 'react';
import { useStickerStore } from '../../stores/sticker-store';
import { useUiStore } from '../../stores/ui-store';
import { formatBytes } from '../../utils/format';

const StatusBar: React.FC = () => {
  const revision = useStickerStore(s => s.revision);
  const selectedCount = useStickerStore(s => s.selectedIds.length);
  const appInfo = useUiStore(s => s.appInfo);
  const [stats, setStats] = useState<{ total: number; totalSize: number; animated: number } | null>(null);

  useEffect(() => {
    let alive = true;
    window.api.getStickerStats().then(s => { if (alive) setStats(s); }).catch(() => {});
    return () => { alive = false; };
  }, [revision]);

  return (
    <div className="app-statusbar">
      <span>
        {stats ? `共 ${stats.total} 个表情包 · 动图 ${stats.animated} 个 · 占用 ${formatBytes(stats.totalSize)}` : '就绪'}
        {selectedCount > 0 ? ` · 已选 ${selectedCount} 个` : ''}
      </span>
      <span>v{appInfo?.version || '1.1.0'}</span>
    </div>
  );
};

export default StatusBar;
