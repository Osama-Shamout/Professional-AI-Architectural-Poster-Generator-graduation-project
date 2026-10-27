// 68 designer templates for architecture boards, built from 12 archetypes
// (inspired by real student boards) × palettes × type pairs.
import type { Asset, Content } from '../types';
import type { Doc } from '../editor/model';
import { Kit, PALETTES, TYPES, type Palette } from './kit';

type Arch = (k: Kit) => void;
const M = 46; // page margin
const G = 16; // gutter

/* A · Biophilic info board — circles row, big ringed hero, faded render (ref: Malang) */
const biophilic: Arch = (k) => {
  const { W, H, p } = k;
  const hero = k.takeHero();
  let y = M - 6;
  y += k.title(M, y, W - 2 * M, { lines: 1, max: 64, color: p.accent, align: 'center' }) + 6;
  y += k.subtitle(M, y, W - 2 * M, { align: 'center', color: p.ink }) + 26;
  const colW = 280, rx = M + colW + 30, rw = W - M - rx;
  // Left column: sections.
  let ly = y;
  const secs = k.sections(4);
  if (k.c.concept) { ly += k.heading(null, k.ar ? 'الفكرة' : 'Concept', M, ly, colW, { color: p.accent }); ly += k.body(k.c.concept, M, ly + 4, colW, 120, { size: 10.5 }) + 18; }
  const per = (H - M - 70 - ly) / secs.length;
  for (const s of secs) { const h = k.heading(null, s.head, M, ly, colW, { color: p.accent }); k.body(s.text, M, ly + h + 4, colW, per - h - 22); ly += per; }
  k.credits(M, H - M - 52, colW, { color: p.muted });
  // Right: row of circles.
  const n = Math.min(4, k.left());
  const d = n ? (rw - G * (n - 1)) / n : 0;
  for (let i = 0; i < n; i++) {
    const a = k.take(i < 2 ? 'drawing' : 'render');
    const cx = rx + i * (d + G) + d / 2, cy = y + d / 2 + 10;
    k.circle(cx, cy, d / 2 + 6, { stroke: p.accent, strokeW: 1.4, dashed: true });
    k.img(a, { x: cx - d / 2 + 6, y: cy - d / 2 + 6, w: d - 12, h: d - 12 }, { shape: 'ellipse', fit: 'cover' });
    if (a) k.caption(a, cx - d / 2, cy + d / 2 + 14, d);
  }
  let ry = y + d + 56;
  // Big ringed hero + drawings column.
  const big = rw * 0.56;
  k.circle(rx + big / 2, ry + big / 2, big / 2 + 14, { stroke: p.accent, strokeW: 1.4, dashed: true });
  k.img(hero, { x: rx, y: ry, w: big, h: big }, { shape: 'ellipse', fit: 'cover' });
  const dx = rx + big + 28, dw = W - M - dx;
  k.pack(k.rest('drawing', 3), { x: dx, y: ry, w: dw, h: big }, { gap: 12 });
  ry += big + 36;
  const last = k.take('render');
  k.img(last ?? hero, { x: rx - 20, y: ry, w: W - rx + 20, h: H - ry }, { fade: { dir: 'top', amount: 0.35 }, fit: 'cover' });
  k.logoAt(W - M - 120, H - M - 40, 120, 36);
};

/* B · Inventory — serif title, big number, circle photos, full-bleed faded aerial (ref: Ipoh) */
const inventory: Arch = (k) => {
  const { W, H, p } = k;
  k.text('01', W - M - 140, M - 18, 140, { size: 78, weight: 800, family: k.t.display, color: p.ink, align: 'right', lh: 1, name: 'Number' });
  k.rect({ x: W * 0.62, y: M + 66, w: W * 0.38 - M, h: 6 }, p.ink, { name: 'Rule' });
  k.text(k.ar ? 'تعريف بالمشروع' : 'Project introduction', W * 0.62, M + 80, W * 0.38 - M, { size: 9, weight: 700, upper: true, tracking: 0.08 });
  let y = M + 10;
  y += k.title(M, y, W * 0.56, { lines: 2, max: 76 }) + 10;
  y += k.subtitle(M, y, W * 0.56, { color: p.ink, size: 13 }) + 34;
  const colW = 300;
  let ly = y;
  if (k.c.concept) { ly += k.heading(null, k.ar ? 'الفكرة' : 'Client brief', M, ly, colW, { size: 15 }); ly += k.body(k.c.concept, M, ly + 6, colW, 140, { size: 10 }) + 20; }
  for (const s of k.sections(2)) { const h = k.heading(null, s.head, M, ly, colW, { size: 15 }); ly += h + 6 + k.body(s.text, M, ly + h + 6, colW, 190) + 22; }
  const rx = M + colW + 34, rw = W - M - rx;
  const top = y;
  const d = rw * 0.42;
  const a1 = k.take('render'), a2 = k.take('drawing');
  k.img(a1, { x: rx, y: top, w: d, h: d }, { shape: 'ellipse', fit: 'cover', shadow: true });
  k.img(a2, { x: rx + rw - d * 0.8, y: top + d * 0.45, w: d * 0.8, h: d * 0.8 }, { shape: 'ellipse', fit: 'cover', shadow: true });
  const py = top + d * 1.3 + 20;
  const bandTop = H * 0.62;
  k.pack(k.rest('drawing', 4), { x: rx, y: py, w: rw, h: bandTop - py - 20 }, { gap: 12 });
  k.img(k.takeHero(), { x: 0, y: bandTop, w: W, h: H - bandTop }, { fade: { dir: 'top', amount: 0.32 }, fit: 'cover' });
  k.credits(M, H - M - 10, W - 2 * M, { inline: true, color: '#ffffff' });
};

