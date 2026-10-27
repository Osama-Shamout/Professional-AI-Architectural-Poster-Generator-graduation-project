import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { Asset } from '../types';
import type { Box, Doc, ImageLayer, Layer, TextLayer } from './model';
import { bounds, layerBox, newShape, newText, textHeight, union } from './model';
import { stack } from '../lib/styles';
import { DocLayers } from './DocView';
import { Stroke, type BrushSettings } from './brush';
import { newPaint, svgSource, type SvgLayer } from './model';
import { MESH_N, emptyMesh, meshPoint, rewarpBox, warpSvg } from './warp';
import { isRTL } from '../lib/text';

export type Tool = 'move' | 'text' | 'rect' | 'ellipse' | 'line' | 'hand' | 'brush' | 'eraser' | 'fill' | 'wand';
export interface View { zoom: number; x: number; y: number }

interface Props {
  doc: Doc;
  assets: Record<string, Asset>;
  sel: string[];
  setSel: (ids: string[]) => void;
  tool: Tool;
  setTool: (t: Tool) => void;
  view: View;
  setView: (v: View | ((v: View) => View)) => void;
  /** Live update (no history entry). */
  update: (fn: (d: Doc) => Doc) => void;
  begin: () => void;
  end: () => void;
  editing: string | null;
  setEditing: (id: string | null) => void;
  cropping: string | null;
  setCropping: (id: string | null) => void;
  /** Millimetres per document unit, for the rulers. */
  mm: number;
  rulers: boolean;
  grid: Grid | null;
  snapOn: boolean;
  brush: BrushSettings;
  /** Paint bucket / magic eraser click on an image layer, in layer-local 0–1 coords. */
  onPixel?: (l: ImageLayer, u: number, v: number) => void;
  /** Svg layer whose free-warp mesh points are being edited. */
  meshEdit: string | null;
  /** Layer whose free-shape mask points are being edited. */
  shapeEdit: string | null;
  onContext: (x: number, y: number) => void;
}

export interface Grid { cols: number; gutter: number; margin: number; rows: number }

/** Column grid lines (x) and row lines (y) in document units. */
export function gridLines(g: Grid, W: number, H: number) {
  const xs: number[] = [g.margin, W - g.margin];
  const cw = (W - 2 * g.margin - g.gutter * (g.cols - 1)) / g.cols;
  for (let i = 0; i < g.cols; i++) { const x = g.margin + i * (cw + g.gutter); xs.push(x, x + cw); }
  const ys: number[] = [g.margin, H - g.margin];
  if (g.rows > 1) {
    const rh = (H - 2 * g.margin - g.gutter * (g.rows - 1)) / g.rows;
    for (let i = 0; i < g.rows; i++) { const y = g.margin + i * (rh + g.gutter); ys.push(y, y + rh); }
  }
  return { xs, ys, cw };
}

function Ruler({ axis, view, size, mm, onStart }: { axis: 'x' | 'y'; view: View; size: number; mm: number; onStart: (e: React.PointerEvent) => void }) {
  // Pick a tick step (in mm) that keeps labels ~60px apart.
  const pxPerMm = view.zoom / mm;
  const step = [1, 2, 5, 10, 20, 50, 100, 200, 500].find((s) => s * pxPerMm >= 60) ?? 1000;
  const origin = axis === 'x' ? view.x : view.y;
  const first = Math.floor(-origin / pxPerMm / step) * step;
  const ticks: JSX.Element[] = [];
  for (let v = first; (v * pxPerMm + origin) < size; v += step / 5) {
    const p = v * pxPerMm + origin;
    if (p < 20) continue;
    const major = Math.abs(v / step - Math.round(v / step)) < 1e-6;
    ticks.push(axis === 'x'
      ? <g key={v}><line x1={p} x2={p} y1={major ? 6 : 14} y2={20} />{major && <text x={p + 3} y={11}>{Math.round(v)}</text>}</g>
      : <g key={v}><line y1={p} y2={p} x1={major ? 6 : 14} x2={20} />{major && <text x={11} y={p - 3} transform={`rotate(-90 11 ${p - 3})`}>{Math.round(v)}</text>}</g>);
  }
  return (
    <svg className={`ed-ruler ${axis}`} onPointerDown={onStart}>
      {ticks}
    </svg>
  );
}

/* ---------------- geometry helpers ---------------- */

// Paint layers are mostly transparent: clicks only hit painted pixels.
const alphaCache = new Map<string, { src: string; data: ImageData | null }>();
function opaqueAt(l: Layer, pt: { x: number; y: number }) {
  if (l.type !== 'paint') return true;
  if (!l.bitmap) return false;
  let e = alphaCache.get(l.id);
  if (!e || e.src !== l.bitmap) {
    e = { src: l.bitmap, data: null };
    alphaCache.set(l.id, e);
    const entry = e, img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = Math.min(img.width, 800); c.height = Math.max(1, Math.round((img.height * c.width) / img.width));
      const x = c.getContext('2d', { willReadFrequently: true })!;
      x.drawImage(img, 0, 0, c.width, c.height);
      entry.data = x.getImageData(0, 0, c.width, c.height);
    };
    img.src = l.bitmap;
  }
  if (!e.data) return true; // still decoding: fall back to the box
  const b = layerBox(l);
  const q = rotate({ x: pt.x - (b.x + b.w / 2), y: pt.y - (b.y + b.h / 2) }, -l.rot);
  const px = Math.floor(((q.x + b.w / 2) / b.w) * e.data.width), py = Math.floor(((q.y + b.h / 2) / b.h) * e.data.height);
  // Accept a few pixels around strokes so thin lines stay clickable.
  for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) {
    const x = px + dx, y = py + dy;
    if (x >= 0 && y >= 0 && x < e.data.width && y < e.data.height && e.data.data[(y * e.data.width + x) * 4 + 3] > 20) return true;
  }
  return false;
}

