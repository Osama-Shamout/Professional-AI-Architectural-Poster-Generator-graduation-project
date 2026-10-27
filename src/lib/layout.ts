import type { Asset, Content, Family, FontPair, ImageBox, Layout, RectBox, Settings, TextRun, Theme } from '../types';
import { isDrawing, PAPERS } from '../types';
import { autoCaptions } from './images';
import { fitSize, flow, isRTL, measure, runHeight, wrap, type FlowItem } from './text';
import { luminance } from './styles';
import TEMPLATES from './templates.json';

type Slot = { k: string; x: number; y: number; w: number; h: number };
const templates = TEMPLATES as { id: string; slots: Slot[] }[];

export interface LayoutInput {
  assets: Asset[]; // in order
  content: Content;
  settings: Settings;
  theme: Theme;
  fonts: FontPair;
}

interface Rect { x: number; y: number; w: number; h: number }

/* ---------------- seeded randomness ---------------- */

// mulberry32: neighbouring seeds give unrelated sequences (xorshift on seed*k did not, so
// Shuffle kept producing the same board).
function rng(seed: number) {
  let s = (seed * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------------- builder context ---------------- */

class Builder {
  W: number; H: number;
  m: number; g: number; capH: number; u: number;
  rects: RectBox[] = [];
  images: ImageBox[] = [];
  texts: (TextRun & { key: string })[] = [];
  captions: Record<string, string>;
  rand: () => number;
  idx = 0;
  ar: boolean;
  /** Board labels follow the language of the student's text. */
  L(en: string) {
    const AR: Record<string, string> = { Concept: 'الفكرة', Project: 'المشروع', Student: 'الطالب', Supervisor: 'المشرف', Course: 'المساق', University: 'الجامعة', Year: 'السنة' };
    return this.ar ? AR[en] ?? en : en;
  }

  constructor(public inp: LayoutInput) {
    const p = PAPERS.find((p) => p.id === inp.settings.paper)!;
    const [pw, ph] = inp.settings.landscape ? [p.h, p.w] : [p.w, p.h];
    const short = Math.min(pw, ph);
    this.W = (pw / short) * 1000;
    this.H = (ph / short) * 1000;
    const d = inp.settings.density;
    this.u = inp.settings.textScale;
    this.m = 44 * d;
    this.g = 16 * d;
    this.capH = inp.settings.captions ? 17 * this.u : 0;
    const c = inp.content;
    this.ar = isRTL(c.title + c.concept + c.description);
    this.captions = autoCaptions(inp.assets, this.ar);
    this.rand = rng(inp.settings.seed);
  }

  get t() { return this.inp.theme; }
  get f() { return this.inp.fonts; }
  get c() { return this.inp.content; }
  pick<T>(arr: T[]): T { return arr[Math.floor(this.rand() * arr.length)]; }
  chance(p: number) { return this.rand() < p; }
  /** Hero, logo and the rest. Shuffled boards reorder the rest by kind (all plans stay together, in order). */
  split() {
    const r = split(this.inp.assets);
    if (this.inp.settings.seed === 1) return r;
    const groups: Asset[][] = [];
    for (const a of r.rest) { const g = groups.find((x) => x[0].kind === a.kind); if (g) g.push(a); else groups.push([a]); }
    for (let i = groups.length - 1; i > 0; i--) { const j = Math.floor(this.rand() * (i + 1)); [groups[i], groups[j]] = [groups[j], groups[i]]; }
    return { ...r, rest: groups.flat() };
  }

  treatment(a: Asset): ImageBox['treatment'] {
    if (!isDrawing(a.kind) && !(a.kind === 'logo' || a.kind === 'sketch')) return 'none';
    const mode = this.inp.settings.drawingMode;
    if (a.white < 0.35) return 'none';
    if (mode === 'card') return 'card';
    if (mode === 'blend') return this.t.dark ? 'card' : 'blend';
    if (mode === 'invert') return 'invert';
    // auto
    if (this.t.dark) return a.kind === 'logo' ? 'invert' : 'card';
    return luminance(this.t.bg) > 0.97 ? 'none' : 'blend';
  }

  fitOf(a: Asset): 'contain' | 'cover' {
    if (a.fit === 'contain' || a.fit === 'cover') return a.fit;
    return isDrawing(a.kind) || a.kind === 'logo' ? 'contain' : 'cover';
  }

  /** Place one asset inside a cell (+ caption below if enabled). */
  placeIn(a: Asset, cell: Rect, opts: { caption?: boolean; forceCover?: boolean; anchor?: 'center' | 'start' } = {}) {
    const showCap = opts.caption !== false && this.capH > 0 && a.kind !== 'logo';
    const cap = showCap ? this.capH : 0;
    const area = { x: cell.x, y: cell.y, w: cell.w, h: Math.max(10, cell.h - cap) };
    const fit = opts.forceCover ? 'cover' : this.fitOf(a);
    const treatment = this.treatment(a);
    let box: Rect = area;
    if (fit === 'contain') {
      const ar = a.w / a.h;
      const pad = treatment === 'card' ? Math.min(area.w, area.h) * 0.04 : 0;
      const iw = Math.min(area.w - 2 * pad, (area.h - 2 * pad) * ar);
      const ih = iw / ar;
      box = treatment === 'card'
        ? area
        : opts.anchor === 'start'
          ? { x: area.x, y: area.y, w: iw, h: ih }
          : { x: area.x + (area.w - iw) / 2, y: area.y + (area.h - ih) / 2, w: iw, h: ih };
    }
    this.images.push({ type: 'image', id: a.id, ...box, fit, treatment });
    if (showCap) this.caption(a, box.x, box.y + box.h + 5 * this.u, Math.max(box.w, 120));
  }

  caption(a: Asset, x: number, y: number, w: number) {
    const text = this.captions[a.id];
    if (!text) return;
    this.idx++;
    const size = 7.2 * this.u;
    const num = String(this.idx).padStart(2, '0');
    const base = { y, size, lh: 1.2, family: this.f.body, tracking: 0.08, upper: true, align: 'left' as const };
    const nw = measure(num, size, 700, this.f.body, false, 0.08) + 6 * this.u;
    this.texts.push({ key: `ci-${a.id}`, role: 'index', x, w: nw, weight: 700, color: this.t.accent, lines: [{ text: num, w: nw }], ...base });
    const lines = wrap(text, w - nw, { size, weight: 600, family: this.f.body, tracking: 0.08, upper: true }).slice(0, 1);
    this.texts.push({ key: `ct-${a.id}`, role: 'caption', x: x + nw, w: w - nw, weight: 600, color: this.t.ink, lines, field: `caption:${a.id}`, rtl: isRTL(text), ...base });
  }

  rule(x: number, y: number, w: number, h = 1.6, fill = this.t.rule) {
    this.rects.push({ type: 'rect', key: `r${this.rects.length}`, x, y, w, h, fill });
  }

  push(runs: TextRun[], prefix: string) {
    runs.forEach((r, i) => this.texts.push({ ...r, key: `${prefix}-${r.field ?? r.role}-${i}` }));
  }

  /* ----- text blocks ----- */

  titleItems(w: number, maxLines: number, maxSize: number, color = this.t.ink, maxH = Infinity): FlowItem[] {
    const f = this.f;
    const st = { weight: f.displayWeight, family: f.display, italic: f.italicTitle, tracking: f.tracking, upper: f.upperTitle };
    const title = this.c.title || 'Untitled Project';
    const size = fitSize(title, w, maxLines, { ...st, size: 10 }, 18 * this.u, maxSize * this.u, maxH, 0.98);
    const items: FlowItem[] = [{ role: 'title', text: title, size, lh: 0.98, color, shrink: false, field: 'title', ...st }];
    if (this.c.subtitle) items.push({
      role: 'subtitle', text: this.c.subtitle, size: Math.max(9.5 * this.u, Math.min(size * 0.26, 17 * this.u)), lh: 1.25,
      weight: 500, family: f.body, color, gapBefore: size * 0.28, shrink: false, field: 'subtitle', tracking: 0.04, upper: true,
    });
    return items;
  }

  bodyItems(color = this.t.ink, muted = this.t.muted, opts: { concept?: boolean; description?: boolean } = {}): FlowItem[] {
    const f = this.f; const u = this.u;
    const items: FlowItem[] = [];
    if (opts.concept !== false && this.c.concept) {
      items.push({ role: 'label', text: this.L('Concept'), size: 7 * u, lh: 1.2, weight: 700, family: f.body, color: this.t.accent, upper: true, tracking: 0.12, shrink: false });
      items.push({ role: 'concept', text: this.c.concept, size: 15 * u, lh: 1.3, weight: 500, family: f.body, color, gapBefore: 7 * u, field: 'concept' });
    }
    if (opts.description !== false && this.c.description) {
      items.push({ role: 'label', text: this.L('Project'), size: 7 * u, lh: 1.2, weight: 700, family: f.body, color: this.t.accent, upper: true, tracking: 0.12, shrink: false, gapBefore: 22 * u });
      items.push({ role: 'body', text: this.c.description, size: 9.4 * u, lh: 1.5, weight: f.bodyWeight, family: f.body, color: muted === this.t.muted ? color : muted, gapBefore: 7 * u, field: 'description' });
    }
    return items;
  }

  creditPairs(): [string, string, keyof Content][] {
    const c = this.c;
    const rows: [string, string, keyof Content][] = [
      [this.L('Student'), c.student, 'student'], [this.L('Supervisor'), c.supervisor, 'supervisor'],
      [this.L('Course'), c.course, 'course'], [this.L('University'), c.university, 'university'], [this.L('Year'), c.year, 'year'],
    ];
    return rows.filter((r) => r[1].trim());
  }

  /** Credits as a compact label/value table. Returns height used. */
  credits(x: number, y: number, w: number, color = this.t.ink, muted = this.t.muted, measureOnly = false) {
    const u = this.u; const rows = this.creditPairs();
    const lw = Math.min(w * 0.36, 70 * u);
    let cy = y;
    rows.forEach(([label, value, field]) => {
      const lines = wrap(value, w - lw, { size: 8.4 * u, weight: 500, family: this.f.body });
      if (!measureOnly) {
        const lx = this.ar ? x + w - lw : x, vx = this.ar ? x : x + lw;
        this.texts.push({ key: `cl-${field}`, role: 'credit', x: lx, y: cy + 0.9 * u, w: lw, align: this.ar ? 'right' : 'left', size: 6.6 * u, lh: 1.4, weight: 700, family: this.f.body, color: muted, upper: true, tracking: 0.1, lines: [{ text: label.toUpperCase(), w: 0 }] });
        this.texts.push({ key: `cv-${field}`, role: 'credit', x: vx, y: cy, w: w - lw, size: 8.4 * u, lh: 1.32, weight: 500, family: this.f.body, color, align: this.ar || isRTL(value) ? 'right' : 'left', rtl: isRTL(value), lines, field });
      }
      cy += lines.length * 8.4 * u * 1.32 + 4 * u;
    });
    return rows.length ? cy - y - 4 * u : 0;
  }

  /** Inline credits line for footers: "STUDENT Name · SUPERVISOR Name …". */
  creditsLine(x: number, y: number, w: number, color = this.t.ink) {
    const rows = this.creditPairs();
    if (!rows.length) return 0;
    const text = rows.map(([l, v]) => `${l}: ${v}`).join('   ·   ');
    const lines = wrap(text, w, { size: 7.4 * this.u, weight: 500, family: this.f.body, tracking: 0.04 });
    this.texts.push({ key: 'credits-line', role: 'credit', x, y, w, size: 7.4 * this.u, lh: 1.4, weight: 500, family: this.f.body, color, tracking: 0.04, align: 'left', lines, field: 'student' });
    return lines.length * 7.4 * this.u * 1.4;
  }

  logo(logo: Asset | undefined, x: number, y: number, maxW: number, maxH: number, alignRight = true) {
    if (!logo) return 0;
    const ar = logo.w / logo.h;
    const w = Math.min(maxW, maxH * ar), h = w / ar;
    this.images.push({ type: 'image', id: logo.id, x: alignRight ? x + maxW - w : x, y, w, h, fit: 'contain', treatment: this.treatment(logo) });
    return h;
  }

  /* ----- packing ----- */

  /**
   * Justified-rows packing. Drawings keep their proportions (contain),
   * renders may be cropped slightly (cover). Returns the height used.
   */
  plan(items: Asset[], R: Rect, maxStretch = 1.3) {
    const g = this.g, cap = this.capH;
    const ar = items.map((a) => Math.max(0.35, Math.min(4, a.w / a.h)));
    const n = items.length;
    let best: { rows: number[][]; total: number; cost: number } = { rows: [], total: 0, cost: Infinity };
    for (let k = 1; k <= n; k++) {
      const rows = partition(ar, k);
      const heights = rows.map((r) => (R.w - g * (r.length - 1)) / r.reduce((s, i) => s + ar[i], 0));
      const total = heights.reduce((s, h) => s + h + cap, 0) + g * (k - 1);
      // Prefer filling the box; penalise overflow harder than slack, and tiny rows.
      const ratio = total / Math.max(1, R.h);
      const tiny = heights.some((h) => h < R.h * 0.12 && h < 90) ? 0.6 : 0;
      const cost = (ratio > 1 ? Math.log(ratio) * 1.6 : -Math.log(ratio) * (ratio < 1 / maxStretch ? 1.3 : 1)) + tiny;
      if (cost < best.cost) best = { rows, total, cost };
    }
    return { ...best, ar };
  }

  /**
   * Picks the hero height (among candidates) that lets the remaining images
   * pack most naturally into what is left – no gaps, no squeezing.
   */
  balance(candidates: number[], evaluate: (heroH: number) => number) {
    let best = candidates[0], bc = Infinity;
    for (const c of candidates) {
      const v = evaluate(c);
      if (v < bc) { bc = v; best = c; }
    }
    return best;
  }

  pack(items: Asset[], R: Rect, maxStretch = 1.3, align: 'top' | 'center' | 'bottom' = 'top') {
    if (!items.length || R.w < 20 || R.h < 20) return 0;
    const g = this.g, cap = this.capH;
    const { rows, ar } = this.plan(items, R, maxStretch);
    const heights = rows.map((r) => (R.w - g * (r.length - 1)) / r.reduce((s, i) => s + ar[i], 0));
    const avail = R.h - cap * rows.length - g * (rows.length - 1);
    const sum = heights.reduce((a, b) => a + b, 0);
    const f = Math.min(maxStretch, avail / sum);
    const used = sum * f + cap * rows.length + g * (rows.length - 1);
    let y = R.y + (align === 'center' ? (R.h - used) / 2 : align === 'bottom' ? R.h - used : 0);
    rows.forEach((r, ri) => {
      const rh = heights[ri] * f;
      // Cells keep the row's full width (justified) even when squeezed.
      const widths = r.map((i) => ar[i] * heights[ri]);
      const ws = widths.reduce((a, b) => a + b, 0);
      let x = R.x;
      r.forEach((i, j) => {
        const cw = (widths[j] / ws) * (R.w - g * (r.length - 1));
        this.placeIn(items[i], { x, y, w: cw, h: rh + cap });
        x += cw + g;
      });
      y += rh + cap + g;
    });
    return used;
  }
}

/** Contiguous partition of `a` into k groups with balanced sums (DP). */
function partition(a: number[], k: number): number[][] {
  const n = a.length;
  if (k >= n) return a.map((_, i) => [i]);
  if (k === 1) return [a.map((_, i) => i)];
  const pre = [0];
  for (const v of a) pre.push(pre[pre.length - 1] + v);
  const target = pre[n] / k;
  const cost = (i: number, j: number) => (pre[j] - pre[i] - target) ** 2;
  const dp = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(Infinity));
  const cut = Array.from({ length: k + 1 }, () => new Array(n + 1).fill(0));
  dp[0][0] = 0;
  for (let r = 1; r <= k; r++)
    for (let j = r; j <= n; j++)
      for (let i = r - 1; i < j; i++) {
        const v = dp[r - 1][i] + cost(i, j);
        if (v < dp[r][j]) { dp[r][j] = v; cut[r][j] = i; }
      }
  const rows: number[][] = [];
  let j = n;
  for (let r = k; r >= 1; r--) {
    const i = cut[r][j];
    rows.unshift(Array.from({ length: j - i }, (_, t) => i + t));
    j = i;
  }
  return rows;
}

/* ---------------- content helpers ---------------- */

/** Candidate hero heights that keep a render's crop reasonable (or a drawing uncropped). */
function heroRange(hero: Asset, width: number, min: number, max: number) {
  const ar = hero.w / hero.h;
  const drawing = isDrawing(hero.kind);
  const lo = Math.max(min, drawing ? width / ar * 0.7 : width / (ar * 1.9));
  const hi = Math.max(lo, Math.min(max, drawing ? width / ar : width / (ar * 0.7)));
  return Array.from({ length: 16 }, (_, i) => lo + ((hi - lo) * i) / 15);
}

export function heroOf(assets: Asset[]) {
  return split(assets).hero?.id ?? null;
}

function split(assets: Asset[]) {
  const logo = assets.find((a) => a.kind === 'logo');
  const visual = assets.filter((a) => a.kind !== 'logo');
  let hero = visual.find((a) => a.hero) ?? visual.find((a) => a.kind === 'render') ?? visual.find((a) => a.kind === 'site');
  if (!hero && visual.length) hero = [...visual].sort((a, b) => b.w * b.h - a.w * a.h)[0];
  const rest = visual.filter((a) => a !== hero);
  return { logo, hero, rest };
}

/* ---------------- families ---------------- */

function classic(b: Builder) {
  const { W, H, m, g, u } = b;
  const { logo, hero, rest } = b.split();
  const IW = W - 2 * m;
  // Header: title left, credits right.
  const creditsW = Math.min(250 * u, IW * 0.32);
  const titleW = IW - creditsW - 2 * g;
  const tItems = b.titleItems(titleW, 2, 92, b.t.ink, H * 0.12);
  const tf = flow(tItems, m, m, titleW, 400);
  b.push(tf.runs, 'h');
  const lh = logo ? b.logo(logo, W - m - creditsW, m, creditsW, 34 * u) + 10 * u : 0;
  const ch = b.credits(W - m - creditsW, m + lh, creditsW);
  const headH = Math.max(tf.height, lh + ch);
  let y = m + headH + 20 * u;
  b.rule(m, y, IW, 2 * u);
  y += 2 * u + g * 1.2;

  const textSide = b.chance(0.5) ? 'left' : 'right';
  const colW = rest.length ? IW * (b.chance(0.5) ? 0.27 : 0.31) : IW;
  const heroAim = b.pick([0.34, 0.28, 0.42]);
  const packW = IW - colW - g * 2;
  const heroH = !hero ? 0 : b.balance(heroRange(hero, IW, H * 0.2, H * (rest.length ? 0.5 : 0.62)), (h) => {
    const bodyH = H - m - (y + h + b.capH + g * 1.4);
    const fit = rest.length ? Math.abs(Math.log(b.plan(rest, { x: 0, y: 0, w: packW, h: bodyH }).total / bodyH)) : 0;
    const text = flow(b.bodyItems(), 0, 0, colW, bodyH).scale;
    return fit + (text < 0.9 ? (1 - text) * 3 : 0) + Math.abs(Math.log(h / (H * heroAim))) * 0.25;
  });
  if (hero) {
    b.placeIn(hero, { x: m, y, w: IW, h: heroH + b.capH }, { forceCover: hero.kind === 'render' });
    y += heroH + b.capH + g * 1.4;
  }
  const bodyH = H - m - y;
  const colX = textSide === 'left' || !rest.length ? m : W - m - colW;
  const tb = flow(b.bodyItems(), colX, y, colW, bodyH);
  b.push(tb.runs, 'b');
  if (rest.length) {
    const px = textSide === 'left' ? m + colW + g * 2 : m;
    b.pack(rest, { x: px, y, w: packW, h: bodyH }, 1.3);
  }
}

function sidebar(b: Builder) {
  const { W, H, m, g, u } = b;
  const { logo, hero, rest } = b.split();
  const filled = b.chance(0.5);
  const right = b.chance(0.35);
  const sideW = (W - 2 * m) * (W > H ? 0.26 : 0.3);
  const pad = filled ? m * 0.9 : 0;
  const sw = filled ? sideW + m : sideW;
  const colX = right ? (filled ? W - sw : W - m - sideW) : filled ? 0 : m;
  const ink = filled ? (b.t.dark ? b.t.bg : '#ffffff') : b.t.ink;
  const muted = filled ? ink : b.t.muted;
  if (filled) {
    b.rects.push({ type: 'rect', key: 'side', x: colX, y: 0, w: sw, h: H, fill: b.t.ink });
  }
  const tx = filled ? colX + pad : colX;
  const tw = filled ? sw - pad * 2 : sideW;
  let y = m;
  const lh = b.logo(logo, tx, y, tw * 0.6, 40 * u, false);
  if (lh) y += lh + 24 * u;
  const tf = flow(b.titleItems(tw, 5, 84, ink, H * 0.3), tx, y, tw, H * 0.4);
  b.push(tf.runs, 'h');
  y += tf.height + 26 * u;
  b.rule(tx, y, 36 * u, 3 * u, filled ? ink : b.t.accent);
  y += 3 * u + 22 * u;
  const credH = b.credits(tx, 0, tw, ink, muted, true);
  const tb = flow(b.bodyItems(ink, muted), tx, y, tw, H - m - y - credH - 30 * u);
  b.push(tb.runs, 'b');
  b.credits(tx, H - m - credH, tw, ink, muted);
  if (!filled) b.rule(tx, H - m - credH - 14 * u, tw, 1 * u);

  // Main area
  const mx = right ? m : (filled ? sw : m + sideW) + g * 2;
  const mw = right ? (filled ? W - sw : W - m - sideW) - g * 2 - m : W - m - mx;
  let my = m;
  if (hero) {
    const hh = b.balance(heroRange(hero, mw, H * 0.24, H - 2 * m - (rest.length ? H * 0.22 : 0)), (h) => {
      const R = { x: 0, y: 0, w: mw, h: H - 2 * m - h - b.capH - g * 1.4 };
      return (rest.length ? Math.abs(Math.log(b.plan(rest, R).total / R.h)) : 0) + Math.abs(Math.log(h / (H * 0.42))) * 0.25;
    });
    b.placeIn(hero, { x: mx, y: my, w: mw, h: hh + b.capH }, { forceCover: hero.kind === 'render' });
    my += hh + b.capH + g * 1.4;
  }
  b.pack(rest, { x: mx, y: my, w: mw, h: H - m - my }, 1.35);
}

function bold(b: Builder) {
  const { W, H, m, g, u } = b;
  const { logo, hero, rest } = b.split();
  const IW = W - 2 * m;
  let y = 0;
  if (hero) {
    const hh = H * (rest.length ? 0.47 : 0.7);
    b.images.push({ type: 'image', id: hero.id, x: 0, y: 0, w: W, h: hh, fit: 'cover', treatment: 'none' });
    b.rects.push({ type: 'rect', key: 'scrim', x: 0, y: hh * 0.45, w: W, h: hh * 0.55, gradient: ['rgba(0,0,0,0)', 'rgba(0,0,0,0.62)'] });
    const tItems = b.titleItems(IW * 0.75, 2, 120, '#ffffff', hh * 0.38);
    const probe = flow(tItems, m, 0, IW * 0.75, 999);
    const tf = flow(tItems, m, hh - m - probe.height, IW * 0.75, 999);
    b.push(tf.runs, 'h');
    if (logo) b.logo(logo, W - m - 140 * u, m, 140 * u, 44 * u);
    y = hh + g * 2;
  } else {
    const tf = flow(b.titleItems(IW, 2, 120), m, m, IW, H * 0.2);
    b.push(tf.runs, 'h');
    y = m + tf.height + g * 2;
  }
  // Statement: concept across the page, large.
  if (b.c.concept) {
    const cf = flow([{ role: 'concept', text: b.c.concept, size: 21 * u, lh: 1.22, weight: 500, family: b.f.body, color: b.t.ink, field: 'concept', tracking: -0.01 }], m, y, IW * 0.82, H * 0.12);
    b.push(cf.runs, 'c');
    y += cf.height + g * 2;
  }
  const footH = 120 * u;
  const footY = H - m - footH;
  const used = b.pack(rest, { x: m, y, w: IW, h: footY - y - g * 2 }, 1.25);
  const fy = Math.min(footY, y + used + g * 2);
  b.rule(m, fy, IW, 2 * u);
  const colW = (IW - g * 2) / 3;
  const desc = flow(b.bodyItems(b.t.ink, b.t.muted, { concept: false }).map((i, k) => (k === 0 ? { ...i, gapBefore: 0 } : i)), m, fy + 16 * u, colW * 2 + g, H - m - fy - 16 * u);
  b.push(desc.runs, 'd');
  b.credits(m + colW * 2 + g * 2, fy + 16 * u, colW);
}

function mosaic(b: Builder) {
  const { W, H, m, g, u } = b;
  const { logo, hero, rest } = b.split();
  const IW = W - 2 * m;
  const lh = b.logo(logo, W - m - 120 * u, m, 120 * u, 40 * u);
  const tf = flow(b.titleItems(IW - (lh ? 140 * u : 0), 2, 140, b.t.ink, H * 0.16), m, m, IW - (lh ? 140 * u : 0), H * 0.22);
  b.push(tf.runs, 'h');
  let y = m + tf.height + 18 * u;
  b.rule(m, y, IW, 3 * u, b.t.accent);
  y += 3 * u + g * 1.5;
  const footH = Math.min(H * 0.17, 210 * u);
  const all = hero ? [hero, ...rest] : rest;
  const used = b.pack(all, { x: m, y, w: IW, h: H - m - footH - y - g * 2 }, 1.3);
  const fy = y + used + g * 2;
  const colW = (IW - g * 4) / 3;
  const fh = H - m - fy;
  const c1 = flow(b.bodyItems(b.t.ink, b.t.muted, { description: false }), m, fy, colW, fh);
  b.push(c1.runs, 'f1');
  const c2 = flow(b.bodyItems(b.t.ink, b.t.muted, { concept: false }).map((i, k) => (k === 0 ? { ...i, gapBefore: 0 } : i)), m + colW + g * 2, fy, colW, fh);
  b.push(c2.runs, 'f2');
  b.credits(m + (colW + g * 2) * 2, fy, colW);
}

/* ---------------- learned templates ---------------- */

export function rankTemplates(assets: Asset[]) {
  const visual = assets.filter((a) => a.kind !== 'logo');
  return templates
    .map((t, i) => {
      const img = t.slots.filter((s) => !['title', 'text', 'logo'].includes(s.k));
      const hasTitle = t.slots.some((s) => s.k === 'title');
      const diff = img.length - visual.length;
      // Extra slots become text blocks; missing slots are worse.
      const score = (diff < 0 ? -diff * 3 : diff * 0.8) + (hasTitle ? 0 : 1.5);
      return { i, score };
    })
    .sort((a, b) => a.score - b.score);
}

type Zone = Rect & { k: string };

const inter = (a: Rect, b: Rect) =>
  Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 1 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 1;
const union = (a: Rect, b: Rect): Rect => {
  const x = Math.min(a.x, b.x), y = Math.min(a.y, b.y);
  return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y };
};

