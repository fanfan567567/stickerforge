import React, { useEffect, useState } from 'react';
import { Modal, Alert, Button, Space, Typography, Tag, message } from 'antd';
import { CopyOutlined, FolderOpenOutlined, SmileOutlined, CheckCircleOutlined } from '@ant-design/icons';
import type { BatchImportStageResult } from '@shared/types/platform';

interface Props {
  open: boolean;
  stickerIds: string[];
  onClose: () => void;
}

/**
 * "批量添加到表情": QQ Windows 9.9.23+ has an official bulk import entry in the emoji panel.
 * We stage the selected stickers in a temporary folder, copy its path, and guide the user through
 * that one-time native import so many stickers are added to QQ favorites at once.
 */
const BatchAddModal: React.FC<Props> = ({ open, stickerIds, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<BatchImportStageResult | null>(null);

  const stage = async () => {
    if (stickerIds.length === 0) return;
    setLoading(true);
    setResult(null);
    try {
      const res = await window.api.stageBatchImport(stickerIds, 'qq');
      setResult(res);
    } catch (err: any) {
      setResult({
        ok: false,
        error: err?.message || '准备批量导入失败',
        platform: 'qq',
        folderPath: '',
        count: 0,
        skipped: 0,
        copiedToClipboard: false,
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) void stage();
  }, [open]);

  const copyPath = async () => {
    if (!result?.folderPath) return;
    try {
      await window.api.copyText(result.folderPath);
      message.success('文件夹路径已复制，去 QQ 文件选择框按 Ctrl+V 粘贴');
    } catch {
      message.error('复制失败');
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={<span><SmileOutlined /> 批量添加到表情（{stickerIds.length} 个）</span>}
      width={600}
      footer={<Button type="primary" onClick={onClose}>关闭</Button>}
      destroyOnClose
    >
      {loading && (
        <div className="modal-hint" style={{ padding: '18px 0' }}>正在为 {stickerIds.length} 个表情准备 QQ 批量导入...</div>
      )}

      {!loading && result && !result.ok && (
        <Alert type="error" showIcon message="无法准备批量导入" description={result.error || '请稍后重试'} />
      )}

      {!loading && result?.ok && (
        <>
          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 12 }}
            message={`已为 ${result.count} 个表情准备好 QQ 批量导入${result.skipped > 0 ? `（${result.skipped} 个文件不存在已跳过）` : ''}`}
            description="下面用 QQ 自带的「批量导入表情包」一次性全部加入收藏表情，不需要一个一个右键。"
          />

          <div className="modal-section">
            <Typography.Text strong>在 QQ 里按这 3 步操作</Typography.Text>
            <div style={{ marginTop: 10, lineHeight: 1.9 }}>
              <div><Tag color="blue">1</Tag> 打开 QQ 任意聊天窗口，点击输入框上方的 😊「表情」按钮。</div>
              <div><Tag color="blue">2</Tag> 在表情面板里点「设置 / 管理」→ 选择「批量导入表情包」。</div>
              <div><Tag color="blue">3</Tag> 在文件选择框按 <b>Ctrl+V</b> 粘贴文件夹路径并回车，全选里面的表情文件 → 打开 / 确定，即可一次性全部加入 QQ 收藏表情。</div>
            </div>
          </div>

          <div className="modal-section">
            <div className="modal-hint" style={{ marginBottom: 8, wordBreak: 'break-all' }}>
              临时中转文件夹（不是导出备份）：{result.folderPath}
              {result.copiedToClipboard && <Tag color="green" style={{ marginLeft: 8 }}><CheckCircleOutlined /> 路径已复制</Tag>}
            </div>
            <Space wrap>
              <Button icon={<CopyOutlined />} onClick={() => void copyPath()}>复制文件夹路径</Button>
              <Button type="primary" icon={<FolderOpenOutlined />} onClick={() => void window.api.openPath(result.folderPath)}>打开文件夹（看是否需要）</Button>
            </Space>
          </div>

          <Alert
            type="warning"
            showIcon
            style={{ marginTop: 4 }}
            message="微信暂不支持批量导入收藏表情"
            description="微信电脑版没有「批量导入表情包」入口：可以先点工具栏「发送到微信」把表情批量发到当前聊天，再在聊天里逐个右键图片 →「添加到表情」。"
          />
        </>
      )}
    </Modal>
  );
};

export default BatchAddModal;