/* C · Dense grid — plans band, renders band, section, hero (ref: Otraparte) */
const dense: Arch = (k) => {
  const { W, H, p } = k;
  let y = M - 10;
  const lw = k.logoAt(W - M - 130, y, 130, 40);
  y += k.title(M, y, W - 2 * M - (lw ? 150 : 0), { lines: 1, max: 40 }) + 4;
  y += k.subtitle(M, y, W * 0.7) + 14;
  k.rect({ x: M, y, w: W - 2 * M, h: 2 }, p.ink, { name: 'Rule' });
  y += 16;
  const colW = 210;
  k.text(k.c.concept || '', M, y, colW, { size: 11, weight: 500, lh: 1.4, maxH: 150, name: 'Concept' });
  k.body(k.c.description, M, y + 160, colW, H * 0.42 - 160);
  const bx = M + colW + 24, bw = W - M - bx;
  const h1 = k.pack(k.rest('drawing', 3), { x: bx, y, w: bw, h: H * 0.24 }, { gap: 12 });
  y += Math.max(h1, H * 0.12) + 22;
  const r2 = [k.take('render'), k.take('render')].filter(Boolean) as Asset[];
  y += k.pack(r2, { x: bx, y, w: bw, h: H * 0.17 }, { gap: 12 }) + 22;
  const more = k.rest('drawing');
  if (more.length) y += k.pack(more.slice(0, 3), { x: M, y, w: W - 2 * M, h: H * 0.14 }, { gap: 12 }) + 22;
  k.img(k.takeHero(), { x: M, y, w: W - 2 * M, h: H - M - 26 - y }, { fit: 'cover' });
  k.credits(M, H - M - 12, W - 2 * M, { inline: true });
};

/* D · Ring — circular hero with rings, sections around (ref: Marco teórico) */
const ring: Arch = (k) => {
  const { W, H, p } = k;
  k.rect({ x: 0, y: 0, w: W, h: H * 0.5 }, p.soft, { name: 'Band' });
  let y = M;
  y += k.title(M, y, W * 0.48, { lines: 3, max: 64, color: p.accent }) + 8;
  k.subtitle(M, y, W * 0.45, { color: p.ink });
  const d = W * 0.5, cx = W * 0.7, cy = M + d / 2 + 30;
  k.circle(cx, cy, d / 2 + 26, { stroke: p.accent, strokeW: 10, opacity: 0.85 });
  k.circle(cx, cy, d / 2 + 48, { stroke: p.accent, strokeW: 1.5, dashed: true });
  k.img(k.takeHero(), { x: cx - d / 2, y: cy - d / 2, w: d, h: d }, { shape: 'ellipse', fit: 'cover' });
  let ly = y + 70;
  if (k.c.concept) { ly += k.heading(1, k.ar ? 'الفكرة' : 'Concept', M, ly, W * 0.36); ly += k.body(k.c.concept, M, ly + 4, W * 0.36, 110, { size: 10.5 }) + 16; }
  const s1 = k.sections(1)[0];
  ly += k.heading(2, s1.head, M, ly, W * 0.36); k.body(s1.text, M, ly + 4, W * 0.36, H * 0.5 - ly - 10);
  const by = H * 0.53;
  const colW = (W - 2 * M - 2 * G) / 3;
  const secs = k.sections(4).slice(1);
  secs.forEach((s, i) => { const x = M + i * (colW + G); const h = k.heading(i + 3, s.head, x, by, colW); k.body(s.text, x, by + h + 4, colW, 110); });
  const py = by + 150;
  const d2 = H - M - py - 30;
  const small = k.take('render');
  if (small) { k.circle(W - M - d2 * 0.42, py + d2 * 0.42, d2 * 0.42 + 10, { stroke: p.accent, strokeW: 6 }); k.img(small, { x: W - M - d2 * 0.84, y: py, w: d2 * 0.84, h: d2 * 0.84 }, { shape: 'ellipse', fit: 'cover' }); }
  k.pack(k.rest('drawing', 4), { x: M, y: py, w: W - 2 * M - (small ? d2 * 0.84 + 30 : 0), h: d2 }, { gap: 12 });
  k.credits(M, H - M - 8, W - 2 * M, { inline: true });
};

