import React, { useEffect, useState } from 'react';
import { Modal, Alert, Button, Space, Typography, Tag, Segmented, message } from 'antd';
import {
  CopyOutlined, FolderOpenOutlined, SmileOutlined, CheckCircleOutlined,
  ThunderboltOutlined, LoadingOutlined, WechatOutlined, QqOutlined, PlayCircleOutlined,
} from '@ant-design/icons';
import type { BatchImportStageResult, BatchAutoFavoriteResult, BatchDouyinSendResult } from '@shared/types/platform';

interface Props {
  open: boolean;
  stickerIds: string[];
  onClose: () => void;
}

type AddPlatform = 'qq' | 'wechat' | 'douyin';

const PLATFORM_LABEL: Record<AddPlatform, string> = { qq: 'QQ', wechat: '微信', douyin: '抖音' };

/**
 * "批量添加到表情":
 *  - QQ: drive QQ's own 表情 → ♡收藏 → ＋ file picker (verified on QQ 9.9.x Windows), with a
 *    manual 3-step fallback using a temp staging folder. Animated stickers are converted to real
 *    multi-frame GIFs first so QQ saves them moving.
 *  - WeChat: send the selected stickers as animated GIFs to the current chat, then automatically
 *    right-click each one → 添加到表情 (WeChat PC has no local-file import entry).
 *  - Douyin: Douyin PC 8.8.1 has no local favorite-emoji entry (heart tab has no + and a GIF sent
 *    by the user only gets 回复/复制/分享/多选/下载/撤回/删除), so StickerForge sends the animated
 *    GIFs to the currently open Douyin chat in one click; the user finishes collecting on the
 *    phone by long-pressing the GIF → 添加到表情.
 */
