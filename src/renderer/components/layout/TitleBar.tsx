import React, { useEffect, useState } from 'react';

const TitleBar: React.FC = () => {
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    let alive = true;
    window.api.windowIsMaximized().then(m => { if (alive) setMaximized(m); }).catch(() => {});
    const off = window.api.onWindowMaximizedChanged((m) => setMaximized(m));
    return () => { alive = false; off(); };
  }, []);

  return (
    <div className="app-titlebar" onDoubleClick={() => window.api.windowToggleMaximize()}>
      <div className="app-titlebar__brand">
        <span className="app-titlebar__logo">🩷</span>
        <span className="app-titlebar__title">StickerForge</span>
        <span className="app-titlebar__subtitle">表情包工坊</span>
      </div>
      <div className="app-titlebar__controls" onDoubleClick={e => e.stopPropagation()}>
        <button className="app-titlebar__btn" onClick={() => window.api.windowMinimize()} title="最小化">
          <span style={{ fontSize: 11 }}>─</span>
        </button>
        <button className="app-titlebar__btn" onClick={() => window.api.windowToggleMaximize()} title={maximized ? '还原' : '最大化'}>
          {maximized ? (
            <svg width="11" height="11" viewBox="0 0 11 11"><rect x="1" y="3" width="7" height="7" fill="none" stroke="currentColor" strokeWidth="1.2"/><path d="M3 3V1h7v7H8" fill="none" stroke="currentColor" strokeWidth="1.2"/></svg>
          ) : (
            <svg width="11" height="11" viewBox="0 0 11 11"><rect x="1.5" y="1.5" width="8" height="8" fill="none" stroke="currentColor" strokeWidth="1.2"/></svg>
          )}
        </button>
        <button className="app-titlebar__btn app-titlebar__btn--close" onClick={() => window.api.windowClose()} title="关闭">
          <span style={{ fontSize: 13 }}>✕</span>
        </button>
      </div>
    </div>
  );
};

export default TitleBar;