const rad = (d: number) => (d * Math.PI) / 180;
function rotate(p: { x: number; y: number }, deg: number) {
  const a = rad(deg), c = Math.cos(a), s = Math.sin(a);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}
function hit(l: Layer, p: { x: number; y: number }) {
  const b = layerBox(l);
  const c = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const q = rotate({ x: p.x - c.x, y: p.y - c.y }, -l.rot);
  const pad = l.type === 'line' ? Math.max(6, l.h / 2) : 0;
  return Math.abs(q.x) <= b.w / 2 && Math.abs(q.y) <= b.h / 2 + pad;
}
const inter = (a: Box, b: Box) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

type Drag =
  | { kind: 'move'; start: { x: number; y: number }; orig: Record<string, Layer>; moved: boolean }
  | { kind: 'resize'; hx: number; hy: number; start: { x: number; y: number }; orig: Record<string, Layer>; group: Box }
  | { kind: 'rotate'; orig: Layer; center: { x: number; y: number }; startAngle: number }
  | { kind: 'marquee'; start: { x: number; y: number }; cur: { x: number; y: number }; add: string[] }
  | { kind: 'pan'; start: { x: number; y: number }; view: View }
  | { kind: 'draw'; id: string; start: { x: number; y: number } }
  | { kind: 'crop'; start: { x: number; y: number }; orig: ImageLayer }
  | { kind: 'paint'; stroke: Stroke; live: boolean; lastPush: number };

const HANDLES: [number, number][] = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];

