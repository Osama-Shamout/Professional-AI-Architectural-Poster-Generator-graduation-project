// Layout engine for "copy the layout of any poster": finds every picture-like element
// (photos, renders, plans, swatches, mood boards) on boards that show their paper.
//
// 1. Background = the paper colour(s), measured on the page border (or picked by the user).
// 2. Colour range with hysteresis: a pixel is content if it is clearly not paper, or a
//    little off-paper right next to clear content (soft edges) — faint haze and gradient
//    speckle on their own are ignored.
// 3. Pieces are joined by type: broken strokes of a drawing join up; neat rectangles
//    (swatches, material samples, renders) never merge with each other; irregular
//    cut-outs (mood boards, collages) cluster together.
// 4. Groups are split along calm gutters, then shaped: box, circle, or the real outline.
import { DEFAULT_SMOOTH, outlineRaw, polyArea, polyBounds, smoothOutline } from './poly';

export type RGB = [number, number, number];
export interface Box { x0: number; y0: number; x1: number; y1: number }
export interface EngineOpts {
  colors?: RGB[];
  /** Fuzziness (colour distance still counted as paper). Auto when omitted. */
  fuzz?: number;
  /** How far broken strokes of a drawing are joined (share of width). */
  join?: number;
  /** Smallest kept element (share of page area). */
  speck?: number;
  smooth?: number;
}
export interface Shape { x: number; y: number; w: number; h: number; shape: 'rect' | 'ellipse'; poly?: { x: number; y: number }[]; raw?: { x: number; y: number }[]; smooth?: number; kind: 'drawing' | 'picture' }
export interface EngineResult { shapes: Shape[]; colors: RGB[]; fuzz: number; paper: number }

/* ---------------- pixel helpers ---------------- */

/** Binary dilation/erosion with a (2r+1)² square, O(N) via an integral image. */
export function boxMorph(m: Uint8Array, W: number, H: number, r: number, erode = false): Uint8Array {
  if (r <= 0) return m;
  const S = new Int32Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) { row += m[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row; }
  }
  const out = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const ya = Math.max(0, y - r), yb = Math.min(H, y + r + 1);
    for (let x = 0; x < W; x++) {
      const xa = Math.max(0, x - r), xb = Math.min(W, x + r + 1);
      const s = S[yb * (W + 1) + xb] - S[ya * (W + 1) + xb] - S[yb * (W + 1) + xa] + S[ya * (W + 1) + xa];
      out[y * W + x] = erode ? (s === (xb - xa) * (yb - ya) ? 1 : 0) : s > 0 ? 1 : 0;
    }
  }
  return out;
}

interface CC { x0: number; y0: number; x1: number; y1: number; n: number }
/** 8-connected components. Returns a label per pixel (-1 = off) and per-label stats. */
export function labelCC(m: Uint8Array, W: number, H: number): { lab: Int32Array; cc: CC[] } {
  const lab = new Int32Array(W * H).fill(-1);
  const parent: number[] = [];
  const find = (a: number) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a]; } return a; };
  const unite = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) parent[Math.max(a, b)] = Math.min(a, b); };
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (!m[i]) continue;
      let l = -1;
      const nb = [x > 0 ? i - 1 : -1, y > 0 && x > 0 ? i - W - 1 : -1, y > 0 ? i - W : -1, y > 0 && x < W - 1 ? i - W + 1 : -1];
      for (const j of nb) if (j >= 0 && lab[j] >= 0) { if (l < 0) l = lab[j]; else unite(l, lab[j]); }
      if (l < 0) { l = parent.length; parent.push(l); }
      lab[i] = l;
    }
  const remap = new Int32Array(parent.length).fill(-1);
  const cc: CC[] = [];
  for (let i = 0; i < lab.length; i++) {
    if (lab[i] < 0) continue;
    const r = find(lab[i]);
    if (remap[r] < 0) { remap[r] = cc.length; cc.push({ x0: W, y0: H, x1: -1, y1: -1, n: 0 }); }
    const k = remap[r];
    lab[i] = k;
    const c = cc[k], x = i % W, y = (i / W) | 0;
    c.n++;
    if (x < c.x0) c.x0 = x; if (x > c.x1) c.x1 = x; if (y < c.y0) c.y0 = y; if (y > c.y1) c.y1 = y;
  }
  return { lab, cc };
}

