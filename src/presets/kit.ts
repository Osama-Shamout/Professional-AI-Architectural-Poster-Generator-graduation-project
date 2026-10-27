// A small design kit for writing presentation-board templates as code.
// Templates place the student's real images and text into editable layers.
import type { Asset, Content } from '../types';
import { isDrawing } from '../types';
import type { Doc, ImageLayer, Layer, ShapeLayer, TextLayer } from '../editor/model';
import { newImage, newShape, newText, textHeight } from '../editor/model';
import { autoCaptions } from '../lib/images';
import { fitSize, isRTL, measure } from '../lib/text';
import type { Fade, MaskShape } from '../lib/shapes';

export interface Palette { bg: string; ink: string; muted: string; accent: string; soft: string; panel: string; panelInk: string }
export interface Type { display: string; dWeight: number; body: string; bWeight: number; upper?: boolean; italic?: boolean; tracking?: number }

export const PALETTES: Record<string, Palette> = {
  paper: { bg: '#f4f1ea', ink: '#1d1b18', muted: '#6f6a61', accent: '#b4532a', soft: '#e7dfd1', panel: '#1d1b18', panelInk: '#f4f1ea' },
  white: { bg: '#ffffff', ink: '#111111', muted: '#6b6b6b', accent: '#ff5a36', soft: '#f1f1ef', panel: '#111111', panelInk: '#ffffff' },
  sage: { bg: '#eef0e8', ink: '#2f3b2c', muted: '#6b7766', accent: '#6f8a5c', soft: '#dde3d3', panel: '#53664a', panelInk: '#f3f5ef' },
  terracotta: { bg: '#f3e8de', ink: '#2b1a12', muted: '#8a6a58', accent: '#c4552d', soft: '#ead6c6', panel: '#7a3420', panelInk: '#fbefe6' },
  concrete: { bg: '#e2e1dd', ink: '#1b1b1b', muted: '#5f5e5a', accent: '#2f5bff', soft: '#d2d1cc', panel: '#2b2b2b', panelInk: '#f2f2f0' },
  charcoal: { bg: '#18181a', ink: '#f2f1ee', muted: '#9c9a94', accent: '#e8b04a', soft: '#26262a', panel: '#f2f1ee', panelInk: '#18181a' },
  maroon: { bg: '#f6f0ee', ink: '#3e1d23', muted: '#86636a', accent: '#8c3043', soft: '#ead9dc', panel: '#5b2430', panelInk: '#f6f0ee' },
  blueprint: { bg: '#10284a', ink: '#eaf2ff', muted: '#8fb0d8', accent: '#ffd23f', soft: '#183660', panel: '#eaf2ff', panelInk: '#10284a' },
  sand: { bg: '#d9d3c1', ink: '#2c2a24', muted: '#6c675a', accent: '#5d4a2e', soft: '#cbc4ae', panel: '#3b382f', panelInk: '#ece7da' },
  mist: { bg: '#f7f6f4', ink: '#2a2626', muted: '#857d7a', accent: '#6b4d3f', soft: '#e9e5e1', panel: '#3a3030', panelInk: '#f7f6f4' },
};

export const TYPES: Record<string, Type> = {
  grotesk: { display: 'Inter Tight', dWeight: 800, body: 'Inter', bWeight: 400, tracking: -0.03 },
  geometric: { display: 'Josefin Sans', dWeight: 700, body: 'Josefin Sans', bWeight: 400, upper: true, tracking: 0.02 },
  serif: { display: 'Cormorant Garamond', dWeight: 700, body: 'Inter', bWeight: 300, tracking: 0 },
  editorial: { display: 'Playfair Display', dWeight: 700, body: 'Inter', bWeight: 400, tracking: -0.01 },
  mono: { display: 'IBM Plex Mono', dWeight: 600, body: 'IBM Plex Sans', bWeight: 400, upper: true, tracking: -0.02 },
  space: { display: 'Space Grotesk', dWeight: 700, body: 'Space Grotesk', bWeight: 400, tracking: -0.03 },
  poster: { display: 'Bebas Neue', dWeight: 400, body: 'Barlow', bWeight: 400, upper: true, tracking: 0.01 },
  syne: { display: 'Syne', dWeight: 800, body: 'Manrope', bWeight: 400, tracking: -0.03 },
  fraunces: { display: 'Fraunces', dWeight: 700, body: 'Work Sans', bWeight: 400, tracking: -0.02 },
};

export interface Rect { x: number; y: number; w: number; h: number }

export class Kit {
  layers: Layer[] = [];
  used = new Set<string>();
  captions: Record<string, string>;
  hero?: Asset;
  renders: Asset[];
  drawings: Asset[];
  logo?: Asset;
  ar: boolean;

