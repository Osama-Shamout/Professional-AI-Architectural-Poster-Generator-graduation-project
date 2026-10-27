// One-click Photoshop jobs that architecture students do on every board, done on the pixels
// of a picture and returned as a new PNG (the original asset is kept, so Undo brings it back):
//  - remove the white paper behind a drawing (colour to alpha), optionally recolouring the lines
//  - paint bucket: colour a room of a plan, keeping the line work and texture (multiply)
//  - magic eraser: erase a flat area (background, sky) by clicking it
//  - sky replacement for renders
//  - auto levels, and a pencil-sketch look
//  - procedural paper / grain / concrete textures to lay over the whole board
// Everything runs in the browser; nothing is uploaded.

export type RGB = [number, number, number];
const MAX = 3200; // working size: sharp enough for A1 print, small enough to stay quick

export function hexToRgb(hex: string): RGB {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h.padEnd(6, '0');
  return [parseInt(v.slice(0, 2), 16), parseInt(v.slice(2, 4), 16), parseInt(v.slice(4, 6), 16)];
}

interface Px { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D; img: ImageData; W: number; H: number }

async function pixels(blob: Blob): Promise<Px> {
  const bmp = await createImageBitmap(blob);
  const k = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
  const W = Math.max(1, Math.round(bmp.width * k)), H = Math.max(1, Math.round(bmp.height * k));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0, W, H);
  bmp.close();
  return { c, ctx, img: ctx.getImageData(0, 0, W, H), W, H };
}

const toPng = (p: Px) => { p.ctx.putImageData(p.img, 0, 0); return new Promise<Blob>((r) => p.c.toBlob((b) => r(b!), 'image/png')); };

/** Perceptual-ish colour distance (0 – ~255). */
const dist = (d: Uint8ClampedArray, i: number, c: RGB) => {
  const dr = d[i] - c[0], dg = d[i + 1] - c[1], db = d[i + 2] - c[2];
  return Math.sqrt((2 * dr * dr + 4 * dg * dg + 3 * db * db) / 9);
};

/**
 * Pixels connected to (sx, sy) whose colour is within `tol` of the seed colour.
 * Line work stops the fill; `gap` closes small breaks in the lines (in pixels) so a door
 * opening in a plan doesn't let the colour leak into the next room.
 */
export function floodMask(img: ImageData, sx: number, sy: number, tol: number, gap = 0): Uint8Array {
  const { data: d, width: W, height: H } = img;
  const seed = (sy * W + sx) * 4;
  const c: RGB = [d[seed], d[seed + 1], d[seed + 2]];
  // Walls: pixels that differ from the seed (and transparent pixels on cut-outs).
  let wall = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) wall[i] = d[i * 4 + 3] < 30 ? 0 : dist(d, i * 4, c) > tol ? 1 : 0;
  if (gap > 0) wall = dilate(wall, W, H, gap);
  const m = new Uint8Array(W * H);
  if (wall[sy * W + sx]) return m;
  const stack = [sy * W + sx];
  m[sy * W + sx] = 1;
  while (stack.length) {
    const j = stack.pop()!;
    const x = j % W, y = (j / W) | 0;
    if (x > 0 && !m[j - 1] && !wall[j - 1]) { m[j - 1] = 1; stack.push(j - 1); }
    if (x < W - 1 && !m[j + 1] && !wall[j + 1]) { m[j + 1] = 1; stack.push(j + 1); }
    if (y > 0 && !m[j - W] && !wall[j - W]) { m[j - W] = 1; stack.push(j - W); }
    if (y < H - 1 && !m[j + W] && !wall[j + W]) { m[j + W] = 1; stack.push(j + W); }
  }
  // Grow back what the gap closing ate, but never across a real line.
  if (gap > 0) {
    let g = m;
    for (let k = 0; k < gap; k++) {
      const n = new Uint8Array(g);
      for (let i = 0; i < W * H; i++) {
        if (g[i] || d[i * 4 + 3] < 30 || dist(d, i * 4, c) > tol) continue;
        const x = i % W;
        if ((x > 0 && g[i - 1]) || (x < W - 1 && g[i + 1]) || (i >= W && g[i - W]) || (i < W * (H - 1) && g[i + W])) n[i] = 1;
      }
      g = n;
    }
    return g;
  }
  return m;
}

