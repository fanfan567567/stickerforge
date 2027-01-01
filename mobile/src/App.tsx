import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import {
  getAllStickers, getSticker, putSticker, deleteSticker, bumpUsage, type MobileSticker,
} from './db';
import { makeThumb, inspectBlob, loadImageFromBlob, formatBytes } from './image';
import { shareSticker } from './share';

type Tab = 'library' | 'create';
type ToastKind = 'ok' | 'err';

interface ToastState { id: number; text: string; kind: ToastKind; }

function newId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch { /* fall through */ }
  return `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

const FONT_OPTIONS = [
  { value: 'Microsoft YaHei', label: '雅黑' },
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

const OUT_SIZE = 512;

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

interface PaintStyle { color: string; strokeOn: boolean; strokeColor: string; }

function paintLine(ctx: CanvasRenderingContext2D, line: string, x: number, y: number, px: number, style: PaintStyle): void {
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

/* ------------------------------ Creator ------------------------------ */

interface CreateRequest { blob: Blob; name: string; mime: string; nonce: number; }

interface CreatorProps {
  stickers: MobileSticker[];
  request: CreateRequest | null;
  onSaved: () => Promise<void>;
  toast: (text: string, kind?: ToastKind) => void;
}

const Creator: React.FC<CreatorProps> = ({ stickers, request, onSaved, toast }) => {
  const [mode, setMode] = useState<'image' | 'text'>('image');
  const [sourceImg, setSourceImg] = useState<HTMLImageElement | null>(null);
  const [sourceLabel, setSourceLabel] = useState('');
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
  const [savedCount, setSavedCount] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const applyImageStyle = (s: typeof IMAGE_STYLES[number]) => {
    setTextColor(s.color); setStrokeOn(s.strokeOn); setStrokeColor(s.strokeColor);
  };
  const applyTextStyle = (s: typeof TEXT_STYLES[number]) => {
    setBgColor(s.bg); setTextColor(s.color); setStrokeOn(s.strokeOn); setStrokeColor(s.strokeColor); setTransparentBg(s.transparent);
  };

  const loadBlobSource = useCallback(async (blob: Blob, name: string, mime: string) => {
    setLoadingSource(true);
    try {
      const img = await loadImageFromBlob(blob);
      setSourceImg(img);
      setSourceLabel(name);
      setMode('image');
      void mime;
    } catch {
      toast('图片加载失败，请换一张图片', 'err');
    } finally {
      setLoadingSource(false);
    }
  }, [toast]);

  // Receive "use this sticker as base" requests from the library.
  const lastNonce = useRef(0);
  useEffect(() => {
    if (!request || request.nonce === lastNonce.current) return;
    lastNonce.current = request.nonce;
    void loadBlobSource(request.blob, request.name, request.mime);
  }, [request, loadBlobSource]);

  const pickUpload = async (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast('请选择图片文件', 'err'); return; }
    if (file.size > 25 * 1024 * 1024) { toast('图片太大（超过 25MB）', 'err'); return; }
    await loadBlobSource(file, file.name.replace(/\.[^.]+$/, ''), file.type);
  };

  const pickLibrary = async (s: MobileSticker) => {
    const full = await getSticker(s.id);
    if (!full) { toast('表情不存在', 'err'); return; }
    await loadBlobSource(full.blob, full.name, full.mime);
  };

  // Draw preview.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.filter = 'none';
    const paint: PaintStyle = { color: textColor, strokeOn, strokeColor };

    if (mode === 'image') {
      if (!sourceImg) {
        canvas.width = OUT_SIZE; canvas.height = OUT_SIZE;
        ctx.fillStyle = '#1b1c25'; ctx.fillRect(0, 0, OUT_SIZE, OUT_SIZE);
        ctx.fillStyle = '#76788a'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = '22px sans-serif';
        ctx.fillText('选择图库表情或上传图片', OUT_SIZE / 2, OUT_SIZE / 2);
        return;
      }
      let w = OUT_SIZE, h = OUT_SIZE;
      if (!squareCrop) {
        const scale = Math.min(OUT_SIZE / sourceImg.naturalWidth, OUT_SIZE / sourceImg.naturalHeight);
        w = Math.max(1, Math.round(sourceImg.naturalWidth * scale));
        h = Math.max(1, Math.round(sourceImg.naturalHeight * scale));
      }
      canvas.width = w; canvas.height = h;
      ctx.filter = grayscale ? 'grayscale(1) contrast(1.12)' : 'none';
      if (squareCrop) {
        const scale = Math.max(w / sourceImg.naturalWidth, h / sourceImg.naturalHeight);
        const dw = sourceImg.naturalWidth * scale, dh = sourceImg.naturalHeight * scale;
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
      setFont(ctx, fs, fontFamily);
      if (topText.trim()) {
        wrapLines(ctx, topText.trim(), maxWidth).slice(0, 4).forEach((line, i) => paintLine(ctx, line, w / 2, pad + i * lineHeight, fs, paint));
      }
      if (bottomText.trim()) {
        setFont(ctx, fs, fontFamily);
        const lines = wrapLines(ctx, bottomText.trim(), maxWidth).slice(0, 4);
        const startY = h - pad - lines.length * lineHeight;
        lines.forEach((line, i) => paintLine(ctx, line, w / 2, startY + i * lineHeight, fs, paint));
      }
    } else {
      canvas.width = OUT_SIZE; canvas.height = OUT_SIZE;
      if (!transparentBg) {
        ctx.fillStyle = bgColor; ctx.fillRect(0, 0, OUT_SIZE, OUT_SIZE);
      }
      const text = centerText.trim();
      if (!text) {
        ctx.fillStyle = transparentBg ? '#8a8c9a' : '#9a9caa';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.font = '24px sans-serif';
        ctx.fillText('输入文字生成表情包', OUT_SIZE / 2, OUT_SIZE / 2);
        return;
      }
      const pad = 26;
      const maxWidth = OUT_SIZE - pad * 2;
      let fs = Math.max(18, fontSize * 1.1);
      let lines: string[] = [];
      for (; fs >= 16; fs -= 2) {
        setFont(ctx, fs, fontFamily);
        lines = wrapLines(ctx, text, maxWidth);
        const lh = fs * 1.14;
        if (lines.length * lh <= OUT_SIZE - pad * 2 && lines.every(l => ctx.measureText(l).width <= maxWidth + 1)) break;
      }
      setFont(ctx, fs, fontFamily);
      lines = wrapLines(ctx, text, maxWidth);
      const lh = fs * 1.14;
      const startCenterY = (OUT_SIZE - lines.length * lh) / 2 + lh / 2;
      ctx.textBaseline = 'middle';
      lines.forEach((line, i) => paintLine(ctx, line, OUT_SIZE / 2, startCenterY + i * lh, fs, paint));
    }
  }, [mode, sourceImg, squareCrop, grayscale, topText, bottomText, centerText, fontSize, fontFamily, textColor, strokeOn, strokeColor, bgColor, transparentBg]);

  const canSave = mode === 'image' ? !!sourceImg : centerText.trim().length > 0;

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas || !canSave) { toast(mode === 'image' ? '请先选择一张图片' : '请先输入文字', 'err'); return; }
    setSaving(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('生成图片失败');
      const thumb = await makeThumb(blob);
      const fallbackName = mode === 'image'
        ? (bottomText.trim() || topText.trim() || sourceLabel || '自制表情')
        : (centerText.trim().slice(0, 20) || '自制表情');
      const name = (memeName.trim() || fallbackName).replace(/\s+/g, ' ').slice(0, 40) || '自制表情';
      const rec: MobileSticker = {
        id: newId(), name, blob, thumb, mime: 'image/png', size: blob.size,
        animated: false, usage: 0, createdAt: Date.now(), width: canvas.width, height: canvas.height,
      };
      await putSticker(rec);
      await onSaved();
      setSavedCount(v => v + 1);
      toast('已保存到手机表情库');
    } catch (err: any) {
      toast(err?.message || '保存失败', 'err');
    } finally {
      setSaving(false);
    }
  };

  const reset = () => {
    setTopText(''); setBottomText(''); setCenterText('笑死我了');
    setFontSize(56); setFontFamily('Microsoft YaHei'); setGrayscale(false); setSquareCrop(true);
    setMemeName('');
    if (mode === 'image') applyImageStyle(IMAGE_STYLES[0]); else applyTextStyle(TEXT_STYLES[0]);
  };

  return (
    <div className="creator">
      <div className="preview-card">
        <div className="preview-head">
          <span>效果预览</span>
          <span className="muted">{mode === 'image' ? '图片配字' : '纯文字表情'} · PNG</span>
        </div>
        <div className="canvas-wrap">
          {loadingSource && <div className="canvas-loading">加载中…</div>}
          <canvas ref={canvasRef} className="creator-canvas" width={OUT_SIZE} height={OUT_SIZE} />
        </div>
        {savedCount > 0 && (
          <div className="saved-tip">已保存 {savedCount} 次 · 可在「表情库」点开分享到微信 / QQ</div>
        )}
      </div>

      <div className="panel">
        <div className="panel-title">1. 选择制作方式</div>
        <div className="segmented">
          <button className={mode === 'image' ? 'active' : ''} onClick={() => { setMode('image'); applyImageStyle(IMAGE_STYLES[0]); }}>图片配字</button>
          <button className={mode === 'text' ? 'active' : ''} onClick={() => { setMode('text'); applyTextStyle(TEXT_STYLES[0]); }}>纯文字表情</button>
        </div>

        {mode === 'image' ? (
          <>
            <div className="row wrap">
              <button className="btn small" onClick={() => fileRef.current?.click()}>上传手机图片</button>
              <input
                ref={fileRef} type="file" accept="image/*" hidden
                onChange={e => { void pickUpload(e.target.files?.[0]); e.currentTarget.value = ''; }}
              />
              {sourceLabel ? <span className="chip green">底图：{sourceLabel}</span> : null}
            </div>
            <div className="hint">或从手机表情库选一张：</div>
            <div className="lib-picker">
              {stickers.slice(0, 24).map(s => (
                <button key={s.id} className="lib-pick-item" onClick={() => void pickLibrary(s)} title={s.name}>
                  <img src={s.thumb} alt={s.name} />
                </button>
              ))}
              {stickers.length === 0 && <div className="hint">表情库还是空的，先上传一张图片吧。</div>}
            </div>
          </>
        ) : (
          <div className="hint">不用底图：输入文字、选择配色即可生成文字表情包。</div>
        )}
      </div>

      <div className="panel">
        <div className="panel-title">2. 文案与热门模板</div>
        {mode === 'image' ? (
          <>
            <label className="field-label">顶部文字（可留空）</label>
            <input className="text-input" value={topText} maxLength={80} placeholder="例如：震惊！" onChange={e => setTopText(e.target.value)} />
            <label className="field-label">底部文字（可留空）</label>
            <input className="text-input" value={bottomText} maxLength={80} placeholder="例如：笑死我了" onChange={e => setBottomText(e.target.value)} />
          </>
        ) : (
          <>
            <label className="field-label">表情文字（支持换行）</label>
            <textarea className="text-area" value={centerText} maxLength={120} rows={2} placeholder="输入文字" onChange={e => setCenterText(e.target.value)} />
          </>
        )}
        <div className="field-label">热门文案（点一下填入）</div>
        <div className="chips">
          {QUICK_TEXTS.map(t => (
            <button key={t} className="chip-btn" onClick={() => { if (mode === 'text') setCenterText(t); else setBottomText(t); }}>{t}</button>
          ))}
        </div>
        <div className="field-label">热门{mode === 'image' ? '文字风格' : '配色模板'}</div>
        <div className="chips">
          {mode === 'image'
            ? IMAGE_STYLES.map(s => <button key={s.label} className="chip-btn" onClick={() => applyImageStyle(s)}>{s.label}</button>)
            : TEXT_STYLES.map(s => <button key={s.label} className="chip-btn" onClick={() => applyTextStyle(s)}>{s.label}</button>)}
        </div>
      </div>

      <div className="panel">
        <div className="panel-title">3. 样式细节</div>
        <div className="control-row">
          <span className="control-label">字号 {fontSize}</span>
          <input type="range" min={20} max={96} value={fontSize} onChange={e => setFontSize(Number(e.target.value))} />
        </div>
        <div className="control-row">
          <span className="control-label">字体</span>
          <div className="chips">
            {FONT_OPTIONS.map(f => (
              <button key={f.value} className={`chip-btn${fontFamily === f.value ? ' active' : ''}`} onClick={() => setFontFamily(f.value)}>{f.label}</button>
            ))}
          </div>
        </div>
        <div className="control-row">
          <span className="control-label">文字颜色</span>
          <input type="color" value={textColor} onChange={e => setTextColor(e.target.value)} />
          {['#ffffff', '#111111', '#ffe14d', '#ff3b30', '#4f8cff', '#ff6f91'].map(c => (
            <button key={c} className="swatch" style={{ background: c }} onClick={() => setTextColor(c)} />
          ))}
        </div>
        <div className="control-row">
          <span className="control-label">文字描边</span>
          <button className={`toggle${strokeOn ? ' on' : ''}`} onClick={() => setStrokeOn(v => !v)}><span /></button>
          <input type="color" value={strokeColor} disabled={!strokeOn} onChange={e => setStrokeColor(e.target.value)} />
          {['#000000', '#ffffff'].map(c => (
            <button key={c} className="swatch" style={{ background: c }} onClick={() => { setStrokeOn(true); setStrokeColor(c); }} />
          ))}
        </div>
        {mode === 'text' ? (
          <div className="control-row">
            <span className="control-label">背景颜色</span>
            <input type="color" value={bgColor} disabled={transparentBg} onChange={e => setBgColor(e.target.value)} />
            <span className="control-label" style={{ marginLeft: 10 }}>透明底</span>
            <button className={`toggle${transparentBg ? ' on' : ''}`} onClick={() => setTransparentBg(v => !v)}><span /></button>
          </div>
        ) : (
          <div className="control-row">
            <span className="control-label">正方形裁剪</span>
            <button className={`toggle${squareCrop ? ' on' : ''}`} onClick={() => setSquareCrop(v => !v)}><span /></button>
            <span className="control-label" style={{ marginLeft: 10 }}>黑白高对比</span>
            <button className={`toggle${grayscale ? ' on' : ''}`} onClick={() => setGrayscale(v => !v)}><span /></button>
          </div>
        )}
        <label className="field-label">保存名称（可选）</label>
        <input className="text-input" value={memeName} maxLength={40} placeholder="留空自动用文案命名" onChange={e => setMemeName(e.target.value)} />
        <div className="row wrap" style={{ marginTop: 12 }}>
          <button className="btn primary grow" disabled={!canSave || saving} onClick={() => void handleSave()}>
            {saving ? '正在保存…' : '保存到手机表情库（PNG）'}
          </button>
          <button className="btn" onClick={reset}>重置</button>
        </div>
        <div className="hint" style={{ marginTop: 8 }}>动图底图会取第一帧保存为静态 PNG；全部在手机本地处理，不联网。</div>
      </div>
    </div>
  );
};

/* ------------------------------ App ------------------------------ */

const App: React.FC = () => {
  const [tab, setTab] = useState<Tab>('library');
  const [stickers, setStickers] = useState<MobileSticker[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'usage' | 'recent'>('usage');
  const [preview, setPreview] = useState<MobileSticker | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [sharing, setSharing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [createRequest, setCreateRequest] = useState<CreateRequest | null>(null);
  const [toastState, setToastState] = useState<ToastState | null>(null);
  const [nativePlatform, setNativePlatform] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const toastTimer = useRef<number | null>(null);

  const toast = useCallback((text: string, kind: ToastKind = 'ok') => {
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    setToastState({ id: Date.now(), text, kind });
    toastTimer.current = window.setTimeout(() => setToastState(null), 2600);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const items = await getAllStickers();
      setStickers(items);
    } catch (err: any) {
      toast(err?.message || '读取本地表情库失败', 'err');
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    void refresh();
    try { setNativePlatform(Capacitor.isNativePlatform()); } catch { /* web */ }
    return () => { if (toastTimer.current) window.clearTimeout(toastTimer.current); };
  }, [refresh]);

  useEffect(() => {
    if (!preview) { setPreviewUrl(''); return; }
    const url = URL.createObjectURL(preview.blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [preview?.id]);

  const sorted = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stickers
      .filter(s => !q || s.name.toLowerCase().includes(q))
      .sort((a, b) => (sortBy === 'usage' ? (b.usage - a.usage) || (b.createdAt - a.createdAt) : b.createdAt - a.createdAt));
  }, [stickers, query, sortBy]);

  const totalUsage = useMemo(() => stickers.reduce((sum, s) => sum + (s.usage || 0), 0), [stickers]);

  const handleImportFiles = async (files: FileList | null) => {
    const list = Array.from(files || []);
    if (list.length === 0) return;
    setImporting(true);
    let added = 0, skipped = 0;
    try {
      let stamp = Date.now();
      for (const file of list) {
        if (!file.type.startsWith('image/') || file.size > 25 * 1024 * 1024) { skipped++; continue; }
        try {
          const info = await inspectBlob(file);
          const thumb = await makeThumb(file);
          if (!thumb) { skipped++; continue; }
          const rawName = file.name.replace(/\.[^.]+$/, '').trim();
          const now = new Date();
          const fallbackName = `表情 ${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${added + 1}`;
          const rec: MobileSticker = {
            id: newId(),
            name: (!rawName || /^\d+$/.test(rawName) ? fallbackName : rawName).slice(0, 40),
            blob: file,
            thumb,
            mime: file.type || 'image/png',
            size: file.size,
            animated: /gif|webp|apng/i.test(file.type || ''),
            usage: 0,
            createdAt: stamp++,
            width: info.width,
            height: info.height,
          };
          await putSticker(rec);
          added++;
        } catch {
          skipped++;
        }
      }
      await refresh();
      toast(added > 0 ? `已导入 ${added} 个表情${skipped ? `，跳过 ${skipped} 个` : ''}` : '没有可导入的图片', added > 0 ? 'ok' : 'err');
    } finally {
      setImporting(false);
    }
  };

  const handleShare = async (s: MobileSticker) => {
    if (sharing) return;
    setSharing(true);
    try {
      const outcome = await shareSticker(s);
      if (outcome !== 'cancelled') {
        await bumpUsage(s.id);
        await refresh();
        const updated = await getSticker(s.id);
        setPreview(updated || s);
        toast(outcome === 'downloaded' ? '浏览器预览模式：已下载图片' : '已打开系统分享，选择微信 / QQ 发送');
      }
    } catch (err: any) {
      toast(err?.message || '分享失败', 'err');
    } finally {
      setSharing(false);
    }
  };

  const handleDelete = async (s: MobileSticker) => {
    if (!window.confirm(`确定删除「${s.name}」？删除后无法恢复`)) return;
    try {
      await deleteSticker(s.id);
      setPreview(null);
      await refresh();
      toast('已删除');
    } catch (err: any) {
      toast(err?.message || '删除失败', 'err');
    }
  };

  const useForCreate = (s: MobileSticker) => {
    setCreateRequest({ blob: s.blob, name: s.name, mime: s.mime, nonce: Date.now() });
    setPreview(null);
    setTab('create');
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="logo">SF</div>
          <div>
            <div className="brand-title">StickerForge 手机版</div>
            <div className="brand-sub">{nativePlatform ? '安卓 App' : '手机网页版'} · 表情库 / 制作 / 分享</div>
          </div>
        </div>
      </header>

      <main className="content">
        {tab === 'library' ? (
          <>
            <div className="library-head">
              <div>
                <div className="page-title">我的表情</div>
                <div className="muted">{stickers.length} 个表情 · 累计使用 {totalUsage} 次</div>
              </div>
              <button className="btn primary" disabled={importing} onClick={() => fileInputRef.current?.click()}>
                {importing ? '导入中…' : '＋ 导入图片'}
              </button>
              <input
                ref={fileInputRef} type="file" accept="image/*" multiple hidden
                onChange={e => { void handleImportFiles(e.target.files); e.currentTarget.value = ''; }}
              />
            </div>

            <div className="notice">
              手机版把表情保存在本机，点开表情可用系统分享发送到微信 / QQ。受安卓系统限制，手机版无法自动读取或写入微信 / QQ 收藏表情。
            </div>

            <div className="library-tools">
              <input className="search-input" value={query} onChange={e => setQuery(e.target.value)} placeholder="搜索表情名称" />
              <div className="segmented small">
                <button className={sortBy === 'usage' ? 'active' : ''} onClick={() => setSortBy('usage')}>按次数</button>
                <button className={sortBy === 'recent' ? 'active' : ''} onClick={() => setSortBy('recent')}>最近导入</button>
              </div>
            </div>

            {loading ? (
              <div className="empty">正在读取表情库…</div>
            ) : sorted.length === 0 ? (
              <div className="empty">
                <div className="empty-emoji">🗂️</div>
                <div className="empty-title">{stickers.length === 0 ? '还没有表情' : '没有匹配的表情'}</div>
                <div className="muted" style={{ marginBottom: 14 }}>
                  {stickers.length === 0 ? '从手机相册选择图片导入，或去「制作表情」做一张' : '换个关键词试试'}
                </div>
                {stickers.length === 0 && (
                  <div className="row" style={{ justifyContent: 'center' }}>
                    <button className="btn primary" onClick={() => fileInputRef.current?.click()}>从手机导入图片</button>
                    <button className="btn" onClick={() => setTab('create')}>制作表情</button>
                  </div>
                )}
              </div>
            ) : (
              <div className="grid">
                {sorted.map(s => (
                  <button key={s.id} className="card" onClick={() => setPreview(s)}>
                    <img src={s.thumb} alt={s.name} loading="lazy" />
                    {s.usage > 0 && <span className="usage-badge">×{s.usage}</span>}
                    {s.animated && <span className="gif-badge">动</span>}
                    <span className="card-name">{s.name}</span>
                  </button>
                ))}
              </div>
            )}
          </>
        ) : (
          <Creator stickers={stickers} request={createRequest} onSaved={refresh} toast={toast} />
        )}
      </main>

      <nav className="bottom-nav">
        <button className={tab === 'library' ? 'active' : ''} onClick={() => setTab('library')}>
          <span className="nav-icon">🗂️</span>
          <span>表情库</span>
        </button>
        <button className={tab === 'create' ? 'active' : ''} onClick={() => setTab('create')}>
          <span className="nav-icon">✨</span>
          <span>制作表情</span>
        </button>
      </nav>

      {preview && (
        <div className="sheet-backdrop" onClick={() => !sharing && setPreview(null)}>
          <div className="sheet" onClick={e => e.stopPropagation()}>
            <div className="sheet-handle" />
            <div className="sheet-preview">
              {previewUrl ? <img src={previewUrl} alt={preview.name} /> : null}
            </div>
            <div className="sheet-name">{preview.name}</div>
            <div className="sheet-meta">
              {preview.animated ? `动图 · ${preview.width}×${preview.height}` : `${preview.width}×${preview.height}`}
              {' · '}{formatBytes(preview.size)}{' · 已用 '}{preview.usage || 0}{' 次'}
            </div>
            <div className="sheet-actions">
              <button className="btn primary block" disabled={sharing} onClick={() => void handleShare(preview)}>
                {sharing ? '正在打开分享…' : '发送到微信 / QQ（系统分享）'}
              </button>
              <div className="row">
                <button className="btn grow" onClick={() => useForCreate(preview)}>用这张做表情</button>
                <button className="btn danger grow" onClick={() => void handleDelete(preview)}>删除</button>
              </div>
              <button className="btn ghost block" disabled={sharing} onClick={() => setPreview(null)}>关闭</button>
            </div>
          </div>
        </div>
      )}

      {toastState && (
        <div key={toastState.id} className={`toast ${toastState.kind === 'err' ? 'err' : ''}`}>{toastState.text}</div>
      )}
    </div>
  );
};

export default App;