/* ---------------- background ---------------- */

const wdist = (r: number, g: number, b: number, c: RGB) => {
  const dr = r - c[0], dg = g - c[1], db = b - c[2];
  return Math.sqrt((2 * dr * dr + 4 * dg * dg + 3 * db * db) / 3);
};

/** Paper colours: the dominant border colour, plus any other flat colour covering a big share of the border. */
export function autoColors(px: Uint8ClampedArray, W: number, H: number): RGB[] {
  const band = Math.max(3, Math.round(Math.min(W, H) * 0.03));
  const bins = new Map<number, { n: number; r: number; g: number; b: number }>();
  let total = 0;
  for (let y = 0; y < H; y += 2)
    for (let x = 0; x < W; x += 2) {
      if (x >= band && x < W - band && y >= band && y < H - band) continue;
      const i = (y * W + x) * 4;
      const k = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
      const e = bins.get(k) ?? { n: 0, r: 0, g: 0, b: 0 };
      e.n++; e.r += px[i]; e.g += px[i + 1]; e.b += px[i + 2];
      bins.set(k, e);
      total++;
    }
  const sorted = [...bins.values()].sort((a, b) => b.n - a.n);
  const cols: RGB[] = [];
  for (const e of sorted) {
    if (cols.length && e.n < total * 0.18) break;
    const c: RGB = [Math.round(e.r / e.n), Math.round(e.g / e.n), Math.round(e.b / e.n)];
    if (!cols.some((d) => wdist(c[0], c[1], c[2], d) < 25)) cols.push(c);
    if (cols.length >= 3) break;
  }
  return cols.length ? cols : [[255, 255, 255]];
}

/* ---------------- the engine ---------------- */

export interface Content { fg: Uint8Array; colors: RGB[]; fuzz: number; paper: number }

/**
 * Colour range with hysteresis: everything that is clearly not paper, plus slightly-off
 * paper right next to it (soft edges). Shadows/haze are left out. Text boxes are cut out.
 */
export function contentMask(px: Uint8ClampedArray, L: Float32Array, W: number, H: number, texts: Box[], o: EngineOpts = {}): Content {
  const N = W * H;
  const colors = o.colors?.length ? o.colors : autoColors(px, W, H);
  const d = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    let m = Infinity;
    for (const c of colors) { const v = wdist(px[i * 4], px[i * 4 + 1], px[i * 4 + 2], c); if (v < m) m = v; }
    d[i] = m;
  }
  const fuzz = o.fuzz || autoFuzz(d, W, H);
  const hi = fuzz + Math.max(16, fuzz * 0.5);
  const textM = new Uint8Array(N);
  for (const b of texts)
    for (let y = Math.max(0, b.y0 - 1); y <= Math.min(H - 1, b.y1 + 1); y++) textM.fill(1, y * W + Math.max(0, b.x0 - 1), y * W + Math.min(W - 1, b.x1 + 1) + 1);
  // Shadows, vignettes and haze: smooth, colourless darkening of the paper. They are not
  // content, even when they are darker than the fuzziness allows.
  const shade = shadowMask(px, L, W, H, colors[0]);
  const strong = new Uint8Array(N), weak = new Uint8Array(N);
  let inkN = 0;
  for (let i = 0; i < N; i++) {
    if (textM[i] || shade[i]) continue;
    if (d[i] > hi) { strong[i] = 1; inkN++; } else if (d[i] > fuzz) weak[i] = 1;
  }
  const near = boxMorph(strong, W, H, 2);
  const fg = new Uint8Array(N);
  for (let i = 0; i < N; i++) if (strong[i] || (weak[i] && near[i])) fg[i] = 1;
  // Watercolour washes and soft renders fade into the paper: a faint area joined to real ink
  // belongs to the drawing (true hysteresis). A faint area spanning the page edge to edge is
  // paper tone or lighting, not content.
  const wl = labelCC(weak, W, H);
  const touches = new Uint8Array(wl.cc.length);
  for (let i = 0; i < N; i++) if (weak[i] && near[i]) touches[wl.lab[i]] = 1;
  wl.cc.forEach((c, k) => {
    if (!touches[k]) return;
    const span = (c.x1 - c.x0 + 1) / W > 0.9 || (c.y1 - c.y0 + 1) / H > 0.9;
    if (span || c.n > N * 0.2) touches[k] = 0;
  });
  // …but only around the ink: a wash that wanders across the board (clouds of colour linking
  // several drawings) must not glue them into one picture.
  const reach = boxMorph(strong, W, H, Math.max(3, Math.round(W * 0.025)));
  for (let i = 0; i < N; i++) if (weak[i] && reach[i] && touches[wl.lab[i]]) fg[i] = 1;
  return { fg, colors, fuzz, paper: 1 - inkN / N };
}