/* E · Sidebar letter — dark panel with a giant letter, tall plan, faded hero (ref: Parque A2) */
const sidebar: Arch = (k) => {
  const { W, H, p } = k;
  const sw = W * 0.24;
  k.rect({ x: 0, y: 0, w: sw, h: H }, p.panel, { name: 'Panel' });
  const letter = (k.c.title || 'A').trim()[0]?.toUpperCase() ?? 'A';
  k.text(letter, 24, 18, sw - 40, { size: 150, weight: 800, family: k.t.display, color: p.panelInk, lh: 1, name: 'Letter' });
  let y = 200;
  y += k.title(24, y, sw - 44, { lines: 4, max: 34, color: p.accent }) + 14;
  y += k.text(k.c.concept || '', 24, y, sw - 44, { size: 9.6, color: p.panelInk, lh: 1.5, maxH: H * 0.3, name: 'Concept' }) + 18;
  k.credits(24, H - M - 70, sw - 44, { color: p.panelInk });
  const cx = sw + 28, cw = W * 0.4;
  const plan = k.take('drawing');
  k.img(plan, { x: cx, y: M, w: cw, h: H * 0.56 }, { fit: 'contain' });
  if (plan) k.caption(plan, cx, M + H * 0.56 + 6, cw);
  const rx = cx + cw + 26, rw = W - M - rx;
  let ry = M;
  ry += k.heading(null, k.ar ? 'المشروع' : 'Project', rx, ry, rw, { rule: true }) + 6;
  ry += k.body(k.c.description, rx, ry, rw, H * 0.3) + 20;
  k.pack(k.rest('drawing', 3), { x: rx, y: ry, w: rw, h: H * 0.6 - ry }, { gap: 10 });
  const hy = H * 0.64;
  k.img(k.takeHero(), { x: sw, y: hy, w: W - sw, h: H - hy }, { fade: { dir: 'top', amount: 0.3 }, fit: 'cover' });
  const r2 = k.take('render');
  if (r2) k.img(r2, { x: 24, y: H * 0.62, w: sw - 48, h: (sw - 48) * 0.7 }, { fit: 'cover', stroke: { color: p.panelInk, width: 3 } });
};

/* F · Continuum — misty hero top, drawings grid, renders column (ref: Continuum) */
const continuum: Arch = (k) => {
  const { W, H, p } = k;
  const heroH = H * 0.4;
  k.img(k.takeHero(), { x: 0, y: 0, w: W, h: heroH }, { fade: { dir: 'bottom', amount: 0.35 }, fit: 'cover' });
  k.rect({ x: 0, y: 0, w: W, h: heroH * 0.34 }, p.bg, { gradient: [p.bg, 'rgba(255,255,255,0)'], name: 'Mist' });
  let y = M - 8;
  const th = k.title(M, y, W * 0.5, { lines: 1, max: 74 });
  k.subtitle(W * 0.52 + 10, y + 6, W * 0.48 - M - 10, { color: p.ink, size: 11 });
  y += th + 6;
  k.text(k.c.concept || '', M, y, W * 0.6, { size: 10, color: p.ink, lh: 1.4, maxH: 50, name: 'Concept' });
  const top = heroH + 10;
  const colX = W * 0.72;
  const rends = k.rest('render', 4);
  const rh = rends.length ? (H - M - top - G * (rends.length - 1)) / rends.length : 0;
  rends.forEach((a, i) => k.img(a, { x: colX, y: top + i * (rh + G), w: W - colX, h: rh }, { fit: 'cover' }));
  const dw = colX - M - 24;
  const used = k.pack(k.rest('drawing', 6), { x: M, y: top, w: dw, h: H * 0.38 }, { gap: 14 });
  const ty = top + used + 22;
  k.heading(null, k.ar ? 'الوصف' : 'Description', M, ty, dw * 0.5, { rule: true });
  k.body(k.c.description, M, ty + 26, dw * 0.5 - 10, H - M - ty - 60);
  k.credits(M + dw * 0.5 + 20, ty + 26, dw * 0.5 - 20);
  k.logoAt(M + dw * 0.5 + 20, H - M - 40, 140, 36, false);
};

