import { useEffect, useMemo, useRef, useState } from 'react';
import type { UILang } from '../lib/i18n';
import { detect, lumOf, magicFrame, magicPoly, type Lum, type Region, type RegionType } from './detect';
import { DEFAULT_SMOOTH, inPoly, polyArea, polyBounds, simplify, smoothOutline, type P } from './poly';
import { DEFAULT_RANGE, guessRange, previewImage, rangeRegions, rasterOf, sampleColor, type Raster, type RangeParams } from './colorrange';
import { Sam, type SamShape, type SamStatus } from './sam';
import { ocrText } from './ocr';
import { analysePoster } from './pipeline';
import { findBoard, rectify } from './rectify';
import { detectLayout, type LayoutBox } from './layoutModel';
import './wizard.css';
import { isTiff, tiffToPng } from '../lib/tiff';

interface Props {
  lang: UILang;
  file: Blob;
  hasProject: boolean;
  /** Areas already in the template (shown locked, not rebuilt). */
  existing?: Region[];
  onCancel: () => void;
  onCreate: (poster: ImageBitmap, regions: Region[], fillWithProject: boolean) => void;
}

type Mode = 'select' | 'image' | 'text' | 'logo' | 'magic' | 'lasso' | 'pick';
const rid = () => Math.random().toString(36).slice(2, 9);
const withPoly = (r: Region, poly: P[]): Region => ({ ...r, poly, ...polyBounds(poly) });
/** Rect or circle → editable points. */
const toPoly = (r: Region): P[] => r.shape === 'ellipse'
  ? Array.from({ length: 16 }, (_, i) => { const a = (i / 16) * Math.PI * 2; return { x: r.x + r.w / 2 + Math.cos(a) * r.w / 2, y: r.y + r.h / 2 + Math.sin(a) * r.h / 2 }; })
  : [{ x: r.x, y: r.y }, { x: r.x + r.w, y: r.y }, { x: r.x + r.w, y: r.y + r.h }, { x: r.x, y: r.y + r.h }];
/** Outline path inside the region's own box (0–1). */
const polyD = (r: Region) => 'M' + r.poly!.map((q) => `${(q.x - r.x) / (r.w || 1)} ${(q.y - r.y) / (r.h || 1)}`).join(' L') + ' Z';

