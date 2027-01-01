import React, { useEffect, useMemo, useState } from 'react';
import {
  Button as AntButton,
  Space as AntSpace,
  Input as AntInput,
  Select as AntSelect,
  Popconfirm as AntPopconfirm,
  message as antMessage,
  Breadcrumb,
  Tag,
} from 'antd';
import {
  PlusOutlined,
  SearchOutlined,
  DeleteOutlined,
  SmileOutlined,
  AppstoreOutlined as GridIcon,
  UnorderedListOutlined as ListIcon,
  CheckSquareOutlined,
  CloseCircleOutlined,
  FolderOutlined,
  ImportOutlined,
  WechatOutlined,
  QqOutlined,
} from '@ant-design/icons';
import { useParams, useNavigate } from 'react-router-dom';
import StickerGrid from '../components/sticker/StickerGrid';
import StickerDetailModal from '../components/sticker/StickerDetailModal';
import ImportModal from '../components/modals/ImportModal';
import BatchSendModal from '../components/modals/BatchSendModal';
import BatchAddModal from '../components/modals/BatchAddModal';
import { useStickerStore } from '../stores/sticker-store';
import { useUiStore } from '../stores/ui-store';
import { useCollectionStore } from '../stores/collection-store';
import { FORMAT_FILTER_OPTIONS, ANIMATED_FILTER_OPTIONS, SORT_OPTIONS, PLATFORM_FILTER_OPTIONS } from '../utils/format';
import type { Tag as TagType } from '@shared/types/tag';