/** Merge neighbouring image slots into larger zones that don't swallow other content. */
function zones(slots: Zone[], blockers: Rect[]): Rect[] {
  let regions: Rect[] = slots.map((s) => ({ ...s }));
  let merged = true;
  while (merged) {
    merged = false;
    outer: for (let i = 0; i < regions.length; i++)
      for (let j = i + 1; j < regions.length; j++) {
        const u = union(regions[i], regions[j]);
        const area = regions[i].w * regions[i].h + regions[j].w * regions[j].h;
        // Merge only if the union is mostly filled and does not cover a blocker.
        if (blockers.some((bl) => inter(u, bl))) continue;
        if (regions.some((r, k) => k !== i && k !== j && inter(u, r))) continue;
        if (area < u.w * u.h * 0.72) continue;
        regions[i] = u;
        regions.splice(j, 1);
        merged = true;
        break outer;
      }
  }
  return regions.sort((a, b) => a.y - b.y || a.x - b.x);
}

function learned(b: Builder) {
  const { W, H, m, g, u } = b;
  const ranked = rankTemplates(b.inp.assets);
  const pickIdx = b.inp.settings.template >= 0 ? b.inp.settings.template : ranked[0].i;
  const t = templates[pickIdx % templates.length];
  const sx = (x: number) => m + x * (W - 2 * m);
  const sy = (y: number) => m + y * (H - 2 * m);
  const rects: Zone[] = t.slots.map((s) => ({ k: s.k, x: sx(s.x) + g / 2, y: sy(s.y) + g / 2, w: s.w * (W - 2 * m) - g, h: s.h * (H - 2 * m) - g }));
  const { logo, hero, rest } = b.split();

  let imgSlots = rects.filter((r) => !['title', 'text', 'logo'].includes(r.k));
  const textSlots: Rect[] = rects.filter((r) => r.k === 'text');
  let titleSlot: Rect | undefined = rects.find((r) => r.k === 'title');
  const logoSlot = rects.find((r) => r.k === 'logo');

  // Hero takes the biggest render-like slot.
  let heroSlot: Zone | undefined;
  if (hero) {
    const cands = imgSlots.filter((s) => ['render', 'sketch'].includes(s.k));
    heroSlot = (cands.length ? cands : imgSlots).sort((a, c) => c.w * c.h - a.w * a.h)[0];
    imgSlots = imgSlots.filter((s) => s !== heroSlot);
  }
  if (!titleSlot) titleSlot = textSlots.sort((a, c) => a.y - c.y).shift();
  if (!titleSlot) titleSlot = imgSlots.sort((a, c) => a.y - c.y || a.w * a.h - c.w * c.h).shift();

  const blockers = [heroSlot, titleSlot, logoSlot, ...textSlots].filter(Boolean) as Rect[];
  const regions = zones(imgSlots, blockers);

  // Not enough images for every zone: the smallest zones host text instead.
  // Every board needs a text zone: borrow the smallest image zone if the template has none.
  if (!textSlots.length && regions.length >= 2) {
    const smallest = regions.reduce((a, c) => (c.w * c.h < a.w * a.h ? c : a));
    textSlots.push(smallest);
    regions.splice(regions.indexOf(smallest), 1);
  }
  while (regions.length > Math.max(1, rest.length)) {
    const smallest = regions.reduce((a, c) => (c.w * c.h < a.w * a.h ? c : a));
    textSlots.push(smallest);
    regions.splice(regions.indexOf(smallest), 1);
  }

  if (hero && heroSlot) b.placeIn(hero, heroSlot, { forceCover: hero.kind === 'render' });
  // Distribute images across zones in proportion to their area (order preserved).
  const total = regions.reduce((s, r) => s + r.w * r.h, 0);
  let cursor = 0;
  regions.forEach((r, i) => {
    const remaining = rest.length - cursor;
    const share = i === regions.length - 1 ? remaining : Math.max(1, Math.min(remaining - (regions.length - 1 - i), Math.round((rest.length * r.w * r.h) / total)));
    b.pack(rest.slice(cursor, cursor + share), r, 1.15, 'center');
    cursor += share;
  });

  if (titleSlot) {
    const tf = flow(b.titleItems(titleSlot.w, 3, 110, b.t.ink, titleSlot.h * 0.85), titleSlot.x, titleSlot.y, titleSlot.w, titleSlot.h);
    b.push(tf.runs, 'h');
  }
  if (logo) {
    if (logoSlot) b.logo(logo, logoSlot.x, logoSlot.y, logoSlot.w, logoSlot.h);
    else b.logo(logo, W - m - 110 * u, m * 0.5, 110 * u, 30 * u);
  }
  const blocks = textSlots.sort((a, c) => c.w * c.h - a.w * a.h);
  if (blocks.length >= 2) {
    b.push(flow(b.bodyItems(), blocks[0].x, blocks[0].y, blocks[0].w, blocks[0].h).runs, 'b');
    b.credits(blocks[1].x, blocks[1].y, blocks[1].w);
  } else if (blocks.length === 1) {
    const main = blocks[0];
    const ch = b.credits(main.x, 0, main.w, b.t.ink, b.t.muted, true);
    if (main.h - ch - 20 * u > main.h * 0.45) {
      b.push(flow(b.bodyItems(), main.x, main.y, main.w, main.h - ch - 20 * u).runs, 'b');
      b.credits(main.x, main.y + main.h - ch, main.w);
    } else {
      b.push(flow(b.bodyItems(), main.x, main.y, main.w, main.h).runs, 'b');
      b.creditsLine(m, H - m * 0.72, W - 2 * m);
    }
  } else {
    b.creditsLine(m, H - m * 0.72, W - 2 * m);
  }
}

const FAMILIES: Record<Family, (b: Builder) => void> = { classic, sidebar, bold, mosaic, learned };

export function buildLayout(inp: LayoutInput): Layout {
  const b = new Builder(inp);
  FAMILIES[inp.settings.family](b);
  // Clamp text runs that would spill over the bottom edge.
  b.texts = b.texts.filter((r) => r.y < b.H - 4 && runHeight(r) > 0);
  return { W: b.W, H: b.H, bg: inp.theme.bg, rects: b.rects, images: b.images, texts: b.texts };
}

export function paperRatio(s: Settings) {
  const p = PAPERS.find((p) => p.id === s.paper)!;
  return s.landscape ? p.w / p.h : p.h / p.w;
}