export function TemplateWizard({ lang, file, hasProject, existing, onCancel, onCreate }: Props) {
  const adding = !!existing;
  const ar = lang === 'ar';
  const L = (en: string, a: string) => (ar ? a : en);
  const [poster, setPoster] = useState<ImageBitmap | null>(null);
  const [regions, setRegions] = useState<Region[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>('select');
  const [sens, setSens] = useState(1);
  // Default: keep the poster's own pictures; students drag theirs onto the slots.
  const [fill, setFill] = useState(false);
  const [busy, setBusy] = useState(true);
  /** The upload was a photo of a printed board: it was found on the wall and straightened. */
  const [straightened, setStraightened] = useState(false);
  const [ocrOn, setOcrOn] = useState(() => { try { return localStorage.getItem('atelier-ocr') !== '0'; } catch { return true; } });
  const [ocrState, setOcrState] = useState<{ p: number; label: string } | null>(null);
  const ocrCache = useRef<Region[] | null>(null);
  // Learned layout model (pictures vs text). null = not available (offline, old browser): the pixel method runs alone.
  const layoutCache = useRef<Promise<LayoutBox[] | null> | null>(null);
  const [aiState, setAiState] = useState<number | null>(null);
  const layoutOf = (b: ImageBitmap) => (layoutCache.current ??= detectLayout(b, { progress: (p) => setAiState(p) })
    .catch((e) => { console.warn('Layout model unavailable, using pixel detection only', e); return null; })
    .finally(() => setAiState(null)));

  /** Shape detection first (instant), then precise OCR refines the text areas. */
  /** Full layout copy: shapes → precise text → close-up reading → pictures rebuilt around the text. */
  const analyse = async (b: ImageBitmap, s: number, withOcr: boolean) => {
    if (!withOcr) return analysePoster(b, null, { sensitivity: s });
    try {
      const layout = layoutOf(b); // runs alongside OCR
      if (!ocrCache.current) {
        setOcrState({ p: 0, label: '' });
        ocrCache.current = await ocrText(b, (p, label) => setOcrState({ p, label }));
      }
      setOcrState({ p: 1, label: 'layout' });
      const boxes = await layout;
      setOcrState({ p: 1, label: 'closeup' });
      return await analysePoster(b, ocrCache.current, { sensitivity: s, layout: boxes });
    } catch (e) {
      console.warn('OCR failed, using shape detection', e);
      return analysePoster(b, null, { sensitivity: s });
    } finally { setOcrState(null); }
  };
  const [drag, setDrag] = useState<{ kind: 'draw' | 'move' | 'resize' | 'vertex' | 'lasso'; id: string; sx: number; sy: number; orig: Region; corner?: [number, number]; idx?: number; pts?: P[] } | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const lum = useRef<Lum | null>(null);
  // Colour range (Photoshop-style): background colours → everything else is selected.
  const raster = useRef<Raster | null>(null);
  const [rangeOpen, setRangeOpen] = useState(false);
  const [range, setRange] = useState<RangeParams>({ ...DEFAULT_RANGE, colors: [] });
  const previewRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = previewRef.current, r = raster.current;
    if (!c || !r || !rangeOpen || !range.colors.length) return;
    const id = requestAnimationFrame(() => {
      c.width = r.W; c.height = r.H;
      c.getContext('2d')!.putImageData(previewImage(r, range, regions.filter((x) => x.type === 'text')), 0, 0);
    });
    return () => cancelAnimationFrame(id);
  }, [rangeOpen, range.colors, range.fuzz, poster, regions.filter((x) => x.type === 'text').length]);
  const buildFromRange = () => {
    const r = raster.current;
    if (!r || !range.colors.length) return;
    const texts = regions.filter((x) => x.type === 'text');
    const keep = regions.filter((x) => x.type === 'text' || (x as any).locked);
    commit([...keep, ...rangeRegions(r, range, texts)]);
    setSel(null);
  };
  /** Live edge smoothness for every free area (from its traced outline). */
  const smoothAll = (s: number) => {
    setRange((p) => ({ ...p, smooth: s }));
    if (!poster) return;
    setRegions((rs) => rs.map((x) => (x.poly && !(x as any).locked ? reSmooth(x, s) : x)));
  };
  const reSmooth = (x: Region, s: number): Region => {
    const raw = x.raw ?? x.poly!;
    const poly = smoothOutline(raw, s, poster!.width, poster!.height);
    return poly.length >= 3 ? { ...x, raw, smooth: s, poly, ...polyBounds(poly) } : x;
  };
  // Smart selection: auto-found panels + Segment Anything (loads in the background).
  const autoPics = useRef<Region[]>([]);
  const sam = useRef<Sam | null>(null);
  const [samStatus, setSamStatus] = useState<SamStatus>({ state: 'idle' });
  const magicLast = useRef<{ id: string; p: P; cands: SamShape[]; i: number; pts: (P & { neg?: boolean })[] } | null>(null);
  const [magicHint, setMagicHint] = useState<string | null>(null);
  const [magicBusy, setMagicBusy] = useState(false);
  useEffect(() => () => sam.current?.dispose(), []);
  const startSam = (b: ImageBitmap) => {
    if (sam.current) return;
    const m = new Sam();
    m.onStatus = setSamStatus;
    sam.current = m;
    m.load(b).catch((e) => console.warn('Smart selection unavailable', e));
  };
  const undo = useRef<Region[][]>([]);

  useEffect(() => {
    (isTiff(file, (file as File).name) ? tiffToPng(file) : Promise.resolve(file)).then((f) => createImageBitmap(f)).then(async (b0) => {
      const q = existing ? null : findBoard(b0);
      const b = q ? await rectify(b0, q) : b0;
      setStraightened(!!q);
      setPoster(b);
      lum.current = lumOf(b);
      raster.current = rasterOf(b);
      setRange((p) => ({ ...p, ...guessRange(raster.current!) }));
      // Let the "analysing" animation show before the (synchronous) detection.
      // Adding to an existing template: start from its areas and let the student draw more.
      setTimeout(async () => {
        const auto = detect(b, { sensitivity: sens });
        autoPics.current = auto.filter((r) => r.type !== 'text');
        setRegions(existing ? existing.map((r) => ({ ...r, locked: true }) as Region) : await analyse(b, sens, ocrOn));
        setBusy(false);
        startSam(b);
      }, 60);
    });
  }, [file]);

  const rerun = (s: number) => {
    if (!poster) return;
    setSens(s); setBusy(true);
    setTimeout(async () => { undo.current.push(regions); setRegions(await analyse(poster, s, ocrOn)); setBusy(false); setSel(null); }, 30);
  };
  const commit = (next: Region[]) => { undo.current.push(regions); setRegions(next); };

  // Fit the poster in the stage.
  const [box, setBox] = useState({ w: 800, h: 600 });
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fit = useMemo(() => {
    if (!poster) return { w: 0, h: 0 };
    const s = Math.min((box.w - 40) / poster.width, (box.h - 40) / poster.height);
    return { w: poster.width * s, h: poster.height * s };
  }, [poster, box]);

  /* ---------- zoom & pan (Ctrl+wheel / pinch, wheel pans, Space+drag, middle mouse) ---------- */
  // The poster floats inside the stage at (x, y), scaled by z (1 = whole poster fits).
  // Zooming keeps the poster point under the mouse fixed — pure math, no scrollbars.
  const [cam, setCam] = useState({ z: 1, x: 20, y: 20 });
  const zoom = cam.z;
  const view = { w: fit.w * zoom, h: fit.h * zoom };
  const maxZoom = poster ? Math.max(4, (poster.width / (fit.w || 1)) * 4) : 8;
  const centred = (z: number) => ({ z, x: (box.w - fit.w * z) / 2, y: (box.h - fit.h * z) / 2 });
  // Keep at least a strip of the poster on screen.
  const clampCam = (c: { z: number; x: number; y: number }) => {
    const w = fit.w * c.z, h = fit.h * c.z, m = 80;
    return { z: c.z, x: Math.min(box.w - m, Math.max(m - w, c.x)), y: Math.min(box.h - m, Math.max(m - h, c.y)) };
  };
  useEffect(() => { setCam((c) => (c.z === 1 ? centred(1) : clampCam(c))); }, [box.w, box.h, fit.w, fit.h]);
  const zoomAt = (next: number, cx?: number, cy?: number) => {
    const sr = stage.current?.getBoundingClientRect();
    if (!sr) return;
    const z = Math.max(0.5, Math.min(maxZoom, next));
    if (Math.abs(z - 1) < 1e-3 && cx === undefined) { setCam(centred(1)); return; }
    const px = (cx ?? sr.left + sr.width / 2) - sr.left, py = (cy ?? sr.top + sr.height / 2) - sr.top;
    setCam((c) => clampCam({ z, x: px - (px - c.x) * (z / c.z), y: py - (py - c.y) * (z / c.z) }));
  };
  const camRef = useRef(cam);
  camRef.current = cam;
  const zoomAtRef = useRef(zoomAt);
  zoomAtRef.current = zoomAt;
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey || e.altKey) {
        // Trackpad pinch sends small ctrl+wheel deltas; mouse wheels send big ones.
        const k = Math.exp(-e.deltaY * (Math.abs(e.deltaY) < 20 ? 0.02 : 0.0022));
        zoomAtRef.current(camRef.current.z * k, e.clientX, e.clientY);
      } else {
        const dx = e.shiftKey ? e.deltaY : e.deltaX, dy = e.shiftKey ? 0 : e.deltaY;
        setCam((c) => clampCam({ ...c, x: c.x - dx, y: c.y - dy }));
      }
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [box.w, box.h, fit.w, fit.h]);
  const [space, setSpace] = useState(false);
  const pan = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const [panning, setPanning] = useState(false);
  const onPanStart = (e: React.PointerEvent) => {
    if (!(space || e.button === 1)) return;
    e.preventDefault(); e.stopPropagation();
    stage.current!.setPointerCapture(e.pointerId);
    pan.current = { x: e.clientX, y: e.clientY, cx: cam.x, cy: cam.y };
    setPanning(true);
  };
  const onPanMove = (e: React.PointerEvent) => {
    const p = pan.current;
    if (!p) return false;
    setCam((c) => clampCam({ ...c, x: p.cx + e.clientX - p.x, y: p.cy + e.clientY - p.y }));
    return true;
  };
  const onPanEnd = () => { if (!pan.current) return false; pan.current = null; setPanning(false); return true; };

  const norm = (e: React.PointerEvent | PointerEvent) => {
    const r = (stage.current!.querySelector('.wz-poster') as HTMLElement).getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), y: Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)) };
  };

  const onDown = (e: React.PointerEvent) => {
    if (busy) return;
    const p = norm(e);
    if (mode === 'pick' && raster.current) {
      const c = sampleColor(raster.current, p.x, p.y);
      // Shift adds another background colour; a plain click replaces it.
      setRange((r) => ({ ...r, colors: e.shiftKey || e.altKey ? [...r.colors, c] : [c] }));
      setMode('select');
      return;
    }
    if (mode === 'magic' && lum.current) {
      void magicClick(p, { add: e.shiftKey, cut: e.altKey });
      return;
    }
    if (mode === 'lasso') {
      const r: Region = { id: rid(), type: 'image', shape: 'rect', x: p.x, y: p.y, w: 0.001, h: 0.001, poly: [p] };
      undo.current.push(regions);
      setRegions([...regions, r]); setSel(r.id);
      setDrag({ kind: 'lasso', id: r.id, sx: p.x, sy: p.y, orig: r, pts: [p] });
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    if (mode === 'image' || mode === 'text' || mode === 'logo') {
      const r: Region = { id: rid(), type: mode as RegionType, shape: 'rect', x: p.x, y: p.y, w: 0.001, h: 0.001, ...(mode === 'text' ? { lines: 1, size: 0.015, color: '#111111', role: 'body' as const } : {}) };
      undo.current.push(regions);
      setRegions([...regions, r]); setSel(r.id);
      setDrag({ kind: 'draw', id: r.id, sx: p.x, sy: p.y, orig: r });
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }
    setSel(null);
  };
  /** Smart click: first the whole panel, then each click on the same spot steps to SAM's finer shapes. */
  const magicClick = async (p: P, mod?: { add?: boolean; cut?: boolean }, target?: Region) => {
    const last = magicLast.current;
    // Shift-click adds to the shape, Alt-click takes away from it (Segment Anything refinement).
    if ((mod?.add || mod?.cut) && last && sam.current?.status.state === 'ready' && regions.some((r) => r.id === last.id)) {
      setMagicBusy(true);
      try {
        const pts = [...last.pts, { ...p, neg: !!mod.cut }];
        const fits = (c: SamShape) => pts.every((q) => {
          const inside = q.x >= c.x && q.x <= c.x + c.w && q.y >= c.y && q.y <= c.y + c.h && (!c.poly || inPoly(q, c.poly));
          return q.neg ? !inside : inside;
        });
        const shapes = await sam.current.segment({ points: pts });
        const c = shapes.find(fits) ?? shapes[0];
        if (!c) return;
        last.pts = pts; last.cands = [c, ...shapes.filter((x) => x !== c)]; last.i = 0;
        commit(regions.map((r) => (r.id === last.id ? { ...r, shape: 'rect', x: c.x, y: c.y, w: c.w, h: c.h, poly: c.poly, raw: c.raw } : r)));
        setMagicHint(null);
      } finally { setMagicBusy(false); }
      return;
    }
    if (last && regions.some((r) => r.id === last.id) && Math.hypot(p.x - last.p.x, p.y - last.p.y) < 0.025 / zoom && last.cands.length > 1) {
      last.i = (last.i + 1) % last.cands.length;
      const c = last.cands[last.i];
      commit(regions.map((r) => (r.id === last.id ? { ...r, shape: 'rect', x: c.x, y: c.y, w: c.w, h: c.h, poly: c.poly, raw: c.raw } : r)));
      setMagicHint(`${last.i + 1} / ${last.cands.length}`);
      return;
    }
    setMagicBusy(true);
    try {
      const cands: SamShape[] = [];
      const inside = (r: Region) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h && (!r.poly || inPoly(p, r.poly));
      const panel = autoPics.current.filter(inside).sort((a, b) => a.w * a.h - b.w * b.h)[0];
      if (panel) cands.push({ x: panel.x, y: panel.y, w: panel.w, h: panel.h, poly: panel.poly });
      const m = sam.current;
      if (m && m.status.state !== 'error') {
        if (panel) cands.push(...(await m.segment({ box: { x0: panel.x, y0: panel.y, x1: panel.x + panel.w, y1: panel.y + panel.h } })).slice(0, 1));
        cands.push(...(await m.segment({ points: [p] })));
      }
      if (!cands.length && lum.current) {
        const l = lum.current, px = Math.round(p.x * l.W), py = Math.round(p.y * l.H);
        const poly = magicPoly(l, px, py);
        const b = poly && polyBounds(poly);
        if (poly && b && polyArea(poly) < b.w * b.h * 0.85 && polyArea(poly) < 0.45) cands.push({ ...b, poly });
        const fr = magicFrame(l, px, py);
        cands.push({ x: fr.x, y: fr.y, w: fr.w, h: fr.h });
      }
      // Remove near-identical shapes so every click shows something new.
      const area = (c: SamShape) => (c.poly ? polyArea(c.poly) : c.w * c.h);
      const uniq = cands.filter((c, i) => !cands.slice(0, i).some((d) => Math.abs(d.x - c.x) < 0.01 && Math.abs(d.y - c.y) < 0.01 && Math.abs(d.w - c.w) < 0.015 && Math.abs(d.h - c.h) < 0.015 && Math.abs(area(d) - area(c)) < area(c) * 0.1));
      if (!uniq.length) return;
      const c = uniq[0];
      // Clicking an existing area reshapes it instead of stacking a copy on top.
      const r: Region = { ...(target ?? { id: rid(), type: 'image' as const }), shape: 'rect', x: c.x, y: c.y, w: c.w, h: c.h, poly: c.poly, raw: c.raw };
      commit(target ? regions.map((x) => (x.id === target.id ? r : x)) : [...regions, r]); setSel(r.id);
      magicLast.current = { id: r.id, p, cands: uniq, i: 0, pts: [p] };
      setMagicHint(uniq.length > 1 ? `1 / ${uniq.length}` : null);
    } finally { setMagicBusy(false); }
  };

  const onRegionDown = (e: React.PointerEvent, r: Region, corner?: [number, number]) => {
    // In smart mode a click on an area steps through its alternative shapes.
    if (mode === 'magic' && !(r as any).locked) { e.stopPropagation(); void magicClick(norm(e), { add: e.shiftKey, cut: e.altKey }, r); return; }
    if (mode !== 'select' || (r as any).locked) return;
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    const p = norm(e);
    setSel(r.id);
    undo.current.push(regions);
    setDrag({ kind: corner ? 'resize' : 'move', id: r.id, sx: p.x, sy: p.y, orig: r, corner });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!drag) return;
    const p = norm(e);
    const o = drag.orig;
    let next: Partial<Region>;
    if (drag.kind === 'draw') next = { x: Math.min(drag.sx, p.x), y: Math.min(drag.sy, p.y), w: Math.abs(p.x - drag.sx), h: Math.abs(p.y - drag.sy) };
    else if (drag.kind === 'lasso') {
      const pts = drag.pts!, last = pts[pts.length - 1];
      if (Math.hypot(p.x - last.x, p.y - last.y) > 0.002 / zoom) pts.push(p);
      next = { poly: [...pts], ...polyBounds(pts) };
    } else if (drag.kind === 'vertex') {
      const poly = o.poly!.map((q, i) => (i === drag.idx ? p : q));
      next = { poly, raw: undefined, ...polyBounds(poly) };
    } else if (drag.kind === 'move') {
      const x = Math.max(0, Math.min(1 - o.w, o.x + p.x - drag.sx)), y = Math.max(0, Math.min(1 - o.h, o.y + p.y - drag.sy));
      const mv = (pts?: P[]) => pts?.map((q) => ({ x: q.x + x - o.x, y: q.y + y - o.y }));
      next = { x, y, ...(o.poly ? { poly: mv(o.poly), raw: mv(o.raw) } : {}) };
    } else {
      const [cx, cy] = drag.corner!;
      const x0 = cx < 0 ? Math.min(p.x, o.x + o.w - 0.01) : o.x, x1 = cx > 0 ? Math.max(p.x, o.x + 0.01) : o.x + o.w;
      const y0 = cy < 0 ? Math.min(p.y, o.y + o.h - 0.01) : o.y, y1 = cy > 0 ? Math.max(p.y, o.y + 0.01) : o.y + o.h;
      next = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      // Free outlines scale with their box.
      const sc = (pts?: P[]) => pts?.map((q) => ({ x: x0 + ((q.x - o.x) / o.w) * (x1 - x0), y: y0 + ((q.y - o.y) / o.h) * (y1 - y0) }));
      if (o.poly) { next.poly = sc(o.poly); next.raw = sc(o.raw); }
    }
    setRegions((rs) => rs.map((r) => (r.id === drag.id ? { ...r, ...next } : r)));
  };
  const onUp = () => {
    if (drag?.kind === 'lasso' && poster) {
      // Thin the hand-drawn line into a few editable points (in pixels, so the poster's aspect doesn't skew it).
      const px = drag.pts!.map((q) => ({ x: q.x * poster.width, y: q.y * poster.height }));
      const pts = simplify(px, Math.max(0.6, (Math.max(poster.width, poster.height) * 0.0025) / zoom)).map((q) => ({ x: q.x / poster.width, y: q.y / poster.height }));
      const b = pts.length >= 3 ? polyBounds(pts) : null;
      setRegions((rs) => (b && b.w > 0.01 && b.h > 0.01 && polyArea(pts) > b.w * b.h * 0.15 ? rs.map((x) => (x.id === drag.id ? { ...withPoly(x, pts), raw: drag.pts } : x)) : rs.filter((x) => x.id !== drag.id)));
      setMode('select');
    }
    if (drag?.kind === 'draw') {
      const r = regions.find((x) => x.id === drag.id);
      if (r && (r.w < 0.01 || r.h < 0.006)) setRegions((rs) => rs.filter((x) => x.id !== drag.id));
      setMode('select');
    }
    setDrag(null);
  };

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel && !(regions.find((r) => r.id === sel) as any)?.locked) { commit(regions.filter((r) => r.id !== sel)); setSel(null); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { const prev = undo.current.pop(); if (prev) setRegions(prev); }
      if (e.key === 'Escape') { setSel(null); setMode('select'); }
      const typing = e.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName);
      if (!typing && !e.ctrlKey && !e.metaKey) {
        if (e.key === '+' || e.key === '=') zoomAt(zoom * 1.25);
        if (e.key === '-' || e.key === '_') zoomAt(zoom / 1.25);
        if (e.key === '0') zoomAt(1);
        if (e.key === ' ' && !space) { e.preventDefault(); setSpace(true); }
      }
    };
    const up = (e: KeyboardEvent) => { if (e.key === ' ') setSpace(false); };
    window.addEventListener('keydown', k);
    window.addEventListener('keyup', up);
    return () => { window.removeEventListener('keydown', k); window.removeEventListener('keyup', up); };
  });

  const onVertexDown = (e: React.PointerEvent, r: Region, idx: number, insert = false) => {
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    undo.current.push(regions);
    let o = r;
    if (insert) {
      // "+" between two points adds a new point there and starts dragging it.
      const a = r.poly![idx], b = r.poly![(idx + 1) % r.poly!.length];
      const poly = [...r.poly!];
      poly.splice(idx + 1, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
      o = withPoly(r, poly);
      idx++;
      setRegions((rs) => rs.map((x) => (x.id === r.id ? o : x)));
    }
    const p = norm(e);
    setDrag({ kind: 'vertex', id: r.id, sx: p.x, sy: p.y, orig: o, idx });
  };
  const removeVertex = (r: Region, idx: number) => {
    if (r.poly!.length <= 3) return;
    commit(regions.map((x) => (x.id === r.id ? withPoly(x, r.poly!.filter((_, i) => i !== idx)) : x)));
  };

  const selected = regions.find((r) => r.id === sel);
  const setSelected = (p: Partial<Region>) => commit(regions.map((r) => (r.id === sel ? { ...r, ...p } : r)));
  const counts = { image: regions.filter((r) => r.type === 'image').length, text: regions.filter((r) => r.type === 'text').length, logo: regions.filter((r) => r.type === 'logo').length };

  const tools: [Mode, string, string][] = [
    ['select', L('Select', 'تحديد'), 'V'],
    ['magic', L('Magic frame', 'إطار ذكي'), 'M'],
    ['lasso', L('Lasso — draw any shape', 'لاسو — ارسم أي شكل بإيدك'), 'F'],
    ['image', L('Draw image area', 'ارسم مكان صورة'), 'I'],
    ['text', L('Draw text area', 'ارسم مكان نص'), 'T'],
    ['logo', L('Draw logo area', 'ارسم مكان لوقو'), 'L'],
  ];

  return (
    <div className="wz">
      <header className="wz-top">
        <div>
          <h2>{adding ? L('Add more areas to your template', 'أضف مناطق جديدة لقالبك') : L('Turn a poster into your template', 'حوّل بوستر لقالب إلك')}</h2>
          <p>{adding
            ? L('Your current areas are locked (grey). Draw or magic-click new ones — your work so far is kept.', 'المناطق الحالية مقفولة (رمادي). ارسم أو استخدم الإطار الذكي لمناطق جديدة — شغلك الحالي بضل زي ما هو.')
            : L('We found the picture, text and logo areas. Fix anything that looks wrong, then create your template.', 'لقينا أماكن الصور والنصوص واللوقو. صلّح أي إشي مش مزبوط، وبعدين اعمل القالب.')}</p>
        </div>
        <div className="wz-actions">
          <button className="chip" onClick={onCancel}>{L('Cancel', 'إلغاء')}</button>
          <button className="btn primary" disabled={busy || !poster} onClick={() => poster && onCreate(poster, regions, fill)}>
            {adding ? L('Add to my template', 'أضف لقالبي') : L('Create template', 'اعمل القالب')} →
          </button>
        </div>
      </header>
      <div className="wz-body">
        <aside className="wz-side">
          <div className="wz-tools">
            {tools.map(([m, label, key]) => (
              <button key={m} className={`wz-tool ${m}${mode === m ? ' on' : ''}`} onClick={() => setMode(m)} title={key}>
                <i />{label}
              </button>
            ))}
          </div>
          <SamBadge status={samStatus} ar={ar} />
          {mode === 'magic' && <p className="hint small wz-magic-hint">{magicBusy ? L('Finding the shape…', 'عم نلاقي الشكل…') : magicHint ? L(`Shape ${magicHint} — click the same spot again for another shape`, `الشكل ${magicHint} — اضغط على نفس المكان مرة ثانية لشكل ثاني`) : L('Click any picture or drawing. Click again on the same spot to switch between the whole panel and finer outlines. Shift+click adds a part, Alt+click removes one.', 'اضغط على أي صورة أو رسمة. اضغط مرة ثانية على نفس المكان لتبدّل بين اللوحة كاملة وحدود أدق. Shift+كليك بيضيف جزء، Alt+كليك بيشيل جزء.')}</p>}
          <div className={`wz-cr${rangeOpen ? ' open' : ''}`}>
            <button className="wz-cr-head" onClick={() => setRangeOpen((o) => !o)} data-tip={L('Colour range|Like Photoshop ▸ Select ▸ Color Range: pick the background colour and everything else becomes the template\'s areas.', 'نطاق اللون|زي فوتوشوب ▸ Select ▸ Color Range: اختار لون الخلفية، وكل إشي غيره بصير مناطق بالقالب.')}>
              <i className="wz-cr-ico" />{L('Colour range (by background)', 'نطاق اللون (حسب الخلفية)')}<span>{rangeOpen ? '▴' : '▾'}</span>
            </button>
            {rangeOpen && (
              <div className="wz-cr-body">
                <div className="wz-cr-cols">
                  <span className="field-label">{L('Background', 'الخلفية')}</span>
                  {range.colors.map((c, i) => (
                    <button key={i} className="wz-cr-sw" style={{ background: `rgb(${c.join(',')})` }} title={L('Remove', 'شيل')}
                      onClick={() => setRange((r) => ({ ...r, colors: r.colors.filter((_, k) => k !== i) }))} />
                  ))}
                  <button className={`chip xs${mode === 'pick' ? ' on' : ''}`} onClick={() => setMode(mode === 'pick' ? 'select' : 'pick')}
                    data-tip={L('Eyedropper|Click the poster\'s background. Shift+click adds another background colour.', 'قطارة|اضغط على خلفية البوستر. Shift+كليك بيضيف لون خلفية ثاني.')}>⌖ {L('Pick', 'اختار')}</button>
                </div>
                <label className="wz-range"><span>{L('Fuzziness', 'التسامح (Fuzziness)')} · {range.fuzz}</span>
                  <input type="range" className="slider" min={4} max={160} step={1} value={range.fuzz} style={{ ['--p' as any]: `${((range.fuzz - 4) / 156) * 100}%` }} onChange={(e) => setRange((r) => ({ ...r, fuzz: +e.target.value }))} /></label>
                <label className="wz-range"><span>{L('Join gaps', 'دمج الفراغات')} · {Math.round(range.join * 1000)}</span>
                  <input type="range" className="slider" min={0} max={0.04} step={0.001} value={range.join} style={{ ['--p' as any]: `${(range.join / 0.04) * 100}%` }} onChange={(e) => setRange((r) => ({ ...r, join: +e.target.value }))} /></label>
                <label className="wz-range"><span>{L('Ignore specks', 'تجاهل النقاط الصغيرة')} · {(range.speck * 100).toFixed(1)}%</span>
                  <input type="range" className="slider" min={0} max={0.03} step={0.0005} value={range.speck} style={{ ['--p' as any]: `${(range.speck / 0.03) * 100}%` }} onChange={(e) => setRange((r) => ({ ...r, speck: +e.target.value }))} /></label>
                <label className="wz-range"><span>{L('Edge smoothness', 'نعومة الأطراف')} · {Math.round(range.smooth * 100)}</span>
                  <input type="range" className="slider" min={0} max={1} step={0.02} value={range.smooth} style={{ ['--p' as any]: `${range.smooth * 100}%` }}
                    onPointerDown={() => undo.current.push(regions)} onChange={(e) => smoothAll(+e.target.value)} /></label>
                <p className="hint small">{L('Red = background. Everything clear becomes an area.', 'الأحمر = الخلفية. كل إشي واضح رح يصير منطقة.')}</p>
                <button className="btn primary sm" disabled={!range.colors.length || busy} onClick={buildFromRange}>{L('Build areas from selection', 'اعمل المناطق من التحديد')}</button>
              </div>
            )}
          </div>
          <div className="wz-stats">
            <span className="s-img">{counts.image} {L('images', 'صور')}</span>
            <span className="s-txt">{counts.text} {L('texts', 'نصوص')}</span>
            <span className="s-logo">{counts.logo} {L('logo', 'لوقو')}</span>
          </div>
          {!adding && (
            <label className="toggle" data-tip={L('Precise text reading (OCR)|Reads the actual words on the poster for exact text boxes. Downloads ~10 MB once.', 'قراءة دقيقة للنص (OCR)|بيقرأ الكلمات الحقيقية بالبوستر عشان أماكن النص تكون مزبوطة. بينزل حوالي 10MB مرة وحدة.')}>
              <input type="checkbox" checked={ocrOn} onChange={(e) => {
                setOcrOn(e.target.checked);
                try { localStorage.setItem('atelier-ocr', e.target.checked ? '1' : '0'); } catch { /* */ }
                if (poster) { setBusy(true); setTimeout(async () => { undo.current.push(regions); setRegions(await analyse(poster, sens, e.target.checked)); setBusy(false); }, 30); }
              }} /><i /><span>{L('Precise text reading (OCR)', 'قراءة دقيقة للنصوص (OCR)')}</span>
            </label>
          )}
          {!adding && <label className="wz-range">
            <span>{L('Detection sensitivity', 'حساسية الكشف')}</span>
            <input type="range" className="slider" min={0.6} max={1.6} step={0.1} value={sens} style={{ ['--p' as any]: `${((sens - 0.6) / 1) * 100}%` }} onChange={(e) => rerun(+e.target.value)} />
          </label>}
          {selected && (
            <div className="wz-sel">
              <b>{L('Selected area', 'المنطقة المحددة')}</b>
              <div className="toggles">
                {(['image', 'text', 'logo'] as RegionType[]).map((t) => (
                  <button key={t} className={selected.type === t ? 'on' : ''} onClick={() => setSelected({ type: t, ...(t === 'text' && !selected.size ? { lines: 1, size: 0.015, color: '#111111', role: 'body' } : {}) })}>
                    {t === 'image' ? L('Image', 'صورة') : t === 'text' ? L('Text', 'نص') : L('Logo', 'لوقو')}
                  </button>
                ))}
              </div>
              {selected.type !== 'text' && (
                <div className="toggles">
                  <button className={selected.shape === 'rect' && !selected.poly ? 'on' : ''} onClick={() => setSelected({ shape: 'rect', poly: undefined })}>▭ {L('Rectangle', 'مستطيل')}</button>
                  <button className={selected.shape === 'ellipse' && !selected.poly ? 'on' : ''} onClick={() => setSelected({ shape: 'ellipse', poly: undefined })}>◯ {L('Circle', 'دائرة')}</button>
                  <button className={selected.poly ? 'on' : ''} onClick={() => !selected.poly && setSelected({ shape: 'rect', poly: toPoly(selected) })}>✎ {L('Free', 'حر')}</button>
                </div>
              )}
              {selected.poly && (
                <label className="wz-range">
                  <span>{L('Edge smoothness', 'نعومة الأطراف')} · {Math.round((selected.smooth ?? DEFAULT_SMOOTH) * 100)}</span>
                  <input type="range" className="slider" min={0} max={1} step={0.02} value={selected.smooth ?? DEFAULT_SMOOTH} style={{ ['--p' as any]: `${(selected.smooth ?? DEFAULT_SMOOTH) * 100}%` }}
                    onPointerDown={() => undo.current.push(regions)}
                    onChange={(e) => { const s = +e.target.value; setRegions((rs) => rs.map((x) => (x.id === sel ? reSmooth(x, s) : x))); }} />
                </label>
              )}
              {selected.poly && <p className="hint small">{L('Drag the points to follow any edge. Click + to add a point, double-click a point to remove it.', 'اسحب النقاط لتمشي على أي حافة. اضغط + لتضيف نقطة، ودبل كليك على النقطة لتحذفها.')}</p>}
              {selected.type === 'text' && (
                <select value={selected.role ?? 'body'} onChange={(e) => setSelected({ role: e.target.value as Region['role'] })}>
                  <option value="title">{L('Title', 'عنوان رئيسي')}</option>
                  <option value="subtitle">{L('Subtitle', 'عنوان فرعي')}</option>
                  <option value="heading">{L('Heading', 'عنوان قسم')}</option>
                  <option value="body">{L('Paragraph', 'فقرة')}</option>
                  <option value="caption">{L('Caption', 'تعليق')}</option>
                </select>
              )}
              <button className="chip xs danger" onClick={() => { commit(regions.filter((r) => r.id !== sel)); setSel(null); }}>{L('Delete area', 'احذف المنطقة')} ⌫</button>
            </div>
          )}
          {hasProject && (
            <label className="toggle">
              <input type="checkbox" checked={fill} onChange={(e) => setFill(e.target.checked)} />
              <i /><span>{L('Fill it with my project images & text', 'عبّيه بصور ونصوص مشروعي')}</span>
            </label>
          )}
          <p className="hint small">{L('Tips: drag areas to move them, drag a corner to resize. Magic frame: click any picture and its real outline is found for you. Lasso: draw around any shape by hand. Ctrl+Z undoes.', 'نصائح: اسحب المنطقة لتحركها، والزاوية لتكبرها. الإطار الذكي: اضغط على أي صورة وبيلاقي حدودها الحقيقية لحاله. اللاسو: ارسم بإيدك حوالين أي شكل. Ctrl+Z للتراجع.')}</p>
        </aside>
        <main className={`wz-stage${space ? ' space' : ''}${panning ? ' panning' : ''}`} ref={stage}
          onPointerDownCapture={onPanStart} onPointerMove={(e) => { if (!onPanMove(e)) onMove(e); }} onPointerUp={() => { if (!onPanEnd()) onUp(); }}
          onAuxClick={(e) => e.preventDefault()}>
          {poster && (
            <div className={`wz-poster mode-${mode}${poster && view.w > poster.width * 2 ? ' pixels' : ''}`} style={{ width: view.w, height: view.h, left: cam.x, top: cam.y }} onPointerDown={onDown}>
              <PosterImage bmp={poster} />
              {rangeOpen && <canvas ref={previewRef} className="wz-cr-preview" />}
              {regions.map((r) => (
                <div key={r.id} className={`wz-r ${r.type}${r.poly ? ' poly' : r.shape === 'ellipse' ? ' ellipse' : ''}${sel === r.id ? ' sel' : ''}${(r as any).locked ? ' locked' : ''}`}
                  style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }}
                  onPointerDown={(e) => onRegionDown(e, r)}>
                  {r.poly && <svg className="wz-svg" viewBox="0 0 1 1" preserveAspectRatio="none"><path d={polyD(r)} /></svg>}
                  <span className="wz-tag">{r.type === 'text' ? (r.role ?? 'text') : r.type}</span>
                  {sel === r.id && ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as [number, number][]).map((c) => (
                    <i key={c.join()} className="wz-h" style={{ left: c[0] < 0 ? 0 : '100%', top: c[1] < 0 ? 0 : '100%' }} onPointerDown={(e) => onRegionDown(e, r, c)} />
                  ))}
                </div>
              ))}
              {selected?.poly && mode === 'select' && !(selected as any).locked && !(drag?.kind === 'lasso') && <>
                {selected.poly.map((q, i) => {
                  const n = selected.poly![(i + 1) % selected.poly!.length];
                  return <i key={'m' + i} className="wz-vm" style={{ left: `${((q.x + n.x) / 2) * 100}%`, top: `${((q.y + n.y) / 2) * 100}%` }} onPointerDown={(e) => onVertexDown(e, selected, i, true)} />;
                })}
                {selected.poly.map((q, i) => (
                  <i key={'v' + i} className="wz-v" style={{ left: `${q.x * 100}%`, top: `${q.y * 100}%` }} onPointerDown={(e) => onVertexDown(e, selected, i)} onDoubleClick={() => removeVertex(selected, i)} />
                ))}
              </>}
              {busy && <div className="wz-scan"><span>{aiState !== null && aiState < 1 ? `${L('Downloading the layout AI (once, ~170 MB)', 'عم ننزّل ذكاء التحليل (مرة وحدة، ~170MB)')}… ${Math.round(aiState * 100)}%` : ocrState?.label === 'layout' ? L('AI is finding pictures and text…', 'الذكاء الاصطناعي عم يحدد الصور والنصوص…') : ocrState?.label === 'closeup' ? L('Reading headings up close…', 'عم نقرأ العناوين عن قرب…') : ocrState ? `${L('Reading the text', 'عم نقرأ النصوص')}… ${Math.round(ocrState.p * 100)}%` : L('Analysing poster…', 'عم نحلل البوستر…')}</span></div>}
            </div>
          )}
        </main>
        {straightened && !busy && <div className="wz-note">{L('Photo detected: the board was found and straightened automatically.', 'لقينا صورة مصوّرة للبوستر: حددناه وعدّلنا الميلان تلقائياً.')}</div>}
        {poster && (
          <div className="wz-zoom" onPointerDown={(e) => e.stopPropagation()}>
            <button onClick={() => zoomAt(zoom / 1.25)} data-tip={L('Zoom out|Shortcut: −', 'تصغير|اختصار: −')}>−</button>
            <button className="pct" onClick={() => zoomAt(1)} data-tip={L('Fit the whole poster|Shortcut: 0', 'البوستر كامل|اختصار: 0')}>{Math.round((view.w / poster.width) * 100)}%</button>
            <button onClick={() => zoomAt(zoom * 1.25)} data-tip={L('Zoom in|Shortcut: +  ·  Ctrl + wheel zooms where the mouse is', 'تكبير|اختصار: +  ·  Ctrl + عجلة الماوس بتكبر مكان الماوس')}>+</button>
            <button onClick={() => zoomAt(poster.width / fit.w)} data-tip={L('Actual pixels (1:1)', 'حجم البكسل الحقيقي (1:1)')}>1:1</button>
            <span className="hint small">{L('Space + drag to move', 'Space + سحب للتحريك')}</span>
          </div>
        )}
      </div>
    </div>
  );
}

