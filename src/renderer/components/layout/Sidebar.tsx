import React, { useEffect } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Menu, Typography } from 'antd';
import {
  AppstoreOutlined,
  SmileOutlined,
  SwapOutlined,
  FolderOutlined,
  SettingOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons';
import { useCollectionStore } from '../../stores/collection-store';
import { useUiStore } from '../../stores/ui-store';
import { normalizeThemeId } from '@shared/types/settings';
import { getThemeMeta } from '../../theme';

const Sidebar: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { collections, fetchCollections } = useCollectionStore();
  const rawTheme = useUiStore(s => s.settings?.theme);
  const menuTheme = getThemeMeta(normalizeThemeId(rawTheme)).isDark ? 'dark' : 'light';

  useEffect(() => {
    void fetchCollections();
  }, []);

  const selectedKey = () => {
    if (location.pathname.startsWith('/create')) return '/create';
    if (location.pathname.startsWith('/convert')) return '/convert';
    if (location.pathname.startsWith('/collections')) return '/collections';
    if (location.pathname.startsWith('/settings')) return '/settings';
    return '/';
  };

  const items: any[] = [
    { key: '/', icon: <AppstoreOutlined />, label: '表情包库' },
    { key: '/create', icon: <SmileOutlined />, label: '制作表情' },
    { key: '/convert', icon: <SwapOutlined />, label: '格式转换' },
    { key: '/collections', icon: <FolderOutlined />, label: '合集管理' },
  ];

  // Show up to 8 collections as shortcuts
  const shortcuts = collections.slice(0, 8).map(c => ({
    key: `/collection/${c.id}`,
    icon: <FolderOutlined />,
    label: c.name,
  }));

  return (
    <div className="app-sidebar">
      <div className="app-sidebar__section">
        <Menu
          mode="inline"
          selectedKeys={[selectedKey()]}
          items={items}
          onClick={({ key }) => navigate(key)}
          style={{ background: 'transparent', borderRight: 0 }}
          theme={menuTheme}
        />
      </div>

      {shortcuts.length > 0 && (
        <div className="app-sidebar__section app-sidebar__collections">
          <Typography.Text className="app-sidebar__label">我的合集</Typography.Text>
          <Menu
            mode="inline"
            selectedKeys={[location.pathname]}
            items={shortcuts}
            onClick={({ key }) => navigate(key)}
            style={{ background: 'transparent', borderRight: 0 }}
            theme={menuTheme}
          />
        </div>
      )}

      <div style={{ flex: 1 }} />

      <div className="app-sidebar__section">
        <Menu
          mode="inline"
          selectedKeys={[selectedKey()]}
          items={[{ key: '/settings', icon: <SettingOutlined />, label: '设置' }]}
          onClick={({ key }) => navigate(key)}
          style={{ background: 'transparent', borderRight: 0 }}
          theme={menuTheme}
        />
        <div className="app-sidebar__hint">
          <ThunderboltOutlined style={{ marginRight: 6 }} />
          微信 · QQ · Telegram · Discord 表情互导
        </div>
      </div>
    </div>
  );
};

export default Sidebar;