export function Canvas(p: Props) {
  const { doc, view } = p;
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  const [guides, setGuides] = useState<{ x: number[]; y: number[] }>({ x: [], y: [] });
  const [marquee, setMarquee] = useState<Box | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [space, setSpace] = useState(false);
  const [, tick] = useState(0);
  const docRef = useRef(doc);
  docRef.current = doc;

  /** Screen ↔ layer-local (0–1) conversion that respects rotation. */
  const toLocal = (l: Layer, cx: number, cy: number) => {
    const rect = ref.current!.getBoundingClientRect();
    const b = layerBox(l);
    const pt = { x: (cx - rect.left - view.x) / view.zoom, y: (cy - rect.top - view.y) / view.zoom };
    const q = rotate({ x: pt.x - (b.x + b.w / 2), y: pt.y - (b.y + b.h / 2) }, -l.rot);
    return { x: (q.x + b.w / 2) / b.w, y: (q.y + b.h / 2) / b.h };
  };
  const ptScreen = (l: Layer, u: number, v: number) => {
    const b = layerBox(l);
    const r0 = rotate({ x: u * b.w - b.w / 2, y: v * b.h - b.h / 2 }, l.rot);
    return { x: view.x + (b.x + b.w / 2 + r0.x) * view.zoom, y: view.y + (b.y + b.h / 2 + r0.y) * view.zoom };
  };
  const setPoints = (id: string, fn: (pts: { x: number; y: number }[]) => { x: number; y: number }[]) =>
    p.update((d) => ({ ...d, layers: d.layers.map((x) => (x.id === id && x.mask?.points ? ({ ...x, mask: { ...x.mask, points: fn(x.mask.points) } } as Layer) : x)) }));
  /** Drag a free-shape point (Shift snaps to the box edges and centre). */
  const dragPoint = (id: string, index: number) => (e: React.PointerEvent) => {
    e.stopPropagation(); e.preventDefault();
    p.begin();
    const move = (ev: PointerEvent) => {
      const l = docRef.current.layers.find((x) => x.id === id);
      if (!l) return;
      let { x, y } = toLocal(l, ev.clientX, ev.clientY);
      if (ev.shiftKey) { const s = (v: number) => [0, 0.5, 1].reduce((a, c) => (Math.abs(c - v) < Math.abs(a - v) ? c : a), v); x = s(x); y = s(y); }
      setPoints(id, (pts) => pts.map((q, i) => (i === index ? { x, y } : q)));
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); p.end(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  /** Drag one free-mesh control point; the box follows so the drawing stays in place. */
  const dragMesh = (id: string, i: number, j: number) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const rect = ref.current!.getBoundingClientRect();
    p.begin();
    const move = (ev: PointerEvent) => {
      const l = docRef.current.layers.find((x) => x.id === id) as SvgLayer | undefined;
      if (!l || !l.warp) return;
      const src = svgSource(l);
      const vb = warpSvg(src, l.warp).vb;
      const m0 = src.match(/viewBox="([-\d.\s]+)"/)![1].trim().split(/\s+/).map(Number);
      const b = layerBox(l);
      const pt = { x: (ev.clientX - rect.left - view.x) / view.zoom, y: (ev.clientY - rect.top - view.y) / view.zoom };
      const q = rotate({ x: pt.x - (b.x + b.w / 2), y: pt.y - (b.y + b.h / 2) }, -l.rot);
      const sx = vb.x + ((q.x + b.w / 2) / b.w) * vb.w, sy = vb.y + ((q.y + b.h / 2) / b.h) * vb.h;
      const mesh = [...(l.warp.mesh ?? emptyMesh())];
      const k = (j * MESH_N + i) * 2;
      mesh[k] = (sx - m0[0]) / m0[2] - i / (MESH_N - 1);
      mesh[k + 1] = (sy - m0[1]) / m0[3] - j / (MESH_N - 1);
      const next = { ...l.warp, mesh };
      const nb = rewarpBox(src, b, l.warp, next);
      p.update((d) => ({ ...d, layers: d.layers.map((x) => (x.id === id ? ({ ...x, warp: next, ...nb } as SvgLayer) : x)) }));
    };
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); p.end(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const liveRef = useRef<HTMLDivElement>(null);
  const [painting, setPainting] = useState<{ id: string; live: boolean } | null>(null);
  const [brushAt, setBrushAt] = useState<{ x: number; y: number } | null>(null);
  const strokeRef = useRef<Stroke | null>(null);
  // Mount the live stroke canvases once their container exists.
  useLayoutEffect(() => {
    const s = strokeRef.current;
    if (!painting || !s) return;
    s.ready.then(() => {
      if (strokeRef.current !== s || !liveRef.current) return;
      s.stroke.style.opacity = String(s.s.opacity);
      liveRef.current.replaceChildren(s.base, s.stroke);
    });
  }, [painting]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = ref.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [guideDrag, setGuideDrag] = useState<{ axis: 'x' | 'y'; index: number; value: number } | null>(null);

  /** Drag a guide out of a ruler, or move an existing one. Dropping it back on the ruler deletes it. */
  const dragGuide = (axis: 'x' | 'y', index: number) => (e: React.PointerEvent) => {
    e.stopPropagation();
    e.preventDefault();
    const r = ref.current!.getBoundingClientRect();
    const valueAt = (ev: PointerEvent | React.PointerEvent) => axis === 'x' ? (ev.clientX - r.left - view.x) / view.zoom : (ev.clientY - r.top - view.y) / view.zoom;
    const offRuler = (ev: PointerEvent) => axis === 'x' ? ev.clientX - r.left > 20 : ev.clientY - r.top > 20;
    p.begin();
    const move = (ev: PointerEvent) => setGuideDrag({ axis, index, value: offRuler(ev) ? valueAt(ev) : NaN });
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setGuideDrag(null);
      const v = valueAt(ev);
      p.update((d) => {
        const g = { x: [...(d.guides?.x ?? [])], y: [...(d.guides?.y ?? [])] };
        if (index >= 0) g[axis].splice(index, 1);
        if (offRuler(ev)) g[axis].push(Math.round(v * 10) / 10);
        return { ...d, guides: g };
      });
      p.end();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    setGuideDrag({ axis, index, value: valueAt(e) });
  };

  /* fit to screen on first mount */
  const fit = useCallback(() => {
    const el = ref.current!;
    const z = Math.min((el.clientWidth - 80) / doc.W, (el.clientHeight - 80) / doc.H);
    p.setView({ zoom: z, x: (el.clientWidth - doc.W * z) / 2, y: (el.clientHeight - doc.H * z) / 2 });
  }, [doc.W, doc.H]);
  useLayoutEffect(() => { fit(); }, [doc.W, doc.H]);
  useEffect(() => {
    const h = () => fit();
    window.addEventListener('atelier-fit', h);
    return () => window.removeEventListener('atelier-fit', h);
  }, [fit]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => { if (e.code === 'Space' && !(e.target as HTMLElement)?.matches?.('input,textarea,select,[contenteditable]')) { setSpace(true); e.preventDefault(); } };
    const up = (e: KeyboardEvent) => { if (e.code === 'Space') setSpace(false); };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); };
  }, []);

  // Wheel: ctrl/⌘ zooms at cursor (also trackpad pinch), otherwise pans. Non-passive to block page zoom.
  useEffect(() => {
    const el = ref.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const mx = e.clientX - r.left, my = e.clientY - r.top;
      if (p.cropping) {
        const l = doc.layers.find((x) => x.id === p.cropping) as ImageLayer | undefined;
        if (l) p.update((d) => ({ ...d, layers: d.layers.map((x) => x.id === l.id ? { ...l, crop: { ...l.crop, zoom: Math.max(1, Math.min(6, l.crop.zoom * Math.exp(-e.deltaY * 0.0015))) } } : x) }));
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        p.setView((v) => {
          const z = Math.max(0.05, Math.min(16, v.zoom * Math.exp(-e.deltaY * 0.01)));
          return { zoom: z, x: mx - ((mx - v.x) * z) / v.zoom, y: my - ((my - v.y) * z) / v.zoom };
        });
      } else p.setView((v) => ({ ...v, x: v.x - (e.shiftKey ? e.deltaY : e.deltaX), y: v.y - (e.shiftKey ? 0 : e.deltaY) }));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [p.cropping, doc.layers]);

  const toDoc = (e: { clientX: number; clientY: number }) => {
    const r = ref.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left - view.x) / view.zoom, y: (e.clientY - r.top - view.y) / view.zoom };
  };
  /** Clicking a grouped layer picks its whole group, unless Ctrl/⌘ is held (deep select). */
  const withGroup = (ids: string[], deep: boolean) => {
    if (deep) return ids;
    const gs = new Set(doc.layers.filter((l) => ids.includes(l.id) && l.groupId).map((l) => l.groupId));
    return gs.size ? [...new Set([...ids, ...doc.layers.filter((l) => l.groupId && gs.has(l.groupId)).map((l) => l.id)])] : ids;
  };
  const topAt = (pt: { x: number; y: number }) => [...doc.layers].reverse().find((l) => l.visible && !l.locked && hit(l, pt) && opaqueAt(l, pt));

  const selLayers = doc.layers.filter((l) => p.sel.includes(l.id));
  const selBox = union(selLayers.map(bounds));
  const single = selLayers.length === 1 ? selLayers[0] : null;

  const setLayers = (patch: Record<string, Partial<Layer>>) =>
    p.update((d) => ({ ...d, layers: d.layers.map((l) => (patch[l.id] ? ({ ...l, ...patch[l.id] } as Layer) : l)) }));

  /* ---------------- pointer handling ---------------- */

  const onDown = (e: React.PointerEvent) => {
    if (p.editing) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    const pt = toDoc(e);
    if (e.button === 1 || space || p.tool === 'hand') {
      drag.current = { kind: 'pan', start: { x: e.clientX, y: e.clientY }, view };
      return;
    }
    if (p.cropping) {
      const l = doc.layers.find((x) => x.id === p.cropping) as ImageLayer | undefined;
      if (l && hit(l, pt)) { p.begin(); drag.current = { kind: 'crop', start: pt, orig: l }; return; }
      p.setCropping(null);
    }
    if (p.tool === 'fill' || p.tool === 'wand') {
      const target = [...doc.layers].reverse().find((l) => l.type === 'image' && l.visible && !l.locked && hit(l, pt)) as ImageLayer | undefined;
      if (target) {
        const b = layerBox(target);
        const q = rotate({ x: pt.x - (b.x + b.w / 2), y: pt.y - (b.y + b.h / 2) }, -target.rot);
        p.setSel([target.id]);
        p.onPixel?.(target, (q.x + b.w / 2) / b.w, (q.y + b.h / 2) / b.h);
      }
      return;
    }
    if (p.tool === 'brush' || p.tool === 'eraser') {
      let target: Layer | undefined = p.sel.length === 1 ? doc.layers.find((l) => l.id === p.sel[0]) : undefined;
      p.begin();
      if (p.tool === 'brush' && target?.type !== 'paint') {
        // Paint goes onto its own layer, right above the current selection.
        const layer = newPaint(doc.W, doc.H);
        const at = target ? doc.layers.indexOf(target) + 1 : doc.layers.length;
        p.update((d) => ({ ...d, layers: [...d.layers.slice(0, at), layer, ...d.layers.slice(at)] }));
        p.setSel([layer.id]);
        target = layer;
      }
      if (p.tool === 'eraser' && !target) {
        target = topAt(pt);
        if (target) p.setSel([target.id]);
      }
      if (!target || target.locked) { p.end(); return; }
      const mode = p.tool === 'brush' ? 'paint' : target.type === 'paint' ? 'erase' : e.altKey ? 'mask-restore' : 'mask-erase';
      const stroke = new Stroke(target, mode, p.brush, doc);
      const live = mode === 'paint' || mode === 'erase';
      drag.current = { kind: 'paint', stroke, live, lastPush: 0 };
      stroke.to(pt);
      if (live) { strokeRef.current = stroke; setPainting({ id: target.id, live }); }
      return;
    }
    if (p.tool === 'text') {
      const t = newText(pt.x, pt.y - 20, '', 40, 'Inter', '#111111');
      t.w = 400;
      p.begin();
      p.update((d) => ({ ...d, layers: [...d.layers, t] }));
      p.setSel([t.id]); p.setEditing(t.id); p.setTool('move');
      return;
    }
    if (p.tool === 'rect' || p.tool === 'ellipse' || p.tool === 'line') {
      const s = newShape(p.tool, pt.x, pt.y, 1, p.tool === 'line' ? 12 : 1);
      p.begin();
      p.update((d) => ({ ...d, layers: [...d.layers, s] }));
      p.setSel([s.id]);
      drag.current = { kind: 'draw', id: s.id, start: pt };
      return;
    }
    const target = topAt(pt);
    if (target) {
      const picked = withGroup([target.id], e.ctrlKey || e.metaKey);
      let ids = p.sel;
      if (e.shiftKey) ids = p.sel.includes(target.id) ? p.sel.filter((i) => !picked.includes(i)) : [...new Set([...p.sel, ...picked])];
      else if (!p.sel.includes(target.id)) ids = picked;
      p.setSel(ids);
      p.begin();
      drag.current = { kind: 'move', start: pt, orig: Object.fromEntries(doc.layers.filter((l) => ids.includes(l.id)).map((l) => [l.id, l])), moved: false };
    } else {
      drag.current = { kind: 'marquee', start: pt, cur: pt, add: e.shiftKey ? p.sel : [] };
      if (!e.shiftKey) p.setSel([]);
    }
  };

  const snap = (box: Box, exclude: string[]) => {
    const thr = 6 / view.zoom;
    const xs = [0, doc.W / 2, doc.W], ys = [0, doc.H / 2, doc.H];
    if (!p.snapOn) return { dx: 0, dy: 0, gx: [] as number[], gy: [] as number[] };
    xs.push(...(doc.guides?.x ?? [])); ys.push(...(doc.guides?.y ?? []));
    if (p.grid) { const gl = gridLines(p.grid, doc.W, doc.H); xs.push(...gl.xs); ys.push(...gl.ys); }
    for (const l of doc.layers) {
      if (exclude.includes(l.id) || !l.visible) continue;
      const b = bounds(l);
      xs.push(b.x, b.x + b.w / 2, b.x + b.w);
      ys.push(b.y, b.y + b.h / 2, b.y + b.h);
    }
    const best = (vals: number[], cands: number[]) => {
      let d = Infinity, at = 0;
      for (const v of vals) for (const c of cands) if (Math.abs(c - v) < Math.abs(d)) { d = c - v; at = c; }
      return Math.abs(d) <= thr ? { d, at } : null;
    };
    const sx = best([box.x, box.x + box.w / 2, box.x + box.w], xs);
    const sy = best([box.y, box.y + box.h / 2, box.y + box.h], ys);
    return { dx: sx?.d ?? 0, dy: sy?.d ?? 0, gx: sx ? [sx.at] : [], gy: sy ? [sy.at] : [] };
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    const pt = toDoc(e);
    if (p.tool === 'brush' || p.tool === 'eraser') {
      const r = ref.current!.getBoundingClientRect();
      setBrushAt({ x: e.clientX - r.left, y: e.clientY - r.top });
    }
    if (d?.kind === 'paint') {
      d.stroke.to(pt);
      // Masks preview through CSS, so push the updated mask a few times per second.
      const now = performance.now();
      if (!d.live && now - d.lastPush > 70) {
        d.lastPush = now;
        const id = d.stroke.layer.id, bmp = d.stroke.snapshot();
        p.update((doc0) => ({ ...doc0, layers: doc0.layers.map((l) => (l.id === id ? { ...l, mask: { ...(l.mask ?? { shape: 'none' }), bitmap: bmp } } : l)) }));
      }
      return;
    }
    if (!d) {
      if (p.tool === 'move' && !p.cropping) {
        const t = topAt(pt);
        if ((t?.id ?? null) !== hover) setHover(t?.id ?? null);
      }
      return;
    }
    if (d.kind === 'pan') {
      p.setView({ ...d.view, x: d.view.x + e.clientX - d.start.x, y: d.view.y + e.clientY - d.start.y });
    } else if (d.kind === 'move') {
      let dx = pt.x - d.start.x, dy = pt.y - d.start.y;
      if (!d.moved && Math.hypot(dx, dy) * view.zoom < 3) return;
      d.moved = true;
      if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
      const ob = union(Object.values(d.orig).map(bounds))!;
      const s = e.altKey ? { dx: 0, dy: 0, gx: [], gy: [] } : snap({ ...ob, x: ob.x + dx, y: ob.y + dy }, Object.keys(d.orig));
      dx += s.dx; dy += s.dy;
      setGuides({ x: s.gx, y: s.gy });
      setLayers(Object.fromEntries(Object.values(d.orig).map((l) => [l.id, { x: l.x + dx, y: l.y + dy }])));
    } else if (d.kind === 'resize') {
      resize(d, pt, e.shiftKey, e.altKey);
    } else if (d.kind === 'rotate') {
      let a = (Math.atan2(pt.y - d.center.y, pt.x - d.center.x) * 180) / Math.PI - d.startAngle + d.orig.rot;
      if (e.shiftKey) a = Math.round(a / 15) * 15;
      else for (const s of [0, 90, 180, -90, -180, 270, 360]) if (Math.abs(a - s) < 2) a = s;
      setLayers({ [d.orig.id]: { rot: ((a % 360) + 360) % 360 > 180 ? (((a % 360) + 360) % 360) - 360 : ((a % 360) + 360) % 360 } });
    } else if (d.kind === 'marquee') {
      d.cur = pt;
      const box = { x: Math.min(d.start.x, pt.x), y: Math.min(d.start.y, pt.y), w: Math.abs(pt.x - d.start.x), h: Math.abs(pt.y - d.start.y) };
      setMarquee(box);
      const ids = withGroup(doc.layers.filter((l) => l.visible && !l.locked && inter(bounds(l), box)).map((l) => l.id), e.ctrlKey || e.metaKey);
      p.setSel([...new Set([...d.add, ...ids])]);
    } else if (d.kind === 'draw') {
      let w = pt.x - d.start.x, h = pt.y - d.start.y;
      if (e.shiftKey && p.tool !== 'line') { const m = Math.max(Math.abs(w), Math.abs(h)); w = Math.sign(w || 1) * m; h = Math.sign(h || 1) * m; }
      if (p.tool === 'line') {
        const len = Math.hypot(w, h), ang = (Math.atan2(h, w) * 180) / Math.PI;
        const cx = d.start.x + w / 2, cy = d.start.y + h / 2;
        setLayers({ [d.id]: { x: cx - len / 2, y: cy - 6, w: Math.max(1, len), h: 12, rot: e.shiftKey ? Math.round(ang / 45) * 45 : ang } });
      } else setLayers({ [d.id]: { x: Math.min(d.start.x, d.start.x + w), y: Math.min(d.start.y, d.start.y + h), w: Math.max(1, Math.abs(w)), h: Math.max(1, Math.abs(h)) } });
    } else if (d.kind === 'crop') {
      const l = d.orig;
      const a = p.assets[l.asset];
      if (!a) return;
      const sc = Math.max(l.w / a.w, l.h / a.h) * l.crop.zoom;
      const exW = Math.max(1, a.w * sc - l.w), exH = Math.max(1, a.h * sc - l.h);
      const q = rotate({ x: pt.x - d.start.x, y: pt.y - d.start.y }, -l.rot);
      const cl = (v: number) => Math.max(-1, Math.min(1, v));
      setLayers({ [l.id]: { crop: { zoom: l.crop.zoom, x: cl(l.crop.x - (2 * q.x * (l.flipX ? -1 : 1)) / exW), y: cl(l.crop.y - (2 * q.y * (l.flipY ? -1 : 1)) / exH) } } });
    }
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    setGuides({ x: [], y: [] });
    setMarquee(null);
    if (!d) return;
    if (d.kind === 'draw') {
      const l = doc.layers.find((x) => x.id === d.id);
      // A click without dragging drops a default-sized shape.
      if (l && l.w < 4 && l.h < 4) setLayers({ [d.id]: { w: 200, h: p.tool === 'line' ? 12 : 200 } });
      p.setTool('move');
    }
    if (d.kind === 'paint') {
      const s = d.stroke;
      s.ready.then(() => {
        const { bitmap: bmp, box } = s.finish();
        const id = s.layer.id;
        p.update((doc0) => ({
          ...doc0,
          layers: doc0.layers.map((l) => {
            if (l.id !== id) return l;
            if (s.mode === 'paint' || s.mode === 'erase') return { ...l, bitmap: bmp, ...(box ?? {}) } as Layer;
            return { ...l, mask: { ...(l.mask ?? { shape: 'none' }), bitmap: bmp } };
          }),
        }));
        // Keep the live preview until React has painted the new bitmap.
        requestAnimationFrame(() => requestAnimationFrame(() => { setPainting(null); liveRef.current?.replaceChildren(); }));
        p.end();
      });
      tick((x) => x + 1);
      return;
    }
    if (d.kind !== 'pan' && d.kind !== 'marquee') p.end();
    tick((x) => x + 1);
  };

  function resize(d: Extract<Drag, { kind: 'resize' }>, pt: { x: number; y: number }, shift: boolean, alt: boolean) {
    const ids = Object.keys(d.orig);
    if (ids.length === 1) {
      const l = d.orig[ids[0]];
      const b = layerBox(l);
      const c0 = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
      const q = rotate({ x: pt.x - c0.x, y: pt.y - c0.y }, -l.rot);
      const { hx, hy } = d;
      const corner = hx !== 0 && hy !== 0;
      const keep = (corner && (l.type === 'image' || l.type === 'text')) !== shift; // images & text keep ratio on corners, shift toggles
      const anchor = { x: alt ? 0 : -hx * b.w / 2, y: alt ? 0 : -hy * b.h / 2 };
      // Alt resizes symmetrically around the centre.
      let w = hx ? Math.max(4, alt ? Math.abs(q.x) * 2 : hx * (q.x - anchor.x)) : b.w;
      let h = hy ? Math.max(4, alt ? Math.abs(q.y) * 2 : hy * (q.y - anchor.y)) : b.h;
      if (keep && corner) { const k = Math.max(w / b.w, h / b.h); w = b.w * k; h = b.h * k; }
      const cl = { x: alt || !hx ? 0 : anchor.x + hx * w / 2, y: alt || !hy ? 0 : anchor.y + hy * h / 2 };
      const cw = rotate(cl, l.rot);
      const cx = c0.x + cw.x, cy = c0.y + cw.y;
      if (l.type === 'text') {
        if (corner) {
          const k = w / b.w;
          const nl = { ...l, w, size: Math.max(4, l.size * k) } as TextLayer;
          const nh = textHeight(nl);
          setLayers({ [l.id]: { w, size: nl.size, x: cx - w / 2, y: cy - nh / 2 } });
        } else {
          const nh = textHeight({ ...l, w } as TextLayer);
          setLayers({ [l.id]: { w, x: cx - w / 2, y: cy - nh / 2 } });
        }
        return;
      }
      setLayers({ [l.id]: { x: cx - w / 2, y: cy - h / 2, w, h } });
      return;
    }
    // Group: uniform scale from the opposite corner.
    const g = d.group;
    const ax = d.hx > 0 ? g.x : d.hx < 0 ? g.x + g.w : g.x + g.w / 2;
    const ay = d.hy > 0 ? g.y : d.hy < 0 ? g.y + g.h : g.y + g.h / 2;
    const kx = d.hx ? Math.abs(pt.x - ax) / (d.hx ? g.w : 1) : 1;
    const ky = d.hy ? Math.abs(pt.y - ay) / (d.hy ? g.h : 1) : 1;
    const k = Math.max(0.02, d.hx && d.hy ? Math.max(kx, ky) : d.hx ? kx : ky);
    const patch: Record<string, Partial<Layer>> = {};
    for (const l of Object.values(d.orig)) {
      const np: any = { x: ax + (l.x - ax) * k, y: ay + (l.y - ay) * k, w: l.w * k, h: l.h * k };
      if (l.type === 'text') np.size = l.size * k;
      if ((l.type === 'rect' || l.type === 'ellipse' || l.type === 'line') && l.strokeW) np.strokeW = l.strokeW * k;
      patch[l.id] = np;
    }
    setLayers(patch);
  }

  const startResize = (e: React.PointerEvent, hx: number, hy: number) => {
    e.stopPropagation();
    ref.current!.setPointerCapture(e.pointerId);
    p.begin();
    drag.current = { kind: 'resize', hx, hy, start: toDoc(e), orig: Object.fromEntries(selLayers.map((l) => [l.id, l])), group: selBox! };
  };
  const startRotate = (e: React.PointerEvent) => {
    e.stopPropagation();
    if (!single) return;
    ref.current!.setPointerCapture(e.pointerId);
    const b = layerBox(single);
    const center = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    const pt = toDoc(e);
    p.begin();
    drag.current = { kind: 'rotate', orig: single, center, startAngle: (Math.atan2(pt.y - center.y, pt.x - center.x) * 180) / Math.PI };
  };

  const onDouble = (e: React.MouseEvent) => {
    const t = topAt(toDoc(e));
    if (!t) return;
    if (t.type === 'text') { p.setSel([t.id]); p.setEditing(t.id); }
    if (t.type === 'image' && t.fit === 'cover') { p.setSel([t.id]); p.setCropping(t.id); }
  };

  /* ---------------- overlay geometry (screen px) ---------------- */
  const S = (v: number) => v * view.zoom;
  const frame = (l: Layer) => {
    const b = layerBox(l);
    return { left: view.x + S(b.x), top: view.y + S(b.y), width: S(b.w), height: S(b.h), transform: l.rot ? `rotate(${l.rot}deg)` : undefined };
  };
  const editingLayer = p.editing ? (doc.layers.find((l) => l.id === p.editing) as TextLayer | undefined) : undefined;
  const brushing = (p.tool === 'brush' || p.tool === 'eraser') && !space;
  const cursor = brushing ? 'none' : space || p.tool === 'hand' ? (drag.current?.kind === 'pan' ? 'grabbing' : 'grab') : p.tool === 'move' ? 'default' : p.tool === 'text' ? 'text' : 'crosshair';
  const showHandles = !p.editing && !p.cropping && selLayers.length > 0 && !selLayers.some((l) => l.locked);
  const handleFrame = single ? frame(single) : selBox ? { left: view.x + S(selBox.x), top: view.y + S(selBox.y), width: S(selBox.w), height: S(selBox.h) } : null;

  return (
    <div ref={ref} className="ed-canvas" style={{ cursor }}
      onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} onDoubleClick={onDouble}
      onPointerLeave={() => { setHover(null); setBrushAt(null); }}
      onContextMenu={(e) => {
        e.preventDefault();
        const t = topAt(toDoc(e));
        if (t && !p.sel.includes(t.id)) p.setSel(withGroup([t.id], e.ctrlKey || e.metaKey));
        if (t || p.sel.length) p.onContext(e.clientX, e.clientY);
      }}>
      <div className="ed-board" style={{ width: doc.W, height: doc.H, background: doc.bg, transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
        <DocLayers layers={doc.layers} assets={p.assets} hide={painting?.live ? painting.id : null} />
        {painting?.live && (() => {
          const l = doc.layers.find((x) => x.id === painting.id);
          if (!l) return null;
          const b = (strokeRef.current?.layer.id === l.id && strokeRef.current.area) || layerBox(l);
          return <div ref={liveRef} className="ed-live" style={{ left: b.x, top: b.y, width: b.w, height: b.h, transform: l.rot ? `rotate(${l.rot}deg)` : undefined, opacity: l.opacity, mixBlendMode: l.blend as any }} />;
        })()}
      </div>

      <div className="ed-overlay">
        {p.grid && (() => {
          const gl = gridLines(p.grid, doc.W, doc.H);
          const cols = [];
          for (let i = 0; i < p.grid.cols; i++) {
            const x = p.grid.margin + i * (gl.cw + p.grid.gutter);
            cols.push(<div key={i} className="ed-col" style={{ left: view.x + S(x), top: view.y + S(p.grid.margin), width: S(gl.cw), height: S(doc.H - 2 * p.grid.margin) }} />);
          }
          return <>{cols}<div className="ed-margin" style={{ left: view.x + S(p.grid.margin), top: view.y + S(p.grid.margin), width: S(doc.W - 2 * p.grid.margin), height: S(doc.H - 2 * p.grid.margin) }} />
            {p.grid.rows > 1 && gl.ys.slice(2).map((y, i) => <div key={`r${i}`} className="ed-rowline" style={{ left: view.x, top: view.y + S(y), width: S(doc.W) }} />)}</>;
        })()}
        {(['x', 'y'] as const).map((axis) => (doc.guides?.[axis] ?? []).map((g, i) => {
          if (guideDrag && guideDrag.axis === axis && guideDrag.index === i) return null;
          const pos = axis === 'x' ? { left: view.x + S(g) } : { top: view.y + S(g) };
          return <div key={`${axis}${i}`} className={`ed-userguide ${axis === 'x' ? 'v' : 'h'}`} style={pos} onPointerDown={dragGuide(axis, i)} />;
        }))}
        {guideDrag && !isNaN(guideDrag.value) && (
          <div className={`ed-userguide live ${guideDrag.axis === 'x' ? 'v' : 'h'}`} style={guideDrag.axis === 'x' ? { left: view.x + S(guideDrag.value) } : { top: view.y + S(guideDrag.value) }}>
            <span>{Math.round(guideDrag.value * p.mm * 10) / 10} mm</span>
          </div>
        )}
        {hover && !p.sel.includes(hover) && !drag.current && (() => { const l = doc.layers.find((x) => x.id === hover); return l ? <div className="ed-hover" style={frame(l)} /> : null; })()}
        {selLayers.length > 1 && selLayers.map((l) => <div key={l.id} className="ed-hover sel" style={frame(l)} />)}
        {showHandles && handleFrame && (
          <div className="ed-sel" style={handleFrame}>
            {HANDLES.filter(([hx, hy]) => !(single?.type === 'text' && hy !== 0 && hx === 0) && !(single?.type === 'line' && hy !== 0))
              .filter(([hx, hy]) => single || (hx !== 0 && hy !== 0))
              .map(([hx, hy]) => (
                <i key={`${hx}${hy}`} className={`ed-h ${hx && hy ? 'c' : hx ? 'v' : 'hz'}`}
                  style={{ left: `${(hx + 1) * 50}%`, top: `${(hy + 1) * 50}%`, cursor: hx && hy ? (hx === hy ? 'nwse-resize' : 'nesw-resize') : hx ? 'ew-resize' : 'ns-resize' }}
                  onPointerDown={(e) => startResize(e, hx, hy)} />
              ))}
            {single && <i className="ed-rot" onPointerDown={startRotate} title="Rotate (Shift = 15°)" />}
            {single && drag.current?.kind === 'rotate' && <span className="ed-badge">{Math.round(single.rot)}°</span>}
            {single && drag.current?.kind === 'resize' && <span className="ed-badge">{Math.round(layerBox(single).w)} × {Math.round(layerBox(single).h)}</span>}
          </div>
        )}
        {hover && !drag.current && (() => {
          const l = doc.layers.find((x) => x.id === hover);
          if (!l || l.type !== 'image' || !l.slot) return null;
          const b = layerBox(l);
          return <div className="ed-slot-hint" style={{ left: view.x + S(b.x + b.w / 2), top: view.y + S(b.y + b.h / 2) }}>⤓ Drop image</div>;
        })()}
        {p.shapeEdit && (() => {
          const l = doc.layers.find((x) => x.id === p.shapeEdit);
          const pts = l?.mask?.shape === 'custom' ? l.mask.points : undefined;
          if (!l || !pts) return null;
          const scr = pts.map((q) => ptScreen(l, q.x, q.y));
          const outline = scr.map((q, i) => `${i ? 'L' : 'M'}${q.x} ${q.y}`).join(' ') + ' Z';
          return (
            <>
              <svg className="ed-mesh"><path d={outline} /></svg>
              {pts.map((_, i) => {
                const a = scr[i], b = scr[(i + 1) % scr.length];
                return (
                  <i key={`m${i}`} className="ed-pt-add" style={{ left: (a.x + b.x) / 2, top: (a.y + b.y) / 2 }} data-tip="Add point|إضافة نقطة"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      p.begin();
                      setPoints(l.id, (ps) => { const q = { x: (ps[i].x + ps[(i + 1) % ps.length].x) / 2, y: (ps[i].y + ps[(i + 1) % ps.length].y) / 2 }; return [...ps.slice(0, i + 1), q, ...ps.slice(i + 1)]; });
                      p.end();
                    }}>+</i>
                );
              })}
              {scr.map((q, i) => (
                <i key={`p${i}`} className="ed-pt" style={{ left: q.x, top: q.y }} onPointerDown={dragPoint(l.id, i)}
                  onDoubleClick={(e) => { e.stopPropagation(); if (pts.length > 3) { p.begin(); setPoints(l.id, (ps) => ps.filter((_, k) => k !== i)); p.end(); } }} />
              ))}
            </>
          );
        })()}
        {p.meshEdit && (() => {
          const l = doc.layers.find((x) => x.id === p.meshEdit) as SvgLayer | undefined;
          if (!l || l.type !== 'svg' || l.warp?.kind !== 'free') return null;
          const src = svgSource(l), vb = warpSvg(src, l.warp).vb, b = layerBox(l);
          const pts: JSX.Element[] = [];
          const lines: string[] = [];
          const scr = (i: number, j: number) => {
            const [sx, sy] = meshPoint(src, l.warp!, i, j);
            const local = { x: ((sx - vb.x) / vb.w) * b.w - b.w / 2, y: ((sy - vb.y) / vb.h) * b.h - b.h / 2 };
            const r0 = rotate(local, l.rot);
            return { x: view.x + S(b.x + b.w / 2 + r0.x), y: view.y + S(b.y + b.h / 2 + r0.y) };
          };
          for (let j = 0; j < MESH_N; j++) lines.push(Array.from({ length: MESH_N }, (_, i) => { const q = scr(i, j); return `${i ? 'L' : 'M'}${q.x} ${q.y}`; }).join(' '));
          for (let i = 0; i < MESH_N; i++) lines.push(Array.from({ length: MESH_N }, (_, j) => { const q = scr(i, j); return `${j ? 'L' : 'M'}${q.x} ${q.y}`; }).join(' '));
          for (let j = 0; j < MESH_N; j++) for (let i = 0; i < MESH_N; i++) {
            const q = scr(i, j);
            pts.push(<i key={`${i}-${j}`} className="ed-mesh-pt" style={{ left: q.x, top: q.y }} onPointerDown={dragMesh(l.id, i, j)} />);
          }
          return <><svg className="ed-mesh"><path d={lines.join(' ')} /></svg>{pts}</>;
        })()}
        {p.cropping && (() => { const l = doc.layers.find((x) => x.id === p.cropping); return l ? <div className="ed-crop" style={frame(l)} /> : null; })()}
        {guides.x.map((g) => <div key={`gx${g}`} className="ed-guide v" style={{ left: view.x + S(g) }} />)}
        {guides.y.map((g) => <div key={`gy${g}`} className="ed-guide h" style={{ top: view.y + S(g) }} />)}
        {p.rulers && <>
          <Ruler axis="x" view={view} size={size.w} mm={p.mm} onStart={dragGuide('y', -1)} />
          <Ruler axis="y" view={view} size={size.h} mm={p.mm} onStart={dragGuide('x', -1)} />
          <div className="ed-ruler-corner" />
        </>}
        {brushing && brushAt && (
          <div className="ed-brush" style={{ left: brushAt.x, top: brushAt.y, width: Math.max(4, p.brush.size * view.zoom), height: Math.max(4, p.brush.size * view.zoom) }} />
        )}
        {marquee && <div className="ed-marquee" style={{ left: view.x + S(marquee.x), top: view.y + S(marquee.y), width: S(marquee.w), height: S(marquee.h) }} />}
        {editingLayer && <TextEditor l={editingLayer} frame={frame(editingLayer)} zoom={view.zoom}
          onChange={(text) => setLayers({ [editingLayer.id]: { text } })}
          onDone={() => {
            if (!editingLayer.text.trim()) p.update((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== editingLayer.id) }));
            p.setEditing(null); p.end();
          }} begin={p.begin} />}
      </div>
    </div>
  );
}

function TextEditor({ l, frame, zoom, onChange, onDone, begin }: { l: TextLayer; frame: React.CSSProperties; zoom: number; onChange: (t: string) => void; onDone: () => void; begin: () => void }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    begin();
    const el = ref.current!;
    el.focus();
    el.select();
  }, [l.id]);
  const rtl = isRTL(l.text);
  return (
    <textarea ref={ref} className="ed-textedit" value={l.text} spellCheck={false} dir="auto"
      onPointerDown={(e) => e.stopPropagation()}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onDone}
      onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Escape') (e.target as HTMLTextAreaElement).blur(); }}
      style={{
        ...frame, height: Math.max(Number(frame.height), l.size * l.lh * zoom),
        font: `${l.italic ? 'italic ' : ''}${l.weight} ${l.size * zoom}px ${stack(l.family)}`,
        lineHeight: `${l.size * l.lh * zoom}px`, letterSpacing: rtl ? 0 : `${l.tracking}em`,
        textTransform: l.upper ? 'uppercase' : undefined, textAlign: l.align, color: l.color,
        transformOrigin: 'center',
      }} />
  );
}