/* G · S-curve — stacked renders cut by a wave, drawings and palette (ref: Lancet café) */
const scurve: Arch = (k) => {
  const { W, H, p } = k;
  // Only real renders go in the photo column; drawings sit on the paper side.
  const photoCount = k.renders.filter((r) => r !== k.hero).length;
  const rends = [k.takeHero(), ...k.rest('render', Math.min(3, photoCount))].filter(Boolean) as Asset[];
  const lw = W * 0.6;
  const rh = rends.length ? (H - G * (rends.length - 1)) / rends.length : 0;
  rends.forEach((a, i) => k.img(a, { x: 0, y: i * (rh + G), w: lw, h: rh }, { fit: 'cover' }));
  // The wave: paper-coloured panel with an S-curved left edge, laid over the photos.
  const panel = k.rect({ x: W * 0.4, y: 0, w: W * 0.6, h: H }, p.bg, { name: 'Wave' });
  panel.mask = { shape: 'wave-left' };
  panel.shadow = { x: -8, y: 0, blur: 30, color: 'rgba(0,0,0,0.18)' };
  const rx = W * 0.56, rw = W - M - rx;
  let y = M;
  y += k.title(rx, y, rw, { lines: 2, max: 54, color: p.accent }) + 6;
  y += k.subtitle(rx, y, rw, { color: p.ink }) + 20;
  const used = k.pack(k.rest('drawing', 3), { x: rx, y, w: rw, h: H * 0.42 }, { gap: 12 });
  y += used + 20;
  y += k.text(k.c.concept || '', rx, y, rw, { size: 11, italic: true, family: k.t.display, color: p.ink, lh: 1.35, maxH: 90, name: 'Concept' }) + 14;
  // Colour palette from the renders.
  const cols = [...new Set(rends.flatMap((a) => a.colors))].slice(0, 5);
  const d = 34;
  cols.forEach((c0, i) => k.circle(rx + d / 2 + i * (d + 10), y + d / 2, d / 2, { fill: c0 }));
  if (cols.length) { k.text(k.ar ? 'لوحة الألوان' : 'Colour palette', rx + cols.length * (d + 10) + 6, y + 9, 160, { size: 12, italic: true, family: k.t.display, color: p.ink }); y += d + 18; }
  k.body(k.c.description, rx, y, rw, H - M - y - 50);
  k.credits(rx, H - M - 16, rw, { inline: true });
};

/* H · Magazine split — full-bleed hero half, editorial column */
const magazine: Arch = (k) => {
  const { W, H, p } = k;
  const hw = W * 0.5;
  k.img(k.takeHero(), { x: 0, y: 0, w: hw, h: H }, { fit: 'cover' });
  const rx = hw + 40, rw = W - M - rx;
  let y = M;
  y += k.text(k.c.subtitle || '', rx, y, rw, { size: 10, weight: 700, upper: true, tracking: 0.14, color: p.accent }) + 12;
  y += k.title(rx, y, rw, { lines: 3, max: 78 }) + 22;
  y += k.text(k.c.concept || '', rx, y, rw, { size: 15, weight: 500, lh: 1.32, maxH: 150, name: 'Concept' }) + 22;
  const used = k.pack(k.rest('any', 4), { x: rx, y, w: rw, h: H * 0.42 }, { gap: 12 });
  y += used + 22;
  k.body(k.c.description, rx, y, rw, H - M - y - 70);
  k.credits(rx, H - M - 56, rw, { color: p.muted });
  k.logoAt(M, H - M - 40, 130, 36, false);
};

/* I · Centre stage — hero in a big circle, drawings around, three text columns */
const centre: Arch = (k) => {
  const { W, H, p } = k;
  let y = M - 6;
  y += k.title(M, y, W - 2 * M, { lines: 1, max: 80, align: 'center' }) + 6;
  y += k.subtitle(M, y, W - 2 * M, { align: 'center' }) + 22;
  const d = W * 0.58, cx = W / 2, cy = y + d / 2;
  k.circle(cx, cy, d / 2 + 18, { fill: p.soft });
  k.img(k.takeHero(), { x: cx - d / 2, y: cy - d / 2, w: d, h: d }, { shape: 'ellipse', fit: 'cover' });
  const sideW = (W - d) / 2 - M - 24;
  const left = k.rest('drawing', 4);
  k.pack(left.slice(0, 2), { x: M, y, w: sideW, h: d }, { gap: 12, align: 'center' });
  k.pack(left.slice(2, 4), { x: W - M - sideW, y, w: sideW, h: d }, { gap: 12, align: 'center' });
  const by = cy + d / 2 + 40;
  const more = k.rest('any', 4);
  const bandH = more.length ? H * 0.17 : 0;
  if (more.length) k.pack(more, { x: M, y: by, w: W - 2 * M, h: bandH }, { gap: 12 });
  const ty = by + (more.length ? bandH + 30 : 0);
  const colW = (W - 2 * M - 2 * G) / 3;
  k.rect({ x: M, y: ty - 14, w: W - 2 * M, h: 2 }, p.accent, { name: 'Rule' });
  k.body(k.c.concept, M, ty, colW, H - M - ty, { size: 10 });
  k.body(k.c.description, M + colW + G, ty, colW, H - M - ty);
  k.credits(M + 2 * (colW + G), ty, colW);
};

/* J · Arches — renders framed by arches, centred title, grid */
const arches: Arch = (k) => {
  const { W, H, p } = k;
  const n = Math.max(1, Math.min(3, k.left('render') || 1));
  const aw = (W - 2 * M - G * (n - 1)) / n, ah = aw * 1.35;
  for (let i = 0; i < n; i++) k.img(i === 0 ? k.takeHero() : k.take('render'), { x: M + i * (aw + G), y: M, w: aw, h: ah }, { shape: 'arch', fit: 'cover' });
  let y = M + ah + 26;
  y += k.title(M, y, W - 2 * M, { lines: 1, max: 86, align: 'center', color: p.accent }) + 6;
  y += k.subtitle(M, y, W - 2 * M, { align: 'center', color: p.ink }) + 24;
  const used = k.pack(k.rest('drawing', 6), { x: M, y, w: W - 2 * M, h: H - y - M - 180 }, { gap: 14 });
  y += used + 26;
  const colW = (W - 2 * M - G * 2) / 3;
  k.body(k.c.concept, M, y, colW, H - M - y, { size: 10.5 });
  k.body(k.c.description, M + colW + G, y, colW, H - M - y);
  k.credits(M + 2 * (colW + G), y, colW);
};

