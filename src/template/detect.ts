// Turns any poster image into editable slots: where the pictures are, where the
// text blocks are (with line count, size and colour), and where the logo sits.
// Pure image analysis in the browser – no server, no paid AI.
//
// Text: letters are small high-contrast blobs of similar height that line up.
// We find blobs against a local background, chain them into lines, and lines
// into paragraphs. Pictures: everything "busy" (photos, renders, line drawings)
// that is not text.

export type RegionType = 'image' | 'text' | 'logo';
export interface Region {
  id: string;
  type: RegionType;
  /** Normalised 0–1 box. */
  x: number; y: number; w: number; h: number;
  shape: 'rect' | 'ellipse';
  /** Free outline (normalised poster coords). When set, x/y/w/h are its bounds. */
  poly?: { x: number; y: number }[];
  /** The traced outline before smoothing, so edge smoothness can be changed later. */
  raw?: { x: number; y: number }[];
  /** Edge smoothness 0–1 used to make poly from raw. */
  smooth?: number;
  /** Text only. */
  lines?: number;
  size?: number; // font size as a fraction of poster height
  color?: string;
  align?: 'left' | 'center' | 'right';
  /** 0–1. Only confident text is erased from the template background. */
  conf?: number;
  /** The words found by OCR (used as the starting text). */
  text?: string;
  role?: 'title' | 'subtitle' | 'heading' | 'body' | 'caption';
  /** Pictures only: line work on paper, or a photo / render / filled shape. */
  kind?: 'drawing' | 'picture';
  /** Text area found by the layout model (kept even when no words could be read). */
  fromModel?: boolean;
  /** Looked like text but a close-up OCR read nothing: texture of a drawing, or decorative lettering. */
  unread?: boolean;
}

import { inPoly, outline, outlineWithRaw, polyArea, polyBounds } from './poly';
import { findPictures, type RGB } from './engine';

const rid = () => Math.random().toString(36).slice(2, 9);

class UF {
  p: Int32Array;
  constructor(n: number) { this.p = new Int32Array(n); for (let i = 0; i < n; i++) this.p[i] = i; }
  find(a: number): number { while (this.p[a] !== a) { this.p[a] = this.p[this.p[a]]; a = this.p[a]; } return a; }
  union(a: number, b: number) { a = this.find(a); b = this.find(b); if (a !== b) this.p[b] = a; }
}

interface Blob2 { x0: number; y0: number; x1: number; y1: number; n: number; dark: boolean }
interface Box { x0: number; y0: number; x1: number; y1: number }

/** Connected components of a binary mask (8-connected). */
function blobs(mask: Uint8Array, W: number, H: number, dark: boolean, maxSize: number): Blob2[] {
  const seen = new Uint8Array(W * H);
  const out: Blob2[] = [];
  const stack = new Int32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    if (!mask[i] || seen[i]) continue;
    let sp = 0, n = 0, x0 = W, y0 = H, x1 = 0, y1 = 0, big = false;
    stack[sp++] = i; seen[i] = 1;
    while (sp) {
      const j = stack[--sp];
      const x = j % W, y = (j / W) | 0;
      n++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      if (x1 - x0 > maxSize * 10 || y1 - y0 > maxSize) big = true;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
          const k = yy * W + xx;
          if (mask[k] && !seen[k]) { seen[k] = 1; stack[sp++] = k; }
        }
    }
    out.push({ x0, y0, x1, y1, n: big ? -n : n, dark });
  }
  return out;
}

export interface DetectOptions {
  sensitivity?: number; // 0.6 (fewer) – 1.6 (more)
  /** Colour range overrides (background colours, fuzziness) for the layout engine. */
  colors?: RGB[];
  fuzz?: number;
}

/** Luminance raster used by the seam-based frame finder. */
export interface Lum { L: Float32Array; W: number; H: number }

export function lumOf(src: CanvasImageSource & { width: number; height: number }): Lum {
  const W = Math.min(1100, src.width), H = Math.round((src.height / src.width) * W);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;
  const L = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) L[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  return { L, W, H };
}

/**
 * Grow a rectangle from a seed until every side meets a seam: a calm gutter,
 * a straight edge running along the side, or the poster border.
 * Returns pixel coords in the Lum raster.
 */