function dilate(m: Uint8Array, W: number, H: number, r: number): Uint8Array {
  // Separable square dilation.
  const a = new Uint8Array(W * H), b = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    let last = -1e9;
    for (let x = 0; x < W; x++) { if (m[y * W + x]) last = x; if (x - last <= r) a[y * W + x] = 1; }
    last = 1e9;
    for (let x = W - 1; x >= 0; x--) { if (m[y * W + x]) last = x; if (last - x <= r) a[y * W + x] = 1; }
  }
  for (let x = 0; x < W; x++) {
    let last = -1e9;
    for (let y = 0; y < H; y++) { if (a[y * W + x]) last = y; if (y - last <= r) b[y * W + x] = 1; }
    last = 1e9;
    for (let y = H - 1; y >= 0; y--) { if (a[y * W + x]) last = y; if (last - y <= r) b[y * W + x] = 1; }
  }
  return b;
}

/** Soft edge (0–1) for a binary mask: a small box blur, so fills and cut-outs aren't jagged. */
function feather(m: Uint8Array, W: number, H: number, r = 1): Float32Array {
  const out = new Float32Array(W * H);
  const n = (2 * r + 1) ** 2;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let dy = -r; dy <= r; dy++) {
        const yy = Math.min(H - 1, Math.max(0, y + dy));
        for (let dx = -r; dx <= r; dx++) s += m[yy * W + Math.min(W - 1, Math.max(0, x + dx))];
      }
      out[y * W + x] = s / n;
    }
  return out;
}

const at = (p: Px, u: number, v: number) => [Math.min(p.W - 1, Math.max(0, Math.floor(u * p.W))), Math.min(p.H - 1, Math.max(0, Math.floor(v * p.H)))] as const;

/** Paint bucket. Multiply keeps the paper texture, hatching and anti-aliased line edges. */
export async function bucketFill(blob: Blob, u: number, v: number, hex: string, o: { tol?: number; gap?: number; opacity?: number } = {}) {
  const p = await pixels(blob);
  const [sx, sy] = at(p, u, v);
  const m = floodMask(p.img, sx, sy, o.tol ?? 40, o.gap ?? Math.round(Math.max(p.W, p.H) / 900));
  const f = feather(m, p.W, p.H, 1);
  const c = hexToRgb(hex), a = o.opacity ?? 1, d = p.img.data;
  // New colour × the pixel's brightness relative to the area's own: texture and hatching stay,
  // and refilling an already coloured room replaces its colour instead of muddying it.
  const lum = (i: number) => 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  const inside: number[] = [];
  for (let i = 0; i < p.W * p.H; i += 7) if (m[i]) inside.push(lum(i));
  inside.sort((x, y) => x - y);
  const base = Math.max(1, inside[Math.floor(inside.length * 0.75)] ?? 255);
  let n = 0;
  for (let i = 0; i < p.W * p.H; i++) {
    const k = f[i] * a;
    if (k <= 0) continue;
    n++;
    const shade = Math.min(1.15, lum(i) / base);
    for (let ch = 0; ch < 3; ch++) d[i * 4 + ch] = d[i * 4 + ch] * (1 - k) + Math.min(255, c[ch] * shade) * k;
    if (d[i * 4 + 3] < 255) d[i * 4 + 3] = Math.max(d[i * 4 + 3], 255 * k);
  }
  return n ? toPng(p) : null;
}

/** Magic eraser: the clicked flat area becomes transparent. */
export async function magicErase(blob: Blob, u: number, v: number, o: { tol?: number } = {}) {
  const p = await pixels(blob);
  const [sx, sy] = at(p, u, v);
  const m = floodMask(p.img, sx, sy, o.tol ?? 32);
  const f = feather(m, p.W, p.H, 1);
  const d = p.img.data;
  let n = 0;
  for (let i = 0; i < p.W * p.H; i++) if (f[i] > 0) { d[i * 4 + 3] = d[i * 4 + 3] * (1 - f[i]); n++; }
  return n ? toPng(p) : null;
}

