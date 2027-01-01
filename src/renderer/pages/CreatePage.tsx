import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Typography, Card, Button, Input, Slider, Switch, Radio, Space, Tag, message, Alert, Spin,
} from 'antd';
import {
  PictureOutlined, SmileOutlined, UploadOutlined, SaveOutlined, ReloadOutlined, FontSizeOutlined,
} from '@ant-design/icons';
import { useNavigate } from 'react-router-dom';
import { useStickerStore } from '../stores/sticker-store';
import { useUiStore } from '../stores/ui-store';
import { thumbUrl } from '../utils/format';
import type { Sticker } from '@shared/types/sticker';

const OUT_SIZE = 512;

const FONT_OPTIONS = [
  { value: 'Microsoft YaHei', label: '微软雅黑' },
  { value: 'SimHei', label: '黑体' },
  { value: 'KaiTi', label: '楷体' },
  { value: 'SimSun', label: '宋体' },
  { value: 'Arial', label: 'Arial' },
];

const QUICK_TEXTS = [
  '震惊！', '笑死我了', '无语', '？？？', '收到', '好的',
  '打工人打工魂', '摸鱼中', '救命啊', '不要啊', '真的假的', '下班！',
];

const IMAGE_STYLES = [
  { label: '白字黑边', color: '#ffffff', strokeOn: true, strokeColor: '#000000' },
  { label: '黄字黑边', color: '#ffe14d', strokeOn: true, strokeColor: '#000000' },
  { label: '红字白边', color: '#ff3b30', strokeOn: true, strokeColor: '#ffffff' },
  { label: '黑字白边', color: '#111111', strokeOn: true, strokeColor: '#ffffff' },
  { label: '纯白无描边', color: '#ffffff', strokeOn: false, strokeColor: '#000000' },
];

const TEXT_STYLES = [
  { label: '白底黑字', bg: '#ffffff', color: '#141414', strokeOn: false, strokeColor: '#ffffff', transparent: false },
  { label: '黑底白字', bg: '#111111', color: '#ffffff', strokeOn: false, strokeColor: '#000000', transparent: false },
  { label: '黄底黑字', bg: '#ffd84d', color: '#141414', strokeOn: false, strokeColor: '#ffffff', transparent: false },
  { label: '粉底白字', bg: '#ff6f91', color: '#ffffff', strokeOn: false, strokeColor: '#000000', transparent: false },
  { label: '蓝底白字', bg: '#4f8cff', color: '#ffffff', strokeOn: false, strokeColor: '#000000', transparent: false },
  { label: '透明底白字黑边', bg: '#000000', color: '#ffffff', strokeOn: true, strokeColor: '#000000', transparent: true },
];

type Mode = 'image' | 'text';

function setFont(ctx: CanvasRenderingContext2D, px: number, family: string): void {
  ctx.font = `bold ${px}px "${family}", "Microsoft YaHei", "SimHei", sans-serif`;
}

function wrapLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = String(text || '').replace(/\r/g, '').split('\n');
  const lines: string[] = [];
  for (const para of paragraphs) {
    if (!para) { lines.push(''); continue; }
    let line = '';
    for (const ch of Array.from(para)) {
      const next = line + ch;
      if (line && ctx.measureText(next).width > maxWidth) {
        lines.push(line);
        line = ch;
      } else {
        line = next;
      }
    }
    if (line) lines.push(line);
  }
  return lines.length > 0 ? lines : [''];
}

interface TextPaint {
  color: string;
  strokeOn: boolean;
  strokeColor: string;
}

function paintLine(ctx: CanvasRenderingContext2D, line: string, x: number, y: number, px: number, style: TextPaint): void {
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.miterLimit = 2;
  if (style.strokeOn) {
    ctx.lineWidth = Math.max(2, px * 0.16);
    ctx.strokeStyle = style.strokeColor;
    ctx.strokeText(line, x, y);
  }
  ctx.fillStyle = style.color;
  ctx.fillText(line, x, y);
}

