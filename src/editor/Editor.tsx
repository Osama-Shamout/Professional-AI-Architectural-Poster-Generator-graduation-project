import { useCallback, useEffect, useRef, useState } from 'react';
import type { Api, State } from '../App';
import type { Asset } from '../types';
import type { Strings, UILang } from '../lib/i18n';
import type { Blend, Doc, ImageLayer, Layer, ShapeLayer, TextLayer } from './model';
import { BLENDS, NO_FILTERS, bounds, clone, layerBox, newImage, union } from './model';
import { Canvas, type Grid, type Tool, type View } from './Canvas';
import { PAPERS } from '../types';
import { ExportDialog } from '../components/ExportDialog';
import { EditNum, Icon, LangToggle, Logo } from '../components/ui';
import { filesFrom } from '../components/Landing';
import { uid } from '../lib/images';
import { MASK_SHAPES, maskIcon, shapeToPoints, type FadeDir, type MaskShape } from '../lib/shapes';
import './editor.css';
import { Layers } from './LayersPanel';
import { addFontFiles, useCustomFonts } from '../lib/fonts';
import { ElementsPanel } from '../elements/ElementsPanel';
import { loadLibrary, searchLibrary, type LibItem } from '../elements/library';
import { useCommands } from '../lib/commands';
import { imagesFromTransfer } from '../lib/webimport';
import { openLinkDialog, toast } from '../components/WebImport';
import { RewriteMenu, useAi } from '../ai/useAi';
import { newSvg, svgSource, type SvgLayer } from './model';
import { WARP_KINDS, emptyMesh, rewarpBox, type Warp, type WarpKind } from './warp';
import { IMAGE_ACCEPT } from '../lib/tiff';
import { blobGet } from '../lib/store';
import { coverSrc } from '../lib/render';
import { SKIES, TEXTURES, autoEnhance, bucketFill, magicErase, removePaper, replaceSky, sketchLook, textureBlob, type TextureId } from './phototools';
import { FONT_FAMILIES } from '../lib/styles';

interface Props { state: State; api: Api; t: Strings; lang: UILang; setLang: (l: UILang) => void; onExit: () => void }


const WEIGHTS = [300, 400, 500, 600, 700, 800, 900];

