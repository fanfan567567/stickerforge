import React, { useEffect, useState } from 'react';
import {
  Typography, Card, Button, Space, Modal, Input, Tree, message, Select, Popconfirm, Tag, Empty,
} from 'antd';
import {
  PlusOutlined, DeleteOutlined, EditOutlined, FolderOutlined, FolderOpenOutlined, PlusCircleOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useCollectionStore } from '../stores/collection-store';
import { useStickerStore } from '../stores/sticker-store';
import type { CollectionTreeNode, Collection } from '@shared/types/collection';

const CollectionsPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    tree, collections, fetchTree, createCollection, updateCollection, deleteCollection, addStickers,
  } = useCollectionStore();
  const { selectedIds, clearSelection } = useStickerStore();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void fetchTree();
  }, []);

  const openCreate = (parent: string | null = null) => {
    setEditingId(null);
    setName('');
    setParentId(parent);
    setModalOpen(true);
  };

  const openEdit = (node: Collection) => {
    setEditingId(node.id);
    setName(node.name);
    setParentId(node.parentId);
    setModalOpen(true);
  };

  const handleSubmit = async () => {
    const trimmed = name.trim();
    if (!trimmed) {
      message.warning('请输入合集名称');
      return;
    }
    setSaving(true);
    try {
      if (editingId) {
        await updateCollection(editingId, { name: trimmed, parentId: parentId || undefined });
        message.success('合集已更新');
      } else {
        await createCollection({ name: trimmed, parentId: parentId || undefined });
        message.success('合集已创建');
      }
      setModalOpen(false);
    } catch (err: any) {
      message.error(err?.message || '操作失败');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    await deleteCollection(id);
    message.success('合集已删除');
  };

  const handleAddSelected = async (collectionId: string, collectionName: string) => {
    await addStickers(selectedIds, collectionId);
    message.success(`已将 ${selectedIds.length} 个表情包添加到「${collectionName}」`);
    clearSelection();
  };

  const flatten = (nodes: CollectionTreeNode[], depth = 0): Array<{ id: string; label: string; depth: number }> => {
    const out: Array<{ id: string; label: string; depth: number }> = [];
    for (const n of nodes) {
      out.push({ id: n.id, label: `${'　'.repeat(depth)}${n.name}`, depth });
      out.push(...flatten(n.children, depth + 1));
    }
    return out;
  };

  const toTreeData = (nodes: CollectionTreeNode[]): any[] =>
    nodes.map(node => ({
      key: node.id,
      title: (
        <div className="collection-node">
          <span className="collection-node__name" onClick={() => navigate(`/collection/${node.id}`)}>
            <FolderOutlined style={{ marginRight: 8, color: '#faad14' }} />
            {node.name}
            <Tag style={{ marginLeft: 8 }}>{node.stickerCount}</Tag>
          </span>
          <Space size={2} onClick={e => e.stopPropagation()}>
            <Button
              size="small"
              type="link"
              icon={<PlusCircleOutlined />}
              disabled={selectedIds.length === 0}
              title={selectedIds.length === 0 ? '请先在表情包库勾选表情包' : `添加已选的 ${selectedIds.length} 个表情包`}
              onClick={() => handleAddSelected(node.id, node.name)}
            />
            <Button size="small" type="link" icon={<PlusOutlined />} title="新建子合集" onClick={() => openCreate(node.id)} />
            <Button size="small" type="link" icon={<EditOutlined />} title="重命名" onClick={() => openEdit(node)} />
            <Popconfirm
              title={`删除合集「${node.name}」？`}
              description="子合集会一并删除，但不会删除表情包本身"
              onConfirm={() => handleDelete(node.id)}
            >
              <Button size="small" type="link" danger icon={<DeleteOutlined />} title="删除" />
            </Popconfirm>
          </Space>
        </div>
      ),
      children: toTreeData(node.children),
    }));

  return (
    <div className="page">
      <div className="page-title-row">
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>合集管理</Typography.Title>
          <Typography.Text type="secondary">
            用合集给表情包分类，点击合集名即可进入查看
            {selectedIds.length > 0 ? ` · 当前已勾选 ${selectedIds.length} 个表情包` : ''}
          </Typography.Text>
        </div>
        <Button type="primary" icon={<PlusOutlined />} onClick={() => openCreate(null)}>
          新建合集
        </Button>
      </div>

      <div className="page-body">
        <Card>
          {tree.length === 0 ? (
            <Empty description="还没有合集，点击右上角「新建合集」开始分类管理你的表情包" style={{ padding: 32 }}>
              <Button type="primary" icon={<PlusOutlined />} onClick={() => openCreate(null)}>新建合集</Button>
            </Empty>
          ) : (
            <Tree
              treeData={toTreeData(tree)}
              defaultExpandAll
              key={tree.map(t => t.id).join(',') + collections.length}
              blockNode
              style={{ background: 'transparent' }}
            />
          )}
        </Card>
      </div>

      <Modal
        title={editingId ? '编辑合集' : '新建合集'}
        open={modalOpen}
        onOk={handleSubmit}
        onCancel={() => setModalOpen(false)}
        okText={editingId ? '保存' : '创建'}
        cancelText="取消"
        confirmLoading={saving}
      >
        <div className="modal-section">
          <Typography.Text>合集名称</Typography.Text>
          <Input
            placeholder="例如：猫猫、打工人、无语瞬间"
            value={name}
            onChange={e => setName(e.target.value)}
            onPressEnter={handleSubmit}
            maxLength={40}
            autoFocus
            style={{ marginTop: 6 }}
          />
        </div>
        <div className="modal-section">
          <Typography.Text>上级合集（可选）</Typography.Text>
          <Select
            allowClear
            style={{ width: '100%', marginTop: 6 }}
            placeholder="不选则为顶层合集"
            value={parentId || undefined}
            onChange={v => setParentId(v || null)}
            options={flatten(tree)
              .filter(item => item.id !== editingId)
              .map(item => ({ value: item.id, label: item.label }))}
          />
        </div>
      </Modal>
    </div>
  );
};

export default CollectionsPage;