/* K · Strips — numbered bands, each a part of the story */
const strips: Arch = (k) => {
  const { W, H, p } = k;
  let y = M - 6;
  const lw = k.logoAt(W - M - 120, y, 120, 36);
  y += k.title(M, y, W - 2 * M - (lw ? 140 : 0), { lines: 1, max: 72 }) + 4;
  y += k.subtitle(M, y, W - 2 * M) + 18;
  const secs = k.sections(4);
  const items = [k.takeHero(), ...k.rest()].filter(Boolean) as Asset[];
  const n = Math.max(3, Math.min(4, Math.ceil(items.length / 2)));
  const bh = (H - M - y - G * (n - 1)) / n;
  const tw = W * 0.27;
  for (let i = 0; i < n; i++) {
    const by = y + i * (bh + G);
    k.rect({ x: M, y: by, w: W - 2 * M, h: 1.5 }, p.ink, { name: 'Rule' });
    const s = i === 0 && k.c.concept ? { head: k.ar ? 'الفكرة' : 'Concept', text: k.c.concept } : secs[i];
    const h = k.heading(i + 1, s.head, M, by + 12, tw);
    k.body(s.text, M, by + 16 + h, tw - 10, bh - h - 30);
    const chunk = items.slice(Math.round((i * items.length) / n), Math.round(((i + 1) * items.length) / n));
    k.pack(chunk, { x: M + tw + 20, y: by + 12, w: W - M - (M + tw + 20), h: bh - 18 }, { gap: 12 });
  }
};

/* L · Collage — tilted prints with shadows, editorial type */
const collage: Arch = (k) => {
  const { W, H, p } = k;
  const hero = k.takeHero();
  k.img(hero, { x: M + 10, y: M + 20, w: W * 0.66, h: W * 0.46 }, { fit: 'cover', rot: -2.2, shadow: true, stroke: { color: '#ffffff', width: 10 } });
  const prints = k.rest('render', 2);
  prints.forEach((a, i) => k.img(a, { x: W * (0.58 + i * 0.05), y: M + 60 + i * 230, w: W * 0.36, h: W * 0.26 }, { fit: 'cover', rot: i ? -3 : 4, shadow: true, stroke: { color: '#ffffff', width: 9 } }));
  let y = M + W * 0.46 + 70;
  y = Math.max(y, M + 60 + prints.length * 230 + 20);
  y += k.title(M, y, W * 0.62, { lines: 2, max: 90 }) + 10;
  y += k.text(k.c.concept || '', M, y, W * 0.55, { size: 14, italic: true, family: k.t.display, lh: 1.35, color: p.ink, maxH: 110, name: 'Concept' }) + 20;
  const used = k.pack(k.rest('drawing', 4), { x: M, y, w: W - 2 * M, h: H - M - y - 120 }, { gap: 14 });
  y += used + 24;
  const colW = (W - 2 * M - G) / 2;
  k.body(k.c.description, M, y, colW, H - M - y);
  k.credits(M + colW + G, y, colW);
};

/* M · Diagonal — slanted hero cut, vertical title along the edge */
const diagonal: Arch = (k) => {
  const { W, H, p } = k;
  const hero = k.takeHero();
  k.img(hero, { x: 0, y: 0, w: W, h: H * 0.56 }, { shape: 'slant', fit: 'cover' });
  k.rect({ x: W * 0.06, y: H * 0.5, w: W * 0.36, h: 10 }, p.accent, { name: 'Accent bar', rot: -8 });
  // Vertical title running up the right edge.
  const tw = H * 0.5;
  k.text(k.c.title || 'Project Title', W - M - 40 - tw / 2 + 20, H * 0.32, tw, { size: 64, weight: k.t.dWeight, family: k.t.display, color: p.ink, lh: 1, rot: -90, upper: k.t.upper, name: 'Title', align: 'center' });
  let y = H * 0.6;
  y += k.subtitle(M, y, W * 0.6, { color: p.accent, size: 13 }) + 10;
  y += k.text(k.c.concept || '', M, y, W * 0.6, { size: 18, weight: 500, lh: 1.3, maxH: 120, name: 'Concept' }) + 22;
  const used = k.pack(k.rest('any', 5), { x: M, y, w: W * 0.66, h: H - M - y - 90 }, { gap: 12 });
  k.body(k.c.description, M, y + used + 18, W * 0.42, H - M - y - used - 20);
  k.credits(M + W * 0.46, y + used + 18, W * 0.22);
  k.logoAt(W - M - 110, H - M - 36, 110, 36);
};

