import React, { useEffect, useState } from 'react';
import { normalizeThemeId } from '@shared/types/settings';
import { useUiStore } from '../../stores/ui-store';
import { UI_THEMES, getThemeMeta } from '../../theme';

const TitleBar: React.FC = () => {
  const [maximized, setMaximized] = useState(false);
  const settings = useUiStore(s => s.settings);
  const updateSettings = useUiStore(s => s.updateSettings);
  const currentTheme = normalizeThemeId(settings?.theme);
  const currentMeta = getThemeMeta(currentTheme);

  useEffect(() => {
    let alive = true;
    window.api.windowIsMaximized().then(m => { if (alive) setMaximized(m); }).catch(() => {});
    const off = window.api.onWindowMaximizedChanged((m) => setMaximized(m));
    return () => { alive = false; off(); };
  }, []);

  const switchTheme = async (id: typeof currentTheme) => {
    if (id === currentTheme) return;
    try {
      await updateSettings({ theme: id });
    } catch (err) {
      console.error('switch theme failed', err);
    }
  };

  return (
    <div className="app-titlebar" onDoubleClick={() => window.api.windowToggleMaximize()}>
      <div className="app-titlebar__brand">
        <span className="app-titlebar__logo">🩷</span>
        <span className="app-titlebar__title">StickerForge</span>
        <span className="app-titlebar__subtitle">表情包工坊</span>
      </div>

      <div
        className="theme-quick-switch"
        onDoubleClick={e => e.stopPropagation()}
        title={`当前界面风格：${currentMeta.name}（${currentMeta.tagline}）`}
      >
        <span className="theme-quick-switch__label">风格</span>
        {UI_THEMES.map(t => (
          <button
            key={t.id}
            type="button"
            className={`theme-swatch${currentTheme === t.id ? ' is-active' : ''}`}
            style={{ background: `linear-gradient(135deg, ${t.swatches[2]} 0%, ${t.swatches[2]} 48%, ${t.swatches[3]} 52%, ${t.swatches[3]} 100%)` }}
            title={`${t.name} · ${t.tagline}`}
            aria-label={`切换到${t.name}风格`}
            onClick={() => switchTheme(t.id)}
          />
        ))}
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