function SamBadge({ status, ar }: { status: SamStatus; ar: boolean }) {
  const L = (en: string, a: string) => (ar ? a : en);
  if (status.state === 'idle') return null;
  const text = status.state === 'loading' ? L(`Smart selection: downloading ${Math.round((status.p ?? 0) * 100)}%`, `التحديد الذكي: عم ينزل ${Math.round((status.p ?? 0) * 100)}%`)
    : status.state === 'encoding' ? L('Smart selection: studying the poster…', 'التحديد الذكي: عم يدرس البوستر…')
    : status.state === 'ready' ? L('Smart selection ready', 'التحديد الذكي جاهز')
    : L('Smart selection offline — using basic mode', 'التحديد الذكي مش متوفر — رح نستخدم الطريقة العادية');
  return (
    <div className={`wz-sam ${status.state}`} data-tip={L('Smart selection (Segment Anything)|A free AI model that runs in your browser and finds the exact outline of what you click. Downloads ~15 MB once.', 'التحديد الذكي (Segment Anything)|ذكاء اصطناعي مجاني بيشتغل بمتصفحك وبيلاقي الحدود الدقيقة للي بتضغط عليه. بينزل حوالي 15MB مرة وحدة.')}>
      <i style={status.state === 'loading' ? { ['--p' as any]: `${(status.p ?? 0) * 100}%` } : undefined} />{text}
    </div>
  );
}

function PosterImage({ bmp }: { bmp: ImageBitmap }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    c.width = bmp.width; c.height = bmp.height;
    c.getContext('2d')!.drawImage(bmp, 0, 0);
  }, [bmp]);
  return <canvas ref={ref} className="wz-img" />;
}
