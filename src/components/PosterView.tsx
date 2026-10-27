import { memo, useEffect, useRef, useState } from 'react';
import type { Asset, ImageBox, Layout, TextRun } from '../types';
import { coverSrc } from '../lib/render';
import { stack } from '../lib/styles';
import { isRTL } from '../lib/text';

interface Props {
  layout: Layout;
  assets: Record<string, Asset>;
  scale: number;
  card: string;
  thumbs?: boolean;
  interactive?: boolean;
  animate?: boolean;
  selected?: string | null;
  onSelect?: (id: string | null) => void;
  onSwap?: (a: string, b: string) => void;
  onCrop?: (id: string, crop: { zoom: number; x: number; y: number }) => void;
  onText?: (field: string) => void;
  renderToolbar?: (box: ImageBox, px: { x: number; y: number; w: number; h: number }) => React.ReactNode;
  cropping?: string | null;
  setCropping?: (id: string | null) => void;
}

function Img({ box, asset, thumbs, card }: { box: ImageBox; asset: Asset; thumbs?: boolean; card: string }) {
  const src = thumbs ? asset.thumb : asset.url;
  const filter = box.treatment === 'invert' ? 'invert(1)' : undefined;
  const blend = box.treatment === 'blend' ? 'multiply' : box.treatment === 'invert' ? 'screen' : undefined;
  if (box.fit === 'cover') {
    const { sx, sy, sw } = coverSrc(asset.w, asset.h, box.w, box.h, asset.crop);
    const s = box.w / sw;
    return (
      <img src={src} draggable={false} alt="" style={{
        position: 'absolute', left: -sx * s, top: -sy * s, width: asset.w * s, height: asset.h * s,
        maxWidth: 'none', filter, mixBlendMode: blend,
      }} />
    );
  }
  const pad = box.treatment === 'card' ? Math.min(box.w, box.h) * 0.04 : 0;
  return (
    <>
      {box.treatment === 'card' && <div style={{ position: 'absolute', inset: 0, background: card }} />}
      <img src={src} draggable={false} alt="" style={{
        position: 'absolute', left: pad, top: pad, width: box.w - pad * 2, height: box.h - pad * 2,
        objectFit: 'contain', filter, mixBlendMode: blend,
      }} />
    </>
  );
}

function Text({ r, onClick }: { r: TextRun & { key: string }; onClick?: () => void }) {
  const rtl = r.rtl || isRTL(r.lines.map((l) => l.text).join(''));
  return (
    <div className={`pv-text${onClick ? ' pv-editable' : ''}`} onClick={onClick} style={{
      left: r.x, top: r.y, width: r.w, color: r.color,
      font: `${r.italic ? 'italic ' : ''}${r.weight} ${r.size}px ${stack(r.family)}`,
      letterSpacing: rtl ? 0 : `${r.tracking ?? 0}em`, textTransform: r.upper ? 'uppercase' : undefined,
      textAlign: r.align, direction: rtl ? 'rtl' : 'ltr',
    }}>
      {r.lines.map((l, i) => (
        <div key={i} style={{ height: r.size * r.lh, lineHeight: `${r.size * r.lh}px`, whiteSpace: 'pre' }}>{l.text || ' '}</div>
      ))}
    </div>
  );
}

