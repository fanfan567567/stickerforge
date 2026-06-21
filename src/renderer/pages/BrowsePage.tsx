import React, { useEffect } from 'react';
import { Button, Space, Typography, Input, Dropdown } from 'antd';
import { PlusOutlined, SearchOutlined, ExportOutlined, DeleteOutlined, AppstoreOutlined, UnorderedListOutlined } from '@ant-design/icons';
import { useParams } from 'react-router-dom';
import StickerGrid from '../components/sticker/StickerGrid';
import { useStickerStore } from '../stores/sticker-store';
import { useUiStore } from '../stores/ui-store';

const BrowsePage: React.FC = () => {
  const { id: collectionId } = useParams<{ id: string }>();
  const { selectedIds, deleteStickers, fetchStickers, setFilter, searchStickers } = useStickerStore();
  const { viewMode, setViewMode, setImportDialogOpen, setExportDialogOpen } = useUiStore();

  useEffect(() => {
    if (collectionId) {
      setFilter({ collectionId });
    } else {
      fetchStickers();
    }
  }, [collectionId]);

  const handleSearch = (value: string) => {
    if (value.trim()) {
      searchStickers(value);
    } else {
      fetchStickers();
    }
  };

  const handleImport = async () => {
    setImportDialogOpen(true);
    try {
      const folder = await window.api.openFolderDialog();
      if (folder) {
        const ids = await window.api.importStickers(folder, 'generic', {});
        if (Array.isArray(ids)) {
          fetchStickers();
        }
      }
    } catch (err) {
      console.error('Import failed:', err);
    }
    setImportDialogOpen(false);
  };

  const handleDelete = async () => {
    if (selectedIds.length > 0) {
      await deleteStickers(selectedIds);
    }
  };

  const handleExport = async () => {
    if (selectedIds.length === 0) return;
    setExportDialogOpen(true);
    try {
      const folder = await window.api.openFolderDialog();
      if (folder) {
        await window.api.exportStickers({
          stickerIds: selectedIds,
          outputDir: folder,
          platform: 'generic',
        });
      }
    } catch (err) {
      console.error('Export failed:', err);
    }
    setExportDialogOpen(false);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Toolbar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 0 12px',
        flexShrink: 0,
      }}>
        <Space>
          <Button type="primary" icon={<PlusOutlined />} onClick={handleImport}>
            导入表情包
          </Button>
          <Button
            icon={<ExportOutlined />}
            disabled={selectedIds.length === 0}
            onClick={handleExport}
          >
            导出 ({selectedIds.length})
          </Button>
          <Button
            danger
            icon={<DeleteOutlined />}
            disabled={selectedIds.length === 0}
            onClick={handleDelete}
          >
            删除
          </Button>
        </Space>

        <Space>
          <Input.Search
            placeholder="搜索表情包..."
            prefix={<SearchOutlined />}
            allowClear
            onSearch={handleSearch}
            style={{ width: 240 }}
          />
          <Button
            type={viewMode === 'grid' ? 'primary' : 'default'}
            icon={<AppstoreOutlined />}
            onClick={() => setViewMode('grid')}
          />
          <Button
            type={viewMode === 'list' ? 'primary' : 'default'}
            icon={<UnorderedListOutlined />}
            onClick={() => setViewMode('list')}
          />
        </Space>
      </div>

      {/* Grid */}
      <div style={{ flex: 1, overflow: 'hidden' }}>
        <StickerGrid />
      </div>
    </div>
  );
};

export default BrowsePage;