/* N · Typographic — giant outline title behind floating images */
const typographic: Arch = (k) => {
  const { W, H, p } = k;
  const word = (k.c.title || 'ARCH').split(/\s+/)[0].toUpperCase();
  k.text(word, -20, H * 0.06, W + 40, { size: Math.min(380, (W * 1.5) / Math.max(3, word.length)), weight: 900, family: k.t.display, color: p.soft, lh: 0.9, name: 'Background word' });
  const hero = k.takeHero();
  k.img(hero, { x: W * 0.12, y: H * 0.14, w: W * 0.76, h: H * 0.34 }, { fit: 'cover', shadow: true, radius: 6 });
  const r2 = k.rest('render', 2);
  r2.forEach((a, i) => k.img(a, { x: i ? W * 0.6 : M, y: H * (0.4 + i * 0.04), w: W * 0.32, h: W * 0.22 }, { fit: 'cover', shadow: true, rot: i ? 3 : -3, stroke: { color: '#ffffff', width: 6 } }));
  let y = H * 0.6;
  y += k.title(M, y, W - 2 * M, { lines: 2, max: 70 }) + 8;
  y += k.subtitle(M, y, W - 2 * M, { color: p.accent }) + 18;
  const colW = (W - 2 * M - 2 * G) / 3;
  const used = k.pack(k.rest('drawing', 3), { x: M, y, w: W - 2 * M, h: H * 0.16 }, { gap: 12 });
  y += used + 20;
  k.body(k.c.concept, M, y, colW, H - M - y, { size: 11 });
  k.body(k.c.description, M + colW + G, y, colW, H - M - y);
  k.credits(M + 2 * (colW + G), y, colW);
};

/* O · Process — the design story as numbered steps on a timeline */
const process: Arch = (k) => {
  const { W, H, p } = k;
  let y = M - 6;
  y += k.title(M, y, W - 2 * M, { lines: 1, max: 70 }) + 6;
  y += k.subtitle(M, y, W - 2 * M) + 20;
  const hero = k.takeHero();
  k.img(hero, { x: M, y, w: W - 2 * M, h: H * 0.28 }, { fit: 'cover', radius: 4 });
  y += H * 0.28 + 40;
  // Timeline of up to 4 steps.
  const steps = k.rest('any', 4);
  const n = Math.max(1, steps.length);
  const sw = (W - 2 * M) / n;
  k.line(M + sw / 2, y + 22, W - M - sw / 2, y + 22, p.accent, 2, true);
  const secs = k.sections(4);
  // Use the full page height: step pictures grow to fill what is left.
  const ty = H - M - 150;
  const ih = Math.max(sw * 0.75, ty - (y + 60) - 190);
  steps.forEach((a, i) => {
    const cx = M + sw * i + sw / 2;
    k.circle(cx, y + 22, 20, { fill: p.accent });
    k.text(String(i + 1).padStart(2, '0'), cx - 20, y + 13, 40, { size: 15, weight: 800, family: k.t.display, color: '#ffffff', align: 'center', name: 'Step number' });
    k.img(a, { x: cx - sw / 2 + 10, y: y + 60, w: sw - 20, h: ih }, { fit: a.kind === 'render' ? 'cover' : 'contain', radius: 4 });
    const h = k.heading(null, secs[i].head, cx - sw / 2 + 10, y + 70 + ih, sw - 20, { size: 12 });
    k.body(secs[i].text, cx - sw / 2 + 10, y + 74 + ih + h, sw - 20, 130, { size: 8.6 });
  });
  k.rect({ x: M, y: ty, w: W - 2 * M, h: 2 }, p.ink, { name: 'Rule' });
  k.text(k.c.concept || '', M, ty + 18, W * 0.58, { size: 15, weight: 500, lh: 1.32, maxH: H - M - ty - 30, name: 'Concept' });
  k.credits(W * 0.66, ty + 18, W * 0.34 - M);
};

/* P · Technical — blueprint grid, white line drawings, labelled sheet */
const technical: Arch = (k) => {
  const { W, H, p } = k;
  for (let x = M; x <= W - M; x += 40) k.line(x, M, x, H - M, p.muted, 0.4);
  for (let y = M; y <= H - M; y += 40) k.line(M, y, W - M, y, p.muted, 0.4);
  k.rect({ x: M, y: M, w: W - 2 * M, h: H - 2 * M }, 'none', { stroke: p.ink, strokeW: 2, name: 'Sheet border' });
  // Title block bottom-right, like a real drawing sheet.
  const tbW = W * 0.42, tbH = 150, tbx = W - M - tbW, tby = H - M - tbH;
  k.rect({ x: tbx, y: tby, w: tbW, h: tbH }, p.bg, { stroke: p.ink, strokeW: 2, name: 'Title block' });
  k.title(tbx + 14, tby + 12, tbW - 28, { lines: 2, max: 34, color: p.ink });
  k.subtitle(tbx + 14, tby + 84, tbW - 28, { color: p.accent, size: 10 });
  k.credits(tbx + 14, tby + 104, tbW - 28, { inline: true, color: p.ink });
  const hero = k.takeHero();
  k.img(hero, { x: M + 20, y: M + 20, w: W - 2 * M - 40, h: H * 0.32 }, { fit: 'cover', stroke: { color: p.ink, width: 2 } });
  const y = M + 40 + H * 0.32;
  k.pack(k.rest('drawing', 6), { x: M + 20, y, w: W - 2 * M - 40, h: tby - y - 30 }, { gap: 16 });
  k.body(k.c.concept + '\n\n' + (k.c.description || ''), M + 20, tby, W - 2 * M - tbW - 50, tbH, { size: 8.4 });
};