export const PosterView = memo(function PosterView(p: Props) {
  const { layout: L, scale } = p;
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number; over: string | null } | null>(null);
  const start = useRef<{ id: string; x: number; y: number; moved: boolean; crop?: { zoom: number; x: number; y: number } } | null>(null);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!p.cropping) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && p.setCropping?.(null);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [p.cropping]);

  const toUnits = (e: React.PointerEvent) => {
    const r = root.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / scale, y: (e.clientY - r.top) / scale };
  };
  const hit = (x: number, y: number, except: string) =>
    L.images.find((b) => b.id !== except && x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h && p.assets[b.id]?.kind !== 'logo')?.id ?? null;

  const down = (e: React.PointerEvent, b: ImageBox) => {
    if (!p.interactive) return;
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const a = p.assets[b.id];
    start.current = { id: b.id, x: e.clientX, y: e.clientY, moved: false, crop: a.crop ?? { zoom: 1, x: 0, y: 0 } };
  };
  const move = (e: React.PointerEvent, b: ImageBox) => {
    const s = start.current;
    if (!s || s.id !== b.id) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.moved && Math.hypot(dx, dy) < 5) return;
    s.moved = true;
    if (p.cropping === b.id && b.fit === 'cover') {
      const a = p.assets[b.id];
      const c = s.crop!;
      const sc = Math.max(b.w / a.w, b.h / a.h) * c.zoom;
      const exW = Math.max(1, a.w * sc - b.w), exH = Math.max(1, a.h * sc - b.h);
      const clamp = (v: number) => Math.max(-1, Math.min(1, v));
      p.onCrop?.(b.id, { zoom: c.zoom, x: clamp(c.x - (2 * dx) / scale / exW), y: clamp(c.y - (2 * dy) / scale / exH) });
      return;
    }
    const u = toUnits(e);
    setDrag({ id: b.id, dx: dx / scale, dy: dy / scale, over: hit(u.x, u.y, b.id) });
  };
  const up = (_e: React.PointerEvent, b: ImageBox) => {
    const s = start.current;
    start.current = null;
    if (!s) return;
    if (!s.moved) { p.onSelect?.(b.id); return; }
    if (drag?.over) p.onSwap?.(b.id, drag.over);
    setDrag(null);
  };
  const wheel = (e: React.WheelEvent, b: ImageBox) => {
    if (p.cropping !== b.id) return;
    const c = p.assets[b.id].crop ?? { zoom: 1, x: 0, y: 0 };
    p.onCrop?.(b.id, { ...c, zoom: Math.max(1, Math.min(4, c.zoom * Math.exp(-e.deltaY * 0.0015))) });
  };

  const under = L.rects.filter((r) => r.key === 'side');
  const over = L.rects.filter((r) => r.key !== 'side');
  const sel = p.selected ? L.images.find((b) => b.id === p.selected) : undefined;

  return (
    <div ref={root} className={`pv${p.animate ? ' pv-anim' : ''}`} style={{ width: L.W * scale, height: L.H * scale, background: L.bg }}
      onPointerDown={() => { if (p.interactive) { p.onSelect?.(null); p.setCropping?.(null); } }}>
      <div className="pv-layer" style={{ width: L.W, height: L.H, transform: `scale(${scale})` }}>
        {under.map((r) => <div key={r.key} className="pv-el" style={{ left: r.x, top: r.y, width: r.w, height: r.h, background: r.fill }} />)}
        {L.images.map((b, i) => {
          const a = p.assets[b.id];
          if (!a) return null;
          const dragging = drag?.id === b.id;
          return (
            <div key={b.id} className={`pv-el pv-img${dragging ? ' dragging' : ''}${drag?.over === b.id ? ' drop' : ''}${p.selected === b.id ? ' sel' : ''}${p.cropping === b.id ? ' crop' : ''}`}
              style={{
                left: b.x, top: b.y, width: b.w, height: b.h,
                transform: dragging ? `translate(${drag!.dx}px, ${drag!.dy}px) scale(0.96)` : undefined,
                transitionDelay: p.animate ? `${Math.min(i, 10) * 18}ms` : undefined,
                cursor: p.interactive ? (p.cropping === b.id ? 'move' : 'grab') : undefined,
              }}
              onPointerDown={(e) => down(e, b)} onPointerMove={(e) => move(e, b)} onPointerUp={(e) => up(e, b)}
              onDoubleClick={() => p.interactive && b.fit === 'cover' && p.setCropping?.(b.id)}
              onWheel={(e) => wheel(e, b)}>
              <Img box={b} asset={a} thumbs={p.thumbs} card={p.card} />
            </div>
          );
        })}
        {over.map((r) => (
          <div key={r.key} className="pv-el" style={{
            left: r.x, top: r.y, width: r.w, height: r.h, pointerEvents: 'none',
            background: r.gradient ? `linear-gradient(${r.gradient[0]}, ${r.gradient[1]})` : r.fill,
          }} />
        ))}
        {L.texts.map((r) => (
          <Text key={r.key} r={r} onClick={p.interactive && r.field ? () => p.onText?.(r.field as string) : undefined} />
        ))}
      </div>
      {sel && p.renderToolbar && !drag && p.renderToolbar(sel, { x: sel.x * scale, y: sel.y * scale, w: sel.w * scale, h: sel.h * scale })}
    </div>
  );
});