const TOOLS: { id: Tool; key: string; label: string; icon: JSX.Element }[] = [
  { id: 'move', key: 'V', label: 'Move', icon: <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M5 3l14 8-6 1.6L10 19z" /></svg> },
  { id: 'text', key: 'T', label: 'Text', icon: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 5h14M12 5v14M9 19h6" /></svg> },
  { id: 'rect', key: 'R', label: 'Rectangle', icon: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"><rect x="4" y="6" width="16" height="12" rx="1" /></svg> },
  { id: 'ellipse', key: 'O', label: 'Ellipse', icon: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"><ellipse cx="12" cy="12" rx="8" ry="7" /></svg> },
  { id: 'line', key: 'L', label: 'Line', icon: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M5 19 19 5" /></svg> },
  { id: 'brush', key: 'B', label: 'Brush', icon: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M18 3l3 3-9 9-4 1 1-4zM7 17c-2 0-3 1.5-3 4 2.5 0 4-1 4-3" /></svg> },
  { id: 'eraser', key: 'E', label: 'Eraser (Alt = restore mask)', icon: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round"><path d="m14 4 6 6-9 9H6l-3-3zM9 9l6 6M11 19h10" /></svg> },
  { id: 'fill', key: 'G', label: 'Paint bucket (colour plan rooms)', icon: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round"><path d="m5 11 6-6 8 8-6 6a2 2 0 0 1-2.8 0L5 13.8a2 2 0 0 1 0-2.8zM5 12h14M8 2l3 3" /><path d="M20 16s1.5 2 1.5 3a1.5 1.5 0 0 1-3 0c0-1 1.5-3 1.5-3z" fill="currentColor" /></svg> },
  { id: 'wand', key: 'W', label: 'Magic eraser (click a background or sky)', icon: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m4 20 11-11M13 7l2 2" /><path d="M17 3v3M15.5 4.5h3M20 9v2M19 10h2M10 3v2M9 4h2" /></svg> },
  { id: 'hand', key: 'H', label: 'Hand (hold Space)', icon: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V12m0-7.5a1.5 1.5 0 0 1 3 0V12m0-6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-1a6 6 0 0 1-4.5-2L4 15a1.5 1.5 0 0 1 2.2-2L8 15" /></svg> },
];

export function Editor({ state, api, t, lang, setLang, onExit }: Props) {
  const doc = state.project.doc!;
  const [sel, setSel] = useState<string[]>([]);
  const [tool, setTool] = useState<Tool>('move');
  const [view, setView] = useState<View>({ zoom: 0.5, x: 0, y: 0 });
  const [editing, setEditing] = useState<string | null>(null);
  const [cropping, setCropping] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [rulers, setRulers] = useState(true);
  const [grid, setGrid] = useState<Grid | null>(null);
  const [gridCfg, setGridCfg] = useState<Grid>({ cols: 12, gutter: 16, margin: 44, rows: 0 });
  const [snapOn, setSnapOn] = useState(true);
  const [elementsOpen, setElementsOpen] = useState(false);
  const [meshEdit, setMeshEdit] = useState<string | null>(null);
  const [shapeEdit, setShapeEdit] = useState<string | null>(null);
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null);
  const [focus, setFocus] = useState(false);
  useEffect(() => { if (shapeEdit && !sel.includes(shapeEdit)) setShapeEdit(null); }, [sel, shapeEdit]);
  const [brush, setBrush] = useState({ size: 24, color: '#111111', opacity: 1, hardness: 0.7 });
  const [gridMenu, setGridMenu] = useState(false);
  const [pix, setPix] = useState({ color: '#e9c9a1', tol: 40, gap: true, wandTol: 32 });
  const [working, setWorking] = useState<string | null>(null);
  const [texMenu, setTexMenu] = useState(false);
  const paper = PAPERS.find((x) => x.id === state.project.settings.paper)!;
  const mm = (state.project.settings.landscape ? paper.h : paper.w) / doc.W;
  const clip = useRef<Layer[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const psdInput = useRef<HTMLInputElement>(null);
  const last = useRef<{ key: string; at: number }>({ key: '', at: 0 });

  const update = useCallback((fn: (d: Doc) => Doc) => api.commit((s) => ({ ...s, project: { ...s.project, doc: fn(s.project.doc!) } }), false), [api]);
  /** Discrete change; rapid repeats of the same control merge into one undo step. */
  const timer = useRef<number>();
  const act = useCallback((fn: (d: Doc) => Doc, key = '') => {
    const now = Date.now();
    const merge = !!key && last.current.key === key && now - last.current.at < 700;
    last.current = { key, at: now };
    window.clearTimeout(timer.current);
    if (!merge) { api.end(); api.begin(); }
    update(fn);
    timer.current = window.setTimeout(api.end, key ? 700 : 0);
  }, [api, update]);

  const patch = useCallback((ids: string[], p: Partial<Layer> | ((l: Layer) => Partial<Layer>), key = '') =>
    act((d) => ({ ...d, layers: d.layers.map((l) => (ids.includes(l.id) ? ({ ...l, ...(typeof p === 'function' ? p(l) : p) } as Layer) : l)) }), key), [act]);

  const selLayers = doc.layers.filter((l) => sel.includes(l.id));

  /* ---------- commands ---------- */
  const remove = () => { act((d) => ({ ...d, layers: d.layers.filter((l) => !sel.includes(l.id)) })); setSel([]); };
  const duplicate = (src = selLayers, offset = 20) => {
    const gmap: Record<string, string> = {};
    const copies = src.map((l) => ({ ...clone(l), id: uid(), name: `${l.name} copy`, x: l.x + offset, y: l.y + offset, groupId: l.groupId ? (gmap[l.groupId] ??= uid()) : undefined }));
    act((d) => ({ ...d, layers: [...d.layers, ...copies] }));
    setSel(copies.map((c) => c.id));
  };
  const order = (dir: 'up' | 'down' | 'top' | 'bottom') => act((d) => {
    const ls = [...d.layers];
    const picked = ls.filter((l) => sel.includes(l.id));
    if (dir === 'top') return { ...d, layers: [...ls.filter((l) => !sel.includes(l.id)), ...picked] };
    if (dir === 'bottom') return { ...d, layers: [...picked, ...ls.filter((l) => !sel.includes(l.id))] };
    const idxs = ls.map((l, i) => (sel.includes(l.id) ? i : -1)).filter((i) => i >= 0);
    if (dir === 'up') for (const i of idxs.reverse()) { if (i < ls.length - 1 && !sel.includes(ls[i + 1].id)) [ls[i], ls[i + 1]] = [ls[i + 1], ls[i]]; }
    else for (const i of idxs) { if (i > 0 && !sel.includes(ls[i - 1].id)) [ls[i], ls[i - 1]] = [ls[i - 1], ls[i]]; }
    return { ...d, layers: ls };
  });
  const group = () => {
    if (sel.length < 2) return;
    const gid = uid();
    act((d) => {
      // Keep group members contiguous, at the position of the top-most member.
      const members = d.layers.filter((l) => sel.includes(l.id)).map((l) => ({ ...l, groupId: gid }));
      const top = Math.max(...d.layers.map((l, i) => (sel.includes(l.id) ? i : -1)));
      const rest = d.layers.filter((l) => !sel.includes(l.id));
      const insertAt = rest.findIndex((l) => d.layers.indexOf(l) > top);
      const layers = insertAt < 0 ? [...rest, ...members] : [...rest.slice(0, insertAt), ...members, ...rest.slice(insertAt)];
      const n = Object.keys(d.groups ?? {}).length + 1;
      return { ...d, layers, groups: { ...(d.groups ?? {}), [gid]: { name: 'Group ' + n } } };
    });
  };
  const ungroup = () => act((d) => ({ ...d, layers: d.layers.map((l) => (sel.includes(l.id) ? { ...l, groupId: undefined } : l)) }));
  const align = (how: 'l' | 'c' | 'r' | 't' | 'm' | 'b') => {
    const box = selLayers.length > 1 ? union(selLayers.map(bounds))! : { x: 0, y: 0, w: doc.W, h: doc.H };
    patch(sel, (l) => {
      const b = bounds(l), lb = layerBox(l);
      const ox = lb.x - b.x, oy = lb.y - b.y;
      if (how === 'l') return { x: box.x + ox };
      if (how === 'c') return { x: box.x + box.w / 2 - b.w / 2 + ox };
      if (how === 'r') return { x: box.x + box.w - b.w + ox };
      if (how === 't') return { y: box.y + oy };
      if (how === 'm') return { y: box.y + box.h / 2 - b.h / 2 + oy };
      return { y: box.y + box.h - b.h + oy };
    });
  };
  const distribute = (axis: 'x' | 'y') => {
    if (selLayers.length < 3) return;
    const items = selLayers.map((l) => ({ l, b: bounds(l) })).sort((a, b) => a.b[axis] - b.b[axis]);
    const size = axis === 'x' ? 'w' : 'h';
    const first = items[0].b, lastB = items[items.length - 1].b;
    const total = items.reduce((s, i) => s + i.b[size], 0);
    const gap = (lastB[axis] + lastB[size] - first[axis] - total) / (items.length - 1);
    let cur = first[axis];
    const pos: Record<string, number> = {};
    for (const i of items) { pos[i.l.id] = cur + (i.l[axis] - i.b[axis]); cur += i.b[size] + gap; }
    patch(sel, (l) => ({ [axis]: pos[l.id] }));
  };
  const addAsset = (a: Asset) => {
    const ar = a.w / a.h;
    const w = Math.min(doc.W * 0.4, doc.H * 0.4 * ar), h = w / ar;
    const l = newImage(a.id, a.name, (doc.W - w) / 2, (doc.H - h) / 2, w, h);
    l.fit = a.kind === 'render' ? 'cover' : 'contain';
    act((d) => ({ ...d, layers: [...d.layers, l] }));
    setSel([l.id]); setTool('move');
  };

  /** Pixel job on an image layer: the result is a new picture in the same frame (Undo brings the old one back). */
  const photoJob = async (l: ImageLayer, label: string, job: (b: Blob) => Promise<Blob | null>) => {
    if (working) return;
    const src = await blobGet(l.asset);
    if (!src) return;
    setWorking(label);
    try {
      const out = await job(src.original);
      if (!out) { toast(lang === 'ar' ? 'ما لقينا منطقة مناسبة — جرّب نقطة ثانية أو غيّر الحساسية' : 'Nothing found there — try another spot or change the tolerance'); return; }
      const a = await api.addRaw(out, l.name.replace(/\.\w+$/, '') + '.png');
      const kind = state.assets[l.asset]?.kind ?? a.kind;
      api.commit((s) => ({ ...s, assets: { ...s.assets, [a.id]: { ...a, kind } } }), false);
      patch([l.id], { asset: a.id } as Partial<ImageLayer>);
    } catch (e) {
      console.warn(label, e);
      toast(lang === 'ar' ? 'صار خطأ بمعالجة الصورة' : 'Could not process this picture');
    } finally { setWorking(null); }
  };
  /** Layer-local point → point on the source picture (0–1), following fit, crop and flips. */
  const srcPoint = (l: ImageLayer, u: number, v: number) => {
    const a = state.assets[l.asset];
    if (!a) return null;
    if (l.flipX) u = 1 - u;
    if (l.flipY) v = 1 - v;
    if (l.fit === 'stretch') return { u, v };
    if (l.fit === 'cover') { const s = coverSrc(a.w, a.h, l.w, l.h, l.crop); return { u: (s.sx + u * s.sw) / a.w, v: (s.sy + v * s.sh) / a.h }; }
    const ar = a.w / a.h, iw = Math.min(l.w, l.h * ar), ih = iw / ar;
    const x = (u * l.w - (l.w - iw) / 2) / iw, y = (v * l.h - (l.h - ih) / 2) / ih;
    return x < 0 || y < 0 || x > 1 || y > 1 ? null : { u: x, v: y };
  };
  const onPixel = (l: ImageLayer, u: number, v: number) => {
    const q = srcPoint(l, u, v);
    if (!q) return;
    if (tool === 'fill') photoJob(l, 'fill', (b) => bucketFill(b, q.u, q.v, pix.color, { tol: pix.tol, gap: pix.gap ? undefined : 0 }));
    else photoJob(l, 'wand', (b) => magicErase(b, q.u, q.v, { tol: pix.wandTol }));
  };
  /** Full-page texture overlay (paper, grain…) on top of everything. */
  const addTexture = async (id: TextureId) => {
    setTexMenu(false);
    const tx = TEXTURES.find((x) => x.id === id)!;
    setWorking('texture');
    try {
      const a = await api.addRaw(await textureBlob(id, doc.W / doc.H, Math.round(Math.random() * 1e6)), `texture-${id}.jpg`);
      api.commit((s) => ({ ...s, assets: { ...s.assets, [a.id]: a } }), false);
      const l = newImage(a.id, (lang === 'ar' ? 'ملمس · ' : 'Texture · ') + (lang === 'ar' ? tx.ar : tx.en), 0, 0, doc.W, doc.H);
      l.fit = 'stretch'; l.blend = tx.blend; l.opacity = tx.opacity;
      act((d) => ({ ...d, layers: [...d.layers, l] }));
      setSel([l.id]);
    } finally { setWorking(null); }
  };

  /** The unlocked image layer under a screen point (for drop-to-replace). */
  const imageAt = (cx: number, cy: number) => {
    const el = document.querySelector('.ed-canvas') as HTMLElement | null;
    if (!el) return undefined;
    const r = el.getBoundingClientRect();
    const x = (cx - r.left - view.x) / view.zoom, y = (cy - r.top - view.y) / view.zoom;
    return [...doc.layers].reverse().find((l) => l.type === 'image' && l.visible && !l.locked && x >= l.x && y >= l.y && x <= l.x + l.w && y <= l.y + l.h) as ImageLayer | undefined;
  };
  const replaceImage = (l: ImageLayer, a: Asset) => {
    // Template slots keep their frame; the new picture fills it.
    patch([l.id], { asset: a.id, name: a.name, fit: a.kind === 'logo' ? 'contain' : l.fit === 'stretch' ? 'cover' : l.fit, crop: { zoom: 1, x: 0, y: 0 }, slot: false } as Partial<ImageLayer>);
    setSel([l.id]);
  };

  /** Place a library element; plan symbols keep their real-world proportions (1 unit ≈ 1 cm). */
  const addElement = (el: LibItem, at?: { x: number; y: number }) => {
    const k = el.arch ? Math.min(1.2, 260 / Math.max(el.w, el.h)) : 1;
    const w = el.w * k, h = el.h * k;
    const x = at ? at.x - w / 2 : (doc.W - w) / 2, y = at ? at.y - h / 2 : (doc.H - h) / 2;
    const l = newSvg(el.svg, el.name, x, y, w, h, luminanceDark(doc.bg) ? '#ffffff' : '#111111');
    act((d) => ({ ...d, layers: [...d.layers, l] }));
    setSel([l.id]); setTool('move');
  };

  useEffect(() => {
    const h = (e: Event) => (e as CustomEvent<Asset[]>).detail.forEach(addAsset);
    window.addEventListener('atelier-added', h);
    return () => window.removeEventListener('atelier-added', h);
  });

  /* ---------- Ctrl+F commands ---------- */
  const libRef = useRef<LibItem[] | null>(null);
  useCommands('editor', (q) => {
    const ar = lang === 'ar';
    const E = ar ? 'المحرر' : 'Editor', V = ar ? 'العرض' : 'View', Lg = ar ? 'الطبقات' : 'Layers';
    const cmds = [
      ...TOOLS.map((x) => ({ id: 'e-tool-' + x.id, title: (ar ? 'أداة: ' : 'Tool: ') + x.label, group: E, hint: x.key, keywords: 'tool ' + x.id, run: () => setTool(x.id) })),
      { id: 'e-export', title: t.export, group: E, hint: 'Ctrl+E', keywords: 'export download pdf png print', run: () => setExporting(true) },
      { id: 'e-elements', title: ar ? 'افتح الرموز والعناصر' : 'Open elements library', group: E, keywords: 'elements icons symbols library رموز', run: () => setElementsOpen(true) },
      { id: 'e-undo', title: t.undo, group: E, hint: 'Ctrl+Z', run: api.undo },
      { id: 'e-redo', title: t.redo, group: E, hint: 'Ctrl+Shift+Z', run: api.redo },
      { id: 'e-dup', title: ar ? 'كرر المحدد' : 'Duplicate selection', group: E, hint: 'Ctrl+D', run: () => duplicate() },
      { id: 'e-del', title: ar ? 'احذف المحدد' : 'Delete selection', group: E, hint: 'Del', run: remove },
      { id: 'e-group', title: ar ? 'جمّع المحدد' : 'Group selection', group: E, hint: 'Ctrl+G', run: group },
      { id: 'e-ungroup', title: ar ? 'فك التجميع' : 'Ungroup', group: E, hint: 'Ctrl+Shift+G', run: ungroup },
      { id: 'e-front', title: ar ? 'قدّم للأمام' : 'Bring to front', group: E, run: () => order('top') },
      { id: 'e-back', title: ar ? 'رجّع للخلف' : 'Send to back', group: E, run: () => order('bottom') },
      ...(doc.template ? [{ id: 'e-tpl-add', title: ar ? 'أضف مناطق جديدة للقالب' : 'Add more template areas', group: E, keywords: 'template areas regions slots add poster', run: api.reopenTemplate }] : []),
      { id: 'e-auto', title: ar ? 'ارجع للتخطيطات التلقائية' : 'Back to auto layouts', group: E, run: onExit },
      { id: 'e-psd', title: ar ? 'افتح ملف PSD' : 'Open a PSD file', group: E, keywords: 'photoshop psd import', run: () => psdInput.current?.click() },
      { id: 'e-img', title: t.addImages, group: E, keywords: 'image photo upload', run: () => fileInput.current?.click() },
      { id: 'e-rulers', title: ar ? 'المسطرة' : 'Toggle rulers', group: V, hint: 'Ctrl+R', run: () => setRulers((r) => !r) },
      { id: 'e-grid', title: ar ? 'الشبكة' : 'Toggle grid', group: V, hint: "Ctrl+'", run: () => setGrid((g) => (g ? null : gridCfg)) },
      { id: 'e-snap', title: ar ? 'المحاذاة التلقائية' : 'Toggle snapping', group: V, hint: 'Ctrl+;', run: () => setSnapOn((v) => !v) },
      { id: 'e-fit', title: ar ? 'ملائمة الشاشة' : 'Zoom to fit', group: V, hint: 'Ctrl+0', run: () => window.dispatchEvent(new Event('atelier-fit')) },
      ...(['l', 'c', 'r', 't', 'm', 'b'] as const).map((h) => ({ id: 'e-align-' + h, title: (ar ? 'محاذاة ' : 'Align ') + { l: ar ? 'يسار' : 'left', c: ar ? 'وسط' : 'centre', r: ar ? 'يمين' : 'right', t: ar ? 'فوق' : 'top', m: ar ? 'منتصف' : 'middle', b: ar ? 'تحت' : 'bottom' }[h], group: E, keywords: 'align', run: () => align(h) })),
      ...doc.layers.map((l) => ({ id: 'e-layer-' + l.id, title: l.type === 'text' ? l.text.slice(0, 60) : l.name, group: Lg, keywords: `layer ${l.type} ${l.name}`, run: () => setSel([l.id]) })),
    ];
    // Elements: searched live in the 5,000-item library.
    if (q.trim().length >= 2) {
      if (!libRef.current) loadLibrary().then((lib) => { libRef.current = lib; window.dispatchEvent(new Event('atelier-commands')); });
      else for (const it of searchLibrary(libRef.current, q, 'all', 14)) cmds.push({
        id: 'e-el-' + it.id, title: (ar && it.ar ? it.ar : it.name), group: ar ? 'العناصر' : 'Elements', keywords: '*', hint: ar ? 'أضف' : 'Add',
        run: () => addElement(it), icon: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(it.svg.replace(/currentColor/g, '#222')),
      } as any);
    }
    return cmds;
  });

  /* ---------- keyboard ---------- */
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.matches?.('input, textarea, select')) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z') { e.preventDefault(); e.shiftKey ? api.redo() : api.undo(); return; }
      if (mod && key === 'y') { e.preventDefault(); api.redo(); return; }
      if (mod && key === 'a') { e.preventDefault(); setSel(doc.layers.filter((l) => !l.locked && l.visible).map((l) => l.id)); return; }
      if (mod && key === 'd') { e.preventDefault(); duplicate(); return; }
      if (mod && key === 'c') { clip.current = clone(selLayers); return; }
      if (mod && key === 'v') { if (clip.current.length) duplicate(clip.current, 30); return; }
      if (mod && key === 'e') { e.preventDefault(); setExporting(true); return; }
      if (mod && e.altKey && key === 'g') { e.preventDefault(); patch(sel, (l) => ({ clip: !l.clip })); return; }
      if (mod && key === 'r') { e.preventDefault(); setRulers((r) => !r); return; }
      if (mod && e.key === "'") { e.preventDefault(); setGrid((g) => (g ? null : gridCfg)); return; }
      if (mod && e.key === ';') { e.preventDefault(); setSnapOn((v) => !v); return; }
      if (mod && key === 'g') { e.preventDefault(); e.shiftKey ? ungroup() : group(); return; }
      if (mod && (key === '0' || key === '1')) { e.preventDefault(); key === '0' ? window.dispatchEvent(new Event('atelier-fit')) : setView((v) => ({ ...v, zoom: 1 })); return; }
      if (mod && (key === '=' || key === '+' || key === '-')) {
        e.preventDefault();
        const el = document.querySelector('.ed-canvas') as HTMLElement;
        const cx = el.clientWidth / 2, cy = el.clientHeight / 2;
        setView((v) => { const z = Math.max(0.05, Math.min(16, v.zoom * (key === '-' ? 1 / 1.25 : 1.25))); return { zoom: z, x: cx - ((cx - v.x) * z) / v.zoom, y: cy - ((cy - v.y) * z) / v.zoom }; });
        return;
      }
      if (mod && e.key === ']') { e.preventDefault(); order(e.shiftKey ? 'top' : 'up'); return; }
      if (mod && e.key === '[') { e.preventDefault(); order(e.shiftKey ? 'bottom' : 'down'); return; }
      if (key === 'delete' || key === 'backspace') { if (sel.length) { e.preventDefault(); remove(); } return; }
      if (e.key === 'Tab' && !mod) { e.preventDefault(); setFocus((f) => !f); return; }
      if (key === 'escape') { if (shapeEdit) { setShapeEdit(null); return; } setSel([]); setCropping(null); setTool('move'); return; }
      if (key === 'enter' && sel.length === 1) {
        const l = selLayers[0];
        if (l.type === 'text') { e.preventDefault(); setEditing(l.id); }
        if (l.type === 'image') setCropping(cropping ? null : l.id);
        return;
      }
      if (key.startsWith('arrow') && sel.length) {
        e.preventDefault();
        const s = e.shiftKey ? 10 : 1;
        const dx = key === 'arrowleft' ? -s : key === 'arrowright' ? s : 0, dy = key === 'arrowup' ? -s : key === 'arrowdown' ? s : 0;
        patch(sel, (l) => ({ x: l.x + dx, y: l.y + dy }), 'nudge');
        return;
      }
      if (e.key === '[' || e.key === ']') { setBrush((b) => ({ ...b, size: Math.max(1, Math.min(300, Math.round(b.size * (e.key === ']' ? 1.2 : 1 / 1.2)))) })); return; }
      if (!mod && !e.altKey) {
        const tl = TOOLS.find((x) => x.key.toLowerCase() === key);
        if (tl) setTool(tl.id);
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  const assets = state.project.order.map((id) => state.assets[id]).filter(Boolean);

  return (
    <div className={`editor${focus ? ' focus' : ''}`}>
      {focus && <button className="focus-exit" onClick={() => setFocus(false)}>{lang === 'ar' ? 'أظهر اللوحات (Tab)' : 'Show panels (Tab)'}</button>}
      <header className="topbar">
        <div className="ed-top-start">
          <button className="logo-btn" onClick={api.goHome} aria-label="Home"><Logo /></button>
          <button className="chip" onClick={onExit} title={t.layouts}>← {lang === 'ar' ? 'التخطيطات التلقائية' : 'Auto layouts'}</button>
        </div>
        <div className="topbar-mid">
          <button className="icon-btn" onClick={api.undo} disabled={!api.canUndo} title={`${t.undo} (Ctrl+Z)`}>{Icon.undo}</button>
          <button className="icon-btn" onClick={api.redo} disabled={!api.canRedo} title={`${t.redo} (Ctrl+Shift+Z)`}>{Icon.redo}</button>
          <span className="sep" />
          <div className="zoom inline">
            <button onClick={() => setView((v) => ({ ...v, zoom: v.zoom / 1.25 }))}>−</button>
            <EditNum value={view.zoom * 100} unit="%" min={5} max={1600} onChange={(v) => setView((vw) => ({ ...vw, zoom: v / 100 }))} />
            <button onClick={() => setView((v) => ({ ...v, zoom: v.zoom * 1.25 }))}>+</button>
          </div>
        </div>
        <div className="topbar-end">
          <button className="icon-btn" onClick={() => setFocus(!focus)} data-tip={lang === 'ar' ? 'وضع التركيز · Tab|اخفي كل اللوحات واشتغل على اللوح بس.' : 'Focus mode · Tab|Hide all panels and work on the board only.'}>
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" /></svg>
          </button>
          <div className="view-toggles">
            <button className={rulers ? 'on' : ''} onClick={() => setRulers(!rulers)} title={lang === 'ar' ? 'المسطرة (Ctrl+R)' : 'Rulers (Ctrl+R)'}>
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M3 17 17 3l4 4L7 21z" /><path d="m7 13 2 2M10 10l2 2M13 7l2 2" /></svg>
            </button>
            <button className={grid ? 'on' : ''} onClick={() => setGrid(grid ? null : gridCfg)} onContextMenu={(e) => { e.preventDefault(); setGridMenu(true); }} title={lang === 'ar' ? "الشبكة (Ctrl+') · كليك يمين للإعدادات" : "Grid (Ctrl+') · right-click for settings"}>
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="3" width="18" height="18" rx="1" /><path d="M9 3v18M15 3v18" /></svg>
            </button>
            <button className="caret-btn" onClick={() => setGridMenu(!gridMenu)}>▾</button>
            <button className={snapOn ? 'on' : ''} onClick={() => setSnapOn(!snapOn)} title={lang === 'ar' ? 'المحاذاة التلقائية (Ctrl+;)' : 'Snapping (Ctrl+;)'}>
              <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M6 3v7a6 6 0 0 0 12 0V3M6 7h4M14 7h4" /></svg>
            </button>
            {gridMenu && (
              <div className="grid-menu" onPointerDown={(e) => e.stopPropagation()}>
                <b>{lang === 'ar' ? 'شبكة الأعمدة' : 'Column grid'}</b>
                {([['cols', lang === 'ar' ? 'أعمدة' : 'Columns', 1, 24], ['rows', lang === 'ar' ? 'صفوف' : 'Rows', 0, 24], ['gutter', lang === 'ar' ? 'الفراغ' : 'Gutter', 0, 120], ['margin', lang === 'ar' ? 'الهامش' : 'Margin', 0, 200]] as const).map(([k, label, min, max]) => (
                  <label key={k}><span>{label}</span><input type="number" min={min} max={max} value={gridCfg[k]} onChange={(e) => { const g = { ...gridCfg, [k]: Math.max(min, Math.min(max, +e.target.value || 0)) }; setGridCfg(g); setGrid(g); }} /></label>
                ))}
                <div className="grid-presets">
                  {[[12, 0], [6, 0], [4, 4], [3, 3]].map(([c, r]) => <button key={c + 'x' + r} onClick={() => { const g = { ...gridCfg, cols: c, rows: r }; setGridCfg(g); setGrid(g); }}>{c}×{r || '–'}</button>)}
                </div>
                <button className="chip xs" onClick={() => { update((d) => ({ ...d, guides: { x: [], y: [] } })); }}>{lang === 'ar' ? 'امسح كل الأدلة' : 'Clear all guides'}</button>
                <button className="chip xs" onClick={() => setGridMenu(false)}>OK</button>
              </div>
            )}
          </div>
          <LangToggle lang={lang} setLang={setLang} />
          <button className="btn primary" onClick={() => setExporting(true)}>{Icon.download}<span>{t.export}</span></button>
        </div>
      </header>

      <nav className="ed-tools">
        {TOOLS.map((x) => (
          <button key={x.id} className={tool === x.id ? 'on' : ''} onClick={() => setTool(x.id)} data-tool={x.id === 'rect' ? 'rectangle' : x.id} data-tip={`${x.label} · ${x.key}`}>{x.icon}</button>
        ))}
        <span className="ed-tools-sep" />
        <button className={elementsOpen ? 'on' : ''} title={lang === 'ar' ? 'رموز معمارية' : 'Architectural elements'} onClick={() => setElementsOpen(!elementsOpen)}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7"><circle cx="12" cy="14" r="7" /><path d="M12 3 L15 13 L12 11 L9 13 Z" fill="currentColor" /></svg>
        </button>
        <div className="ed-pop-wrap">
          <button className={texMenu ? 'on' : ''} data-tip={lang === 'ar' ? 'ملمس للبوستر|ورق، حبيبات، خرسانة أو ألوان مائية فوق كل البوستر.' : 'Board texture|Paper, grain, concrete or watercolour over the whole board.'} onClick={() => setTexMenu(!texMenu)}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M7 8h.01M12 7h.01M17 9h.01M8 13h.01M13 12h.01M16 15h.01M7 17h.01M11 17h.01" strokeWidth="2.4" strokeLinecap="round" /></svg>
          </button>
          {texMenu && <div className="ed-pop">
            {TEXTURES.map((x) => <button key={x.id} onClick={() => addTexture(x.id)}><i className={`tex-sw tex-${x.id}`} />{lang === 'ar' ? x.ar : x.en}</button>)}
          </div>}
        </div>
        <button data-tip={lang === 'ar' ? 'أضف صور|من جهازك. وبتقدر تلصق بـCtrl+V أو تسحب من النت.' : 'Add images|From your computer. You can also paste with Ctrl+V or drag from the web.'} onClick={() => fileInput.current?.click()}>{Icon.plus}</button>
        <button data-tip={lang === 'ar' ? 'صورة من النت|رابط صورة أو Pinterest، أو انسخ والصق.' : 'Image from the web|Paste a link (Pinterest too), or copy & paste the image.'} onClick={openLinkDialog}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg>
        </button>
        <button title={lang === 'ar' ? 'قوالب مصممة' : 'Designer templates'} onClick={api.openGallery}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></svg>
        </button>
        {doc.template && (
          <button className="accent" onClick={api.reopenTemplate} data-tip={lang === 'ar' ? 'أضف مناطق للقالب|ارجع لشاشة تحليل البوستر وأضف أماكن صور أو نصوص جديدة بدون ما تخسر شغلك.' : 'Add template areas|Go back to the poster analysis and add new image or text areas — your work is kept.'}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M12 9v6M9 12h6" /></svg>
          </button>
        )}
        <button title={t.useTemplate} onClick={api.openTemplate}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="4" y="3" width="16" height="18" rx="2" /><rect x="7" y="6" width="10" height="5" strokeDasharray="2 1.5" /><path d="M7 14h10M7 17h6" /></svg>
        </button>
        <button title={lang === 'ar' ? 'افتح ملف PSD' : 'Open PSD file'} onClick={() => psdInput.current?.click()}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="3" y="3" width="18" height="18" rx="3" /><path d="M7 16V8h2.5a2 2 0 0 1 0 4H7M17 9.5c-.4-.9-1.2-1.5-2.2-1.5-1.2 0-1.8.7-1.8 1.5 0 2 4 1.2 4 3.5 0 .9-.8 1.5-2 1.5-1 0-1.8-.5-2.2-1.4" /></svg>
        </button>
        <input ref={psdInput} type="file" accept=".psd,image/vnd.adobe.photoshop" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) api.openPsd(f, f.name); }} />
        <input ref={fileInput} type="file" accept={IMAGE_ACCEPT} multiple hidden onChange={async (e) => {
          const added = await api.addFiles(filesFrom(e.target.files));
          e.target.value = '';
          added.forEach(addAsset);
        }} />
      </nav>

      <main className="ed-main"
        onDragOver={(e) => e.preventDefault()}
        onDrop={async (e) => {
          e.preventDefault();
          const elId = e.dataTransfer.getData('text/element');
          if (elId) {
            const lib = await loadLibrary();
            const it = lib.find((x) => x.id === elId);
            const el = document.querySelector('.ed-canvas') as HTMLElement;
            const r = el.getBoundingClientRect();
            if (it) addElement(it, { x: (e.clientX - r.left - view.x) / view.zoom, y: (e.clientY - r.top - view.y) / view.zoom });
            return;
          }
          const target = imageAt(e.clientX, e.clientY);
          const id = e.dataTransfer.getData('text/asset');
          if (id && state.assets[id]) { target ? replaceImage(target, state.assets[id]) : addAsset(state.assets[id]); return; }
          const { blobs, failed } = await imagesFromTransfer(e.dataTransfer);
          if (failed.length && !blobs.length) toast(lang === 'ar' ? 'الموقع منع التحميل. كليك يمين ← نسخ الصورة ← Ctrl+V.' : 'The site blocked the download. Right-click → Copy image → Ctrl+V.');
          const added = await api.addFiles(blobs);
          if (target && added[0]) { replaceImage(target, added[0]); added.slice(1).forEach(addAsset); }
          else added.forEach(addAsset);
        }}>
        {elementsOpen && <ElementsPanel lang={lang} onPick={(it) => addElement(it)} onClose={() => setElementsOpen(false)} />}
        <Canvas doc={doc} assets={state.assets} sel={sel} setSel={setSel} tool={tool} setTool={setTool}
          view={view} setView={setView} update={update} begin={api.begin} end={api.end}
          mm={mm} rulers={rulers} grid={grid} snapOn={snapOn} brush={brush} onPixel={onPixel} meshEdit={meshEdit} shapeEdit={shapeEdit} onContext={(x, y) => setCtxMenu({ x, y })}
          editing={editing} setEditing={setEditing} cropping={cropping} setCropping={setCropping} />
        {working && <div className="ed-working"><i />{lang === 'ar' ? 'جاري المعالجة…' : 'Working…'}</div>}
        <div className="ed-status">
          {cropping ? t.cropTip : lang === 'ar'
            ? 'Ctrl+سكرول للتكبير · Space+سحب للتحريك · Shift لتثبيت النسبة · Alt بدون محاذاة'
            : 'Ctrl+scroll zoom · Space+drag pan · Shift keeps ratio · Alt disables snapping'}
        </div>
      </main>

      <aside className="ed-side">
        {(tool === 'brush' || tool === 'eraser') && <BrushOptions tool={tool} brush={brush} setBrush={setBrush} lang={lang} />}
        {(tool === 'fill' || tool === 'wand') && <PixelOptions tool={tool} pix={pix} setPix={setPix} lang={lang} />}
        <Properties t={t} lang={lang} doc={doc} sel={selLayers} patch={patch} act={act} align={align} distribute={distribute} order={order}
          remove={remove} duplicate={() => duplicate()} assets={state.assets} setCropping={setCropping} cropping={cropping} setEditing={setEditing}
          meshEdit={meshEdit} setMeshEdit={setMeshEdit} shapeEdit={shapeEdit} setShapeEdit={setShapeEdit} photoJob={photoJob} working={working} />
        <Layers doc={doc} sel={sel} setSel={setSel} patch={patch} act={act} lang={lang} group={group} ungroup={ungroup} />
        <div className="ed-tray">
          <span className="ed-title">{t.images}</span>
          <div className="ed-tray-row">
            {assets.map((a) => (
              <button key={a.id} draggable onDragStart={(e) => e.dataTransfer.setData('text/asset', a.id)} onClick={() => addAsset(a)}
                style={{ backgroundImage: `url(${a.thumb})` }} title={a.name} />
            ))}
          </div>
        </div>
      </aside>

      {ctxMenu && (() => {
        const ar = lang === 'ar';
        const one = selLayers.length === 1 ? selLayers[0] : null;
        const items: ([string, string, () => void] | null)[] = [
          [ar ? 'قدّم للأمام تماماً' : 'Bring to front', 'Ctrl+Shift+]', () => order('top')],
          [ar ? 'قدّم خطوة' : 'Bring forward', 'Ctrl+]', () => order('up')],
          [ar ? 'رجّع خطوة' : 'Send backward', 'Ctrl+[', () => order('down')],
          [ar ? 'رجّع للخلف تماماً' : 'Send to back', 'Ctrl+Shift+[', () => order('bottom')],
          null,
          [ar ? 'كرر' : 'Duplicate', 'Ctrl+D', () => duplicate()],
          [ar ? 'جمّع' : 'Group', 'Ctrl+G', group],
          ...(one ? [[one.locked ? (ar ? 'فك القفل' : 'Unlock') : (ar ? 'اقفل' : 'Lock'), '', () => patch([one.id], { locked: !one.locked })] as [string, string, () => void]] : []),
          ...(one ? [[ar ? 'شكل حر — عدّل النقاط' : 'Free shape — edit points', '', () => {
            if (one.mask?.shape !== 'custom') { const s0 = shapeToPoints(one.mask?.shape ?? 'none'); patch([one.id], { mask: { ...(one.mask ?? { shape: 'none' }), shape: 'custom', points: s0.pts, smooth: s0.smooth } }); }
            setShapeEdit(one.id);
          }] as [string, string, () => void]] : []),
          ...(one?.type === 'image' && one.fit === 'cover' ? [[ar ? 'قص الصورة' : 'Crop image', 'Enter', () => setCropping(one.id)] as [string, string, () => void]] : []),
          ...(one?.type === 'text' ? [[ar ? 'عدّل النص' : 'Edit text', 'Enter', () => setEditing(one.id)] as [string, string, () => void]] : []),
          null,
          [ar ? 'احذف' : 'Delete', 'Del', remove],
        ];
        return (
          <div className="ctx-back" onPointerDown={() => setCtxMenu(null)} onContextMenu={(e) => { e.preventDefault(); setCtxMenu(null); }}>
            <div className="ctx" style={{ left: Math.min(ctxMenu.x, window.innerWidth - 240), top: Math.min(ctxMenu.y, window.innerHeight - 380) }} onPointerDown={(e) => e.stopPropagation()}>
              {items.map((it, i) => it === null ? <hr key={i} /> : (
                <button key={i} className={it[0].match(/Delete|احذف/) ? 'danger' : ''} onClick={() => { setCtxMenu(null); it[2](); }}><span>{it[0]}</span>{it[1] && <kbd>{it[1]}</kbd>}</button>
              ))}
            </div>
          </div>
        );
      })()}
      {exporting && <ExportDialog t={t} doc={doc} layout={null} assets={state.assets} settings={state.project.settings} card="#fff" name={state.project.content.title} onClose={() => setExporting(false)} />}
    </div>
  );
}

/* ================= Properties ================= */

function Num({ label, value, onChange, step = 1, min, max, suffix }: { label: string; value: number; onChange: (v: number) => void; step?: number; min?: number; max?: number; suffix?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const drag = useRef<{ x: number; v: number } | null>(null);
  const clamp = (v: number) => Math.max(min ?? -Infinity, Math.min(max ?? Infinity, v));
  return (
    <label className="num">
      {/* Drag the label left/right to scrub the value, like Photoshop. */}
      <span onPointerDown={(e) => { (e.target as HTMLElement).setPointerCapture(e.pointerId); drag.current = { x: e.clientX, v: value }; }}
        onPointerMove={(e) => { if (drag.current) onChange(clamp(Math.round((drag.current.v + (e.clientX - drag.current.x) * step) / step) * step)); }}
        onPointerUp={() => (drag.current = null)}>{label}</span>
      <input value={draft ?? String(Math.round(value * 100) / 100)} onFocus={(e) => e.target.select()}
        onChange={(e) => { setDraft(e.target.value); const v = parseFloat(e.target.value); if (!isNaN(v)) onChange(clamp(v)); }}
        onBlur={() => setDraft(null)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setDraft(null); onChange(clamp(value + (e.key === 'ArrowUp' ? 1 : -1) * step * (e.shiftKey ? 10 : 1))); }
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        }} />
      {suffix && <i>{suffix}</i>}
    </label>
  );
}

function Range({ label, value, min, max, step = 1, onChange, unit = '' }: { label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; unit?: string }) {
  return (
    <div className="range">
      <div className="range-top"><span>{label}</span><EditNum value={value} onChange={onChange} unit={unit} digits={step < 1 ? 2 : 0} /></div>
      <input type="range" className="slider" min={min} max={max} step={step} value={value} style={{ ['--p' as any]: `${((value - min) / (max - min)) * 100}%` }} onChange={(e) => onChange(+e.target.value)} />
    </div>
  );
}

function Color({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const none = value === 'none';
  const canPick = typeof (window as any).EyeDropper === 'function';
  return (
    <label className={`color${none ? ' none' : ''}`}>
      <input type="color" value={none || !value.startsWith('#') ? '#ffffff' : value.slice(0, 7)} onChange={(e) => onChange(e.target.value)} />
      <span style={{ background: none ? undefined : value }} />
      <input className="hex" value={value} onChange={(e) => onChange(e.target.value)} />
      {canPick && (
        <button type="button" className="eyedrop" title="Pick a colour from the screen"
          onClick={async (e) => { e.preventDefault(); try { const r = await new (window as any).EyeDropper().open(); onChange(r.sRGBHex); } catch { /* cancelled */ } }}>
          <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m14 7 3 3M5 19l9.5-9.5M17.5 3.5a2.1 2.1 0 0 1 3 3L18 9l-3-3z" /><path d="M5 19l-1 1" /></svg>
        </button>
      )}
    </label>
  );
}

function luminanceDark(hex: string) {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return false;
  const n = parseInt(hex.slice(1), 16);
  return ((n >> 16) & 255) * 0.299 + ((n >> 8) & 255) * 0.587 + (n & 255) * 0.114 < 110;
}

function Section({ title, children, right, id }: { title: string; children: React.ReactNode; right?: React.ReactNode; id?: string }) {
  const key = 'atelier-sec-' + (id ?? title);
  const [open, setOpen] = useState(() => { try { return localStorage.getItem(key) !== '0'; } catch { return true; } });
  const toggle = () => { setOpen(!open); try { localStorage.setItem(key, open ? '0' : '1'); } catch { /* private mode */ } };
  return (
    <section className={`ed-sec${open ? '' : ' closed'}`}>
      <div className="ed-sec-h">
        <button className="ed-sec-t" onClick={toggle} data-tip={open ? 'Collapse|اطوِ القسم' : 'Expand|افتح القسم'}><i>{open ? '▾' : '▸'}</i><span className="ed-title">{title}</span></button>
        {open && right}
      </div>
      {open && children}
    </section>
  );
}

/* ================= Shadow ================= */

function parseRgba(c: string): { hex: string; a: number } {
  const m = c.match(/rgba?\(([^)]+)\)/);
  if (m) {
    const [r, g, b, al] = m[1].split(',').map((v) => parseFloat(v));
    return { hex: '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''), a: isNaN(al) ? 1 : al };
  }
  return { hex: c.slice(0, 7), a: 1 };
}
const rgba = (hex: string, a: number) => { const n = parseInt(hex.slice(1), 16); return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.round(a * 100) / 100})`; };

function ShadowProps({ sel, patch, L }: { sel: Layer[]; patch: PatchFn; L: (e: string, a: string) => string }) {
  const ids = sel.map((l) => l.id);
  const sh = sel[0].shadow;
  const presets: [string, string, NonNullable<Layer['shadow']>][] = [
    ['Soft', 'ناعم', { x: 0, y: 10, blur: 30, color: 'rgba(0,0,0,0.28)' }],
    ['Hard', 'حاد', { x: 6, y: 6, blur: 0, color: 'rgba(0,0,0,0.85)' }],
    ['Long', 'طويل', { x: 18, y: 18, blur: 6, color: 'rgba(0,0,0,0.35)' }],
    ['Float', 'عائم', { x: 0, y: 26, blur: 46, color: 'rgba(0,0,0,0.32)' }],
    ['Glow', 'توهج', { x: 0, y: 0, blur: 28, color: 'rgba(255,200,80,0.9)' }],
    ['Outline', 'إطار', { x: 0, y: 0, blur: 2, color: 'rgba(0,0,0,0.9)' }],
  ];
  const set = (p: Partial<NonNullable<Layer['shadow']>>, key = '') => patch(ids, (l) => ({ shadow: { ...(l.shadow ?? presets[0][2]), ...p } }), key);
  const angle = sh ? Math.round((Math.atan2(sh.y, sh.x) * 180) / Math.PI) : 90;
  const dist = sh ? Math.round(Math.hypot(sh.x, sh.y)) : 10;
  const c = sh ? parseRgba(sh.color) : { hex: '#000000', a: 0.3 };
  return (
    <Section title={L('Shadow & glow', 'الظل والتوهج')} id="shadow" right={
      <label className="toggle sm"><input type="checkbox" checked={!!sh} onChange={(e) => patch(ids, { shadow: e.target.checked ? presets[0][2] : undefined })} /><i /></label>
    }>
      <div className="shadow-presets">
        {presets.map(([en, ar, p]) => (
          <button key={en} onClick={() => patch(ids, { shadow: p })} className={sh && JSON.stringify(sh) === JSON.stringify(p) ? 'on' : ''}>
            <span style={{ boxShadow: `${p.x / 3}px ${p.y / 3}px ${p.blur / 3}px ${p.color}` }} />{L(en, ar)}
          </button>
        ))}
      </div>
      {sh && <>
        <Range label={L('Angle', 'الزاوية')} value={angle} min={-180} max={180} unit="°" onChange={(v) => set({ x: Math.round(Math.cos((v * Math.PI) / 180) * dist * 10) / 10, y: Math.round(Math.sin((v * Math.PI) / 180) * dist * 10) / 10 }, 'sha')} />
        <Range label={L('Distance', 'المسافة')} value={dist} min={0} max={120} onChange={(v) => set({ x: Math.round(Math.cos((angle * Math.PI) / 180) * v * 10) / 10, y: Math.round(Math.sin((angle * Math.PI) / 180) * v * 10) / 10 }, 'shd')} />
        <Range label={L('Blur', 'التنعيم')} value={sh.blur} min={0} max={160} onChange={(blur) => set({ blur }, 'shb')} />
        <Range label={L('Opacity', 'الشفافية')} value={Math.round(c.a * 100)} min={0} max={100} unit="%" onChange={(v) => set({ color: rgba(c.hex, v / 100) }, 'sho')} />
        <div className="row"><span className="lbl">{L('Colour', 'اللون')}</span><Color value={c.hex} onChange={(hex) => set({ color: rgba(hex, c.a) }, 'shc')} /></div>
      </>}
    </Section>
  );
}

type PhotoJob = (l: ImageLayer, label: string, job: (b: Blob) => Promise<Blob | null>) => Promise<void>;
type PatchFn = (ids: string[], p: Partial<Layer> | ((l: Layer) => Partial<Layer>), key?: string) => void;

function Properties({ t, lang, doc, sel, patch, act, align, distribute, order, remove, duplicate, assets, setCropping, cropping, setEditing, meshEdit, setMeshEdit, shapeEdit, setShapeEdit, photoJob, working }: {
  photoJob: PhotoJob; working: string | null;
  t: Strings; lang: UILang; doc: Doc; sel: Layer[]; patch: PatchFn; act: (fn: (d: Doc) => Doc, key?: string) => void;
  align: (h: 'l' | 'c' | 'r' | 't' | 'm' | 'b') => void; distribute: (a: 'x' | 'y') => void; order: (d: 'up' | 'down' | 'top' | 'bottom') => void;
  remove: () => void; duplicate: () => void; assets: Record<string, Asset>; setCropping: (id: string | null) => void; cropping: string | null; setEditing: (id: string | null) => void;
  meshEdit: string | null; setMeshEdit: (id: string | null) => void;
  shapeEdit: string | null; setShapeEdit: (id: string | null) => void;
}) {
  const ar = lang === 'ar';
  const ids = sel.map((l) => l.id);
  const one = sel.length === 1 ? sel[0] : null;
  const L = (en: string, a: string) => (ar ? a : en);

  if (!sel.length) {
    return (
      <div className="ed-props">
        <Section title={L('Document', 'المستند')}>
          <div className="row"><span className="lbl">{L('Background', 'الخلفية')}</span><Color value={doc.bg} onChange={(bg) => act((d) => ({ ...d, bg }), 'bg')} /></div>
          <p className="hint">{Math.round(doc.W)} × {Math.round(doc.H)} · {doc.layers.length} {L('layers', 'طبقة')}</p>
          <p className="hint">{L('Tip: click a layer to edit it. Double-click text to type, double-click a photo to crop.', 'نصيحة: اضغط على طبقة لتعدلها. دبل كليك على النص لتكتب، وعلى الصورة لتقصها.')}</p>
        </Section>
      </div>
    );
  }

  const b = one ? layerBox(one) : union(sel.map(bounds))!;
  const setBox = (k: 'x' | 'y' | 'w' | 'h', v: number) => {
    if (one) {
      if (k === 'w' && one.type === 'image' && one.fit !== 'stretch') patch(ids, { w: v, h: (v * one.h) / one.w }, 'w');
      else if (k === 'h' && one.type === 'image' && one.fit !== 'stretch') patch(ids, { h: v, w: (v * one.w) / one.h }, 'h');
      else patch(ids, { [k]: v }, k);
    } else {
      const d = v - b[k];
      if (k === 'x' || k === 'y') patch(ids, (l) => ({ [k]: l[k] + d }), k);
    }
  };

  const AlignBtn = ({ h, path }: { h: 'l' | 'c' | 'r' | 't' | 'm' | 'b'; path: string }) => (
    <button onClick={() => align(h)} title={h}><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d={path} /></svg></button>
  );

  return (
    <div className="ed-props">
      <Section title={one ? one.name : `${sel.length} ${L('layers', 'طبقات')}`} right={
        <div className="mini">
          <button onClick={duplicate} title="Duplicate (Ctrl+D)"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3" /></svg></button>
          <button onClick={() => order('top')} title="Bring to front (Ctrl+Shift+])"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 19V5m-6 6 6-6 6 6" /></svg></button>
          <button onClick={() => order('bottom')} title="Send to back (Ctrl+Shift+[)"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 5v14m-6-6 6 6 6-6" /></svg></button>
          <button onClick={remove} title="Delete">{Icon.trash}</button>
        </div>
      }>
        <div className="align-row">
          <AlignBtn h="l" path="M4 3h2v18H4zM8 7h12v4H8zM8 13h8v4H8z" />
          <AlignBtn h="c" path="M11 3h2v18h-2zM5 7h14v4H5zM7 13h10v4H7z" />
          <AlignBtn h="r" path="M18 3h2v18h-2zM4 7h12v4H4zM8 13h8v4H8z" />
          <AlignBtn h="t" path="M3 4h18v2H3zM7 8h4v12H7zM13 8h4v8h-4z" />
          <AlignBtn h="m" path="M3 11h18v2H3zM7 5h4v14H7zM13 7h4v10h-4z" />
          <AlignBtn h="b" path="M3 18h18v2H3zM7 4h4v12H7zM13 8h4v8h-4z" />
          {sel.length >= 3 && <>
            <button onClick={() => distribute('x')} title="Distribute horizontally"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M3 4h2v16H3zM19 4h2v16h-2zM9 8h6v8H9z" /></svg></button>
            <button onClick={() => distribute('y')} title="Distribute vertically"><svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M4 3h16v2H4zM4 19h16v2H4zM8 9h8v6H8z" /></svg></button>
          </>}
        </div>
        <p className="hint small">{sel.length > 1 ? L('Aligns to the selection', 'محاذاة بالنسبة للتحديد') : L('Aligns to the page', 'محاذاة بالنسبة للصفحة')}</p>
        <div className="grid2">
          <Num label="X" value={b.x} onChange={(v) => setBox('x', v)} />
          <Num label="Y" value={b.y} onChange={(v) => setBox('y', v)} />
          {one && <Num label="W" value={b.w} min={1} onChange={(v) => setBox('w', v)} />}
          {one && one.type !== 'text' && <Num label="H" value={b.h} min={1} onChange={(v) => setBox('h', v)} />}
          {one && <Num label="↻" value={one.rot} step={1} suffix="°" onChange={(v) => patch(ids, { rot: v }, 'rot')} />}
        </div>
        <Range label={L('Opacity', 'الشفافية')} value={Math.round((one?.opacity ?? sel[0].opacity) * 100)} min={0} max={100} unit="%" onChange={(v) => patch(ids, { opacity: v / 100 }, 'op')} />
        <div className="row"><span className="lbl">{L('Blend', 'الدمج')}</span>
          <select value={sel[0].blend} onChange={(e) => patch(ids, { blend: e.target.value as Blend })}>
            {BLENDS.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </div>
      </Section>

      <MaskProps sel={sel} patch={patch} L={L} shapeEdit={shapeEdit} setShapeEdit={setShapeEdit} />

      {one?.type === 'text' && <TextProps l={one} patch={patch} L={L} edit={() => setEditing(one.id)} />}
      {one?.type === 'image' && <MagicProps l={one} L={L} lang={lang} photoJob={photoJob} working={working} />}
      {one?.type === 'image' && <ImageProps l={one} patch={patch} L={L} asset={assets[one.asset]} assets={assets} cropping={cropping === one.id} setCropping={setCropping} />}
      {one && (one.type === 'rect' || one.type === 'ellipse' || one.type === 'line') && <ShapeProps l={one} patch={patch} L={L} />}
      {one?.type === 'svg' && <SvgProps l={one as SvgLayer} patch={patch} L={L} meshEdit={meshEdit} setMeshEdit={setMeshEdit} />}

      <ShadowProps sel={sel} patch={patch} L={L} />
    </div>
  );
}

function TextProps({ l, patch, L, edit }: { l: TextLayer; patch: PatchFn; L: (e: string, a: string) => string; edit: () => void }) {
  const ids = [l.id];
  const custom = useCustomFonts();
  const fontInput = useRef<HTMLInputElement>(null);
  const ai = useAi();
  const ar = L('en', 'ar') === 'ar';
  return (
    <Section title={L('Text', 'النص')} right={<span className="text-acts"><span className="rw-inline"><RewriteMenu ai={ai} lang={ar ? 'ar' : 'en'} text={l.text} onResult={(text) => patch(ids, { text })} /></span><button className="chip xs" onClick={edit}>{L('Edit text', 'عدّل النص')}</button></span>}>
      <div className="row">
        <select className="wide" value={l.family} onChange={(e) => {
          if (e.target.value === '__upload') { fontInput.current?.click(); return; }
          patch(ids, { family: e.target.value });
        }} style={{ fontFamily: `'${l.family}'`, flex: 1 }}>
          {custom.length > 0 && <optgroup label={L('Your fonts', 'خطوطك')}>{custom.map((f) => <option key={f} value={f} style={{ fontFamily: `'${f}'` }}>{f}</option>)}</optgroup>}
          <optgroup label={L('Built-in', 'مدمجة')}>{FONT_FAMILIES.map((f) => <option key={f} value={f} style={{ fontFamily: `'${f}'` }}>{f}</option>)}</optgroup>
          {!custom.includes(l.family) && !FONT_FAMILIES.includes(l.family) && <option value={l.family}>{l.family}</option>}
          <option value="__upload">{L('＋ Upload font…', '＋ ارفع خط…')}</option>
        </select>
        <input ref={fontInput} type="file" accept=".ttf,.otf,.woff,.woff2" multiple hidden onChange={async (e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          const { added, failed } = await addFontFiles(files);
          if (added[0]) patch(ids, { family: added[0] });
          if (failed.length) alert(L('Could not load: ', 'ما قدرنا نحمّل: ') + failed.join(', '));
        }} />
      </div>
      <div className="grid2">
        <select value={l.weight} onChange={(e) => patch(ids, { weight: +e.target.value })}>
          {WEIGHTS.map((w) => <option key={w} value={w}>{w}</option>)}
        </select>
        <Num label={L('Size', 'الحجم')} value={l.size} min={2} step={0.5} onChange={(size) => patch(ids, { size }, 'size')} />
        <Num label={L('Line', 'السطر')} value={l.lh} min={0.6} step={0.05} onChange={(lh) => patch(ids, { lh }, 'lh')} />
        <Num label={L('Track', 'التباعد')} value={l.tracking} step={0.01} onChange={(tracking) => patch(ids, { tracking }, 'tr')} />
      </div>
      <div className="row"><span className="lbl">{L('Colour', 'اللون')}</span><Color value={l.color} onChange={(color) => patch(ids, { color }, 'tc')} /></div>
      <div className="toggles">
        {(['left', 'center', 'right'] as const).map((a) => (
          <button key={a} className={l.align === a ? 'on' : ''} onClick={() => patch(ids, { align: a })} title={a}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d={a === 'left' ? 'M4 5h16v2H4zM4 9h10v2H4zM4 13h16v2H4zM4 17h10v2H4z' : a === 'center' ? 'M4 5h16v2H4zM7 9h10v2H7zM4 13h16v2H4zM7 17h10v2H7z' : 'M4 5h16v2H4zM10 9h10v2H10zM4 13h16v2H4zM10 17h10v2H10z'} /></svg>
          </button>
        ))}
        <span className="sep" />
        <button className={l.italic ? 'on' : ''} onClick={() => patch(ids, { italic: !l.italic })}><i style={{ fontFamily: 'serif', fontSize: 16 }}>I</i></button>
        <button className={l.upper ? 'on' : ''} onClick={() => patch(ids, { upper: !l.upper })} style={{ fontSize: 11, fontWeight: 700 }}>AA</button>
      </div>
    </Section>
  );
}

function ImageProps({ l, patch, L, asset, assets, cropping, setCropping }: { l: ImageLayer; patch: PatchFn; L: (e: string, a: string) => string; asset?: Asset; assets: Record<string, Asset>; cropping: boolean; setCropping: (id: string | null) => void }) {
  const ids = [l.id];
  const f = l.filters;
  const setF = (k: keyof typeof f, v: number) => patch(ids, { filters: { ...f, [k]: v } }, `f-${k}`);
  const changed = JSON.stringify(f) !== JSON.stringify(NO_FILTERS);
  const PRESETS: [string, Partial<typeof f>][] = [
    [L('Original', 'أصلي'), {}],
    [L('Punch', 'حيوي'), { contrast: 118, saturate: 125, brightness: 103 }],
    [L('Mono', 'أبيض/أسود'), { grayscale: 100, contrast: 112 }],
    [L('Warm', 'دافئ'), { sepia: 22, saturate: 115, brightness: 104 }],
    [L('Cool', 'بارد'), { hue: -12, saturate: 90, brightness: 104 }],
    [L('Fade', 'باهت'), { contrast: 82, brightness: 110, saturate: 80 }],
    [L('Blueprint', 'بلوبرنت'), { invert: 100, hue: 180, saturate: 160 }],
  ];
  return (
    <>
      <Section title={L('Image', 'الصورة')}>
        <div className="toggles">
          {(['cover', 'contain', 'stretch'] as const).map((m) => (
            <button key={m} className={l.fit === m ? 'on' : ''} onClick={() => patch(ids, { fit: m })}>{m === 'cover' ? L('Fill', 'تعبئة') : m === 'contain' ? L('Fit', 'احتواء') : L('Stretch', 'مط')}</button>
          ))}
        </div>
        <div className="toggles">
          <button className={cropping ? 'on' : ''} disabled={l.fit !== 'cover'} onClick={() => setCropping(cropping ? null : l.id)}>{Icon.crop}<span>{L('Crop', 'قص')}</span></button>
          <button className={l.flipX ? 'on' : ''} onClick={() => patch(ids, { flipX: !l.flipX })} title="Flip horizontal">⇋</button>
          <button className={l.flipY ? 'on' : ''} onClick={() => patch(ids, { flipY: !l.flipY })} title="Flip vertical">⇵</button>
          <button onClick={() => asset && patch(ids, { h: (l.w * asset.h) / asset.w, crop: { zoom: 1, x: 0, y: 0 } })} title={L('Original proportions', 'النسبة الأصلية')}>1:1</button>
        </div>
        {l.fit === 'cover' && <Range label={L('Zoom', 'تكبير')} value={l.crop.zoom} min={1} max={6} step={0.05} unit="×" onChange={(zoom) => patch(ids, { crop: { ...l.crop, zoom } }, 'cz')} />}
        <Range label={L('Corner radius', 'تدوير الزوايا')} value={l.radius} min={0} max={Math.min(l.w, l.h) / 2} onChange={(radius) => patch(ids, { radius }, 'rad')} />
        <div className="row"><span className="lbl">{L('Replace', 'استبدال')}</span>
          <select value={l.asset} onChange={(e) => patch(ids, { asset: e.target.value, name: assets[e.target.value]?.name ?? l.name })}>
            {Object.values(assets).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </div>
      </Section>
      <Section title={L('Adjustments', 'التعديلات')} right={changed ? <button className="chip xs" onClick={() => patch(ids, { filters: { ...NO_FILTERS } })}>{L('Reset', 'إعادة')}</button> : undefined}>
        <div className="presets">
          {PRESETS.map(([name, p]) => (
            <button key={name} onClick={() => patch(ids, { filters: { ...NO_FILTERS, ...p } })}>
              <span style={{ backgroundImage: asset ? `url(${asset.thumb})` : undefined, filter: Object.keys(p).length ? Object.entries({ ...NO_FILTERS, ...p }).map(([k, v]) => k === 'hue' ? `hue-rotate(${v}deg)` : k === 'blur' ? '' : `${k}(${v}%)`).join(' ') : undefined }} />
              {name}
            </button>
          ))}
        </div>
        <Range label={L('Brightness', 'السطوع')} value={f.brightness} min={0} max={200} unit="%" onChange={(v) => setF('brightness', v)} />
        <Range label={L('Contrast', 'التباين')} value={f.contrast} min={0} max={200} unit="%" onChange={(v) => setF('contrast', v)} />
        <Range label={L('Saturation', 'التشبع')} value={f.saturate} min={0} max={300} unit="%" onChange={(v) => setF('saturate', v)} />
        <Range label={L('Hue', 'تدرج اللون')} value={f.hue} min={-180} max={180} unit="°" onChange={(v) => setF('hue', v)} />
        <Range label={L('Grayscale', 'رمادي')} value={f.grayscale} min={0} max={100} unit="%" onChange={(v) => setF('grayscale', v)} />
        <Range label={L('Sepia', 'سيبيا')} value={f.sepia} min={0} max={100} unit="%" onChange={(v) => setF('sepia', v)} />
        <Range label={L('Invert', 'عكس')} value={f.invert} min={0} max={100} unit="%" onChange={(v) => setF('invert', v)} />
        <Range label={L('Blur', 'تمويه')} value={f.blur} min={0} max={40} step={0.5} onChange={(v) => setF('blur', v)} />
      </Section>
      <Section title={L('Border', 'الإطار')}>
        <div className="row"><span className="lbl">{L('Colour', 'اللون')}</span><Color value={l.stroke?.color ?? '#111111'} onChange={(color) => patch(ids, { stroke: { width: l.stroke?.width ?? 2, color } }, 'sc')} /></div>
        <Range label={L('Width', 'السماكة')} value={l.stroke?.width ?? 0} min={0} max={30} onChange={(width) => patch(ids, { stroke: { color: l.stroke?.color ?? '#111111', width } }, 'sw')} />
      </Section>
    </>
  );
}

function ShapeProps({ l, patch, L }: { l: ShapeLayer; patch: PatchFn; L: (e: string, a: string) => string }) {
  const ids = [l.id];
  return (
    <Section title={L('Shape', 'الشكل')}>
      {l.type !== 'line' && <div className="row"><span className="lbl">{L('Fill', 'التعبئة')}</span><Color value={l.gradient ? l.gradient[1] : l.fill} onChange={(fill) => patch(ids, { fill, gradient: undefined }, 'fill')} />
        <button className="chip xs" onClick={() => patch(ids, { fill: 'none', gradient: undefined })}>∅</button></div>}
      <div className="row"><span className="lbl">{L('Stroke', 'الخط')}</span><Color value={l.stroke} onChange={(stroke) => patch(ids, { stroke, strokeW: l.strokeW || 2 }, 'stroke')} /></div>
      <Range label={L('Stroke width', 'سماكة الخط')} value={l.strokeW} min={0} max={40} step={0.5} onChange={(strokeW) => patch(ids, { strokeW }, 'sw')} />
      <label className="toggle sm"><input type="checkbox" checked={!!l.dashed} onChange={(e) => patch(ids, { dashed: e.target.checked })} /><i /><span>{L('Dashed', 'متقطع')}</span></label>
      {l.type === 'rect' && <Range label={L('Corner radius', 'تدوير الزوايا')} value={l.radius} min={0} max={Math.min(l.w, l.h) / 2} onChange={(radius) => patch(ids, { radius }, 'rad')} />}
    </Section>
  );
}

/* ================= Elements: colour, weight, deform ================= */

const WARP_LABEL: Record<WarpKind, [string, string, string]> = {
  none: ['None', 'بدون', 'M3 12h18'],
  arc: ['Arc', 'قوس', 'M3 16 Q12 4 21 16'],
  arch: ['Arch', 'عقد', 'M4 20 V12 Q12 2 20 12 V20'],
  wave: ['Wave', 'موجة', 'M2 12 Q7 4 12 12 T22 12'],
  bulge: ['Bulge', 'انتفاخ', 'M4 6 Q12 0 20 6 Q24 12 20 18 Q12 24 4 18 Q0 12 4 6'],
  twist: ['Twist', 'لف', 'M5 5 Q19 5 12 12 Q5 19 19 19'],
  circle: ['Ring', 'دائرة', 'M12 3 A9 9 0 1 1 11.9 3'],
  spiral: ['Spiral', 'حلزون', 'M12 12 m0 -2 a2 2 0 1 1 -2 2 a4 4 0 1 1 4 4 a6 6 0 1 1 -6 -6 a8 8 0 1 1 8 8'],
  free: ['Free', 'حر', 'M4 4 L20 6 L18 20 L5 17 Z M4 4 L18 20 M20 6 L5 17'],
};

function SvgProps({ l, patch, L, meshEdit, setMeshEdit }: { l: SvgLayer; patch: PatchFn; L: (e: string, a: string) => string; meshEdit: string | null; setMeshEdit: (id: string | null) => void }) {
  const ids = [l.id];
  const w = l.warp ?? { kind: 'none' as WarpKind, amount: 0 };
  const setWarp = (next: Warp, key = '') => {
    const box = rewarpBox(svgSource(l), { x: l.x, y: l.y, w: l.w, h: l.h }, l.warp, next);
    patch(ids, { warp: next, ...box } as Partial<SvgLayer>, key);
  };
  const isSpiral = w.kind === 'spiral', isRing = w.kind === 'circle';
  return (
    <>
      <Section title={L('Element', 'الرمز')}>
        <div className="row"><span className="lbl">{L('Colour', 'اللون')}</span><Color value={l.color} onChange={(color) => patch(ids, { color } as Partial<SvgLayer>, 'svgc')} /></div>
        <Range label={L('Line weight', 'سماكة الخط')} value={Math.round((l.weight ?? 1) * 100)} min={20} max={400} unit="%" onChange={(v) => patch(ids, { weight: v / 100 } as Partial<SvgLayer>, 'svgw')} />
        <p className="hint small">{L('Drag any handle to stretch freely. Shift keeps the proportions.', 'اسحب أي مقبض لتمط بحرية. Shift بيثبت النسبة.')}</p>
      </Section>
      <Section title={L('Deform', 'تشويه')} right={w.kind !== 'none' ? <button className="chip xs" onClick={() => { setWarp({ kind: 'none', amount: 0 }); setMeshEdit(null); }}>{L('Reset', 'إعادة')}</button> : undefined}>
        <div className="warp-grid">
          {WARP_KINDS.map((k) => (
            <button key={k} className={w.kind === k ? 'on' : ''} title={L(WARP_LABEL[k][0], WARP_LABEL[k][1])}
              onClick={() => {
                const amount = k === 'spiral' ? 0.5 : k === 'circle' ? 0.6 : k === 'free' ? 0 : k === 'none' ? 0 : 0.5;
                setWarp({ kind: k, amount, mesh: k === 'free' ? (l.warp?.mesh ?? emptyMesh()) : undefined });
                setMeshEdit(k === 'free' ? l.id : null);
              }}>
              <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={WARP_LABEL[k][2]} /></svg>
              <span>{L(WARP_LABEL[k][0], WARP_LABEL[k][1])}</span>
            </button>
          ))}
        </div>
        {w.kind !== 'none' && w.kind !== 'free' && (
          <Range label={isSpiral ? L('Turns', 'عدد اللفات') : isRing ? L('Wrap', 'نسبة الالتفاف') : L('Strength', 'القوة')}
            value={isSpiral ? Math.round(w.amount * 300) / 100 : Math.round(w.amount * 100)}
            min={isSpiral ? 0.2 : -100} max={isSpiral ? 3 : 100} step={isSpiral ? 0.05 : 1} unit={isSpiral ? '' : '%'}
            onChange={(v) => setWarp({ ...w, amount: isSpiral ? v / 3 : v / 100 }, 'warp')} />
        )}
        {w.kind === 'free' && (
          <div className="toggles">
            <button className={meshEdit === l.id ? 'on' : ''} onClick={() => setMeshEdit(meshEdit === l.id ? null : l.id)}>{L('Edit points', 'عدّل النقاط')}</button>
            <button onClick={() => setWarp({ ...w, mesh: emptyMesh() })}>{L('Flatten', 'ارجعها مستوية')}</button>
          </div>
        )}
        <p className="hint small">{w.kind === 'free' ? L('Drag the blue points on the canvas to bend the shape any way you like.', 'اسحب النقاط الزرقاء على اللوح لتلوي الشكل زي ما بدك.') : L('Spiral turns a straight arrow into a coil; Ring wraps it around a circle.', 'الحلزون بحوّل السهم المستقيم للولب، والدائرة بتلفه حوالين دائرة.')}</p>
      </Section>
    </>
  );
}

/* ================= Brush ================= */

function BrushOptions({ tool, brush, setBrush, lang }: { tool: Tool; brush: { size: number; color: string; opacity: number; hardness: number }; setBrush: (b: typeof brush) => void; lang: UILang }) {
  const ar = lang === 'ar';
  const colors = ['#111111', '#ffffff', '#ff5a36', '#2f7bff', '#3d6b3a', '#c4552d', '#ffd23f', '#8e44ad'];
  return (
    <section className="ed-sec brush-opts">
      <div className="ed-sec-h"><span className="ed-title">{tool === 'brush' ? (ar ? 'الفرشاة' : 'Brush') : (ar ? 'الممحاة' : 'Eraser')}</span><span className="hint small">[ ] {ar ? 'للحجم' : 'size'}</span></div>
      <Range label={ar ? 'الحجم' : 'Size'} value={brush.size} min={1} max={300} onChange={(size) => setBrush({ ...brush, size })} />
      <Range label={ar ? 'الشفافية' : 'Opacity'} value={Math.round(brush.opacity * 100)} min={1} max={100} unit="%" onChange={(v) => setBrush({ ...brush, opacity: v / 100 })} />
      <Range label={ar ? 'الحدّة' : 'Hardness'} value={Math.round(brush.hardness * 100)} min={0} max={100} unit="%" onChange={(v) => setBrush({ ...brush, hardness: v / 100 })} />
      {tool === 'brush' && <>
        <div className="row"><span className="lbl">{ar ? 'اللون' : 'Colour'}</span><Color value={brush.color} onChange={(color) => setBrush({ ...brush, color })} /></div>
        <div className="brush-swatches">{colors.map((c) => <button key={c} className={brush.color === c ? 'on' : ''} style={{ background: c }} onClick={() => setBrush({ ...brush, color: c })} />)}</div>
      </>}
      <p className="hint small">{tool === 'brush'
        ? (ar ? 'الفرشاة بترسم على طبقة رسم خاصة فوق الطبقة المحددة.' : 'The brush paints on its own paint layer above the selected layer.')
        : (ar ? 'على الصور والأشكال الممحاة بتعمل قناع وما بتحذف إشي. Alt لترجيع المنطقة.' : 'On photos and shapes the eraser paints a mask — nothing is deleted. Hold Alt to bring areas back.')}</p>
    </section>
  );
}

/* ================= Masks ================= */

function MaskProps({ sel, patch, L, shapeEdit, setShapeEdit }: { sel: Layer[]; patch: PatchFn; L: (e: string, a: string) => string; shapeEdit: string | null; setShapeEdit: (id: string | null) => void }) {
  const ids = sel.map((l) => l.id);
  const m = sel[0].mask ?? { shape: 'none' as MaskShape };
  const setMask = (p: Partial<NonNullable<Layer['mask']>>, key = '') =>
    patch(ids, (l) => ({ mask: { ...(l.mask ?? { shape: 'none' as MaskShape }), ...p } }), key);
  const dirs: [FadeDir, string][] = [['bottom', '↓'], ['top', '↑'], ['right', '→'], ['left', '←'], ['radial', '◎']];
  return (
    <Section title={L('Mask', 'القناع')} right={
      <label className="toggle sm" title={L('Clip to layer below (Ctrl+Alt+G)', 'قص على الطبقة اللي تحتها (Ctrl+Alt+G)')}>
        <span className="hint small">{L('Clip ↓', 'قص ↓')}</span>
        <input type="checkbox" checked={!!sel[0].clip} onChange={(e) => patch(ids, { clip: e.target.checked })} /><i />
      </label>
    }>
      <div className="mask-grid">
        {MASK_SHAPES.map((sh) => (
          <button key={sh} className={m.shape === sh ? 'on' : ''} title={sh} onClick={() => setMask({ shape: sh })}>
            {sh === 'none'
              ? <svg viewBox="0 0 24 24" width="20" height="20"><rect x="2" y="2" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeDasharray="3 2" /></svg>
              : <svg viewBox="-1 -1 26 26" width="20" height="20"><path d={maskIcon(sh)} fill="currentColor" /></svg>}
          </button>
        ))}
      </div>
      <div className="free-shape">
        <button className={`btn ${m.shape === 'custom' ? 'primary' : 'ghost'} wide`} disabled={sel.length !== 1}
          data-tip={L('Free shape|Move every corner and edge of this frame: flowing, triangular, half-round — anything.', 'شكل حر|حرّك كل زاوية وكل ضلع لهاد الإطار: انسيابي، مثلث، نص دائرة… أي شكل.')}
          onClick={() => {
            if (m.shape !== 'custom') { const s0 = shapeToPoints(m.shape); setMask({ shape: 'custom', points: s0.pts, smooth: s0.smooth }); }
            setShapeEdit(shapeEdit === sel[0].id ? null : sel[0].id);
          }}>
          ✎ {shapeEdit === sel[0].id ? L('Done editing points', 'خلصت تعديل النقاط') : L('Free shape — edit points', 'شكل حر — عدّل النقاط')}
        </button>
        {m.shape === 'custom' && (
          <div className="toggles">
            <button className={!m.smooth ? 'on' : ''} onClick={() => setMask({ smooth: false })}>{L('Sharp corners', 'زوايا حادة')}</button>
            <button className={m.smooth ? 'on' : ''} onClick={() => setMask({ smooth: true })}>{L('Smooth curves', 'منحنيات ناعمة')}</button>
          </div>
        )}
        {shapeEdit === sel[0].id && <p className="hint small">{L('Drag the white points. Click + on an edge to add a point, double-click a point to remove it. Shift snaps to edges.', 'اسحب النقاط البيضا. اضغط + على أي ضلع لتضيف نقطة، ودبل كليك على نقطة لتحذفها. Shift للمحاذاة.')}</p>}
      </div>
      {m.shape === 'rounded' && <Range label={L('Corner radius', 'تدوير الزوايا')} value={m.radius ?? 0} min={0} max={Math.min(sel[0].w, sel[0].h) / 2} onChange={(radius) => setMask({ radius }, 'mrad')} />}
      <div className="row">
        <span className="lbl">{L('Fade', 'تلاشي')}</span>
        <div className="toggles">
          <button className={!m.fade ? 'on' : ''} onClick={() => setMask({ fade: undefined })}>∅</button>
          {dirs.map(([d, icon]) => (
            <button key={d} className={m.fade?.dir === d ? 'on' : ''} onClick={() => setMask({ fade: { dir: d, amount: m.fade?.amount ?? 0.4 } })}>{icon}</button>
          ))}
        </div>
      </div>
      {m.fade && <Range label={L('Fade length', 'طول التلاشي')} value={Math.round(m.fade.amount * 100)} min={2} max={100} unit="%" onChange={(v) => setMask({ fade: { ...m.fade!, amount: v / 100 } }, 'mfade')} />}
      {m.bitmap && <button className="chip xs" onClick={() => setMask({ bitmap: undefined })}>{L('Clear painted mask', 'امسح القناع المرسوم')}</button>}
      <p className="hint small">{L('Tip: the eraser (B → X) paints a soft mask on photos without deleting pixels.', 'نصيحة: الممحاة بترسم قناع ناعم على الصور بدون ما تحذف شي منها.')}</p>
    </Section>
  );
}


const PLAN_COLOURS = ['#e9c9a1', '#cfe0c3', '#bcd4e6', '#f2d0c4', '#e6dcef', '#f3e6b5', '#d9d9d9', '#9fc5b8'];

function PixelOptions({ tool, pix, setPix, lang }: { tool: Tool; pix: { color: string; tol: number; gap: boolean; wandTol: number }; setPix: (p: { color: string; tol: number; gap: boolean; wandTol: number }) => void; lang: UILang }) {
  const ar = lang === 'ar';
  return (
    <section className="ed-sec brush-opts">
      <div className="ed-sec-h"><span className="ed-title">{tool === 'fill' ? (ar ? 'سطل التلوين' : 'Paint bucket') : (ar ? 'الممحاة السحرية' : 'Magic eraser')}</span></div>
      {tool === 'fill' && <>
        <div className="brush-swatches">
          {PLAN_COLOURS.map((c) => <button key={c} className={pix.color === c ? 'on' : ''} style={{ background: c }} onClick={() => setPix({ ...pix, color: c })} title={c} />)}
        </div>
        <div className="row"><span className="lbl">{ar ? 'اللون' : 'Colour'}</span><Color value={pix.color} onChange={(color) => setPix({ ...pix, color })} /></div>
        <Range label={ar ? 'الحساسية' : 'Tolerance'} value={pix.tol} min={5} max={120} onChange={(tol) => setPix({ ...pix, tol })} />
        <label className="row check"><input type="checkbox" checked={pix.gap} onChange={(e) => setPix({ ...pix, gap: e.target.checked })} />{ar ? 'سكّر الفتحات الصغيرة (الأبواب)' : 'Close small gaps (doors)'}</label>
      </>}
      {tool === 'wand' && <Range label={ar ? 'الحساسية' : 'Tolerance'} value={pix.wandTol} min={5} max={120} onChange={(wandTol) => setPix({ ...pix, wandTol })} />}
      <p className="hint small">{tool === 'fill'
        ? (ar ? 'اضغط داخل أي غرفة بالمخطط لتلوينها. الخطوط والملمس بيضلوا ظاهرين. Ctrl+Z للتراجع.' : 'Click inside a room of a plan to colour it. Lines and texture stay visible. Ctrl+Z to undo.')
        : (ar ? 'اضغط على خلفية أو سماء لتمسحها وتصير شفافة.' : 'Click a background or sky to erase it to transparent.')}</p>
    </section>
  );
}

function MagicProps({ l, L, lang, photoJob, working }: { l: ImageLayer; L: (e: string, a: string) => string; lang: UILang; photoJob: PhotoJob; working: string | null }) {
  const [ink, setInk] = useState('#1d2a44');
  const busy = (k: string) => (working === k ? ' busy' : '');
  return (
    <Section id="magic" title={L('Magic tools', 'أدوات سحرية')}>
      <div className="magic-grid">
        <button className={'magic' + busy('paper')} disabled={!!working} onClick={() => photoJob(l, 'paper', (b) => removePaper(b))} data-tip={L('Remove white background|The paper behind a plan, section or sketch becomes transparent — lines stay crisp.', 'شيل الخلفية البيضاء|ورق المخطط أو المقطع بيصير شفاف والخطوط بتضل واضحة.')}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7"><path d="M4 4h6v6H4zM14 14h6v6h-6z" /><path d="M14 4h6v6h-6zM4 14h6v6H4z" strokeDasharray="2 2" /></svg>
          <span>{L('Remove white', 'شيل الأبيض')}</span></button>
        <button className={'magic' + busy('enhance')} disabled={!!working} onClick={() => photoJob(l, 'enhance', autoEnhance)} data-tip={L('Auto enhance|Fixes dull or grey renders: levels and colour.', 'تحسين تلقائي|بيصلّح الرندر الباهت: الإضاءة والألوان.')}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" /><circle cx="12" cy="12" r="3" /></svg>
          <span>{L('Auto enhance', 'تحسين تلقائي')}</span></button>
        <button className={'magic' + busy('sketch')} disabled={!!working} onClick={() => photoJob(l, 'sketch', (b) => sketchLook(b))} data-tip={L('Sketch look|Turns a render or photo into a pencil drawing.', 'شكل سكتش|بيحوّل الرندر أو الصورة لرسمة رصاص.')}>
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><path d="m15 4 5 5L9 20H4v-5z" /><path d="m13 6 5 5" /></svg>
          <span>{L('Sketch look', 'شكل سكتش')}</span></button>
      </div>
      <div className="row"><span className="lbl">{L('Line colour', 'لون الخطوط')}</span>
        <Color value={ink} onChange={setInk} />
        <button className="chip xs" disabled={!!working} onClick={() => photoJob(l, 'ink', (b) => removePaper(b, { ink }))} data-tip={L('Recolour lines|Removes the paper and paints every line in this colour (great for site plans and diagrams).', 'لوّن الخطوط|بيشيل الورق وبيلوّن كل الخطوط بهاللون (ممتاز للمواقع والدياغرامات).')}>{L('Apply', 'طبّق')}</button>
      </div>
      <div className="lbl block">{L('Replace sky (renders)', 'بدّل السماء (للرندر)')}</div>
      <div className="sky-row">
        {SKIES.map((s) => (
          <button key={s.id} disabled={!!working} className={'sky' + busy('sky-' + s.id)} title={lang === 'ar' ? s.ar : s.en}
            style={{ background: `linear-gradient(${s.stops.map(([t, c]) => `${c} ${t * 100}%`).join(', ')})` }}
            onClick={() => photoJob(l, 'sky-' + s.id, (b) => replaceSky(b, s.id))}><span>{lang === 'ar' ? s.ar : s.en}</span></button>
        ))}
      </div>
      <p className="hint small">{L('Paint bucket (G) colours plan rooms · Magic eraser (W) clears a background. Ctrl+Z undoes any of these.', 'سطل التلوين (G) للغرف · الممحاة السحرية (W) للخلفيات. Ctrl+Z بيرجّع أي تعديل.')}</p>
    </Section>
  );
}