/* Q · Hexagon — a honeycomb cluster of photos and drawings */
const hexagon: Arch = (k) => {
  const { W, H, p } = k;
  let y = M - 6;
  y += k.title(M, y, W * 0.7, { lines: 2, max: 76, color: p.accent }) + 8;
  y += k.subtitle(M, y, W * 0.7) + 16;
  const photoCount = k.renders.filter((r) => r !== k.hero).length;
  const items = [k.takeHero(), ...k.rest('render', Math.min(6, photoCount))].filter(Boolean) as Asset[];
  // Pad the honeycomb with drawings only if there are too few photos.
  if (items.length < 4) items.push(...k.rest('drawing', 4 - items.length));
  const r = W * 0.15, hw = r * 2, hh = r * 1.75;
  const cx = W / 2, cy = y + hh * 1.7;
  const cells: [number, number][] = [[0, 0], [-1.5, -0.5], [1.5, -0.5], [-1.5, 0.5], [1.5, 0.5], [0, -1], [0, 1]];
  items.slice(0, 7).forEach((a, i) => {
    const [dx, dy] = cells[i];
    const big = i === 0 ? 1.0 : 0.94;
    k.img(a, { x: cx + dx * r - (hw * big) / 2, y: cy + dy * hh - (hh * big) / 2, w: hw * big, h: hh * big }, { shape: 'hexagon', fit: 'cover' });
  });
  const ty = cy + hh * 1.6 + 20;
  const colW = (W - 2 * M - 2 * G) / 3;
  k.heading(null, k.ar ? 'الفكرة' : 'Concept', M, ty, colW, { color: p.accent });
  k.body(k.c.concept, M, ty + 22, colW, H - M - ty - 22, { size: 11 });
  k.heading(null, k.ar ? 'المشروع' : 'Project', M + colW + G, ty, colW, { color: p.accent });
  k.body(k.c.description, M + colW + G, ty + 22, colW, H - M - ty - 22);
  k.credits(M + 2 * (colW + G), ty + 22, colW);
};

/* R · Frame — thick coloured frame, inner sheet, title on the frame */
const frame: Arch = (k) => {
  const { W, H, p } = k;
  const F = 60;
  k.rect({ x: 0, y: 0, w: W, h: H }, p.panel, { name: 'Frame' });
  k.rect({ x: F, y: F + 50, w: W - 2 * F, h: H - 2 * F - 50 }, p.bg, { name: 'Sheet' });
  k.text(k.c.title || 'Project Title', F, 22, W - 2 * F, { size: 46, weight: k.t.dWeight, family: k.t.display, color: p.panelInk, lh: 1, upper: k.t.upper, maxH: 70, name: 'Title' });
  k.text(k.c.subtitle || '', F, H - F + 18, W - 2 * F, { size: 11, weight: 600, upper: true, tracking: 0.14, color: p.panelInk, name: 'Subtitle' });
  const ix = F + 24, iw = W - 2 * F - 48;
  let y = F + 74;
  const hero = k.takeHero();
  k.img(hero, { x: ix, y, w: iw, h: H * 0.34 }, { fit: 'cover' });
  y += H * 0.34 + 20;
  const colW = iw * 0.3;
  k.text(k.c.concept || '', ix, y, colW, { size: 14, weight: 500, lh: 1.35, maxH: 200, name: 'Concept' });
  k.body(k.c.description, ix, y + 210, colW, H - F - 24 - y - 210);
  k.pack(k.rest('any', 6), { x: ix + colW + 24, y, w: iw - colW - 24, h: H - F - 24 - y }, { gap: 12 });
};

/* ---------------- catalogue ---------------- */

export interface Preset { id: string; name: string; cat: 'info' | 'organic' | 'bold' | 'collage'; arch: Arch; pal: string; type: string }

const def = (arch: Arch, base: string, cat: Preset['cat'], combos: [string, string, string][]): Preset[] =>
  combos.map(([pal, type, label]) => ({ id: `${base}-${pal}-${type}`, name: label, cat, arch, pal, type }));