const CreatePage: React.FC = () => {
  const navigate = useNavigate();
  const stickers = useStickerStore(s => s.stickers);
  const selectedIds = useStickerStore(s => s.selectedIds);
  const fetchStickers = useStickerStore(s => s.fetchStickers);
  const refresh = useStickerStore(s => s.refresh);

  const [mode, setMode] = useState<Mode>('image');
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [sourceLabel, setSourceLabel] = useState('');
  const [sourceAnimated, setSourceAnimated] = useState(false);
  const [loadingSource, setLoadingSource] = useState(false);

  const [topText, setTopText] = useState('');
  const [bottomText, setBottomText] = useState('');
  const [centerText, setCenterText] = useState('笑死我了');
  const [fontSize, setFontSize] = useState(56);
  const [fontFamily, setFontFamily] = useState('Microsoft YaHei');
  const [textColor, setTextColor] = useState('#ffffff');
  const [strokeOn, setStrokeOn] = useState(true);
  const [strokeColor, setStrokeColor] = useState('#000000');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [transparentBg, setTransparentBg] = useState(false);
  const [squareCrop, setSquareCrop] = useState(true);
  const [grayscale, setGrayscale] = useState(false);
  const [memeName, setMemeName] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedId, setSavedId] = useState<string | null>(null);
  const themeId = useUiStore(s => s.settings?.theme);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (stickers.length === 0) void fetchStickers(true);
  }, []);

  const libraryStickers = useMemo(() => {
    const selected = stickers.filter(s => selectedIds.includes(s.id));
    const rest = stickers.filter(s => !selectedIds.includes(s.id));
    return [...selected, ...rest].slice(0, 18);
  }, [stickers, selectedIds]);

  const loadFromUrl = (url: string, label: string, animated: boolean) => {
    setLoadingSource(true);
    const img = new Image();
    img.onload = () => {
      setSourceImg(img);
      setSourceLabel(label);
      setSourceAnimated(animated);
      setLoadingSource(false);
      setSavedId(null);
    };
    img.onerror = () => {
      setLoadingSource(false);
      message.error('图片加载失败，请换一张图片');
    };
    img.src = url;
  };

  const pickLibrarySticker = async (s: Sticker) => {
    setMode('image');
    const res = await window.api.getStickerImageData(s.id);
    if (!res.ok || !res.dataUrl) {
      message.error(res.error || '读取表情图片失败');
      return;
    }
    loadFromUrl(res.dataUrl, res.name || s.name, !!res.isAnimated);
  };

  const handleUpload = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      message.warning('请选择图片文件');
      return;
    }
    if (file.size > 20 * 1024 * 1024) {
      message.warning('图片太大（超过 20MB）');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setMode('image');
        loadFromUrl(reader.result, file.name.replace(/\.[^.]+$/, ''), /gif|webp|apng/.test(file.type));
      }
    };
    reader.onerror = () => message.error('读取图片失败');
    reader.readAsDataURL(file);
  };

  const applyImageStyle = (s: typeof IMAGE_STYLES[number]) => {
    setTextColor(s.color);
    setStrokeOn(s.strokeOn);
    setStrokeColor(s.strokeColor);
  };

  const applyTextStyle = (s: typeof TEXT_STYLES[number]) => {
    setBgColor(s.bg);
    setTextColor(s.color);
    setStrokeOn(s.strokeOn);
    setStrokeColor(s.strokeColor);
    setTransparentBg(s.transparent);
  };

  const insertQuickText = (t: string) => {
    if (mode === 'text') setCenterText(t);
    else setBottomText(t);
    setSavedId(null);
  };

  // Draw preview on canvas whenever any setting changes.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.filter = 'none';

    const family = fontFamily;
    const paint: TextPaint = { color: textColor, strokeOn, strokeColor };

    if (mode === 'image') {
      if (!sourceImg) {
        canvas.width = OUT_SIZE;
        canvas.height = OUT_SIZE;
        // Keep the canvas transparent so the theme checkerboard shows through; theme-aware hint text.
        const css = getComputedStyle(document.documentElement);
        ctx.fillStyle = css.getPropertyValue('--text-muted').trim() || '#6f6f80';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '20px "Microsoft YaHei", sans-serif';
        ctx.fillText('请选择图库表情或上传一张图片', OUT_SIZE / 2, OUT_SIZE / 2);
        return;
      }
      let w = OUT_SIZE;
      let h = OUT_SIZE;
      if (!squareCrop) {
        const scale = Math.min(OUT_SIZE / sourceImg.width, OUT_SIZE / sourceImg.height);
        w = Math.max(1, Math.round(sourceImg.width * scale));
        h = Math.max(1, Math.round(sourceImg.height * scale));
      }
      canvas.width = w;
      canvas.height = h;
      ctx.filter = grayscale ? 'grayscale(1) contrast(1.12)' : 'none';
      if (squareCrop) {
        const scale = Math.max(w / sourceImg.width, h / sourceImg.height);
        const dw = sourceImg.width * scale;
        const dh = sourceImg.height * scale;
        ctx.drawImage(sourceImg, (w - dw) / 2, (h - dh) / 2, dw, dh);
      } else {
        ctx.drawImage(sourceImg, 0, 0, w, h);
      }
      ctx.filter = 'none';

      const k = Math.min(w, h) / OUT_SIZE;
      const fs = Math.max(18, fontSize * k);
      const lineHeight = fs * 1.14;
      const pad = Math.max(12, 20 * k);
      const maxWidth = w - pad * 2;

      ctx.textBaseline = 'top';
      setFont(ctx, fs, family);
      if (topText.trim()) {
        const lines = wrapLines(ctx, topText.trim(), maxWidth).slice(0, 4);
        lines.forEach((line, i) => paintLine(ctx, line, w / 2, pad + i * lineHeight, fs, paint));
      }
      if (bottomText.trim()) {
        ctx.textBaseline = 'top';
        setFont(ctx, fs, family);
        const lines = wrapLines(ctx, bottomText.trim(), maxWidth).slice(0, 4);
        const startY = h - pad - lines.length * lineHeight;
        lines.forEach((line, i) => paintLine(ctx, line, w / 2, startY + i * lineHeight, fs, paint));
      }
    } else {
      canvas.width = OUT_SIZE;
      canvas.height = OUT_SIZE;
      if (!transparentBg) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, OUT_SIZE, OUT_SIZE);
      }
      const text = centerText.trim();
      if (!text) {
        ctx.fillStyle = transparentBg ? '#8a8a96' : '#9a9aa6';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = '24px "Microsoft YaHei", sans-serif';
        ctx.fillText('输入文字生成表情包', OUT_SIZE / 2, OUT_SIZE / 2);
        return;
      }
      const pad = 26;
      const maxWidth = OUT_SIZE - pad * 2;
      let fs = Math.max(18, fontSize * 1.1);
      let lines: string[] = [];
      // Auto-shrink so the text fits nicely inside the square.
      for (; fs >= 16; fs -= 2) {
        setFont(ctx, fs, family);
        lines = wrapLines(ctx, text, maxWidth);
        const lh = fs * 1.14;
        const fitsHeight = lines.length * lh <= OUT_SIZE - pad * 2;
        const fitsLine = lines.every(l => ctx.measureText(l).width <= maxWidth + 1);
        if (fitsHeight && fitsLine) break;
      }
      setFont(ctx, fs, family);
      lines = wrapLines(ctx, text, maxWidth);
      const lh = fs * 1.14;
      const blockH = lines.length * lh;
      const startCenterY = (OUT_SIZE - blockH) / 2 + lh / 2;
      ctx.textBaseline = 'middle';
      lines.forEach((line, i) => paintLine(ctx, line, OUT_SIZE / 2, startCenterY + i * lh, fs, paint));
    }
  }, [
    mode, sourceImg, squareCrop, grayscale, topText, bottomText, centerText,
    fontSize, fontFamily, textColor, strokeOn, strokeColor, bgColor, transparentBg, themeId,
  ]);

  const canSave = mode === 'image' ? !!sourceImg : centerText.trim().length > 0;

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !canSave) {
      message.warning(mode === 'image' ? '请先选择一张图片' : '请先输入文字');
      return;
    }
    setSaving(true);
    try {
      const dataUrl = canvas.toDataURL('image/png');
      const fallbackName = mode === 'image'
        ? (bottomText.trim() || topText.trim() || sourceLabel || '自制表情')
        : (centerText.trim().slice(0, 20) || '自制表情');
      const res = await window.api.saveCreatedSticker(dataUrl, memeName.trim() || fallbackName);
      if (res.ok && res.sticker) {
        setSavedId(res.sticker.id);
        message.success(`已保存到表情库：${res.sticker.name}`);
        await refresh();
      } else {
        message.error(res.error || '保存失败');
      }
    } catch (err: any) {
      message.error(err?.message || '保存失败，请重试');
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setTopText('');
    setBottomText('');
    setCenterText('笑死我了');
    setFontSize(56);
    setFontFamily('Microsoft YaHei');
    setGrayscale(false);
    setSquareCrop(true);
    setMemeName('');
    setSavedId(null);
    if (mode === 'image') applyImageStyle(IMAGE_STYLES[0]);
    else applyTextStyle(TEXT_STYLES[0]);
  };

  return (
    <div className="page">
      <div className="page-title-row">
        <div>
          <Typography.Title level={3} style={{ margin: 0 }}>
            制作表情 <Tag color="volcano" style={{ marginLeft: 8, verticalAlign: 'middle' }}>热门斗图工具</Tag>
          </Typography.Title>
          <Typography.Text type="secondary">
            给图库表情或本地图片配字、做纯文字表情，一键保存回表情库；保存后可以直接发微信 / QQ
          </Typography.Text>
        </div>
        <Space wrap>
          {savedId && <Button onClick={() => navigate('/')}>去表情库查看</Button>}
          <Button icon={<ReloadOutlined />} onClick={handleReset}>重置设置</Button>
          <Button type="primary" icon={<SaveOutlined />} loading={saving} disabled={!canSave} onClick={() => void handleSave()}>
            保存到表情库
          </Button>
        </Space>
      </div>

      <div className="page-body">
        <div className="creator-grid">
          {/* Preview */}
          <Card
            title={<span><PictureOutlined /> 效果预览</span>}
            extra={
              <Space size={6} wrap>
                <Tag color={mode === 'image' ? 'green' : 'default'}>{mode === 'image' ? '图片配字' : '纯文字表情'}</Tag>
                <Tag color="blue">{canvasRef.current?.width || OUT_SIZE} × {canvasRef.current?.height || OUT_SIZE}</Tag>
                <Tag>PNG</Tag>
              </Space>
            }
          >
            <div className="creator-preview-wrap">
              {loadingSource && <div className="creator-preview-loading"><Spin /></div>}
              <canvas ref={canvasRef} className="creator-canvas" width={OUT_SIZE} height={OUT_SIZE} />
            </div>
            <div className="modal-hint" style={{ marginTop: 10 }}>
              {mode === 'image'
                ? (sourceAnimated
                  ? '当前底图是动图：做表情会取第一帧生成静态 PNG。'
                  : '提示：勾选「正方形裁剪」更适合微信 / QQ 表情；不勾选则保留原图比例。')
                : '纯文字表情支持任意换行、自动缩放字号和透明底，适合做「打工人」「摸鱼中」这类文字斗图。'}
            </div>
            {savedId && (
              <Alert
                style={{ marginTop: 10 }}
                type="success"
                showIcon
                message="已保存到表情库"
                description={
                  <Space wrap>
                    <span>现在可以回表情库发到微信 / QQ。</span>
                    <Button size="small" type="primary" onClick={() => navigate('/')}>去表情库</Button>
                  </Space>
                }
              />
            )}
          </Card>

          {/* Controls */}
          <div className="creator-controls">
            <Card title="1. 选择制作方式">
              <Radio.Group
                value={mode}
                onChange={e => {
                  const next = e.target.value as Mode;
                  setMode(next);
                  setSavedId(null);
                  if (next === 'text') applyTextStyle(TEXT_STYLES[0]);
                  else applyImageStyle(IMAGE_STYLES[0]);
                }}
                optionType="button"
                buttonStyle="solid"
                style={{ marginBottom: 12 }}
              >
                <Radio.Button value="image"><PictureOutlined /> 图片配字</Radio.Button>
                <Radio.Button value="text"><FontSizeOutlined /> 纯文字表情</Radio.Button>
              </Radio.Group>

              {mode === 'image' ? (
                <>
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                    <Button icon={<UploadOutlined />} onClick={() => fileRef.current?.click()}>上传本地图片</Button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={e => { handleUpload(e.target.files?.[0]); e.currentTarget.value = ''; }}
                    />
                    {sourceLabel && <Tag color="green" style={{ alignSelf: 'center' }}>当前底图：{sourceLabel}</Tag>}
                  </div>
                  <div className="modal-hint" style={{ marginBottom: 6 }}>或从表情库点一张作为底图（已勾选的会排在最前）：</div>
                  <div className="creator-lib-grid">
                    {libraryStickers.map(s => (
                      <button
                        key={s.id}
                        type="button"
                        title={s.name}
                        className={`creator-lib-item${sourceLabel === s.name ? ' is-active' : ''}`}
                        onClick={() => void pickLibrarySticker(s)}
                      >
                        <img src={thumbUrl(s.id)} alt={s.name} loading="lazy" />
                        {s.isAnimated && <span className="creator-lib-badge">动</span>}
                      </button>
                    ))}
                  </div>
                  {libraryStickers.length === 0 && <div className="modal-hint">表情库还没有表情，先点「上传本地图片」吧。</div>}
                </>
              ) : (
                <div className="modal-hint">无需底图：选择下方文字风格、输入文案即可生成纯文字表情包。</div>
              )}
            </Card>

            <Card title="2. 文字与热门模板" style={{ marginTop: 14 }}>
              {mode === 'image' ? (
                <>
                  <div className="creator-field-label">顶部文字（可留空）</div>
                  <Input
                    value={topText}
                    onChange={e => { setTopText(e.target.value); setSavedId(null); }}
                    placeholder="例如：震惊！"
                    maxLength={80}
                    style={{ marginBottom: 10 }}
                  />
                  <div className="creator-field-label">底部文字（可留空）</div>
                  <Input
                    value={bottomText}
                    onChange={e => { setBottomText(e.target.value); setSavedId(null); }}
                    placeholder="例如：笑死我了"
                    maxLength={80}
                    style={{ marginBottom: 10 }}
                  />
                </>
              ) : (
                <>
                  <div className="creator-field-label">表情文字（支持换行）</div>
                  <Input.TextArea
                    value={centerText}
                    onChange={e => { setCenterText(e.target.value); setSavedId(null); }}
                    placeholder="输入文字，例如：打工人打工魂"
                    autoSize={{ minRows: 2, maxRows: 4 }}
                    maxLength={120}
                    style={{ marginBottom: 10 }}
                  />
                </>
              )}

              <div className="creator-field-label">热门文案（点击填入）</div>
              <div className="creator-quick-texts">
                {QUICK_TEXTS.map(t => (
                  <Button key={t} size="small" onClick={() => insertQuickText(t)}>{t}</Button>
                ))}
              </div>

              <div className="creator-field-label" style={{ marginTop: 10 }}>
                {mode === 'image' ? '热门文字风格' : '热门配色模板'}
              </div>
              <div className="creator-quick-texts">
                {mode === 'image'
                  ? IMAGE_STYLES.map(s => (
                      <Button key={s.label} size="small" onClick={() => applyImageStyle(s)}>{s.label}</Button>
                    ))
                  : TEXT_STYLES.map(s => (
                      <Button key={s.label} size="small" onClick={() => applyTextStyle(s)}>{s.label}</Button>
                    ))}
              </div>
            </Card>

            <Card title="3. 样式细节" style={{ marginTop: 14 }}>
              <div className="creator-row">
                <span>字号：{fontSize}</span>
                <Slider
                  style={{ flex: 1 }}
                  min={20}
                  max={96}
                  value={fontSize}
                  onChange={v => { setFontSize(v); setSavedId(null); }}
                />
              </div>
              <div className="creator-row">
                <span>字体</span>
                <Radio.Group
                  size="small"
                  value={fontFamily}
                  onChange={e => { setFontFamily(e.target.value); setSavedId(null); }}
                  options={FONT_OPTIONS}
                  optionType="button"
                  buttonStyle="solid"
                />
              </div>
              <div className="creator-row">
                <span>文字颜色</span>
                <input
                  type="color"
                  className="creator-color-input"
                  value={textColor}
                  onChange={e => { setTextColor(e.target.value); setSavedId(null); }}
                />
                <Space size={4} wrap>
                  {['#ffffff', '#111111', '#ffe14d', '#ff3b30', '#4f8cff', '#ff6f91'].map(c => (
                    <button
                      key={c}
                      type="button"
                      className="creator-color-swatch"
                      style={{ background: c }}
                      title={c}
                      onClick={() => { setTextColor(c); setSavedId(null); }}
                    />
                  ))}
                </Space>
              </div>
              <div className="creator-row">
                <span>文字描边</span>
                <Switch checked={strokeOn} onChange={v => { setStrokeOn(v); setSavedId(null); }} />
                <input
                  type="color"
                  className="creator-color-input"
                  value={strokeColor}
                  disabled={!strokeOn}
                  onChange={e => { setStrokeColor(e.target.value); setSavedId(null); }}
                />
                <Space size={4}>
                  {['#000000', '#ffffff', '#7a1f1f', '#1f4e7a'].map(c => (
                    <button
                      key={c}
                      type="button"
                      className="creator-color-swatch"
                      style={{ background: c }}
                      onClick={() => { setStrokeOn(true); setStrokeColor(c); setSavedId(null); }}
                    />
                  ))}
                </Space>
              </div>

              {mode === 'text' && (
                <div className="creator-row">
                  <span>背景颜色</span>
                  <input
                    type="color"
                    className="creator-color-input"
                    value={bgColor}
                    disabled={transparentBg}
                    onChange={e => { setBgColor(e.target.value); setSavedId(null); }}
                  />
                  <span style={{ marginLeft: 12 }}>透明底</span>
                  <Switch checked={transparentBg} onChange={v => { setTransparentBg(v); setSavedId(null); }} />
                </div>
              )}

              {mode === 'image' && (
                <>
                  <div className="creator-row">
                    <span>正方形裁剪</span>
                    <Switch checked={squareCrop} onChange={v => { setSquareCrop(v); setSavedId(null); }} />
                    <span style={{ marginLeft: 16 }}>黑白高对比</span>
                    <Switch checked={grayscale} onChange={v => { setGrayscale(v); setSavedId(null); }} />
                  </div>
                  <div className="modal-hint">动图底图会保存为静态首帧；需要保留动图请使用原本的动图表情。</div>
                </>
              )}

              <div className="creator-field-label" style={{ marginTop: 10 }}>保存名称（可选）</div>
              <Input
                value={memeName}
                onChange={e => setMemeName(e.target.value)}
                placeholder="留空则自动用文案命名"
                maxLength={40}
              />
              <div style={{ marginTop: 12 }}>
                <Button type="primary" block icon={<SmileOutlined />} loading={saving} disabled={!canSave} onClick={() => void handleSave()}>
                  保存到表情库（PNG）
                </Button>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CreatePage;
