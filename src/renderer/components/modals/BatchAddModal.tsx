import React, { useEffect, useState } from 'react';
import { Modal, Alert, Button, Space, Typography, Tag, message } from 'antd';
import {
  CopyOutlined, FolderOpenOutlined, SmileOutlined, CheckCircleOutlined,
  ThunderboltOutlined, LoadingOutlined,
} from '@ant-design/icons';
import type { BatchImportStageResult, BatchAutoFavoriteResult } from '@shared/types/platform';

interface Props {
  open: boolean;
  stickerIds: string[];
  onClose: () => void;
}

/**
 * "批量添加到表情":
 *  - Experimental one-click mode: the app drives QQ's own 表情 → ♡收藏 → ＋ file picker and
 *    feeds the selected files in one go (verified on QQ 9.9.x Windows).
 *  - Manual fallback: stages files in a temporary folder and guides the user through the same
 *    native entry if they prefer to click themselves.
 */
const BatchAddModal: React.FC<Props> = ({ open, stickerIds, onClose }) => {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<BatchImportStageResult | null>(null);
  const [autoLoading, setAutoLoading] = useState(false);
  const [autoResult, setAutoResult] = useState<BatchAutoFavoriteResult | null>(null);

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
    if (open) {
      setAutoResult(null);
      setAutoLoading(false);
      void stage();
    }
  }, [open]);

  const autoAdd = async () => {
    if (stickerIds.length === 0 || autoLoading) return;
    setAutoLoading(true);
    setAutoResult(null);
    try {
      const res = await window.api.autoFavoriteQQ(stickerIds);
      setAutoResult(res);
      if (res.ok) {
        message.success(res.capacityLimited
          ? `已自动添加 ${res.added} 个（QQ 收藏空间不足，其余未添加）`
          : `已自动添加 ${res.added} 个到 QQ 收藏表情`);
      } else if (res.capacityLimited) {
        message.warning('QQ 提示收藏表情空间不足，本次未添加');
      } else {
        message.error(res.error || '自动添加到 QQ 收藏失败');
      }
    } catch (err: any) {
      setAutoResult({
        ok: false, error: err?.message || '自动添加到 QQ 收藏失败', platform: 'qq',
        requested: stickerIds.length, added: 0, capacityLimited: false, capacityAllowed: 0,
      });
    } finally {
      setAutoLoading(false);
    }
  };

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
      width={620}
      footer={<Button type="primary" onClick={onClose}>关闭</Button>}
      destroyOnClose
    >
      {/* One-click experimental automation */}
      <Alert
        type="warning"
        showIcon
        style={{ marginBottom: 12 }}
        message="实验性：一键自动添加到 QQ 收藏"
        description="点击后软件会自动操作 QQ 窗口（😊 表情 → ♡ 收藏 → ＋ 选择文件），过程中请不要动鼠标键盘、不要切换窗口；约 5~20 秒完成。仅支持 Windows QQ 9.9.x。"
      />

      <Button
        type="primary"
        size="large"
        block
        icon={autoLoading ? <LoadingOutlined /> : <ThunderboltOutlined />}
        loading={autoLoading}
        disabled={stickerIds.length === 0}
        onClick={() => void autoAdd()}
        style={{ marginBottom: 12 }}
      >
        {autoLoading ? `正在自动添加到 QQ 收藏（${stickerIds.length} 个）…` : `一键自动添加到 QQ 收藏（${stickerIds.length} 个）`}
      </Button>

      {autoLoading && (
        <Alert
          type="info"
          showIcon
          style={{ marginBottom: 12 }}
          message="正在自动操作 QQ，请不要动鼠标键盘"
          description="软件会打开 QQ 表情面板的收藏页，自动在导入窗口里填写这些表情；如果 QQ 提示收藏空间不足，会自动按剩余额度重试并把结果告诉你。"
        />
      )}

      {!autoLoading && autoResult && (
        <>
          {autoResult.ok && !autoResult.capacityLimited && (
            <Alert
              type="success"
              showIcon
              style={{ marginBottom: 12 }}
              message={`已自动添加 ${autoResult.added} 个表情到 QQ 收藏`}
              description="打开 QQ 的 😊 表情 → 底部 ♡ 收藏 即可看到新表情。若某个表情本来就在 QQ 收藏里，QQ 可能不会重复添加。"
            />
          )}
          {autoResult.ok && autoResult.capacityLimited && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 12 }}
              message={`已添加 ${autoResult.added} 个，还有 ${Math.max(0, autoResult.requested - autoResult.added)} 个未添加`}
              description={`${autoResult.note || `QQ 提示收藏表情空间不足（本次最多只能添加 ${autoResult.capacityAllowed || autoResult.added} 张）。请先在 QQ 收藏表情面板右键删除旧表情，再回来批量添加。`}（若某个表情本来就在 QQ 收藏里，QQ 也可能不会重复添加）`}
            />
          )}
          {!autoResult.ok && autoResult.capacityLimited && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 12 }}
              message="QQ 收藏表情空间不足，本次没有添加"
              description={autoResult.error || autoResult.note || '请先在 QQ 收藏表情面板右键删除旧表情（非 SVIP 收藏上限约 500 张）后再试。'}
            />
          )}
          {!autoResult.ok && !autoResult.capacityLimited && (
            <Alert
              type="error"
              showIcon
              style={{ marginBottom: 12 }}
              message="自动添加到 QQ 收藏失败"
              description={autoResult.error || '请确认 QQ 已登录并打开任意聊天窗口，也可以使用下面的手动方式。'}
            />
          )}
        </>
      )}

      {loading && (
        <div className="modal-hint" style={{ padding: '10px 0' }}>正在为 {stickerIds.length} 个表情准备 QQ 批量导入...</div>
      )}

      {!loading && result && !result.ok && (
        <Alert type="error" showIcon message="无法准备手动导入文件夹" description={result.error || '请稍后重试'} />
      )}

      {!loading && result?.ok && (
        <>
          <div className="modal-section" style={{ marginTop: 4 }}>
            <Typography.Text strong>手动方式：在 QQ 里按这 3 步操作</Typography.Text>
            <div style={{ marginTop: 10, lineHeight: 1.9 }}>
              <div><Tag color="blue">1</Tag> 打开 QQ 任意聊天窗口，点击输入框上方的 😊「表情」按钮。</div>
              <div><Tag color="blue">2</Tag> 在表情面板底部点 <b>♡ 收藏</b>，再点左上角的 <b>＋</b>（添加收藏表情）。</div>
              <div><Tag color="blue">3</Tag> 在弹出的文件选择框按 <b>Ctrl+V</b> 粘贴文件夹路径并回车进入，点一下列表里的文件再按 <b>Ctrl+A</b> 全选 → 确认。</div>
            </div>
          </div>

          <div className="modal-section">
            <div className="modal-hint" style={{ marginBottom: 8, wordBreak: 'break-all' }}>
              临时中转文件夹（不是导出备份，共 {result.count} 个）：{result.folderPath}
              {result.copiedToClipboard && <Tag color="green" style={{ marginLeft: 8 }}><CheckCircleOutlined /> 路径已复制</Tag>}
            </div>
            <Space wrap>
              <Button icon={<CopyOutlined />} onClick={() => void copyPath()}>复制文件夹路径</Button>
              <Button icon={<FolderOpenOutlined />} onClick={() => void window.api.openPath(result.folderPath)}>打开文件夹</Button>
            </Space>
          </div>
        </>
      )}

      <Alert
        type="info"
        showIcon
        style={{ marginTop: 4 }}
        message="微信暂不支持批量导入收藏表情"
        description="微信电脑版没有批量导入收藏表情的入口：可以先点工具栏「发送到微信」把表情批量发到当前聊天，再在聊天里逐个右键图片 →「添加到表情」。"
      />
    </Modal>
  );
};

export default BatchAddModal;