export const PRESETS: Preset[] = [
  ...def(biophilic, 'biophilic', 'info', [['sage', 'geometric', 'Biophilic'], ['paper', 'serif', 'Biophilic · Paper'], ['white', 'grotesk', 'Biophilic · White'], ['terracotta', 'editorial', 'Biophilic · Clay']]),
  ...def(inventory, 'inventory', 'info', [['sand', 'serif', 'Inventory'], ['concrete', 'grotesk', 'Inventory · Concrete'], ['mist', 'editorial', 'Inventory · Mist'], ['charcoal', 'serif', 'Inventory · Night']]),
  ...def(dense, 'dense', 'info', [['white', 'grotesk', 'Dense Grid'], ['paper', 'mono', 'Dense Grid · Technical'], ['concrete', 'space', 'Dense Grid · Concrete'], ['blueprint', 'mono', 'Dense Grid · Blueprint']]),
  ...def(ring, 'ring', 'organic', [['maroon', 'serif', 'Ring'], ['sage', 'editorial', 'Ring · Sage'], ['charcoal', 'geometric', 'Ring · Night'], ['terracotta', 'serif', 'Ring · Clay']]),
  ...def(sidebar, 'sidebar', 'bold', [['white', 'grotesk', 'Letter Sidebar'], ['sand', 'space', 'Letter Sidebar · Sand'], ['concrete', 'grotesk', 'Letter Sidebar · Concrete'], ['paper', 'editorial', 'Letter Sidebar · Paper'], ['charcoal', 'mono', 'Letter Sidebar · Night'], ['blueprint', 'mono', 'Letter Sidebar · Blueprint']]),
  ...def(continuum, 'continuum', 'bold', [['mist', 'geometric', 'Continuum'], ['white', 'grotesk', 'Continuum · White'], ['charcoal', 'space', 'Continuum · Night'], ['sand', 'serif', 'Continuum · Sand']]),
  ...def(scurve, 'scurve', 'organic', [['mist', 'serif', 'S-Curve'], ['sage', 'editorial', 'S-Curve · Sage'], ['terracotta', 'geometric', 'S-Curve · Clay'], ['paper', 'serif', 'S-Curve · Paper'], ['white', 'space', 'S-Curve · White']]),
  ...def(magazine, 'magazine', 'bold', [['white', 'editorial', 'Magazine'], ['charcoal', 'grotesk', 'Magazine · Night'], ['paper', 'serif', 'Magazine · Paper'], ['blueprint', 'space', 'Magazine · Blueprint'], ['white', 'poster', 'Magazine · Poster']]),
  ...def(centre, 'centre', 'organic', [['white', 'geometric', 'Centre Stage'], ['sage', 'serif', 'Centre Stage · Sage'], ['charcoal', 'editorial', 'Centre Stage · Night'], ['sand', 'grotesk', 'Centre Stage · Sand']]),
  ...def(arches, 'arches', 'organic', [['terracotta', 'serif', 'Arches'], ['white', 'grotesk', 'Arches · White'], ['mist', 'editorial', 'Arches · Mist'], ['sage', 'geometric', 'Arches · Sage'], ['sand', 'fraunces', 'Arches · Fraunces']]),
  ...def(strips, 'strips', 'info', [['concrete', 'mono', 'Strips'], ['white', 'space', 'Strips · White'], ['paper', 'grotesk', 'Strips · Paper'], ['sage', 'serif', 'Strips · Sage']]),
  ...def(collage, 'collage', 'collage', [['paper', 'editorial', 'Collage'], ['charcoal', 'serif', 'Collage · Night'], ['white', 'geometric', 'Collage · White']]),
  ...def(diagonal, 'diagonal', 'bold', [['white', 'grotesk', 'Diagonal'], ['charcoal', 'space', 'Diagonal · Night'], ['terracotta', 'editorial', 'Diagonal · Clay']]),
  ...def(typographic, 'typo', 'bold', [['white', 'grotesk', 'Typographic'], ['sand', 'serif', 'Typographic · Sand'], ['charcoal', 'grotesk', 'Typographic · Night'], ['mist', 'syne', 'Typographic · Syne']]),
  ...def(process, 'process', 'info', [['white', 'space', 'Process'], ['sage', 'geometric', 'Process · Sage'], ['paper', 'editorial', 'Process · Paper']]),
  ...def(technical, 'technical', 'info', [['blueprint', 'mono', 'Technical Sheet'], ['white', 'mono', 'Technical · White'], ['concrete', 'mono', 'Technical · Concrete']]),
  ...def(hexagon, 'hexagon', 'organic', [['white', 'geometric', 'Hexagon'], ['sage', 'serif', 'Hexagon · Sage'], ['maroon', 'editorial', 'Hexagon · Maroon']]),
  ...def(frame, 'frame', 'bold', [['terracotta', 'editorial', 'Frame'], ['charcoal', 'grotesk', 'Frame · Night'], ['sage', 'serif', 'Frame · Sage']]),
];

/** One entry per layout: the colour/type versions of the same archetype are its styles, not more templates. */
export interface Layout { base: string; name: string; cat: Preset['cat']; styles: Preset[] }
export const LAYOUTS: Layout[] = [];
for (const p of PRESETS) {
  const base = p.id.split('-')[0];
  const l = LAYOUTS.find((x) => x.base === base);
  if (l) l.styles.push(p);
  else LAYOUTS.push({ base, name: p.name.split(' · ')[0], cat: p.cat, styles: [p] });
}

export function buildPreset(p: Preset, assets: Asset[], content: Content, W = 1000, H = 1414, palette?: Palette): Doc {
  const k = new Kit(W, H, palette ?? PALETTES[p.pal], TYPES[p.type], assets, content);
  p.arch(k);
  return k.doc();
}
