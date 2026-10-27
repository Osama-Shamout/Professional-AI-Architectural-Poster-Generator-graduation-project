// Layer document model for the free editor (Photopea / Canva style).
import type { Layout, TextRun } from '../types';
import { uid } from '../lib/images';
import { wrap } from '../lib/text';
import type { Fade, MaskShape } from '../lib/shapes';
import { warpSvg } from './warp';

export type Blend = 'normal' | 'multiply' | 'screen' | 'overlay' | 'darken' | 'lighten' | 'soft-light' | 'difference' | 'luminosity';
export const BLENDS: Blend[] = ['normal', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'soft-light', 'difference', 'luminosity'];

export interface Filters {
  brightness: number; // 100 = none
  contrast: number;
  saturate: number;
  hue: number; // deg
  blur: number; // layout units
  grayscale: number; // 0-100
  sepia: number;
  invert: number;
}
export const NO_FILTERS: Filters = { brightness: 100, contrast: 100, saturate: 100, hue: 0, blur: 0, grayscale: 0, sepia: 0, invert: 0 };

export interface Shadow { x: number; y: number; blur: number; color: string }

/** Non-destructive layer mask: a shape, a soft fade and/or a painted alpha bitmap (eraser). */
export interface Mask {
  shape: MaskShape;
  radius?: number;
  /** Free-shape points (0–1 of the layer box) when shape is 'custom'. */
  points?: { x: number; y: number }[];
  smooth?: boolean;
  fade?: Fade;
  /** PNG data URL; white = visible, transparent = hidden. Same aspect as the layer. */
  bitmap?: string;
}

interface Base {
  id: string;
  name: string;
  x: number; y: number; w: number; h: number;
  rot: number; // degrees, around centre
  opacity: number; // 0-1
  blend: Blend;
  visible: boolean;
  locked: boolean;
  shadow?: Shadow;
  mask?: Mask;
  /** Photoshop-style clipping mask: show only where the layer below is visible. */
  clip?: boolean;
  groupId?: string;
  /** Template area this layer was created from ('bg' for the template background). */
  slotOf?: string;
}

export interface ImageLayer extends Base {
  type: 'image';
  asset: string;
  fit: 'cover' | 'contain' | 'stretch';
  crop: { zoom: number; x: number; y: number };
  filters: Filters;
  flipX: boolean; flipY: boolean;
  radius: number;
  stroke?: { color: string; width: number };
  /** Placeholder from a template: drop an image on it to replace. */
  slot?: boolean;
}

export interface TextLayer extends Base {
  type: 'text';
  text: string;
  family: string;
  weight: number;
  italic: boolean;
  size: number;
  color: string;
  align: 'left' | 'center' | 'right';
  lh: number;
  tracking: number; // em
  upper: boolean;
  slot?: boolean;
}

export interface ShapeLayer extends Base {
  type: 'rect' | 'ellipse' | 'line';
  fill: string; // 'none' allowed
  gradient?: [string, string];
  stroke: string;
  strokeW: number;
  radius: number;
  dashed?: boolean;
}

/** Freehand brush strokes, stored as a transparent PNG covering the layer box. */
export interface PaintLayer extends Base {
  type: 'paint';
  bitmap: string;
}

/** Vector element (north arrow, scale bar, icons…), recolourable. */
export interface SvgLayer extends Base {
  type: 'svg';
  svg: string; // markup using currentColor
  color: string;
  /** Line weight multiplier for stroked elements. */
  weight?: number;
  warp?: import('./warp').Warp;
}

export type Layer = ImageLayer | TextLayer | ShapeLayer | PaintLayer | SvgLayer;

export interface Doc {
  W: number; H: number; bg: string; layers: Layer[];
  guides?: { x: number[]; y: number[] };
  groups?: Record<string, { name: string; collapsed?: boolean }>;
  /** Set when the board came from "poster → template": lets students add areas later. */
  template?: { poster: string; regions: import('../template/detect').Region[] };
}

export function newPaint(W: number, H: number): PaintLayer {
  return { ...base('Paint', 0, 0, W, H), type: 'paint', bitmap: '' };
}

export function newSvg(svg: string, name: string, x: number, y: number, w: number, h: number, color = '#111111'): SvgLayer {
  return { ...base(name, x, y, w, h), type: 'svg', svg, color };
}

/** The element's source after line weight (warp input). */
export const svgSource = (l: SvgLayer) =>
  l.weight && l.weight !== 1 ? l.svg.replace(/stroke-width="([d.]+)"/g, (_, v) => `stroke-width="${Math.round(parseFloat(v) * l.weight! * 100) / 100}"`) : l.svg;

/** Final drawable SVG: weight → warp → free stretching → colour. */
export function svgUrl(l: SvgLayer) {
  let s = warpSvg(svgSource(l), l.warp).svg;
  s = s.replace('<svg ', '<svg preserveAspectRatio="none" ');
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s.replace(/currentColor/g, l.color));
}

/** Split the stack into bases and the clipping layers that sit on them. */
export function clipStacks(layers: Layer[]) {
  const out: { base: Layer; clipped: Layer[] }[] = [];
  for (const l of layers) {
    if (l.clip && out.length) out[out.length - 1].clipped.push(l);
    else out.push({ base: l, clipped: [] });
  }
  return out;
}

const base = (name: string, x: number, y: number, w: number, h: number): Base => ({
  id: uid(), name, x, y, w, h, rot: 0, opacity: 1, blend: 'normal', visible: true, locked: false,
});