const BatchAddModal: React.FC<Props> = ({ open, stickerIds, onClose }) => {
  const [platform, setPlatform] = useState<AddPlatform>('qq');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<BatchImportStageResult | null>(null);
  const [autoLoading, setAutoLoading] = useState(false);
  const [autoResult, setAutoResult] = useState<BatchAutoFavoriteResult | null>(null);
  const [douyinLoading, setDouyinLoading] = useState(false);
  const [douyinResult, setDouyinResult] = useState<BatchDouyinSendResult | null>(null);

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
      setPlatform('qq');
      setAutoResult(null);
      setAutoLoading(false);
      setDouyinResult(null);
      setDouyinLoading(false);
      void stage();
    }
  }, [open]);

  const busy = autoLoading || douyinLoading;

  const switchPlatform = (value: AddPlatform) => {
    if (busy) return;
    setPlatform(value);
    setAutoResult(null);
    setDouyinResult(null);
  };

  const autoAdd = async () => {
    if (stickerIds.length === 0 || busy) return;
    setAutoLoading(true);
    setAutoResult(null);
    try {
      const res = platform === 'qq'
        ? await window.api.autoFavoriteQQ(stickerIds)
        : await window.api.autoFavoriteWeChat(stickerIds);
      setAutoResult(res);
      if (res.ok) {
        if (platform === 'qq') {
          message.success(res.capacityLimited
            ? `已自动添加 ${res.added} 个（QQ 收藏空间不足，其余未添加）`
            : `已自动添加 ${res.added} 个到 QQ 收藏表情（保留动图）`);
        } else {
          message.success(`已自动添加 ${res.added} 个到微信收藏（保留动图）`);
        }
      } else if (platform === 'qq' && res.capacityLimited) {
        message.warning('QQ 提示收藏表情空间不足，本次未添加');
      } else {
        message.error(res.error || (platform === 'qq' ? '自动添加到 QQ 收藏失败' : '自动添加到微信收藏失败'));
      }
    } catch (err: any) {
      setAutoResult({
        ok: false,
        error: err?.message || (platform === 'qq' ? '自动添加到 QQ 收藏失败' : '自动添加到微信收藏失败'),
        platform: platform === 'qq' ? 'qq' : 'wechat',
        requested: stickerIds.length,
        added: 0,
        capacityLimited: false,
        capacityAllowed: 0,
      });
    } finally {
      setAutoLoading(false);
    }
  };

  const sendToDouyin = async () => {
    if (stickerIds.length === 0 || busy) return;
    setDouyinLoading(true);
    setDouyinResult(null);
    try {
      const res = await window.api.sendDouyinBatch(stickerIds);
      setDouyinResult(res);
      if (res.ok) {
        message.success(`已发送 ${res.sent} 个动图到抖音当前聊天`);
      } else {
        message.error(res.error || '发送到抖音聊天失败');
      }
    } catch (err: any) {
      setDouyinResult({
        ok: false,
        error: err?.message || '发送到抖音聊天失败',
        platform: 'douyin',
        requested: stickerIds.length,
        sent: 0,
        failed: stickerIds.length,
      });
    } finally {
      setDouyinLoading(false);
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

  const label = PLATFORM_LABEL[platform];

  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={<span><SmileOutlined /> 批量添加到表情（{stickerIds.length} 个）</span>}
      width={620}
      footer={<Button type="primary" onClick={onClose}>关闭</Button>}
      destroyOnClose
    >
      <div style={{ marginBottom: 14 }}>
        <Segmented<AddPlatform>
          block
          value={platform}
          disabled={busy}
          onChange={(v) => switchPlatform(v)}
          options={[
            { label: <span><QqOutlined /> QQ 收藏</span>, value: 'qq' },
            { label: <span><WechatOutlined /> 微信收藏</span>, value: 'wechat' },
            { label: <span><PlayCircleOutlined /> 抖音</span>, value: 'douyin' },
          ]}
        />
      </div>

      {platform === 'qq' && (
        <>
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            message="一键自动添加到 QQ 收藏（保留动图）"
            description="点击后软件会自动操作 QQ 窗口（😊 表情 → ♡ 收藏 → ＋ 选择文件）；如果 QQ 没打开聊天，会先自动点开第一个会话。过程中请不要动鼠标键盘、不要切换窗口；约 5~20 秒完成。仅支持 Windows QQ 9.9.x。动态 WebP / APNG 会先转成多帧 GIF 再交给 QQ，收藏后仍然会动。"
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
        </>
      )}

      {platform === 'wechat' && (
        <>
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            message="一键自动添加到微信收藏（保留动图）"
            description="微信电脑版没有从本地文件直接导入收藏的入口，所以软件会：把选中表情转成保留动画的 GIF 逐个发到「当前微信聊天」→ 自动右键刚发出的表情 → 点「添加到表情」。请先在微信打开任意聊天窗口（建议用「文件传输助手」），发送过程中不要动鼠标键盘。每个表情约 5 秒，发出的 GIF 会留在聊天记录里。"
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
            {autoLoading ? `正在发送并添加到微信收藏（${stickerIds.length} 个）…` : `一键自动添加到微信收藏（${stickerIds.length} 个）`}
          </Button>

          {autoLoading && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 12 }}
              message="正在自动操作微信，请不要动鼠标键盘"
              description="软件会把每个表情（动态 WebP / APNG 会转成多帧 GIF）发到当前聊天，再右键它并点击「添加到表情」；全部完成后会告诉你有多少个已加入收藏。"
            />
          )}
        </>
      )}

      {platform === 'douyin' && (
        <>
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 12 }}
            message="抖音电脑版暂不支持从本地直接加入收藏表情"
            description="已实测抖音电脑版 8.8.1：表情面板的爱心收藏里没有「＋」，发给当前聊天的本地 GIF 右键也只有 回复/复制/分享/多选/下载/撤回/删除，没有「添加到表情」。所以软件改为：把选中的表情转成保留动画的 GIF 批量发到「当前抖音聊天」，你在手机抖音打开这个聊天，长按刚收到的动图 →「添加到表情」即可收藏，动图不会变静态。"
          />

          <Button
            type="primary"
            size="large"
            block
            icon={douyinLoading ? <LoadingOutlined /> : <ThunderboltOutlined />}
            loading={douyinLoading}
            disabled={stickerIds.length === 0}
            onClick={() => void sendToDouyin()}
            style={{ marginBottom: 12 }}
          >
            {douyinLoading ? `正在发送动图到抖音当前聊天（${stickerIds.length} 个）…` : `批量发送动图到抖音当前聊天（${stickerIds.length} 个）`}
          </Button>

          {douyinLoading && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 12 }}
              message="正在自动操作抖音，请不要动鼠标键盘"
              description="请先在抖音点开任意一个聊天窗口。软件会把每个表情作为 GIF 粘贴进去并自动点「发送 (1)」，每个约 4 秒；发出的动图会留在聊天记录里。"
            />
          )}
        </>
      )}

      {!autoLoading && autoResult && platform !== 'douyin' && (
        <>
          {autoResult.ok && !autoResult.capacityLimited && (
            <Alert
              type="success"
              showIcon
              style={{ marginBottom: 12 }}
              message={`已自动添加 ${autoResult.added} 个表情到${label}收藏`}
              description={platform === 'qq'
                ? '打开 QQ 的 😊 表情 → 底部 ♡ 收藏 即可看到新表情，动图会保留动画。若某个表情本来就在 QQ 收藏里，QQ 可能不会重复添加。'
                : `这些表情已先发到当前微信聊天，再加入微信收藏；打开微信的 😊 表情 → 底部 ♡ 图标即可看到，动图会保留动画。若某个表情本来就在收藏里，微信不会重复添加。${autoResult.requested > autoResult.added ? `本次还有 ${Math.max(0, autoResult.requested - autoResult.added)} 个未成功，可重试。` : ''}`}
            />
          )}
          {autoResult.ok && autoResult.capacityLimited && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 12 }}
              message={`已添加 ${autoResult.added} 个，还有 ${Math.max(0, autoResult.requested - autoResult.added)} 个未添加`}
              description={`${autoResult.note || `收藏表情空间不足（本次最多只能添加 ${autoResult.capacityAllowed || autoResult.added} 张）。请先删除旧表情，再回来批量添加。`}`}
            />
          )}
          {!autoResult.ok && autoResult.capacityLimited && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 12 }}
              message={`${label}收藏表情空间不足，本次没有添加`}
              description={autoResult.error || autoResult.note || '请先删除旧收藏表情后再试。'}
            />
          )}
          {!autoResult.ok && !autoResult.capacityLimited && (
            <Alert
              type="error"
              showIcon
              style={{ marginBottom: 12 }}
              message={`自动添加到${label}收藏失败`}
              description={autoResult.error || `请确认${label}已登录并打开任意聊天窗口后重试。`}
            />
          )}
        </>
      )}

      {!douyinLoading && douyinResult && platform === 'douyin' && (
        <>
          {douyinResult.ok && (
            <Alert
              type="success"
              showIcon
              style={{ marginBottom: 12 }}
              message={`已发送 ${douyinResult.sent} 个动图到抖音当前聊天${douyinResult.failed > 0 ? `，${douyinResult.failed} 个未发出` : ''}`}
              description={douyinResult.note || '在手机抖音打开这个聊天，长按刚收到的动图 →「添加到表情」即可收藏。'}
            />
          )}
          {!douyinResult.ok && (
            <Alert
              type="error"
              showIcon
              style={{ marginBottom: 12 }}
              message="发送到抖音聊天失败"
              description={douyinResult.error || '请确认抖音已登录、已打开任意聊天窗口，并且窗口没有被遮挡后重试。'}
            />
          )}
        </>
      )}

      {platform === 'qq' && loading && (
        <div className="modal-hint" style={{ padding: '10px 0' }}>正在为 {stickerIds.length} 个表情准备 QQ 批量导入（动态图会转成多帧 GIF）...</div>
      )}

      {platform === 'qq' && !loading && result && !result.ok && (
        <Alert type="error" showIcon message="无法准备手动导入文件夹" description={result.error || '请稍后重试'} />
      )}

      {platform === 'qq' && !loading && result?.ok && (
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
        message={platform === 'qq' ? 'QQ 收藏空间提示' : platform === 'wechat' ? '微信一键收藏说明' : '抖音收藏说明'}
        description={platform === 'qq'
          ? '非 SVIP 的 QQ 收藏表情上限约 500 张；如果提示空间不足，请先在 QQ 收藏表情面板右键删除旧表情再试。也可以随时重试上面的手动方式。'
          : platform === 'wechat'
            ? '微信版不会导出文件到磁盘，而是把动图/静态图转成 GIF 发到当前聊天再自动右键收藏。若只想把表情发到微信聊天，不加入收藏，请用主界面的「批量发送」。'
            : '抖音电脑版的收藏表情与手机端同步，但电脑版没有添加入口；软件负责把动图原样发到当前聊天，手机端长按添加后电脑端爱心面板也会同步显示。若只想发到抖音聊天，这个按钮同样可以直接用。'}
      />
    </Modal>
  );
};

export default BatchAddModal;