/** Paper colour: the brightest common colour on the picture's border. */
function paperColor(p: Px): RGB {
  const d = p.img.data, vals: number[][] = [];
  const step = Math.max(1, Math.round((p.W + p.H) / 800));
  const push = (x: number, y: number) => { const i = (y * p.W + x) * 4; if (d[i + 3] > 200) vals.push([d[i], d[i + 1], d[i + 2]]); };
  for (let x = 0; x < p.W; x += step) { push(x, 0); push(x, p.H - 1); }
  for (let y = 0; y < p.H; y += step) { push(0, y); push(p.W - 1, y); }
  if (!vals.length) return [255, 255, 255];
  vals.sort((a, b) => b[0] + b[1] + b[2] - (a[0] + a[1] + a[2]));
  const top = vals.slice(0, Math.max(1, Math.round(vals.length * 0.5)));
  return [0, 1, 2].map((ch) => Math.round(top.reduce((s, v) => s + v[ch], 0) / top.length)) as RGB;
}

/**
 * Colour to alpha: the paper disappears, the lines stay (anti-aliasing kept).
 * strength 0–1 also removes light greys (scan shadows, faint grids). ink recolours the lines.
 */
export async function removePaper(blob: Blob, o: { strength?: number; ink?: string } = {}) {
  const p = await pixels(blob);
  const paper = paperColor(p), d = p.img.data;
  const s = o.strength ?? 0.35;
  const lo = 4 + s * 60; // distance from paper still treated as paper
  const ink = o.ink ? hexToRgb(o.ink) : null;
  for (let i = 0; i < p.W * p.H; i++) {
    const j = i * 4;
    // How far the pixel is from paper towards black, per channel (the "colour to alpha" of GIMP).
    let a = 0;
    for (let ch = 0; ch < 3; ch++) a = Math.max(a, (paper[ch] - d[j + ch]) / Math.max(1, paper[ch]), (d[j + ch] - paper[ch]) / Math.max(1, 255 - paper[ch]));
    const dd = dist(d, j, paper);
    a = dd <= lo ? 0 : Math.min(1, a * Math.min(1, (dd - lo) / 24));
    if (a <= 0) { d[j + 3] = 0; continue; }
    for (let ch = 0; ch < 3; ch++) {
      const v = ink ? ink[ch] : (d[j + ch] - paper[ch] * (1 - a)) / a;
      d[j + ch] = Math.max(0, Math.min(255, v));
    }
    d[j + 3] = Math.round(d[j + 3] * a);
  }
  return toPng(p);
}

export const SKIES: { id: string; en: string; ar: string; stops: [number, string][] }[] = [
  { id: 'clear', en: 'Clear', ar: 'صافية', stops: [[0, '#4f8fd6'], [0.55, '#9cc5ec'], [1, '#e8f1f8']] },
  { id: 'soft', en: 'Soft', ar: 'ناعمة', stops: [[0, '#b9cfe3'], [1, '#f4f2ec']] },
  { id: 'sunset', en: 'Sunset', ar: 'غروب', stops: [[0, '#3c3f78'], [0.45, '#d8728a'], [0.8, '#f6b26b'], [1, '#fde3b0']] },
  { id: 'dusk', en: 'Dusk', ar: 'مسائية', stops: [[0, '#0f1b3d'], [0.6, '#3b4f8c'], [1, '#c68a7a']] },
  { id: 'white', en: 'White', ar: 'بيضاء', stops: [[0, '#ffffff'], [1, '#ffffff']] },
];

/**
 * Sky replacement: the sky is the bright, calm area touching the top edge. It is erased with
 * a soft edge and the new gradient is painted behind, with a little haze on the horizon.
 */
