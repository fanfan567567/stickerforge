import React, { useEffect, useMemo } from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import { ConfigProvider, App as AntdApp } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { normalizeThemeId } from '@shared/types/settings';
import App from './App';
import { useUiStore } from './stores/ui-store';
import { getAntdTheme } from './theme';
import './global.css';

const ThemeRoot: React.FC = () => {
  const rawTheme = useUiStore(s => s.settings?.theme);
  const themeId = normalizeThemeId(rawTheme);
  const antdTheme = useMemo(() => getAntdTheme(themeId), [themeId]);

  useEffect(() => {
    document.documentElement.dataset.theme = themeId;
  }, [themeId]);

  return (
    <ConfigProvider locale={zhCN} theme={antdTheme}>
      <AntdApp>
        <HashRouter>
          <App />
        </HashRouter>
      </AntdApp>
    </ConfigProvider>
  );
};

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeRoot />
  </React.StrictMode>,
);