export function growFrame(lum: Lum, sx: number, sy: number): { x0: number; y0: number; x1: number; y1: number } {
  const { L, W, H } = lum;
  let x0 = Math.max(0, sx - 4), x1 = Math.min(W - 1, sx + 4), y0 = Math.max(0, sy - 4), y1 = Math.min(H - 1, sy + 4);
  const min = Math.round(Math.min(W, H) * 0.04);
  // A seam: the line just outside is calm, or it differs sharply from the line just inside all along.
  const seamH = (yOut: number, yIn: number) => {
    let s1 = 0, s2 = 0, jump = 0, n = 0;
    for (let x = x0; x <= x1; x += 2) {
      const a = L[yOut * W + x], b = L[yIn * W + x];
      s1 += a; s2 += a * a; n++;
      if (Math.abs(a - b) > 22) jump++;
    }
    const std = Math.sqrt(Math.max(0, s2 / n - (s1 / n) ** 2));
    return std < 6 || jump / n > 0.6;
  };
  const seamV = (xOut: number, xIn: number) => {
    let s1 = 0, s2 = 0, jump = 0, n = 0;
    for (let y = y0; y <= y1; y += 2) {
      const a = L[y * W + xOut], b = L[y * W + xIn];
      s1 += a; s2 += a * a; n++;
      if (Math.abs(a - b) > 22) jump++;
    }
    const std = Math.sqrt(Math.max(0, s2 / n - (s1 / n) ** 2));
    return std < 6 || jump / n > 0.6;
  };
  let open = [true, true, true, true]; // top, right, bottom, left
  for (let guard = 0; guard < W + H && open.some(Boolean); guard++) {
    if (open[0]) { if (y0 <= 0 || (y1 - y0 > min && seamH(y0 - 1, y0))) open[0] = false; else y0--; }
    if (open[2]) { if (y1 >= H - 1 || (y1 - y0 > min && seamH(y1 + 1, y1))) open[2] = false; else y1++; }
    if (open[3]) { if (x0 <= 0 || (x1 - x0 > min && seamV(x0 - 1, x0))) open[3] = false; else x0--; }
    if (open[1]) { if (x1 >= W - 1 || (x1 - x0 > min && seamV(x1 + 1, x1))) open[1] = false; else x1++; }
    // A side that stopped early may need to resume once the box grows in the other axis.
    if (!open.some(Boolean)) {
      const again = [
        y0 > 0 && !seamH(y0 - 1, y0), x1 < W - 1 && !seamV(x1 + 1, x1),
        y1 < H - 1 && !seamH(y1 + 1, y1), x0 > 0 && !seamV(x0 - 1, x0),
      ];
      if (again.some(Boolean) && guard < W + H - 1) open = again;
    }
  }
  return { x0, y0, x1, y1 };
}