  constructor(public W: number, public H: number, public p: Palette, public t: Type, public assets: Asset[], public c: Content) {
    this.logo = assets.find((a) => a.kind === 'logo');
    const vis = assets.filter((a) => a.kind !== 'logo');
    this.renders = vis.filter((a) => !isDrawing(a.kind));
    this.drawings = vis.filter((a) => isDrawing(a.kind));
    this.hero = vis.find((a) => a.hero) ?? this.renders[0] ?? vis[0];
    this.captions = autoCaptions(vis);
    this.ar = isRTL(c.title + c.description);
  }

  /**
   * Next unused asset, preferring a kind; falls back to anything left.
   * The hero is only ever handed out by takeHero().
   */
  take(pref: 'render' | 'drawing' | 'any' = 'any'): Asset | undefined {
    const order = pref === 'render' ? [...this.renders, ...this.drawings] : pref === 'drawing' ? [...this.drawings, ...this.renders] : [...this.renders, ...this.drawings];
    const free = order.filter((x) => !this.used.has(x.id));
    const a = free.find((x) => x !== this.hero);
    if (a) this.used.add(a.id);
    return a;
  }
  takeHero() { if (this.hero && !this.used.has(this.hero.id)) { this.used.add(this.hero.id); return this.hero; } return this.take('render'); }
  /** Up to `max` more assets (only those it returns are marked as used). */
  rest(pref: 'render' | 'drawing' | 'any' = 'any', max = Infinity) {
    const out: Asset[] = [];
    let a;
    while (out.length < max && (a = this.take(pref))) out.push(a);
    return out;
  }
  left(pref?: 'render' | 'drawing') {
    const pool = pref === 'render' ? this.renders : pref === 'drawing' ? this.drawings : [...this.renders, ...this.drawings];
    return pool.filter((a) => !this.used.has(a.id)).length;
  }

  /* ---------- primitives ---------- */

  img(a: Asset | undefined, r: Rect, o: { fit?: ImageLayer['fit']; shape?: MaskShape; fade?: Fade; radius?: number; stroke?: { color: string; width: number }; name?: string; shadow?: boolean; rot?: number } = {}) {
    if (!a || r.w < 2 || r.h < 2) return;
    const l = newImage(a.id, o.name ?? a.name, r.x, r.y, r.w, r.h);
    l.fit = o.fit ?? (isDrawing(a.kind) ? 'contain' : 'cover');
    if (o.shape || o.fade) l.mask = { shape: o.shape ?? 'none', fade: o.fade };
    if (o.radius) l.radius = o.radius;
    if (o.stroke) l.stroke = o.stroke;
    if (o.rot) l.rot = o.rot;
    if (o.shadow) l.shadow = { x: 0, y: 10, blur: 30, color: 'rgba(0,0,0,0.25)' };
    // Drawings on coloured paper: multiply removes the white sheet.
    if (l.fit === 'contain' && isDrawing(a.kind) && a.white > 0.35 && !o.shape) l.blend = this.dark ? 'screen' : 'multiply';
    if (l.blend === 'screen') l.filters.invert = 100;
    this.layers.push(l);
    return l;
  }

  get dark() { return luminance(this.p.bg) < 0.3; }

  rect(r: Rect, fill: string, o: { radius?: number; stroke?: string; strokeW?: number; dashed?: boolean; opacity?: number; gradient?: [string, string]; name?: string; rot?: number } = {}) {
    const s = newShape('rect', r.x, r.y, r.w, r.h, fill);
    Object.assign(s, { radius: o.radius ?? 0, stroke: o.stroke ?? 'none', strokeW: o.strokeW ?? 0, dashed: o.dashed, gradient: o.gradient, rot: o.rot ?? 0 });
    s.opacity = o.opacity ?? 1;
    s.name = o.name ?? 'Shape';
    this.layers.push(s);
    return s;
  }

  circle(cx: number, cy: number, rad: number, o: { fill?: string; stroke?: string; strokeW?: number; dashed?: boolean; opacity?: number } = {}) {
    const s = newShape('ellipse', cx - rad, cy - rad, rad * 2, rad * 2, o.fill ?? 'none');
    Object.assign(s, { stroke: o.stroke ?? 'none', strokeW: o.strokeW ?? 0, dashed: o.dashed } as Partial<ShapeLayer>);
    s.opacity = o.opacity ?? 1;
    s.name = 'Circle';
    this.layers.push(s);
    return s;
  }