export async function replaceSky(blob: Blob, skyId: string, o: { tol?: number } = {}) {
  const p = await pixels(blob);
  const { W, H } = p, d = p.img.data;
  const sky = new Uint8Array(W * H);
  // Seed from points a little below the top edge (frames and border lines sit on the edge itself)
  // that look like sky: bright, or bluish.
  const tol = o.tol ?? 34;
  const edges = edgeMap(p.img), sm = smoothRgb(p.img);
  let seeds = 0;
  for (const fy of [0.03, 0.08]) {
    for (let k = 0; k < 24; k++) {
      const x = Math.round(((k + 0.5) / 24) * (W - 1)), y = Math.round(fy * H);
      const i = (y * W + x) * 4;
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      const blue = d[i + 2] - (d[i] + d[i + 1]) / 2;
      if ((lum < 120 && blue < 15) || sky[y * W + x]) continue;
      const m = growMask(p.img, sm, x, y, tol * 0.3, tol * 2, edges);
      let n = 0;
      for (let j = 0; j < W * H; j++) n += m[j];
      // A sky is a big area; a seed that only grows a little patch was a wall or a frame line.
      if (n < W * H * 0.04) continue;
      for (let j = 0; j < W * H; j++) if (m[j]) sky[j] = 1;
      seeds++;
    }
  }
  if (!seeds) return null;
  // Sky only runs down from the top of each column to the skyline: whatever sits under a
  // building's edge (white walls, pale paving) is never sky, even when it has the same colour.
  // Skyline = per column, how far the sky reaches down (seeds start a little below the edge,
  // so the strip above them counts too). A median across neighbouring columns removes the
  // spikes left by a cloud edge or a thin mast.
  const y0 = Math.round(0.03 * H);
  const line = new Int32Array(W);
  for (let x = 0; x < W; x++) {
    let y = sky[y0 * W + x] ? y0 : 0;
    while (y < H && (y < y0 || sky[y * W + x])) y++;
    line[x] = sky[y0 * W + x] || sky[x] ? y : 0;
  }
  const r = Math.max(2, Math.round(W * 0.02));
  const filled = new Uint8Array(W * H);
  let area = 0;
  for (let x = 0; x < W; x++) {
    const win = Array.from(line.subarray(Math.max(0, x - r), Math.min(W, x + r + 1))).sort((p, q) => p - q);
    const yy = win[win.length >> 1];
    for (let y = 0; y < yy; y++) { filled[y * W + x] = 1; area++; }
  }
  if (area < W * H * 0.04 || area > W * H * 0.88) return null;
  const f = feather(filled, W, H, 2);
  let bottom = 0;
  for (let i = W * H - 1; i >= 0; i--) if (filled[i]) { bottom = (i / W) | 0; break; }
  const out = document.createElement('canvas');
  out.width = W; out.height = H;
  const x = out.getContext('2d')!;
  const preset = SKIES.find((s) => s.id === skyId) ?? SKIES[0];
  const g = x.createLinearGradient(0, 0, 0, Math.max(10, bottom));
  for (const [t, c] of preset.stops) g.addColorStop(t, c);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // Haze: a light band just above the horizon blends the building into the new sky.
  const hz = x.createLinearGradient(0, bottom * 0.75, 0, bottom);
  hz.addColorStop(0, 'rgba(255,255,255,0)'); hz.addColorStop(1, 'rgba(255,255,255,0.35)');
  x.fillStyle = hz; x.fillRect(0, bottom * 0.75, W, bottom * 0.25 + 1);
  for (let i = 0; i < W * H; i++) d[i * 4 + 3] = d[i * 4 + 3] * (1 - f[i]);
  p.ctx.putImageData(p.img, 0, 0);
  x.drawImage(p.c, 0, 0);
  return new Promise<Blob>((r) => out.toBlob((b) => r(b!), 'image/png'));
}

/** Lightly smoothed RGB copy (3×3 mean), so watercolour grain doesn't break region growing. */
function smoothRgb(img: ImageData): Float32Array {
  const { data: d, width: W, height: H } = img;
  const sm = new Float32Array(W * H * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = Math.min(W - 1, Math.max(0, x + dx)), yy = Math.min(H - 1, Math.max(0, y + dy)), i = (yy * W + xx) * 4;
        r += d[i]; g += d[i + 1]; b += d[i + 2]; n++;
      }
      const j = (y * W + x) * 3;
      sm[j] = r / n; sm[j + 1] = g / n; sm[j + 2] = b / n;
    }
  return sm;
}

/**
 * Region growing for soft areas (skies, washes): a pixel joins when it is close to the
 * neighbour it is reached from (step) and not too far from the seed (limit), so gradients
 * and paper texture are followed but a building edge stops the growth.
 */