/** Fuzziness from the paper's own noise: the spread of near-paper pixels on the border. */
function autoFuzz(d: Float32Array, W: number, H: number) {
  const band = Math.max(3, Math.round(Math.min(W, H) * 0.03)), vals: number[] = [];
  for (let y = 0; y < H; y += 2)
    for (let x = 0; x < W; x += 2) {
      if (x >= band && x < W - band && y >= band && y < H - band) continue;
      const v = d[y * W + x];
      // Only the paper itself (pictures touching the edge would inflate the estimate).
      if (v < 28) vals.push(v);
    }
  vals.sort((a, b) => a - b);
  const p90 = vals[Math.floor(vals.length * 0.9)] ?? 4;
  return Math.max(14, Math.min(70, p90 * 2 + 10));
}

export function findPictures(px: Uint8ClampedArray, L: Float32Array, W: number, H: number, texts: Box[], o: EngineOpts = {}): EngineResult {
  const N = W * H;
  const { fg, colors, fuzz, paper } = contentMask(px, L, W, H, texts, o);

  const { lab, cc } = labelCC(fg, W, H);
  // Classify pieces: solid (photo, swatch, fill) or line (strokes, dots, labels).
  const area = (c: CC) => (c.x1 - c.x0 + 1) * (c.y1 - c.y0 + 1);
  const solid = cc.map((c) => area(c) >= 36 && c.n >= area(c) * 0.45);
  // Rectangularity of solid pieces after filling their holes.
  const rect = cc.map((c, k) => (solid[k] ? filledCount(lab, W, c, k) / area(c) : 0));
  // Only small cut-outs cluster (mood-board items); big pictures keep to themselves.
  const cutout = cc.map((c, k) => solid[k] && rect[k] < 0.8 && area(c) < N * 0.025);
  const smallRect = cc.map((c, k) => solid[k] && !cutout[k] && area(c) < N * 0.025);

  // Line pieces: join broken strokes of one drawing.
  const g = Math.max(2, Math.round((o.join ?? 0.006) * W));
  const lineM = new Uint8Array(N), irrM = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const k = lab[i];
    if (k < 0) continue;
    if (!solid[k]) lineM[i] = 1;
    else if (cutout[k]) irrM[i] = 1;
  }
  const lineG = labelCC(boxMorph(lineM, W, H, g), W, H);
  // Irregular cut-outs cluster with anything close (mood boards); neat rectangles stay apart.
  const gs = Math.max(2, Math.round(0.012 * W));
  const irrG = labelCC(boxMorph(irrM, W, H, gs), W, H);

  // Union-find over pieces → groups.
  const P = cc.map((_, i) => i);
  const find = (a: number) => { while (P[a] !== a) { P[a] = P[P[a]]; a = P[a]; } return a; };
  const unite = (a: number, b: number) => { a = find(a); b = find(b); if (a !== b) P[b] = a; };
  const firstOfLine = new Map<number, number>(), firstOfIrr = new Map<number, number>();
  for (let i = 0; i < N; i++) {
    const k = lab[i];
    if (k < 0) continue;
    if (!solid[k]) { const gl = lineG.lab[i]; const f = firstOfLine.get(gl); if (f === undefined) firstOfLine.set(gl, k); else unite(f, k); }
    else if (cutout[k]) { const gi = irrG.lab[i]; const f = firstOfIrr.get(gi); if (f === undefined) firstOfIrr.set(gi, k); else unite(f, k); }
  }
  // Small rectangles join a cut-out cluster only when they touch its halo (a framed photo in a mood board).
  for (let i = 0; i < N; i++) {
    const k = lab[i];
    if (k < 0 || !smallRect[k]) continue;
    const gi = irrG.lab[i];
    if (gi >= 0) { const f = firstOfIrr.get(gi); if (f !== undefined) unite(f, k); }
  }
  // Groups and their boxes.
  const groups = new Map<number, Box & { n: number; members: number[]; solidN: number }>();
  cc.forEach((c, k) => {
    const r = find(k);
    const gEntry = groups.get(r) ?? { x0: W, y0: H, x1: -1, y1: -1, n: 0, members: [], solidN: 0 };
    gEntry.x0 = Math.min(gEntry.x0, c.x0); gEntry.y0 = Math.min(gEntry.y0, c.y0); gEntry.x1 = Math.max(gEntry.x1, c.x1); gEntry.y1 = Math.max(gEntry.y1, c.y1);
    gEntry.n += c.n; gEntry.members.push(k); if (solid[k]) gEntry.solidN += c.n;
    groups.set(r, gEntry);
  });
  // Absorb groups sitting (mostly) inside a bigger one: furniture inside a plan, labels on a section.
  let list = [...groups.values()].sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0));
  const kept: typeof list = [];
  // Coarse cells of a group's own pixels; the host's are hole-filled (the area its outline encloses).
  const Cc = Math.max(3, Math.round(W / 220));
  const cellsOf = (gr: (typeof list)[number]) => {
    const cw = Math.ceil((gr.x1 - gr.x0 + 1) / Cc), ch = Math.ceil((gr.y1 - gr.y0 + 1) / Cc);
    const on = new Uint8Array(cw * ch);
    for (const k of gr.members) {
      const c = cc[k];
      for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (lab[y * W + x] === k) on[(((y - gr.y0) / Cc) | 0) * cw + (((x - gr.x0) / Cc) | 0)] = 1;
    }
    return { on, cw, ch };
  };
  const filledOf = new Map<object, { on: Uint8Array; cw: number; ch: number; x0: number; y0: number }>();
  const covered = (inner: (typeof list)[number], host: (typeof list)[number]) => {
    let hf = filledOf.get(host);
    if (!hf) { const c = cellsOf(host); hf = { ...c, on: fillHoles(c.on, c.cw, c.ch), x0: host.x0, y0: host.y0 }; filledOf.set(host, hf); }
    const ic = cellsOf(inner);
    let n = 0, inN = 0;
    for (let cy = 0; cy < ic.ch; cy++) for (let cx = 0; cx < ic.cw; cx++) {
      if (!ic.on[cy * ic.cw + cx]) continue;
      n++;
      const hx = (((inner.x0 + cx * Cc) - hf.x0) / Cc) | 0, hy = (((inner.y0 + cy * Cc) - hf.y0) / Cc) | 0;
      if (hx >= 0 && hy >= 0 && hx < hf.cw && hy < hf.ch && hf.on[hy * hf.cw + hx]) inN++;
    }
    return n > 0 && inN >= n * 0.75;
  };
  for (const gr of list) {
    const ga = (gr.x1 - gr.x0 + 1) * (gr.y1 - gr.y0 + 1);
    // Absorbed only when it lies inside what the host actually encloses (a plan's walls), not just its box.
    const host = kept.find((h) => {
      const ix = Math.min(gr.x1, h.x1) - Math.max(gr.x0, h.x0) + 1, iy = Math.min(gr.y1, h.y1) - Math.max(gr.y0, h.y0) + 1;
      return ix > 0 && iy > 0 && ix * iy >= ga * 0.7 && covered(gr, h);
    });
    if (host) {
      host.x0 = Math.min(host.x0, gr.x0); host.y0 = Math.min(host.y0, gr.y0); host.x1 = Math.max(host.x1, gr.x1); host.y1 = Math.max(host.y1, gr.y1);
      host.n += gr.n; host.solidN += gr.solidN; host.members.push(...gr.members);
    } else kept.push({ ...gr, members: [...gr.members] });
  }
  list = kept;
  // Which group each pixel belongs to: splitting and shaping look only at the group's own pixels.
  const gOf = new Int32Array(cc.length);
  list.forEach((gr, gi) => { for (const k of gr.members) gOf[k] = gi; });
  let cur = 0, tol = 0;
  const mine = (i: number) => lab[i] >= 0 && gOf[lab[i]] === cur;

  // Split groups along calm gutters. A gutter may be crossed by a hairline (a page-edge
  // strip, a dimension line) — up to a few pixels of the group's own content.
  const calmRow = (y: number, xa: number, xb: number) => { let n = 0; const lim = tol * (xb - xa + 1); for (let x = xa; x <= xb; x++) if (mine(y * W + x) && ++n > lim) return false; return true; };
  const calmCol = (x: number, ya: number, yb: number) => { let n = 0; const lim = tol * (yb - ya + 1); for (let y = ya; y <= yb; y++) if (mine(y * W + x) && ++n > lim) return false; return true; };
  const tight = (b: Box): Box | null => {
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (mine(y * W + x)) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
    return x1 < 0 ? null : { x0, y0, x1, y1 };
  };
  const minGap = Math.max(2, Math.round(W * 0.003));
  // Seam between two touching pictures (drop shadows fill the gutter): a crisp edge across
  // the whole width with a light band right next to it. Both sides must hold real content.
  const Lp = 0.299 * colors[0][0] + 0.587 * colors[0][1] + 0.114 * colors[0][2];
  const seam = (b: Box, horiz: boolean): Box[] | null => {
    const a0 = horiz ? b.y0 : b.x0, a1 = horiz ? b.y1 : b.x1, s0 = horiz ? b.x0 : b.y0, s1 = horiz ? b.x1 : b.y1;
    const len = a1 - a0 + 1, span = s1 - s0 + 1;
    if (len < 40) return null;
    const at = (a: number, s: number) => (horiz ? a * W + s : s * W + a);
    const mean: number[] = [], step: number[] = [];
    for (let a = a0; a <= a1; a++) {
      let m = 0, e = 0;
      for (let t = s0; t <= s1; t++) { const v = L[at(a, t)]; m += v; if (a < a1 && Math.abs(L[at(a + 1, t)] - v) > 25) e++; }
      mean.push(m / span); step.push(e / span);
    }
    const light = (i: number) => i >= 0 && i < len && mean[i] > Lp - 35;
    const own = (p0: number, p1: number) => {
      let n = 0;
      for (let a = a0 + p0; a <= a0 + p1; a++) for (let t = s0; t <= s1; t += 2) if (mine(at(a, t))) n++;
      return n / (((p1 - p0 + 1) * span) / 2);
    };
    const margin = Math.max(12, Math.round(len * 0.06));
    for (let i = margin; i < len - margin; i++) {
      if (step[i] < 0.6) continue;
      // Light band above the edge (row i+1 starts the next picture)…
      if (light(i) && light(i - 1) && light(i - 2)) {
        let top = i - 2;
        while (top > 0 && light(top - 1)) top--;
        if (top > margin && own(0, top - 1) > 0.3 && own(i + 1, len - 1) > 0.3) {
          const A = horiz ? { ...b, y1: a0 + top - 1 } : { ...b, x1: a0 + top - 1 }, B = horiz ? { ...b, y0: a0 + i + 1 } : { ...b, x0: a0 + i + 1 };
          return [A, B];
        }
      }
      // …or below it (row i ends the previous picture).
      if (light(i + 1) && light(i + 2) && light(i + 3)) {
        let bot = i + 3;
        while (bot < len - 1 && light(bot + 1)) bot++;
        if (bot < len - margin && own(0, i) > 0.3 && own(bot + 1, len - 1) > 0.3) {
          const A = horiz ? { ...b, y1: a0 + i } : { ...b, x1: a0 + i }, B = horiz ? { ...b, y0: a0 + bot + 1 } : { ...b, x0: a0 + bot + 1 };
          return [A, B];
        }
      }
    }
    return null;
  };
  const cut = (b: Box, depth: number): Box[] => {
    if (depth > 8 || (b.x1 - b.x0) * (b.y1 - b.y0) < N * 0.004) return [b];
    const tryAxis = (horiz: boolean): Box[] | null => {
      const a0 = horiz ? b.y0 : b.x0, a1 = horiz ? b.y1 : b.x1;
      const calm: boolean[] = [];
      for (let v = a0; v <= a1; v++) calm.push(horiz ? calmRow(v, b.x0, b.x1) : calmCol(v, b.y0, b.y1));
      // Content segments separated by calm runs at least minGap long.
      const parts: Box[] = [];
      let segStart = -1, run = 0;
      const push = (s0: number, s1: number) => parts.push(horiz ? { x0: b.x0, x1: b.x1, y0: a0 + s0, y1: a0 + s1 } : { y0: b.y0, y1: b.y1, x0: a0 + s0, x1: a0 + s1 });
      for (let i = 0; i < calm.length; i++) {
        if (calm[i]) { run++; continue; }
        if (segStart < 0) segStart = i;
        else if (run >= minGap) { push(segStart, i - run - 1); segStart = i; }
        run = 0;
      }
      if (segStart >= 0) push(segStart, calm.length - 1 - run);
      return parts.length > 1 ? parts : null;
    };
    const parts = tryAxis(true) ?? tryAxis(false) ?? (tol ? seam(b, true) ?? seam(b, false) : null);
    if (!parts) return [b];
    return parts.map(tight).filter((p): p is Box => !!p).flatMap((p) => cut(p, depth + 1));
  };

  const speck = (o.speck ?? 0.0005) * N;
  const shapes: Shape[] = [];
  const s = o.smooth ?? DEFAULT_SMOOTH;
  for (const [gi, gr] of list.entries()) {
    cur = gi;
    const isSolidGroup = gr.solidN > gr.n * 0.5;
    // Only pictures tolerate a hairline across a gutter; in a drawing that hairline is its frame.
    tol = isSolidGroup ? 0.04 : 0;
    // A group spanning the whole page on a paper board is not a background photo: a scanned
    // hand-drawn board whose edge shading, washes or border line tie every drawing together.
    // Split it again ignoring the page edge and letting hairlines cross the gutters.
    // (Anything over half the page gets the same second look: real single pictures that big are rare.)
    const whole = (b: Box) => (b.x1 - b.x0 + 1) * (b.y1 - b.y0 + 1) > N * 0.5;
    const resplit = (b: Box): Box[] => {
      const m = Math.round(Math.min(W, H) * 0.02), t0 = tol;
      const inner = tight({ x0: b.x0 + m, y0: b.y0 + m, x1: b.x1 - m, y1: b.y1 - m });
      tol = Math.max(tol, 0.03);
      const parts = inner ? cut(inner, 0) : [b];
      tol = t0;
      return parts.length > 1 ? parts : [b];
    };
    for (const b of cut(gr, 0).flatMap((b) => (whole(b) && paper >= 0.3 ? resplit(b) : [b]))) {
      const bw = b.x1 - b.x0 + 1, bh = b.y1 - b.y0 + 1;
      if (bw * bh < speck || bw < 5 || bh < 5) continue;
      // Full-page photo = the board's background. Kept as a picture (first, so it stays at the
      // back) for photo-like groups, so the student can swap it; line work never gets one.
      if (bw * bh > N * 0.88) {
        if (isSolidGroup) shapes.unshift({ x: b.x0 / W, y: b.y0 / H, w: bw / W, h: bh / H, shape: 'rect', kind: 'picture' });
        continue;
      }
      // Mostly text → it's the text's own area.
      let tN = 0;
      for (const t of texts) { const ix = Math.min(b.x1, t.x1) - Math.max(b.x0, t.x0) + 1, iy = Math.min(b.y1, t.y1) - Math.max(b.y0, t.y0) + 1; if (ix > 0 && iy > 0) tN += ix * iy; }
      if (tN > bw * bh * 0.5) continue;
      const box = { x: b.x0 / W, y: b.y0 / H, w: bw / W, h: bh / H };
      // Fill holes to judge the silhouette.
      const C = Math.max(1, Math.round(W / 550));
      const gw = Math.ceil(bw / C), gh = Math.ceil(bh / C);
      const on = new Uint8Array(gw * gh);
      let inN = 0;
      for (let y = b.y0; y <= b.y1; y++) for (let x = b.x0; x <= b.x1; x++) if (mine(y * W + x)) { on[(((y - b.y0) / C) | 0) * gw + (((x - b.x0) / C) | 0)] = 1; inN++; }
      const filled = fillHoles(on, gw, gh);
      let fN = 0;
      for (let i = 0; i < filled.length; i++) fN += filled[i];
      const rectness = fN / (gw * gh);
      // Picture or drawing? Photos and renders have broad areas of continuous tone or colour;
      // drawings are lines — even dense hatching is thin. Count tone pixels whose four
      // neighbours are tone too (that drops the grey anti-aliasing along lines).
      const tone = (i: number) => {
        if (!mine(i)) return false;
        const R = px[i * 4], G = px[i * 4 + 1], B = px[i * 4 + 2];
        return Math.max(R, G, B) - Math.min(R, G, B) > 28 || (L[i] > 55 && L[i] < 215);
      };
      let toneN = 0;
      for (let y = b.y0 + 1; y < b.y1; y += 2) for (let x = b.x0 + 1; x < b.x1; x += 2) {
        const i = y * W + x;
        if (tone(i) && tone(i - 1) && tone(i + 1) && tone(i - W) && tone(i + W)) toneN++;
      }
      const toneFrac = toneN / Math.max(1, ((bw - 2) * (bh - 2)) / 4);
      const kind: Shape['kind'] = toneFrac > 0.18 || (isSolidGroup && toneFrac > 0.1) ? 'picture' : 'drawing';
      // Drawings and box-like pictures are boxes; irregular pictures get their outline.
      if (kind === 'drawing' || rectness > 0.9) { shapes.push({ ...box, shape: 'rect', kind }); continue; }
      const corners = [[0.07, 0.07], [0.93, 0.07], [0.07, 0.93], [0.93, 0.93]].filter(([fx, fy]) => filled[Math.round(fy * (gh - 1)) * gw + Math.round(fx * (gw - 1))]).length;
      if (rectness > 0.7 && rectness < 0.84 && corners === 0 && bw / bh > 0.7 && bw / bh < 1.45) { shapes.push({ ...box, shape: 'ellipse', kind }); continue; }
      // Open the silhouette first: thin spikes (a branch, a fading edge, a shadow streak) are
      // not part of the frame and make the outline look torn.
      const rOpen = Math.max(2, Math.round(Math.min(gw, gh) * 0.035));
      const opened = fillHoles(boxMorph(boxMorph(filled, gw, gh, rOpen, true), gw, gh, rOpen), gw, gh);
      let oN = 0, ox0 = gw, oy0 = gh, ox1 = -1, oy1 = -1;
      opened.forEach((v, i) => { if (!v) return; oN++; const x = i % gw, y = (i / gw) | 0; if (x < ox0) ox0 = x; if (x > ox1) ox1 = x; if (y < oy0) oy0 = y; if (y > oy1) oy1 = y; });
      if (oN < fN * 0.5) { shapes.push({ ...box, shape: 'rect', kind }); continue; }
      // Once the spikes are gone many "irregular" pictures are plain boxes.
      if (oN / ((ox1 - ox0 + 1) * (oy1 - oy0 + 1)) > 0.86) {
        shapes.push({ x: (b.x0 + ox0 * C) / W, y: (b.y0 + oy0 * C) / H, w: Math.min(bw, (ox1 - ox0 + 1) * C) / W, h: Math.min(bh, (oy1 - oy0 + 1) * C) / H, shape: 'rect', kind });
        continue;
      }
      const cells: number[] = [];
      opened.forEach((v, i) => { if (v) cells.push(i); });
      const raw0 = outlineRaw(cells, gw, gh, C, bw, bh);
      const raw = raw0.map((p) => ({ x: (b.x0 + p.x * bw) / W, y: (b.y0 + p.y * bh) / H }));
      const poly = raw.length >= 3 ? smoothOutline(raw, s, W, H) : [];
      const pb = poly.length >= 3 ? polyBounds(poly) : null;
      if (pb && polyArea(poly) < pb.w * pb.h * 0.88) shapes.push({ ...pb, shape: 'rect', poly, raw, smooth: s, kind });
      else shapes.push({ ...(pb ?? box), shape: 'rect', kind });
    }
  }
  return { shapes, colors, fuzz, paper };
}

