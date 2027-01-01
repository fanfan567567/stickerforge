import React, { useEffect, useMemo, useState } from 'react';
import { Modal, Alert, Checkbox, Button, Progress, Space, Typography, Tag } from 'antd';
import { CheckCircleOutlined, SendOutlined, WechatOutlined, QqOutlined } from '@ant-design/icons';
import type { BatchSendProgressEvent, BatchSendResult } from '@shared/types/platform';

interface Props {
  open: boolean;
  stickerIds: string[];
  platform: 'wechat' | 'qq';
  onClose: () => void;
  /** Called after at least one sticker has been sent, so the library can refresh usage counts. */
  onDone?: () => void;
}

const BatchSendModal: React.FC<Props> = ({ open, stickerIds, platform, onClose, onDone }) => {
  const label = platform === 'wechat' ? '微信' : 'QQ';
  const [confirmed, setConfirmed] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<BatchSendProgressEvent | null>(null);
  const [result, setResult] = useState<BatchSendResult | null>(null);

  useEffect(() => {
    if (!open) return;
    setConfirmed(false);
    setRunning(false);
    setProgress(null);
    setResult(null);
  }, [open, platform]);

  useEffect(() => {
    if (!open) return;
    const off = window.api.onBatchSendProgress((evt: BatchSendProgressEvent) => {
      if (evt.platform === platform) setProgress(evt);
    });
    return () => off();
  }, [open, platform]);

  const percent = useMemo(() => {
    if (!progress || !progress.total) return 0;
    return Math.min(100, Math.round((progress.current / progress.total) * 100));
  }, [progress]);

  const handleStart = async () => {
    if (!confirmed || running || stickerIds.length === 0) return;
    setRunning(true);
    setResult(null);
    setProgress({ platform, current: 0, total: stickerIds.length, stickerId: '', name: '', ok: true });
    try {
      const res = await window.api.sendStickersBatch(stickerIds, platform, true);
      setResult(res);
      if (res.sent > 0) onDone?.();
    } catch (err: any) {
      setResult({
        ok: false,
        error: err?.message || '发送失败',
        platform,
        total: stickerIds.length,
        sent: 0,
        failed: stickerIds.length,
        focused: false,
        items: [],
        note: err?.message || '发送失败',
      });
    } finally {
      setRunning(false);
    }
  };

  const failedItems = result?.items.filter((it) => !it.ok && it.error) || [];

  return (
    <Modal
      open={open}
      onCancel={() => { if (!running) onClose(); }}
      title={<span>{platform === 'wechat' ? <WechatOutlined /> : <QqOutlined />} 批量发送到{label}（不走文件）</span>}
      width={560}
      maskClosable={!running}
      closable={!running}
      keyboard={!running}
      footer={null}
      destroyOnClose
    >
      <div className="modal-section">
        <Typography.Paragraph style={{ marginBottom: 8 }}>
          将把选中的 <b>{stickerIds.length}</b> 个表情依次直接发送到 {label} 当前打开的聊天窗口，<b>不导出任何文件</b>。
        </Typography.Paragraph>
        <div className="modal-hint">
          软件会自动切到 {label}，逐个粘贴表情（GIF 保持动画）并按回车发送；每个约间隔 2 秒，发送过程中请不要切换窗口。
        </div>
        <Alert
          style={{ marginTop: 10 }}
          type="warning"
          showIcon
          message={`发送前请确认 ${label} 当前打开的是正确的聊天（好友或群聊）`}
          description="软件会直接发送到当前聊天，发送后无法撤回。如果前台不是微信 / QQ，软件会自动跳过按键，不会误发到其他程序。"
        />
      </div>

      {!result && (
        <div className="modal-section">
          <Checkbox
            checked={confirmed}
            disabled={running}
            onChange={e => setConfirmed(e.target.checked)}
          >
            我已确认 {label} 当前聊天窗口正确，允许软件自动发送这 {stickerIds.length} 个表情
          </Checkbox>
        </div>
      )}

      {(running || (progress && !result)) && (
        <div className="modal-section">
          <Progress percent={percent} status={running ? 'active' : undefined} />
          <div className="modal-hint" style={{ wordBreak: 'break-all' }}>
            {progress ? `正在发送 ${progress.current} / ${progress.total}${progress.name ? ` · ${progress.name}` : ''}` : ''}
          </div>
        </div>
      )}

      {result && (
        <Alert
          style={{ marginBottom: 8 }}
          type={result.sent === result.total && result.total > 0 ? 'success' : result.sent > 0 ? 'warning' : 'error'}
          showIcon
          icon={<CheckCircleOutlined />}
          message={
            <Space wrap size={4}>
              <span>成功发送 <b>{result.sent}</b> / {result.total} 个表情到{label}当前聊天</span>
              {result.failed > 0 && <Tag color="error">未发出 {result.failed} 个</Tag>}
            </Space>
          }
          description={
            <div>
              <div style={{ marginBottom: 6 }}>{result.note || result.error}</div>
              {failedItems.length > 0 && (
                <div className="import-errors">
                  {failedItems.slice(0, 8).map((it, i) => (
                    <div key={i}>{it.name}：{it.error}</div>
                  ))}
                  {failedItems.length > 8 && <div>... 还有 {failedItems.length - 8} 条</div>}
                </div>
              )}
            </div>
          }
        />
      )}

      <div className="modal-actions">
        {!result ? (
          <>
            <Button onClick={onClose} disabled={running}>取消</Button>
            <Button
              type="primary"
              icon={<SendOutlined />}
              loading={running}
              disabled={!confirmed || stickerIds.length === 0}
              onClick={() => void handleStart()}
            >
              {running ? `正在发送 ${progress?.current || 0}/${stickerIds.length}...` : `开始发送 ${stickerIds.length} 个`}
            </Button>
          </>
        ) : (
          <Button type="primary" onClick={onClose}>完成</Button>
        )}
      </div>
    </Modal>
  );
};

export default BatchSendModal;