function growMask(img: ImageData, sm: Float32Array, sx: number, sy: number, step: number, limit: number, edges?: Float32Array): Uint8Array {
  const { data: d, width: W, height: H } = img;
  const dd = (a: number, b: number) => {
    const dr = sm[a * 3] - sm[b * 3], dg = sm[a * 3 + 1] - sm[b * 3 + 1], db = sm[a * 3 + 2] - sm[b * 3 + 2];
    return Math.sqrt((2 * dr * dr + 4 * dg * dg + 3 * db * db) / 9);
  };
  const seed = sy * W + sx;
  const m = new Uint8Array(W * H);
  m[seed] = 1;
  const stack = [seed];
  while (stack.length) {
    const j = stack.pop()!, x = j % W;
    const nb = [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j >= W ? j - W : -1, j < W * (H - 1) ? j + W : -1];
    for (const q of nb) if (q >= 0 && !m[q] && d[q * 4 + 3] > 30 && (!edges || edges[q] < 22) && dd(q, j) < step && dd(q, seed) < limit) { m[q] = 1; stack.push(q); }
  }
  return m;
}

/** Sobel edge strength, the strongest of the three colour channels (a beige wall against a
 * blue sky of the same brightness is still an edge). Lightly smoothed first so grain isn't one. */
function edgeMap(img: ImageData): Float32Array {
  const { data: d, width: W, height: H } = img;
  const E = new Float32Array(W * H);
  const ch = new Float32Array(W * H);
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < W * H; i++) ch[i] = d[i * 4 + c];
    const S = boxBlur(ch, W, H, 1);
    for (let y = 1; y < H - 1; y++)
      for (let x = 1; x < W - 1; x++) {
        const i = y * W + x;
        const gx = S[i - W + 1] + 2 * S[i + 1] + S[i + W + 1] - S[i - W - 1] - 2 * S[i - 1] - S[i + W - 1];
        const gy = S[i + W - 1] + 2 * S[i + W] + S[i + W + 1] - S[i - W - 1] - 2 * S[i - W] - S[i - W + 1];
        const e = Math.hypot(gx, gy) / 4;
        if (e > E[i]) E[i] = e;
      }
  }
  return E;
}

/** Auto levels: stretch each channel between its 0.5 % and 99.5 % values, plus a touch of vibrance. */
export async function autoEnhance(blob: Blob) {
  const p = await pixels(blob);
  const d = p.img.data, N = p.W * p.H;
  const lut: Uint8Array[] = [];
  for (let ch = 0; ch < 3; ch++) {
    const hist = new Uint32Array(256);
    for (let i = 0; i < N; i++) if (d[i * 4 + 3] > 0) hist[d[i * 4 + ch]]++;
    let tot = 0;
    for (const v of hist) tot += v;
    let lo = 0, hi = 255, acc = 0;
    for (; lo < 255; lo++) { acc += hist[lo]; if (acc > tot * 0.005) break; }
    acc = 0;
    for (; hi > 0; hi--) { acc += hist[hi]; if (acc > tot * 0.005) break; }
    if (hi - lo < 30) { lo = 0; hi = 255; }
    const t = new Uint8Array(256);
    for (let v = 0; v < 256; v++) t[v] = Math.max(0, Math.min(255, Math.round(((v - lo) / (hi - lo)) * 255)));
    lut.push(t);
  }
  for (let i = 0; i < N; i++) {
    const j = i * 4;
    const r = lut[0][d[j]], g = lut[1][d[j + 1]], b = lut[2][d[j + 2]];
    const m = (r + g + b) / 3, k = 1.12;
    d[j] = Math.max(0, Math.min(255, m + (r - m) * k));
    d[j + 1] = Math.max(0, Math.min(255, m + (g - m) * k));
    d[j + 2] = Math.max(0, Math.min(255, m + (b - m) * k));
  }
  return toPng(p);
}

/** Pencil sketch: colour-dodge of the inverted blur (the classic Photoshop recipe). */
export async function sketchLook(blob: Blob, o: { strength?: number } = {}) {
  const p = await pixels(blob);
  const { W, H } = p, d = p.img.data;
  const g = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  const r = Math.max(2, Math.round(Math.max(W, H) / 260));
  const blur = boxBlur(boxBlur(g, W, H, r), W, H, r);
  const s = o.strength ?? 1;
  for (let i = 0; i < W * H; i++) {
    const inv = 255 - blur[i];
    let v = inv >= 255 ? 255 : Math.min(255, (g[i] * 255) / (255 - inv));
    v = 255 - (255 - v) * (1.2 * s);
    const j = i * 4;
    d[j] = d[j + 1] = d[j + 2] = Math.max(0, Math.min(255, v));
  }
  return toPng(p);
}