export function detect(src: CanvasImageSource & { width: number; height: number }, opts: DetectOptions = {}): Region[] {
  const sens = opts.sensitivity ?? 1;
  const W = Math.min(1100, src.width), H = Math.round((src.height / src.width) * W);
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const ctx = cv.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, W, H);
  const px = ctx.getImageData(0, 0, W, H).data;
  const N = W * H;

  const L = new Float32Array(N);
  for (let i = 0; i < N; i++) L[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];

  // Local background = box blur of luminance (integral image).
  const R = Math.max(8, Math.round(W / 80));
  const S = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) { row += L[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row; }
  }
  const boxMean = (x: number, y: number, r: number) => {
    const xa = Math.max(0, x - r), ya = Math.max(0, y - r), xb = Math.min(W, x + r + 1), yb = Math.min(H, y + r + 1);
    return (S[yb * (W + 1) + xb] - S[ya * (W + 1) + xb] - S[yb * (W + 1) + xa] + S[ya * (W + 1) + xa]) / ((xb - xa) * (yb - ya));
  };
  const T = 30 / sens;
  const darkInk = new Uint8Array(N), lightInk = new Uint8Array(N);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x, b = boxMean(x, y, R);
      if (L[i] < b - T) darkInk[i] = 1;
      else if (L[i] > b + T) lightInk[i] = 1;
    }

  /* ---------- letters → lines → paragraphs ---------- */
  const maxH = Math.round(H * 0.06);
  const all = [...blobs(darkInk, W, H, true, maxH), ...blobs(lightInk, W, H, false, maxH)];
  const chars = all.filter((b) => {
    if (b.n <= 0) return false;
    const w = b.x1 - b.x0 + 1, h = b.y1 - b.y0 + 1;
    const dens = b.n / (w * h);
    return h >= 4 && h <= maxH && w <= h * 12 && w >= 1 && dens > 0.08 && dens < 0.95 && !(w > h * 4 && dens > 0.8);
  });

  // Link neighbouring letters of similar height on the same baseline band.
  const uf = new UF(chars.length);
  const bandH = 6;
  const bands = new Map<number, number[]>();
  chars.forEach((c, i) => {
    const b = Math.floor((c.y0 + c.y1) / 2 / bandH);
    (bands.get(b) ?? bands.set(b, []).get(b)!).push(i);
  });
  chars.forEach((a, i) => {
    const ha = a.y1 - a.y0 + 1;
    const b0 = Math.floor((a.y0 + a.y1) / 2 / bandH);
    for (let bb = b0 - Math.ceil(ha / bandH); bb <= b0 + Math.ceil(ha / bandH); bb++)
      for (const j of bands.get(bb) ?? []) {
        if (j <= i) continue;
        const c = chars[j];
        if (c.dark !== a.dark) continue;
        const hc = c.y1 - c.y0 + 1;
        if (Math.max(ha, hc) / Math.min(ha, hc) > 1.9) continue;
        const ov = Math.min(a.y1, c.y1) - Math.max(a.y0, c.y0);
        if (ov < Math.min(ha, hc) * 0.45) continue;
        const gap = Math.max(a.x0, c.x0) - Math.min(a.x1, c.x1);
        if (gap > Math.max(ha, hc) * 1.1) continue;
        uf.union(i, j);
      }
  });
  const lineMap = new Map<number, number[]>();
  chars.forEach((_, i) => { const r = uf.find(i); (lineMap.get(r) ?? lineMap.set(r, []).get(r)!).push(i); });

  interface Line extends Box { h: number; n: number; dark: boolean; ink: number[]; sure: boolean }
  const lines: Line[] = [];
  for (const members of lineMap.values()) {
    const cs = members.map((i) => chars[i]);
    const x0 = Math.min(...cs.map((c) => c.x0)), x1 = Math.max(...cs.map((c) => c.x1));
    const y0 = Math.min(...cs.map((c) => c.y0)), y1 = Math.max(...cs.map((c) => c.y1));
    const hs = cs.map((c) => c.y1 - c.y0 + 1).sort((a, b) => a - b);
    const h = hs[Math.floor(hs.length / 2)];
    if (cs.length < 3 && x1 - x0 < h * 3) continue;
    // Text sits on calm backgrounds; reject "lines" found inside photos.
    const ink = cs[0].dark ? darkInk : lightInk;
    let s = 0, s2 = 0, n = 0;
    for (let y = y0; y <= y1; y += 2) for (let x = x0; x <= x1; x += 2) { const i = y * W + x; if (!ink[i] && !(cs[0].dark ? lightInk : darkInk)[i]) { s += L[i]; s2 += L[i] * L[i]; n++; } }
    const std = n ? Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)) : 99;
    // Real lines of type: letters share a height and a baseline. Photo noise does not.
    const bottoms = cs.map((c) => c.y1);
    const mb = bottoms.reduce((a, b) => a + b, 0) / bottoms.length;
    const baseDev = Math.sqrt(bottoms.reduce((a, b) => a + (b - mb) ** 2, 0) / bottoms.length) / h;
    const tall = cs.filter((c) => c.y1 - c.y0 + 1 > h * 0.6).length / cs.length;
    const big = h >= H * 0.022;
    const plausible = (big || std < 30 * sens) && baseDev < 0.45 && tall > 0.5;
    if (!plausible) continue;
    const sure = cs.length >= 4 && std < 20 * sens && baseDev < 0.3;
    lines.push({ x0, y0, x1, y1, h, n: cs.length, dark: cs[0].dark, ink: members, sure });
  }

  // Paragraphs: lines with matching size, overlapping columns and tight leading.
  const lu = new UF(lines.length);
  lines.sort((a, b) => a.y0 - b.y0);
  for (let i = 0; i < lines.length; i++)
    for (let j = i + 1; j < lines.length; j++) {
      const a = lines[i], b = lines[j];
      if (b.y0 - a.y1 > Math.max(a.h, b.h) * 1.3) continue;
      if (a.dark !== b.dark) continue;
      if (Math.max(a.h, b.h) / Math.min(a.h, b.h) > 1.35) continue;
      const ov = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0);
      const aligned = Math.abs(a.x0 - b.x0) < a.h * 2 || Math.abs(a.x1 - b.x1) < a.h * 2 || Math.abs((a.x0 + a.x1) / 2 - (b.x0 + b.x1) / 2) < a.h * 2;
      if (ov < Math.min(a.x1 - a.x0, b.x1 - b.x0) * 0.3 && !aligned) continue;
      if (b.y0 < a.y0 + a.h * 0.6) continue; // same row: separate columns
      lu.union(i, j);
    }
  const paraMap = new Map<number, Line[]>();
  lines.forEach((l, i) => { const r = lu.find(i); (paraMap.get(r) ?? paraMap.set(r, []).get(r)!).push(l); });

  const regions: Region[] = [];
  const textBoxes: Box[] = [];
  const sureOf = new Map<Region, boolean>();
  for (const ls of paraMap.values()) {
    const x0 = Math.min(...ls.map((l) => l.x0)), x1 = Math.max(...ls.map((l) => l.x1));
    const y0 = Math.min(...ls.map((l) => l.y0)), y1 = Math.max(...ls.map((l) => l.y1));
    const h = ls.map((l) => l.h).sort((a, b) => a - b)[Math.floor(ls.length / 2)];
    if (ls.length === 1 && ls[0].n < 4 && x1 - x0 < h * 5) continue;
    // Labels scattered in drawings stack up like a paragraph but their lines are short.
    const widths = ls.map((l) => l.x1 - l.x0).sort((a, b) => a - b);
    if (ls.length >= 2 && widths[Math.floor(widths.length / 2)] < h * 6 && h < H * 0.02) continue;
    const pitch = ls.length > 1 ? (ls[ls.length - 1].y0 - ls[0].y0) / (ls.length - 1) : h * 1.6;
    const size = Math.max(h * 1.25, Math.min(pitch / 1.25, h * 1.7));
    const pad = Math.round(h * 0.25);
    const box = { x0: Math.max(0, x0 - pad), y0: Math.max(0, y0 - pad), x1: Math.min(W - 1, x1 + pad), y1: Math.min(H - 1, y1 + pad) };
    const sure = ls.some((l) => l.sure) && (ls.length >= 2 || ls[0].n >= 6 || h >= H * 0.02);
    if (sure) textBoxes.push(box);
    // Ink colour: mean of the letter pixels.
    let r = 0, g = 0, b = 0, n = 0;
    const ink = ls[0].dark ? darkInk : lightInk;
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; if (ink[i]) { r += px[i * 4]; g += px[i * 4 + 1]; b += px[i * 4 + 2]; n++; } }
    const hex = (v: number) => Math.round(v / Math.max(1, n)).toString(16).padStart(2, '0');
    // Alignment from the line edges.
    const lefts = ls.map((l) => l.x0), rights = ls.map((l) => l.x1);
    const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
    const align = ls.length < 2 ? 'left' : spread(lefts) < h ? 'left' : spread(rights) < h ? 'right' : 'center';
    const reg: Region = {
      id: rid(), type: 'text', x: box.x0 / W, y: box.y0 / H, w: (box.x1 - box.x0) / W, h: (box.y1 - box.y0) / H,
      shape: 'rect', lines: ls.length, size: size / H, color: `#${hex(r)}${hex(g)}${hex(b)}`, align,
    };
    sureOf.set(reg, sure);
    reg.conf = sure ? 1 : 0.5;
    regions.push(reg);
  }

  /* ---------- pictures ---------- */
  // Boards that show their paper: the layout engine (colour range + type-aware grouping + gutters).
  const eng = findPictures(px, L, W, H, textBoxes, { fuzz: opts.fuzz, colors: opts.colors });
  const photoBoard = eng.paper < 0.3;
  if (!photoBoard) for (const s of eng.shapes) regions.push({ id: rid(), type: 'image', ...s });
  if (photoBoard) {
  // Photo-heavy boards (little paper showing): pictures are the busy, textured areas.
  const C = Math.max(8, Math.round(W / 110));
  const gw = Math.ceil(W / C), gh = Math.ceil(H / C);
  const busy = new Uint8Array(gw * gh);
  const textMask = new Uint8Array(N);
  for (const b of textBoxes) for (let y = b.y0; y <= b.y1; y++) textMask.fill(1, y * W + b.x0, y * W + b.x1 + 1);
  const inText = (x: number, y: number) => textMask[y * W + x] === 1;
  for (let cy = 0; cy < gh; cy++)
    for (let cx = 0; cx < gw; cx++) {
      let n = 0, inkN = 0, sr = 0, sg = 0, sb = 0, sr2 = 0, sg2 = 0, sb2 = 0, textN = 0;
      for (let y = cy * C; y < Math.min(H, cy * C + C); y += 2)
        for (let x = cx * C; x < Math.min(W, cx * C + C); x += 2) {
          const i = y * W + x;
          n++;
          if (inText(x, y)) { textN++; continue; }
          const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
          sr += r; sg += g; sb += b; sr2 += r * r; sg2 += g * g; sb2 += b * b;
          if (darkInk[i] || lightInk[i]) inkN++;
        }
      const m = n - textN;
      if (m < n * 0.5) continue;
      const sd = (Math.sqrt(Math.max(0, sr2 / m - (sr / m) ** 2)) + Math.sqrt(Math.max(0, sg2 / m - (sg / m) ** 2)) + Math.sqrt(Math.max(0, sb2 / m - (sb / m) ** 2))) / 3;
      // Photos have tonal variety; line drawings have scattered ink.
      if (sd > 16 / sens || inkN / m > 0.035 / sens) busy[cy * gw + cx] = 1;
    }
  // Paper colour = most common cell colour on the border.
  const cellCol = new Float32Array(gw * gh * 3);
  for (let cy = 0; cy < gh; cy++)
    for (let cx = 0; cx < gw; cx++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let y = cy * C; y < Math.min(H, cy * C + C); y += 3)
        for (let x = cx * C; x < Math.min(W, cx * C + C); x += 3) { const i = (y * W + x) * 4; r += px[i]; g += px[i + 1]; b += px[i + 2]; n++; }
      const k = cy * gw + cx;
      cellCol[k * 3] = r / n; cellCol[k * 3 + 1] = g / n; cellCol[k * 3 + 2] = b / n;
    }
  const bins = new Map<number, number>();
  for (let cy = 0; cy < gh; cy++)
    for (let cx = 0; cx < gw; cx++) {
      if (!(cx < 2 || cy < 2 || cx >= gw - 2 || cy >= gh - 2)) continue;
      const k = cy * gw + cx;
      const key = ((cellCol[k * 3] >> 4) << 8) | ((cellCol[k * 3 + 1] >> 4) << 4) | (cellCol[k * 3 + 2] >> 4);
      bins.set(key, (bins.get(key) ?? 0) + 1);
    }
  const bgKey = [...bins.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0xfff;
  const paper = [((bgKey >> 8) & 15) * 16 + 8, ((bgKey >> 4) & 15) * 16 + 8, (bgKey & 15) * 16 + 8];
  const notPaper = (k: number) => Math.hypot(cellCol[k * 3] - paper[0], cellCol[k * 3 + 1] - paper[1], cellCol[k * 3 + 2] - paper[2]) > 40;
  let grid = { gw, gh, data: busy };
  grid = morph(morph(grid, 1, 1, 'erode'), 1, 1, 'dilate'); // drop specks first
  // Grow pictures a little into their calm parts (sky, sea, haze).
  for (let pass = 0; pass < 5; pass++) {
    const next = new Uint8Array(grid.data);
    let grew = 0;
    for (let y = 0; y < gh; y++)
      for (let x = 0; x < gw; x++) {
        const k = y * gw + x;
        if (grid.data[k] || !notPaper(k)) continue;
        const nb = (xx: number, yy: number) => xx >= 0 && yy >= 0 && xx < gw && yy < gh && grid.data[yy * gw + xx];
        if (nb(x - 1, y) || nb(x + 1, y) || nb(x, y - 1) || nb(x, y + 1)) { next[k] = 1; grew++; }
      }
    grid = { ...grid, data: next };
    if (!grew) break;
  }
  const closed = morph(morph(grid, 1, 1, 'dilate'), 1, 1, 'erode');
  const area = gw * gh;
  // Pictures touching each other merge; split oversized blobs by eroding until they separate.
  const comps: ReturnType<typeof components> = [];
  for (const c of components(closed)) {
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
    if (bw * bh < area * 0.3) { comps.push(c); continue; }
    let parts: ReturnType<typeof components> = [];
    for (const r of [2, 3, 4]) {
      const only = new Uint8Array(gw * gh);
      for (const k of c.cells) only[k] = 1;
      parts = components(morph({ gw, gh, data: only }, r, r, 'erode')).filter((p) => p.n > area * 0.004);
      if (parts.length > 1) {
        // Grow each part back by the erosion radius.
        parts = parts.map((p) => {
          const x0 = Math.max(0, p.x0 - r), y0 = Math.max(0, p.y0 - r), x1 = Math.min(gw - 1, p.x1 + r), y1 = Math.min(gh - 1, p.y1 + r);
          const cells = c.cells.filter((k) => { const x = k % gw, y = (k / gw) | 0; return x >= x0 && x <= x1 && y >= y0 && y <= y1; });
          return { x0, y0, x1, y1, n: cells.length, cells };
        });
        break;
      }
    }
    if (parts.length > 1) comps.push(...parts); else comps.push(c);
  }
  // Recursive XY-cut: big blobs usually hide several pictures separated by thin gutters.
  const uniformRow = (y: number, xa: number, xb: number) => {
    let s1 = 0, s2 = 0, n = 0;
    for (let x = xa; x < xb; x += 2) { const v = L[y * W + x]; s1 += v; s2 += v * v; n++; }
    return n > 4 && Math.sqrt(Math.max(0, s2 / n - (s1 / n) ** 2)) < 7;
  };
  const uniformCol = (x: number, ya: number, yb: number) => {
    let s1 = 0, s2 = 0, n = 0;
    for (let y = ya; y < yb; y += 2) { const v = L[y * W + x]; s1 += v; s2 += v * v; n++; }
    return n > 4 && Math.sqrt(Math.max(0, s2 / n - (s1 / n) ** 2)) < 7;
  };
  const xyCut = (b: Box, depth: number): Box[] => {
    const w = b.x1 - b.x0, h = b.y1 - b.y0;
    if (depth > 5 || w * h < W * H * 0.02) return [b];
    const tryCut = (horizontal: boolean): Box[] | null => {
      const len = horizontal ? h : w;
      const flags: boolean[] = [];
      for (let i = 0; i < len; i++) flags.push(horizontal ? uniformRow(b.y0 + i, b.x0, b.x1) : uniformCol(b.x0 + i, b.y0, b.y1));
      const cuts: [number, number][] = [];
      let s0 = -1;
      flags.forEach((f, i) => { if (f && s0 < 0) s0 = i; if ((!f || i === len - 1) && s0 >= 0) { const e = f ? i + 1 : i; if (e - s0 >= 2 && s0 > len * 0.06 && e < len * 0.94) cuts.push([s0, e]); s0 = -1; } });
      if (!cuts.length) return null;
      const out: Box[] = [];
      let prev = 0;
      for (const [a, e] of [...cuts, [len, len] as [number, number]]) {
        if (a - prev > len * 0.05) out.push(horizontal ? { x0: b.x0, x1: b.x1, y0: b.y0 + prev, y1: b.y0 + a } : { x0: b.x0 + prev, x1: b.x0 + a, y0: b.y0, y1: b.y1 });
        prev = e;
      }
      return out.length > 1 ? out : null;
    };
    const parts = tryCut(true) ?? tryCut(false);
    return parts ? parts.flatMap((p) => xyCut(p, depth + 1)) : [b];
  };
  const finalComps: typeof comps = [];
  for (const c of comps) {
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
    if (bw * bh < area * 0.12) { finalComps.push(c); continue; }
    let pieces = xyCut({ x0: c.x0 * C, y0: c.y0 * C, x1: Math.min(W, (c.x1 + 1) * C), y1: Math.min(H, (c.y1 + 1) * C) }, 0);
    if (pieces.length < 2) {
      // Collages: grow frames from seeds spread over the blob and keep the distinct ones.
      const lum = { L, W, H };
      const found: Box[] = [];
      const step = Math.round(Math.min(W, H) * 0.07);
      for (let y = c.y0 * C + step / 2; y < (c.y1 + 1) * C; y += step)
        for (let x = c.x0 * C + step / 2; x < (c.x1 + 1) * C; x += step) {
          const cx = Math.min(gw - 1, Math.floor(x / C)), cy = Math.min(gh - 1, Math.floor(y / C));
          if (!closed.data[cy * gw + cx]) continue;
          if (found.some((f) => x >= f.x0 && x <= f.x1 && y >= f.y0 && y <= f.y1)) continue;
          const f = growFrame(lum, Math.round(x), Math.round(y));
          const fa = (f.x1 - f.x0) * (f.y1 - f.y0);
          if (fa < W * H * 0.012 || fa > W * H * 0.6) continue;
          if (found.some((g) => iou(g, f) > 0.5)) continue;
          found.push(f);
        }
      if (found.length >= 2) pieces = found;
    }
    if (pieces.length < 2) { finalComps.push(c); continue; }
    for (const p of pieces) {
      const x0 = Math.floor(p.x0 / C), y0 = Math.floor(p.y0 / C), x1 = Math.ceil(p.x1 / C) - 1, y1 = Math.ceil(p.y1 / C) - 1;
      const cells = c.cells.filter((k) => { const x = k % gw, y = (k / gw) | 0; return x >= x0 && x <= x1 && y >= y0 && y <= y1; });
      if (!cells.length) continue;
      // Tighten to the busy cells inside the piece.
      let a0 = gw, b0 = gh, a1 = 0, b1 = 0;
      for (const k of cells) { const x = k % gw, y = (k / gw) | 0; if (x < a0) a0 = x; if (x > a1) a1 = x; if (y < b0) b0 = y; if (y > b1) b1 = y; }
      finalComps.push({ x0: a0, y0: b0, x1: a1, y1: b1, n: cells.length, cells });
    }
  }
  // Pieces cut out of a bigger blob can fall apart; outline each part on its own.
  const separate = finalComps.flatMap((c) => {
    const only = new Uint8Array(gw * gh);
    for (const k of c.cells) only[k] = 1;
    const parts = components({ gw, gh, data: only });
    return parts.length > 1 ? parts : [c];
  });
  for (const c of separate) {
    const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
    if (c.n < area * 0.006 / sens || bw < 4 || bh < 4) continue;
    // A photo filling (nearly) the whole page stays as background.
    if (c.n > area * 0.8) continue;
    const fill = c.n / (bw * bh);
    if (fill < (bw * bh > area * 0.2 ? 0.25 : 0.4)) continue;
    const cs = new Set(c.cells);
    let corners = 0;
    for (const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const x = c.x0 + Math.round(fx * (bw - 1) * 0.9 + (1 - fx) * bw * 0.05), y = c.y0 + Math.round(fy * (bh - 1) * 0.9 + (1 - fy) * bh * 0.05);
      if (cs.has(y * gw + x)) corners++;
    }
    const ellipse = fill > 0.62 && fill < 0.88 && corners <= 1 && bw / bh > 0.6 && bw / bh < 1.7;
    // Anything that is not a clean box gets its real outline, corner by corner.
    if (!ellipse && (fill < 0.9 || corners < 4)) {
      const { poly, raw } = outlineWithRaw(c.cells, gw, gh, C, W, H);
      const b = poly.length >= 3 ? polyBounds(poly) : null;
      // Nearly box-shaped outlines are just a box with ragged cell edges.
      if (b && polyArea(poly) < b.w * b.h * 0.86) { regions.push({ id: rid(), type: 'image', shape: 'rect', ...b, poly, raw }); continue; }
    }
    if (bw * bh > area * 0.62) continue;
    regions.push({ id: rid(), type: 'image', x: (c.x0 * C) / W, y: (c.y0 * C) / H, w: Math.min(1, (bw * C) / W), h: Math.min(1, (bh * C) / H), shape: ellipse ? 'ellipse' : 'rect' });
  }
  }

  // Wide, short strips near the top are decorative titles, not pictures.
  for (const im of regions.filter((r) => r.type === 'image')) {
    const ar = (im.w * W) / (im.h * H);
    if (ar > 5 && im.h < 0.09 && im.y < 0.2) {
      delete im.poly;
      Object.assign(im, { type: 'text', shape: 'rect', lines: 1, size: im.h * 0.8, color: '#222222', role: undefined, conf: 1 });
      sureOf.set(im, true);
    }
  }
  // A "picture" that is mostly confident paragraphs is really a text column.
  const sureTexts = regions.filter((r) => r.type === 'text' && sureOf.get(r) && (r.lines ?? 1) >= 2);
  for (const im of regions.filter((r) => r.type === 'image')) {
    if (im.poly) continue; // free outlines already wrap around the text
    const covered = sureTexts.reduce((a, t) => {
      const ix = Math.max(0, Math.min(im.x + im.w, t.x + t.w) - Math.max(im.x, t.x)), iy = Math.max(0, Math.min(im.y + im.h, t.y + t.h) - Math.max(im.y, t.y));
      return a + ix * iy;
    }, 0);
    if (covered > im.w * im.h * 0.2) regions.splice(regions.indexOf(im), 1);
  }
  // Small labels inside drawings belong to the drawing.
  const images = regions.filter((r) => r.type === 'image');
  const kept = regions.filter((r) => {
    if (r.type !== 'text') return true;
    const cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    const host = images.find((im) => cx > im.x && cx < im.x + im.w && cy > im.y && cy < im.y + im.h && (!im.poly || inPoly({ x: cx, y: cy }, im.poly)));
    if (!host) return sureOf.get(r) || (r.lines ?? 1) >= 3;
    // Big titles over photos and real paragraphs stay editable.
    return !!sureOf.get(r) && ((r.size ?? 0) > 0.022 || (r.lines ?? 1) >= 3);
  });

  // Logo: a small compact picture hugging a corner.
  const logo = kept
    .filter((r) => r.type === 'image' && r.w * r.h < 0.02 && (r.y < 0.12 || r.y + r.h > 0.88) && (r.x > 0.65 || r.x + r.w < 0.35))
    .sort((a, b) => b.y - a.y)[0];
  if (logo) { logo.type = 'logo'; logo.shape = 'rect'; }

  // Roles: biggest type near the top is the title, next is the subtitle.
  const texts = kept.filter((r) => r.type === 'text').sort((a, b) => (b.size ?? 0) - (a.size ?? 0));
  const title = texts.find((r) => r.y < 0.35 && (r.lines ?? 1) <= 2 && r.w > 0.15 && (r.conf ?? 0) >= 1);
  if (title) title.role = 'title';
  const sub = title && texts.find((r) => r !== title && (r.lines ?? 1) <= 2 && r.y > title.y && r.y - (title.y + title.h) < 0.06 && Math.abs(r.x - title.x) < 0.2);
  if (sub) sub.role = 'subtitle';
  const bodySize = median(texts.map((r) => r.size ?? 0));
  for (const r of texts) if (!r.role) r.role = (r.lines ?? 1) <= 1 && (r.size ?? 0) > bodySize * 1.35 ? 'heading' : (r.size ?? 0) < bodySize * 0.8 ? 'caption' : 'body';
  return kept;
}