  line(x1: number, y1: number, x2: number, y2: number, color = this.p.ink, width = 1.5, dashed = false) {
    const len = Math.hypot(x2 - x1, y2 - y1);
    const s = newShape('line', (x1 + x2) / 2 - len / 2, (y1 + y2) / 2 - 6, len, 12);
    Object.assign(s, { stroke: color, strokeW: width, dashed, rot: (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI } as Partial<ShapeLayer>);
    s.name = 'Line';
    this.layers.push(s);
  }

  text(str: string, x: number, y: number, w: number, o: {
    size?: number; weight?: number; family?: string; color?: string; align?: TextLayer['align']; lh?: number;
    upper?: boolean; italic?: boolean; tracking?: number; maxH?: number; name?: string; rot?: number;
  } = {}): number {
    if (!str.trim()) return 0;
    const l = newText(x, y, str, o.size ?? 10, o.family ?? this.t.body, o.color ?? this.p.ink);
    Object.assign(l, {
      w, weight: o.weight ?? this.t.bWeight, align: o.align ?? (isRTL(str) ? 'right' : 'left'), lh: o.lh ?? 1.45,
      upper: !!o.upper, italic: !!o.italic, tracking: o.tracking ?? 0, name: o.name ?? 'Text', rot: o.rot ?? 0,
    });
    // Shrink to fit a box when asked.
    if (o.maxH) for (let i = 0; i < 24 && textHeight(l) > o.maxH && l.size > 5; i++) l.size *= 0.93;
    this.layers.push(l);
    return textHeight(l);
  }

  /** Big display title that fills a width in at most `lines` lines. */
  title(x: number, y: number, w: number, o: { lines?: number; max?: number; color?: string; align?: TextLayer['align']; maxH?: number; text?: string; upper?: boolean } = {}) {
    const text = o.text ?? (this.c.title || 'Project Title');
    const upper = o.upper ?? this.t.upper;
    const size = fitSize(text, w, o.lines ?? 2, { size: 10, weight: this.t.dWeight, family: this.t.display, italic: this.t.italic, tracking: this.t.tracking, upper }, 18, o.max ?? 110, o.maxH ?? Infinity, 1);
    return this.text(text, x, y, w, { size, weight: this.t.dWeight, family: this.t.display, color: o.color ?? this.p.ink, lh: 1, upper, tracking: this.t.tracking, align: o.align, name: 'Title' });
  }

  subtitle(x: number, y: number, w: number, o: { color?: string; size?: number; align?: TextLayer['align'] } = {}) {
    return this.text(this.c.subtitle || 'Project type — Location', x, y, w, { size: o.size ?? 12, weight: 600, color: o.color ?? this.p.muted, upper: true, tracking: 0.12, align: o.align, lh: 1.3, name: 'Subtitle' });
  }

  /** Section heading: accent number + label. */
  heading(n: number | null, label: string, x: number, y: number, w: number, o: { color?: string; size?: number; rule?: boolean } = {}) {
    const size = o.size ?? 13;
    let dx = 0;
    if (n !== null) {
      const num = String(n).padStart(2, '0');
      this.text(num, x, y, 40, { size, weight: 800, family: this.t.display, color: this.p.accent, lh: 1.1, name: 'Number' });
      dx = measure(num, size, 800, this.t.display) + size * 0.6;
    }
    const h = this.text(label, x + dx, y, w - dx, { size, weight: 700, family: this.t.display, color: o.color ?? this.p.ink, upper: true, tracking: 0.06, lh: 1.1, name: 'Heading' });
    if (o.rule) this.line(x, y + h + 6, x + w, y + h + 6, o.color ?? this.p.ink, 1);
    return h + (o.rule ? 12 : 4);
  }

  body(str: string, x: number, y: number, w: number, maxH: number, o: { color?: string; size?: number; align?: TextLayer['align'] } = {}) {
    return this.text(str, x, y, w, { size: o.size ?? 9.2, color: o.color ?? this.p.ink, lh: 1.5, maxH, align: o.align, name: 'Paragraph' });
  }

  caption(a: Asset, x: number, y: number, w: number, color = this.p.muted) {
    const t = this.captions[a.id];
    if (!t) return 0;
    return this.text(t, x, y, w, { size: 6.8, weight: 600, color, upper: true, tracking: 0.1, lh: 1.2, name: 'Caption' });
  }

  credits(x: number, y: number, w: number, o: { color?: string; inline?: boolean; align?: TextLayer['align'] } = {}) {
    const c = this.c;
    const rows = [['Student', c.student], ['Supervisor', c.supervisor], ['Course', c.course], ['University', c.university], ['Year', c.year]].filter((r) => r[1]?.trim());
    if (!rows.length) return 0;
    if (o.inline) return this.text(rows.map(([l, v]) => `${l}: ${v}`).join('   ·   '), x, y, w, { size: 7.4, weight: 500, color: o.color ?? this.p.muted, tracking: 0.04, align: o.align, name: 'Credits' });
    return this.text(rows.map(([l, v]) => `${l.toUpperCase()}  ${v}`).join('\n'), x, y, w, { size: 7.6, weight: 500, color: o.color ?? this.p.ink, lh: 1.6, align: o.align, name: 'Credits' });
  }

  logoAt(x: number, y: number, maxW: number, maxH: number, right = true) {
    const a = this.logo;
    if (!a) return 0;
    const ar = a.w / a.h;
    const w = Math.min(maxW, maxH * ar), h = w / ar;
    const l = this.img(a, { x: right ? x + maxW - w : x, y, w, h }, { fit: 'contain', name: 'Logo' });
    if (l && this.dark && a.white > 0.35) { l.blend = 'screen'; l.filters.invert = 100; }
    return h;
  }

  /** Justified rows; drawings keep their proportions, renders crop slightly. Returns height used. */
  pack(items: Asset[], R: Rect, o: { gap?: number; captions?: boolean; maxStretch?: number; shape?: MaskShape; align?: 'top' | 'center' } = {}) {
    if (!items.length || R.w < 20 || R.h < 20) return 0;
    const g = o.gap ?? 14, cap = o.captions === false ? 0 : 15;
    const ar = items.map((a) => Math.max(0.4, Math.min(4, a.w / a.h)));
    let best: { rows: number[][]; cost: number } = { rows: [], cost: Infinity };
    for (let k = 1; k <= items.length; k++) {
      const rows = partition(ar, k);
      const total = rows.reduce((s, r) => s + (R.w - g * (r.length - 1)) / r.reduce((t, i) => t + ar[i], 0) + cap, 0) + g * (k - 1);
      const ratio = total / R.h;
      const cost = ratio > 1 ? Math.log(ratio) * 1.6 : -Math.log(ratio);
      if (cost < best.cost) best = { rows, cost };
    }
    const heights = best.rows.map((r) => (R.w - g * (r.length - 1)) / r.reduce((t, i) => t + ar[i], 0));
    const avail = R.h - cap * best.rows.length - g * (best.rows.length - 1);
    const f = Math.min(o.maxStretch ?? 1.25, avail / heights.reduce((a, b) => a + b, 0));
    const used = heights.reduce((a, b) => a + b, 0) * f + cap * best.rows.length + g * (best.rows.length - 1);
    let y = R.y + (o.align === 'center' ? (R.h - used) / 2 : 0);
    best.rows.forEach((r, ri) => {
      const rh = heights[ri] * f;
      const ws = r.map((i) => ar[i]);
      const tot = ws.reduce((a, b) => a + b, 0);
      let x = R.x;
      r.forEach((i, j) => {
        const cw = (ws[j] / tot) * (R.w - g * (r.length - 1));
        const a = items[i];
        this.img(a, { x, y, w: cw, h: rh }, { shape: o.shape });
        if (cap) this.caption(a, x, y + rh + 4, cw);
        x += cw + g;
      });
      y += rh + cap + g;
    });
    return used;
  }

  /** Paragraphs from the description, for templates with several text sections. */
  sections(n: number): { head: string; text: string }[] {
    const paras = (this.c.description || '').split(/\n\s*\n|\n/).map((s) => s.trim()).filter(Boolean);
    const heads = this.ar ? ['المقدمة', 'الموقع', 'البرنامج', 'المواد', 'الاستدامة', 'الخلاصة'] : ['Introduction', 'Site', 'Programme', 'Materials', 'Climate', 'Experience'];
    const filler = this.ar ? 'اكتب هون نص هاد القسم من مشروعك.' : 'Write a few lines about this part of your project here.';
    return Array.from({ length: n }, (_, i) => ({ head: heads[i % heads.length], text: paras[i] ?? filler }));
  }

  doc(): Doc { return { W: this.W, H: this.H, bg: this.p.bg, layers: this.layers }; }
}

function partition(a: number[], k: number): number[][] {
  const n = a.length;
  if (k >= n) return a.map((_, i) => [i]);
  if (k === 1) return [a.map((_, i) => i)];
  const pre = [0];
  for (const v of a) pre.push(pre[pre.length - 1] + v);
  const target = pre[n] / k;
  const dp = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(Infinity));
  const cut = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(0));
  dp[0][0] = 0;
  for (let r = 1; r <= k; r++)
    for (let j = r; j <= n; j++)
      for (let i = r - 1; i < j; i++) {
        const v = dp[r - 1][i] + (pre[j] - pre[i] - target) ** 2;
        if (v < dp[r][j]) { dp[r][j] = v; cut[r][j] = i; }
      }
  const rows: number[][] = [];
  let j = n;
  for (let r = k; r >= 1; r--) { const i = cut[r][j]; rows.unshift(Array.from({ length: j - i }, (_, t) => i + t)); j = i; }
  return rows;
}

export function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