const BrowsePage: React.FC = () => {
  const { id: collectionId } = useParams<{ id: string }>();
  const navigate = useNavigate();

  const {
    stickers, total, loading, selectedIds, filter, query,
    fetchStickers, setFilter, setQuery, setSelection, selectAll, clearSelection,
    deleteStickers, refresh,
  } = useStickerStore();
  const viewMode = useUiStore(s => s.viewMode);
  const setViewMode = useUiStore(s => s.setViewMode);
  const { collections, removeStickers } = useCollectionStore();

  const [tags, setTags] = useState<TagType[]>([]);
  const [importOpen, setImportOpen] = useState(false);
  const [batchAddOpen, setBatchAddOpen] = useState(false);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [pendingPaths, setPendingPaths] = useState<string[]>([]);
  const [dragOver, setDragOver] = useState(false);
  const [searchText, setSearchText] = useState(query);
  const [batchPlatform, setBatchPlatform] = useState<'wechat' | 'qq' | null>(null);

  // Initial load + react to route collection change
  useEffect(() => {
    setFilter({ collectionId: collectionId || undefined });
  }, [collectionId]);

  useEffect(() => {
    window.api.getTags().then(setTags).catch(() => {});
  }, []);

  const collection = useMemo(
    () => collections.find(c => c.id === collectionId),
    [collections, collectionId],
  );

  const openImport = (paths: string[] = []) => {
    setPendingPaths(paths);
    setImportOpen(true);
  };

  const handleSearch = (value: string) => {
    setSearchText(value);
    void setQuery(value);
  };

  const handleDelete = async () => {
    const count = selectedIds.length;
    await deleteStickers(selectedIds);
    clearSelection();
    antMessage.success(`已删除 ${count} 个表情包`);
  };

  const handleRemoveFromCollection = async () => {
    if (!collectionId || selectedIds.length === 0) return;
    await removeStickers(selectedIds, collectionId);
    clearSelection();
    void refresh();
    antMessage.success('已从合集移除');
  };

  const isFiltered = !!(filter.format || filter.isAnimated !== undefined || filter.tagId || filter.sourcePlatform || query);

  return (
    <div
      className="page"
      onDragOver={e => { e.preventDefault(); if (!dragOver) setDragOver(true); }}
      onDragLeave={e => {
        if (e.currentTarget === e.target) setDragOver(false);
      }}
      onDrop={e => {
        e.preventDefault();
        setDragOver(false);
        const files = Array.from(e.dataTransfer.files || []);
        const paths = files.map(f => window.api.getPathForFile(f)).filter(Boolean);
        if (paths.length > 0) openImport(paths);
        else antMessage.warning('没有识别到可导入的文件');
      }}
    >
      {dragOver && (
        <div className="drop-overlay">
          <ImportOutlined style={{ fontSize: 56, marginBottom: 12 }} />
          <div>松开鼠标，导入表情包</div>
        </div>
      )}

      {collectionId && (
        <div className="page-header">
          <Breadcrumb
            items={[
              { title: <a onClick={() => navigate('/')}>表情包库</a> },
              { title: <span><FolderOutlined /> {collection?.name || '合集'}</span> },
            ]}
          />
          <Tag color="blue">{total} 个表情包</Tag>
        </div>
      )}

      <div className="toolbar">
        <AntSpace wrap>
          <AntButton type="primary" icon={<PlusOutlined />} onClick={() => openImport()}>
            导入表情包
          </AntButton>
          <AntButton
            icon={<WechatOutlined />}
            disabled={selectedIds.length === 0}
            onClick={() => setBatchPlatform('wechat')}
            title={selectedIds.length === 0 ? '请先勾选要发送的表情' : `把选中的 ${selectedIds.length} 个表情直接批量发送到微信当前聊天（不走文件）`}
          >
            发送到微信{selectedIds.length > 1 ? ` (${selectedIds.length})` : ''}
          </AntButton>
          <AntButton
            icon={<QqOutlined />}
            disabled={selectedIds.length === 0}
            onClick={() => setBatchPlatform('qq')}
            title={selectedIds.length === 0 ? '请先勾选要发送的表情' : `把选中的 ${selectedIds.length} 个表情直接批量发送到 QQ 当前聊天（不走文件）`}
          >
            发送到 QQ{selectedIds.length > 1 ? ` (${selectedIds.length})` : ''}
          </AntButton>
          <AntButton
            icon={<SmileOutlined />}
            disabled={selectedIds.length === 0}
            onClick={() => setBatchAddOpen(true)}
            title={selectedIds.length === 0 ? '请先勾选要添加的表情' : `把选中的 ${selectedIds.length} 个表情批量添加到 QQ 收藏表情`}
          >
            批量添加到表情{selectedIds.length > 1 ? ` (${selectedIds.length})` : ''}
          </AntButton>
          {collectionId ? (
            <AntButton icon={<CloseCircleOutlined />} disabled={selectedIds.length === 0} onClick={handleRemoveFromCollection}>
              移出合集
            </AntButton>
          ) : null}
          <AntPopconfirm
            title={`确定删除选中的 ${selectedIds.length} 个表情包？`}
            description="会同时删除本地保存的文件，无法恢复"
            onConfirm={handleDelete}
          >
            <AntButton danger icon={<DeleteOutlined />} disabled={selectedIds.length === 0}>
              删除
            </AntButton>
          </AntPopconfirm>
          <AntButton
            icon={<CheckSquareOutlined />}
            onClick={() => (selectedIds.length === stickers.length && stickers.length > 0 ? clearSelection() : selectAll())}
            disabled={stickers.length === 0}
          >
            {selectedIds.length === stickers.length && stickers.length > 0 ? '取消全选' : '全选'}
          </AntButton>
        </AntSpace>

        <AntSpace wrap>
          <AntInput.Search
            placeholder="搜索名称 / 标签 / emoji"
            prefix={<SearchOutlined />}
            allowClear
            value={searchText}
            onChange={e => {
              setSearchText(e.target.value);
              if (!e.target.value) void setQuery('');
            }}
            onSearch={handleSearch}
            style={{ width: 220 }}
          />
          <AntSelect
            className="platform-filter-select"
            value={filter.sourcePlatform || ''}
            options={PLATFORM_FILTER_OPTIONS}
            onChange={v => setFilter({ sourcePlatform: (v || undefined) as any })}
            style={{ width: 140 }}
            title="按平台筛选表情包"
          />
          <AntSelect
            value={filter.format || ''}
            options={FORMAT_FILTER_OPTIONS}
            onChange={v => setFilter({ format: (v || undefined) as any })}
            style={{ width: 116 }}
          />
          <AntSelect
            value={filter.isAnimated === undefined ? '' : filter.isAnimated ? 'animated' : 'static'}
            options={ANIMATED_FILTER_OPTIONS}
            onChange={v => setFilter({ isAnimated: v === '' ? undefined : v === 'animated' })}
            style={{ width: 110 }}
          />
          {tags.length > 0 && (
            <AntSelect
              placeholder="按标签筛选"
              allowClear
              value={filter.tagId}
              options={tags.map(t => ({ value: t.id, label: t.name }))}
              onChange={v => setFilter({ tagId: v })}
              style={{ width: 130 }}
            />
          )}
          {isFiltered && (
            <AntButton type="link" onClick={() => { setSearchText(''); useStickerStore.getState().resetFilters(); }}>
              清空筛选
            </AntButton>
          )}
          <AntSelect
            value={filter.sortBy || 'recent'}
            options={SORT_OPTIONS}
            onChange={v => setFilter({ sortBy: v as any })}
            style={{ width: 132 }}
            title="排序方式"
          />
          <AntButton
            type={viewMode === 'grid' ? 'primary' : 'default'}
            icon={<GridIcon />}
            onClick={() => setViewMode('grid')}
            title="网格视图"
          />
          <AntButton
            type={viewMode === 'list' ? 'primary' : 'default'}
            icon={<ListIcon />}
            onClick={() => setViewMode('list')}
            title="列表视图"
          />
        </AntSpace>
      </div>

      <div className="page-body">
        <StickerGrid onOpen={setDetailId} onImport={() => openImport()} />
      </div>

      <ImportModal
        open={importOpen}
        initialPaths={pendingPaths}
        onClose={() => setImportOpen(false)}
        onImported={() => refresh()}
      />
      <BatchSendModal
        open={batchPlatform !== null}
        platform={batchPlatform || 'qq'}
        stickerIds={selectedIds}
        onClose={() => setBatchPlatform(null)}
        onDone={() => void refresh()}
      />
      <BatchAddModal
        open={batchAddOpen}
        stickerIds={selectedIds}
        onClose={() => setBatchAddOpen(false)}
      />
      <StickerDetailModal
        stickerId={detailId}
        onClose={() => setDetailId(null)}
      />
    </div>
  );
};

export default BrowsePage;