function iou(a: Box, b: Box) {
  const ix = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)), iy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  const i = ix * iy;
  return i / ((a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - i);
}

function median(v: number[]) {
  if (!v.length) return 0;
  const s = [...v].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/* ---------- small grid helpers for picture regions ---------- */

export interface Grid { gw: number; gh: number; data: Uint8Array }

export function morph(g: Grid, rx: number, ry: number, mode: 'dilate' | 'erode'): Grid {
  const tmp = new Uint8Array(g.data.length), out = new Uint8Array(g.data.length);
  const D = mode === 'dilate';
  for (let y = 0; y < g.gh; y++)
    for (let x = 0; x < g.gw; x++) {
      let v = D ? 0 : 1;
      for (let d = -rx; d <= rx; d++) {
        const xx = x + d;
        const s = xx < 0 || xx >= g.gw ? (D ? 0 : 1) : g.data[y * g.gw + xx];
        if (D ? s : !s) { v = D ? 1 : 0; break; }
      }
      tmp[y * g.gw + x] = v;
    }
  for (let y = 0; y < g.gh; y++)
    for (let x = 0; x < g.gw; x++) {
      let v = D ? 0 : 1;
      for (let d = -ry; d <= ry; d++) {
        const yy = y + d;
        const s = yy < 0 || yy >= g.gh ? (D ? 0 : 1) : tmp[yy * g.gw + x];
        if (D ? s : !s) { v = D ? 1 : 0; break; }
      }
      out[y * g.gw + x] = v;
    }
  return { ...g, data: out };
}

export function components(g: Grid) {
  const label = new Int32Array(g.data.length).fill(-1);
  const comps: { x0: number; y0: number; x1: number; y1: number; n: number; cells: number[] }[] = [];
  const stack: number[] = [];
  for (let i = 0; i < g.data.length; i++) {
    if (!g.data[i] || label[i] >= 0) continue;
    const c = { x0: Infinity, y0: Infinity, x1: -1, y1: -1, n: 0, cells: [] as number[] };
    label[i] = comps.length; stack.push(i);
    while (stack.length) {
      const j = stack.pop()!;
      const x = j % g.gw, y = (j / g.gw) | 0;
      c.n++; c.cells.push(j);
      if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= g.gw || yy >= g.gh) continue;
        const k = yy * g.gw + xx;
        if (g.data[k] && label[k] < 0) { label[k] = comps.length; stack.push(k); }
      }
    }
    comps.push(c);
  }
  return comps;
}

