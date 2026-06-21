import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { Menu } from 'antd';
import {
  AppstoreOutlined,
  SwapOutlined,
  FolderOutlined,
  SettingOutlined,
} from '@ant-design/icons';

const Sidebar: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();

  const selectedKey = () => {
    if (location.pathname.startsWith('/convert')) return '/convert';
    if (location.pathname.startsWith('/collections')) return '/collections';
    if (location.pathname.startsWith('/settings')) return '/settings';
    return '/';
  };

  const items = [
    { key: '/', icon: <AppstoreOutlined />, label: '表情包浏览' },
    { key: '/convert', icon: <SwapOutlined />, label: '格式转换' },
    { key: '/collections', icon: <FolderOutlined />, label: '合集管理' },
    { key: '/settings', icon: <SettingOutlined />, label: '设置' },
  ];

  return (
    <div className="app-sidebar">
      <Menu
        mode="inline"
        selectedKeys={[selectedKey()]}
        items={items}
        onClick={({ key }) => navigate(key)}
        style={{ background: 'transparent', borderRight: 0 }}
        theme="dark"
      />
    </div>
  );
};

export default Sidebar;
