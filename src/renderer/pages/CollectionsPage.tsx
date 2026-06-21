import React, { useEffect, useState } from 'react';
import { Typography, Card, Button, Space, Modal, Input, Tree, message, Dropdown } from 'antd';
import { PlusOutlined, DeleteOutlined, EditOutlined, FolderOutlined } from '@ant-design/icons';
import { useCollectionStore } from '../stores/collection-store';
import { useStickerStore } from '../stores/sticker-store';
import type { CollectionTreeNode } from '@shared/types/collection';

const CollectionsPage: React.FC = () => {
  const { tree, fetchTree, createCollection, deleteCollection, updateCollection, addStickers } = useCollectionStore();
  const { selectedIds, clearSelection } = useStickerStore();
  const [modalOpen, setModalOpen] = useState(false);
  const [editName, setEditName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [parentId, setParentId] = useState<string | null>(null);

  useEffect(() => {
    fetchTree();
  }, []);

  const handleCreate = async () => {
    if (!editName.trim()) return;
    await createCollection({ name: editName.trim(), parentId });
    setModalOpen(false);
    setEditName('');
    setParentId(null);
    message.success('合集已创建');
  };

  const handleDelete = async (id: string) => {
    await deleteCollection(id);
    message.success('合集已删除');
  };

  const handleAddStickers = async (collectionId: string) => {
    if (selectedIds.length === 0) {
      message.warning('请先在浏览页选择表情包');
      return;
    }
    await addStickers(selectedIds, collectionId);
    clearSelection();
    message.success(`已将 ${selectedIds.length} 个表情包添加到合集`);
  };

  const toTreeData = (nodes: CollectionTreeNode[]): any[] =>
    nodes.map(node => ({
      key: node.id,
      title: (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '4px 0' }}>
          <span>
            <FolderOutlined style={{ marginRight: 8, color: '#faad14' }} />
            {node.name}
            <span style={{ color: '#666', marginLeft: 8, fontSize: 12 }}>
              ({node.stickerCount})
            </span>
          </span>
          <Space size="small" onClick={e => e.stopPropagation()}>
            <Button
              size="small"
              type="link"
              icon={<PlusOutlined />}
              onClick={() => handleAddStickers(node.id)}
              title="添加选中的表情包"
            />
            <Button
              size="small"
              type="link"
              danger
              icon={<DeleteOutlined />}
              onClick={() => handleDelete(node.id)}
            />
          </Space>
        </div>
      ),
      children: toTreeData(node.children),
    }));

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
        <Typography.Title level={3} style={{ margin: 0 }}>合集管理</Typography.Title>
        <Button
          type="primary"
          icon={<PlusOutlined />}
          onClick={() => { setEditingId(null); setEditName(''); setModalOpen(true); }}
        >
          新建合集
        </Button>
      </div>

      <Card>
        {tree.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 40, color: '#888' }}>
            <FolderOutlined style={{ fontSize: 48, marginBottom: 16 }} />
            <Typography.Paragraph type="secondary">
              还没有合集，点击「新建合集」开始分类管理你的表情包
            </Typography.Paragraph>
          </div>
        ) : (
          <Tree
            treeData={toTreeData(tree)}
            defaultExpandAll
            blockNode
            style={{ background: 'transparent' }}
          />
        )}
      </Card>

      <Modal
        title="新建合集"
        open={modalOpen}
        onOk={handleCreate}
        onCancel={() => setModalOpen(false)}
        okText="创建"
        cancelText="取消"
      >
        <Input
          placeholder="输入合集名称"
          value={editName}
          onChange={e => setEditName(e.target.value)}
          onPressEnter={handleCreate}
          autoFocus
        />
      </Modal>
    </div>
  );
};

export default CollectionsPage;