/**
 * Frame finder for round or irregular pictures: cast rays from the seed and stop
 * each at the first clear tone change. Returns a box and whether it is a circle.
 */
export function rayFrame(lum: Lum, sx: number, sy: number): { x0: number; y0: number; x1: number; y1: number; round: boolean } {
  const { L, W, H } = lum;
  const maxR = Math.min(W, H) * 0.5;
  const sample = (x: number, y: number) => {
    const xi = Math.round(x), yi = Math.round(y);
    return xi < 0 || yi < 0 || xi >= W || yi >= H ? NaN : L[yi * W + xi];
  };
  const radii: number[] = [];
  const RAYS = 48;
  for (let k = 0; k < RAYS; k++) {
    const a = (k / RAYS) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
    let hit = maxR;
    const inner: number[] = [];
    for (let r = 2; r < maxR; r += 2) {
      const v = sample(sx + dx * r, sy + dy * r);
      if (isNaN(v)) { hit = r; break; }
      // Compare a short window ahead with the recent average behind.
      if (r > 14 && inner.length >= 5) {
        const back = inner.slice(-8).reduce((s, x) => s + x, 0) / Math.min(8, inner.length);
        let ahead = 0, n = 0;
        for (let t = 0; t < 8; t += 2) { const w = sample(sx + dx * (r + t), sy + dy * (r + t)); if (!isNaN(w)) { ahead += w; n++; } }
        if (n && Math.abs(ahead / n - back) > 30) { hit = r; break; }
      }
      inner.push(v);
    }
    radii.push(hit);
  }
  // Median-smooth the radii to ignore a few rays that leaked or stopped early.
  const sm = radii.map((_, i) => { const w = [-2, -1, 0, 1, 2].map((d) => radii[(i + d + RAYS) % RAYS]).sort((a, b) => a - b); return w[2]; });
  let x0 = W, y0 = H, x1 = 0, y1 = 0;
  sm.forEach((r, k) => {
    const a = (k / RAYS) * Math.PI * 2;
    const x = sx + Math.cos(a) * r, y = sy + Math.sin(a) * r;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  });
  const mean = sm.reduce((s, r) => s + r, 0) / sm.length;
  const cv = Math.sqrt(sm.reduce((s, r) => s + (r - mean) ** 2, 0) / sm.length) / mean;
  return { x0: Math.max(0, x0), y0: Math.max(0, y0), x1: Math.min(W - 1, x1), y1: Math.min(H - 1, y1), round: cv < 0.12 };
}