function filledCount(lab: Int32Array, W: number, c: CC, k: number) {
  const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1;
  const on = new Uint8Array(bw * bh);
  for (let y = c.y0; y <= c.y1; y++) for (let x = c.x0; x <= c.x1; x++) if (lab[y * W + x] === k) on[(y - c.y0) * bw + x - c.x0] = 1;
  const f = fillHoles(on, bw, bh);
  let n = 0;
  for (let i = 0; i < f.length; i++) n += f[i];
  return n;
}

/** Marks everything not reachable from the border through "off" cells. */
export function fillHoles(on: Uint8Array, w: number, h: number): Uint8Array {
  const out = new Uint8Array(w * h);
  const st: number[] = [];
  const seed = (i: number) => { if (!on[i] && !out[i]) { out[i] = 1; st.push(i); } };
  for (let x = 0; x < w; x++) { seed(x); seed((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { seed(y * w); seed(y * w + w - 1); }
  while (st.length) {
    const i = st.pop()!, x = i % w, y = (i / w) | 0;
    if (x > 0) seed(i - 1); if (x < w - 1) seed(i + 1); if (y > 0) seed(i - w); if (y < h - 1) seed(i + w);
  }
  const res = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) res[i] = out[i] ? 0 : 1;
  return res;
}

/**
 * 1 where a pixel looks like a soft shadow / haze on the paper: locally flat, the paper's
 * own hue (no colour of its own), and only moderately darker.
 */
function shadowMask(px: Uint8ClampedArray, L: Float32Array, W: number, H: number, paper: RGB): Uint8Array {
  const N = W * H, r = 2;
  const S = new Float64Array((W + 1) * (H + 1)), S2 = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let a = 0, b = 0;
    for (let x = 0; x < W; x++) {
      const v = L[y * W + x];
      a += v; b += v * v;
      S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + a;
      S2[(y + 1) * (W + 1) + x + 1] = S2[y * (W + 1) + x + 1] + b;
    }
  }
  const Lp = 0.299 * paper[0] + 0.587 * paper[1] + 0.114 * paper[2];
  const pc = [paper[0] - Lp, paper[1] - Lp, paper[2] - Lp];
  const out = new Uint8Array(N);
  for (let y = 0; y < H; y++) {
    const ya = Math.max(0, y - r), yb = Math.min(H, y + r + 1);
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const dl = Lp - L[i];
      if (dl < 4 || dl > 60) continue;
      const cr = px[i * 4] - L[i] - pc[0], cg = px[i * 4 + 1] - L[i] - pc[1], cb = px[i * 4 + 2] - L[i] - pc[2];
      if (Math.abs(cr) + Math.abs(cg) + Math.abs(cb) > 14) continue; // has a colour of its own
      const xa = Math.max(0, x - r), xb = Math.min(W, x + r + 1), n = (xb - xa) * (yb - ya);
      const s1 = S[yb * (W + 1) + xb] - S[ya * (W + 1) + xb] - S[yb * (W + 1) + xa] + S[ya * (W + 1) + xa];
      const s2 = S2[yb * (W + 1) + xb] - S2[ya * (W + 1) + xb] - S2[yb * (W + 1) + xa] + S2[ya * (W + 1) + xa];
      if (s2 / n - (s1 / n) ** 2 < 2.2 * 2.2) out[i] = 1;
    }
  }
  return out;
}