function boxBlur(src: Float32Array, W: number, H: number, r: number) {
  const tmp = new Float32Array(W * H), out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    let s = 0;
    for (let x = -r; x <= r; x++) s += src[y * W + Math.min(W - 1, Math.max(0, x))];
    for (let x = 0; x < W; x++) {
      tmp[y * W + x] = s / (2 * r + 1);
      s += src[y * W + Math.min(W - 1, x + r + 1)] - src[y * W + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let y = -r; y <= r; y++) s += tmp[Math.min(H - 1, Math.max(0, y)) * W + x];
    for (let y = 0; y < H; y++) {
      out[y * W + x] = s / (2 * r + 1);
      s += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x];
    }
  }
  return out;
}

export type TextureId = 'paper' | 'grain' | 'concrete' | 'watercolor';
export const TEXTURES: { id: TextureId; en: string; ar: string; blend: 'multiply' | 'overlay' | 'soft-light'; opacity: number }[] = [
  { id: 'paper', en: 'Paper', ar: 'ورق', blend: 'multiply', opacity: 0.6 },
  { id: 'grain', en: 'Film grain', ar: 'حبيبات', blend: 'overlay', opacity: 0.35 },
  { id: 'concrete', en: 'Concrete', ar: 'خرسانة', blend: 'multiply', opacity: 0.45 },
  { id: 'watercolor', en: 'Watercolour', ar: 'ألوان مائية', blend: 'multiply', opacity: 0.5 },
];

/** Seeded value noise, summed over octaves (0–1). */
function fbm(W: number, H: number, cell: number, octaves: number, seed: number) {
  const out = new Float32Array(W * H);
  let amp = 1, tot = 0;
  for (let o = 0; o < octaves; o++) {
    const cs = Math.max(1, cell / 2 ** o);
    const gw = Math.ceil(W / cs) + 2, gh = Math.ceil(H / cs) + 2;
    const grid = new Float32Array(gw * gh);
    let s = (seed + o * 7919) >>> 0;
    for (let i = 0; i < grid.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; grid[i] = s / 4294967296; }
    for (let y = 0; y < H; y++) {
      const fy = y / cs, y0 = Math.floor(fy), ty = fy - y0, sy = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < W; x++) {
        const fx = x / cs, x0 = Math.floor(fx), tx = fx - x0, sx = tx * tx * (3 - 2 * tx);
        const a = grid[y0 * gw + x0], b = grid[y0 * gw + x0 + 1], c = grid[(y0 + 1) * gw + x0], d = grid[(y0 + 1) * gw + x0 + 1];
        out[y * W + x] += amp * (a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy);
      }
    }
    tot += amp; amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= tot;
  return out;
}

/** A board-sized texture tile (PNG), to lay over everything with a blend mode. */
export async function textureBlob(id: TextureId, aspect: number, seed = 7) {
  const W = aspect >= 1 ? 2000 : Math.round(2000 * aspect), H = aspect >= 1 ? Math.round(2000 / aspect) : 2000;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d')!;
  const img = x.createImageData(W, H), d = img.data;
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const big = id === 'grain' ? null : fbm(W, H, id === 'watercolor' ? 260 : id === 'concrete' ? 90 : 160, id === 'paper' ? 5 : 6, seed);
  const fine = id === 'concrete' ? fbm(W, H, 6, 2, seed + 3) : null;
  for (let i = 0; i < W * H; i++) {
    let v: number, tint: RGB = [0, 0, 0];
    if (id === 'grain') v = 128 + (rnd() - 0.5) * 90;
    else if (id === 'paper') { v = 255 - big![i] * 26 - rnd() * 10; tint = [0, -3, -10]; }
    else if (id === 'concrete') { v = 238 - big![i] * 70 - fine![i] * 40 - (rnd() < 0.004 ? 60 : 0); }
    else { const w = big![i]; v = 255 - Math.max(0, w - 0.45) * 160 - rnd() * 6; tint = [-6, -2, 4]; }
    const j = i * 4;
    d[j] = Math.max(0, Math.min(255, v + tint[0])); d[j + 1] = Math.max(0, Math.min(255, v + tint[1])); d[j + 2] = Math.max(0, Math.min(255, v + tint[2])); d[j + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  return new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.92));
}
