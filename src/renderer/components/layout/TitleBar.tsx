import React from 'react';

const TitleBar: React.FC = () => {
  const handleMinimize = () => window.api?.getAppInfo && (window as any).__electron?.minimize?.();
  const handleMaximize = () => window.api?.getAppInfo && (window as any).__electron?.maximize?.();
  const handleClose = () => window.api?.getAppInfo && (window as any).__electron?.close?.();

  return (
    <div className="app-titlebar">
      <span className="app-titlebar__title">StickerForge</span>
      <div className="app-titlebar__controls">
        <button className="app-titlebar__btn" onClick={handleMinimize} title="最小化">&#x2014;</button>
        <button className="app-titlebar__btn" onClick={handleMaximize} title="最大化">&#x25A1;</button>
        <button className="app-titlebar__btn app-titlebar__btn--close" onClick={handleClose} title="关闭">&#x2715;</button>
      </div>
    </div>
  );
};

export default TitleBar;