/** Best frame around a click: straight-edged when possible, otherwise ray-cast (handles circles). */
export function magicFrame(lum: Lum, sx: number, sy: number): Omit<Region, 'id'> {
  const g = growFrame(lum, sx, sy);
  const r = rayFrame(lum, sx, sy);
  const ga = (g.x1 - g.x0) * (g.y1 - g.y0), ra = (r.x1 - r.x0) * (r.y1 - r.y0);
  const useRay = r.round || ga > lum.W * lum.H * 0.45 || ga > ra * 3;
  const b = useRay ? r : g;
  return { type: 'image', shape: useRay && r.round ? 'ellipse' : 'rect', x: b.x0 / lum.W, y: b.y0 / lum.H, w: (b.x1 - b.x0) / lum.W, h: (b.y1 - b.y0) / lum.H };
}

/**
 * Smart outline around a click: flood out from the seed through tone that
 * continues smoothly (or stays textured, for photos) and trace its real edge.
 */
export function magicPoly(lum: Lum, sx: number, sy: number): { x: number; y: number }[] | null {
  const { L, W, H } = lum;
  const C = Math.max(4, Math.round(Math.min(W, H) / 160));
  const gw = Math.ceil(W / C), gh = Math.ceil(H / C);
  const mean = new Float32Array(gw * gh), sd = new Float32Array(gw * gh);
  for (let cy = 0; cy < gh; cy++)
    for (let cx = 0; cx < gw; cx++) {
      let s1 = 0, s2 = 0, n = 0;
      for (let y = cy * C; y < Math.min(H, cy * C + C); y += 2)
        for (let x = cx * C; x < Math.min(W, cx * C + C); x += 2) { const v = L[y * W + x]; s1 += v; s2 += v * v; n++; }
      const k = cy * gw + cx;
      mean[k] = s1 / n; sd[k] = Math.sqrt(Math.max(0, s2 / n - (s1 / n) ** 2));
    }
  const seed = Math.min(gh - 1, Math.floor(sy / C)) * gw + Math.min(gw - 1, Math.floor(sx / C));
  // Textured (photo, drawing) vs calm (paper, sky).
  const raw = new Uint8Array(gw * gh);
  sd.forEach((v, i) => { if (v > 12) raw[i] = 1; });
  const flood = (tex: Uint8Array, busySeed: boolean) => {
    const on = new Uint8Array(gw * gh);
    const stack = [seed];
    on[seed] = 1;
    let n = 0;
    while (stack.length) {
      const k = stack.pop()!;
      n++;
      const x = k % gw, y = (k / gw) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx, yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= gw || yy >= gh) continue;
        const j = yy * gw + xx;
        if (on[j]) continue;
        // Textured seed: stay on texture. Calm seed: follow gentle tone without drifting far.
        const ok = busySeed ? tex[j] === 1 : !tex[j] && Math.abs(mean[j] - mean[k]) < 5 && Math.abs(mean[j] - mean[seed]) < 30;
        if (ok) { on[j] = 1; stack.push(j); }
      }
    }
    return { on, n };
  };
  const bridged = morph({ gw, gh, data: raw }, 1, 1, 'dilate').data;
  let { on, n } = raw[seed] ? flood(raw, true) : { on: new Uint8Array(0), n: 0 };
  // Line drawings are mostly white between the strokes: bridge the gaps only when
  // the plain texture gives a small piece (bridging photos lets them leak into neighbours).
  if (n < gw * gh * 0.02) {
    const busy = bridged[seed] === 1;
    ({ on, n } = flood(bridged, busy));
    if (busy) on = morph({ gw, gh, data: on }, 1, 1, 'erode').data;
  }
  if (n < 12 || n > gw * gh * 0.85) return null;
  const closed = morph(morph({ gw, gh, data: on }, 1, 1, 'dilate'), 1, 1, 'erode');
  const cells: number[] = [];
  closed.data.forEach((v, i) => { if (v) cells.push(i); });
  const pts = outline(cells, gw, gh, C, W, H, 40);
  return pts.length >= 3 ? pts : null;
}
