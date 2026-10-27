import type { TextLine, TextRun } from '../types';
import { stack } from './styles';

let ctx: CanvasRenderingContext2D | null = null;
const cache = new Map<string, number>();

function c2d() {
  if (!ctx) ctx = document.createElement('canvas').getContext('2d')!;
  return ctx;
}

export const isRTL = (s: string) => /[֐-ࣿיִ-ﻼ]/.test(s);

export function fontString(size: number, weight: number, family: string, italic = false) {
  return `${italic ? 'italic ' : ''}${weight} ${size}px ${stack(family)}`;
}

/** Text width in layout units, including letter-spacing (tracking in em). */
export function measure(text: string, size: number, weight: number, family: string, italic = false, tracking = 0) {
  if (tracking && isRTL(text)) tracking = 0; // letter-spacing breaks Arabic joining
  // Measure at a fixed size and scale – keeps the cache small and stable.
  const key = `${weight}|${family}|${italic}|${text}`;
  let w = cache.get(key);
  if (w === undefined) {
    const c = c2d();
    c.font = fontString(100, weight, family, italic);
    w = c.measureText(text).width / 100;
    if (cache.size > 20000) cache.clear();
    cache.set(key, w);
  }
  return w * size + tracking * size * Math.max(0, [...text].length - 1);
}

export function clearMeasureCache() {
  cache.clear();
}

export interface Style {
  size: number; weight: number; family: string; italic?: boolean; tracking?: number; upper?: boolean;
}

export function wrap(text: string, maxW: number, s: Style): TextLine[] {
  const src = s.upper ? text.toUpperCase() : text;
  const m = (t: string) => measure(t, s.size, s.weight, s.family, s.italic, s.tracking ?? 0);
  const lines: TextLine[] = [];
  for (const para of src.split(/\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { lines.push({ text: '', w: 0 }); continue; }
    let cur = '';
    for (let word of words) {
      // Break words that cannot fit on a line on their own.
      while (m(word) > maxW && word.length > 1) {
        let cut = word.length - 1;
        while (cut > 1 && m(word.slice(0, cut)) > maxW) cut--;
        if (cur) { lines.push({ text: cur, w: m(cur) }); cur = ''; }
        lines.push({ text: word.slice(0, cut), w: m(word.slice(0, cut)) });
        word = word.slice(cut);
      }
      const next = cur ? `${cur} ${word}` : word;
      if (m(next) <= maxW || !cur) cur = next;
      else { lines.push({ text: cur, w: m(cur) }); cur = word; }
    }
    if (cur) lines.push({ text: cur, w: m(cur) });
  }
  return lines;
}

/** Largest size (≤ max) at which `text` fits `maxW` in at most `maxLines` lines without breaking words. */
export function fitSize(text: string, maxW: number, maxLines: number, s: Style, min = 8, max = 200, maxH = Infinity, lh = 1) {
  let lo = min, hi = max;
  const ok = (size: number) => {
    const st = { ...s, size };
    const words = (s.upper ? text.toUpperCase() : text).split(/\s+/).filter(Boolean);
    if (words.some((w) => measure(w, size, s.weight, s.family, s.italic, s.tracking ?? 0) > maxW)) return false;
    const lines = wrap(text, maxW, st);
    return lines.length <= maxLines && lines.length * size * lh <= maxH;
  };
  if (!ok(lo)) return lo;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (ok(mid)) lo = mid; else hi = mid;
  }
  return Math.floor(lo * 10) / 10;
}

export interface FlowItem extends Style {
  role: TextRun['role'];
  text: string;
  lh: number;
  color: string;
  gapBefore?: number;
  field?: TextRun['field'];
  /** Items with `shrink: false` keep their size when the stack is squeezed. */
  shrink?: boolean;
  align?: TextRun['align'];
}

/**
 * Stacks text items top-to-bottom inside a box, shrinking shrinkable items
 * uniformly until everything fits. Returns positioned runs and used height.
 */
export function flow(items: FlowItem[], x: number, y: number, w: number, h: number, minScale = 0.55) {
  const live = items.filter((i) => i.text.trim());
  const build = (k: number) => {
    let cy = y;
    const runs: TextRun[] = [];
    live.forEach((it, idx) => {
      const size = it.shrink === false ? it.size : it.size * k;
      if (idx > 0) cy += (it.gapBefore ?? size * 0.8) * (it.shrink === false ? 1 : k);
      const lines = wrap(it.text, w, { ...it, size });
      const rtl = isRTL(it.text);
      runs.push({
        role: it.role, x, y: cy, w, size, lh: it.lh, weight: it.weight, family: it.family,
        color: it.color, italic: it.italic, upper: it.upper, tracking: it.tracking,
        align: it.align ?? (rtl ? 'right' : 'left'), rtl, lines, field: it.field,
      });
      cy += lines.length * size * it.lh;
    });
    return { runs, height: cy - y };
  };
  let res = build(1);
  if (res.height <= h) return { ...res, scale: 1 };
  let lo = minScale, hi = 1;
  for (let i = 0; i < 14; i++) {
    const mid = (lo + hi) / 2;
    if (build(mid).height <= h) lo = mid; else hi = mid;
  }
  res = build(lo);
  // Still too tall at the minimum scale: drop trailing lines of the longest body item.
  if (res.height > h) {
    for (const r of [...res.runs].reverse()) {
      if (r.role !== 'body' && r.role !== 'concept') continue;
      while (r.lines.length > 1 && res.height > h) {
        r.lines.pop();
        res.height -= r.size * r.lh;
      }
      const last = r.lines[r.lines.length - 1];
      if (last) last.text = last.text.replace(/[\s,.;:]*\S*$/, '…');
      break;
    }
  }
  return { ...res, scale: lo };
}

export function runHeight(r: TextRun) {
  return r.lines.length * r.size * r.lh;
}