export function newText(x: number, y: number, text = 'Text', size = 40, family = 'Inter', color = '#111111'): TextLayer {
  return { ...base('Text', x, y, Math.max(200, size * text.length * 0.55), size * 1.2), type: 'text', text, family, weight: 600, italic: false, size, color, align: 'left', lh: 1.2, tracking: 0, upper: false };
}

export function newShape(type: ShapeLayer['type'], x: number, y: number, w: number, h: number, fill = '#ff5a36'): ShapeLayer {
  const names = { rect: 'Rectangle', ellipse: 'Ellipse', line: 'Line' };
  return { ...base(names[type], x, y, w, h), type, fill: type === 'line' ? 'none' : fill, stroke: type === 'line' ? '#111111' : 'none', strokeW: type === 'line' ? 3 : 0, radius: 0 };
}

export function newImage(asset: string, name: string, x: number, y: number, w: number, h: number): ImageLayer {
  return { ...base(name, x, y, w, h), type: 'image', asset, fit: 'cover', crop: { zoom: 1, x: 0, y: 0 }, filters: { ...NO_FILTERS }, flipX: false, flipY: false, radius: 0 };
}

/** Text height follows its content, like a Canva text box. */
export function textLines(t: TextLayer) {
  return wrap(t.text, Math.max(1, t.w), { size: t.size, weight: t.weight, family: t.family, italic: t.italic, tracking: t.tracking, upper: t.upper });
}
export function textHeight(t: TextLayer) {
  return Math.max(1, textLines(t).length) * t.size * t.lh;
}

export function filterCss(f: Filters, scale = 1) {
  const parts: string[] = [];
  if (f.brightness !== 100) parts.push(`brightness(${f.brightness}%)`);
  if (f.contrast !== 100) parts.push(`contrast(${f.contrast}%)`);
  if (f.saturate !== 100) parts.push(`saturate(${f.saturate}%)`);
  if (f.hue) parts.push(`hue-rotate(${f.hue}deg)`);
  if (f.grayscale) parts.push(`grayscale(${f.grayscale}%)`);
  if (f.sepia) parts.push(`sepia(${f.sepia}%)`);
  if (f.invert) parts.push(`invert(${f.invert}%)`);
  if (f.blur) parts.push(`blur(${f.blur * scale}px)`);
  return parts.join(' ') || 'none';
}

/* ---------- auto layout → editable layers ---------- */

const KIND_NAME: Record<string, string> = { title: 'Title', subtitle: 'Subtitle', concept: 'Concept', body: 'Description', label: 'Label', credit: 'Credit', caption: 'Caption', index: 'Number' };

export function layoutToDoc(L: Layout, names: Record<string, string>, content: Record<string, string>, cardColor: string): Doc {
  const layers: Layer[] = [];
  const side = L.rects.filter((r) => r.key === 'side');
  const over = L.rects.filter((r) => r.key !== 'side');
  for (const r of side) layers.push({ ...newShape('rect', r.x, r.y, r.w, r.h, r.fill), name: 'Panel' });
  for (const b of L.images) {
    if (b.treatment === 'card') layers.push({ ...newShape('rect', b.x, b.y, b.w, b.h, cardColor), name: 'Card' });
    const pad = b.treatment === 'card' ? Math.min(b.w, b.h) * 0.04 : 0;
    const img = newImage(b.id, names[b.id] ?? 'Image', b.x + pad, b.y + pad, b.w - 2 * pad, b.h - 2 * pad);
    img.fit = b.fit === 'cover' ? 'cover' : 'contain';
    if (b.treatment === 'blend') img.blend = 'multiply';
    if (b.treatment === 'invert') { img.blend = 'screen'; img.filters.invert = 100; }
    layers.push(img);
  }
  for (const r of over) {
    const s = newShape('rect', r.x, r.y, r.w, r.h, r.fill ?? 'none');
    if (r.gradient) s.gradient = r.gradient;
    s.name = r.gradient ? 'Gradient' : r.h < 6 ? 'Rule' : 'Shape';
    layers.push(s);
  }
  for (const t of L.texts) layers.push(runToText(t, content));
  return { W: L.W, H: L.H, bg: L.bg, layers };
}

function runToText(r: TextRun, content: Record<string, string>): TextLayer {
  // Keep the student's original paragraph so re-wrapping matches the auto layout.
  const full = r.field && !String(r.field).startsWith('caption:') && r.role !== 'credit' ? content[r.field as string] : undefined;
  const text = full && r.lines.length > 1 ? full : r.lines.map((l) => l.text).join('\n');
  return {
    ...base(KIND_NAME[r.role] ?? 'Text', r.x, r.y, r.w, r.lines.length * r.size * r.lh),
    type: 'text', text: text || ' ', family: r.family, weight: r.weight, italic: !!r.italic, size: r.size,
    color: r.color, align: r.align, lh: r.lh, tracking: r.tracking ?? 0, upper: !!r.upper,
  };
}

/* ---------- geometry ---------- */

export interface Box { x: number; y: number; w: number; h: number }

export function layerBox(l: Layer): Box {
  return { x: l.x, y: l.y, w: l.w, h: l.type === 'text' ? textHeight(l) : l.h };
}

/** Axis-aligned bounds of a (possibly rotated) layer. */
export function bounds(l: Layer): Box {
  const b = layerBox(l);
  if (!l.rot) return b;
  const a = (l.rot * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const w = b.w * c + b.h * s, h = b.w * s + b.h * c;
  return { x: b.x + b.w / 2 - w / 2, y: b.y + b.h / 2 - h / 2, w, h };
}

export function union(boxes: Box[]): Box | null {
  if (!boxes.length) return null;
  const x = Math.min(...boxes.map((b) => b.x)), y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

export const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
