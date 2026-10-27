// Phone photos of a printed board: the board sits on a wall or table, a little skewed.
// findBoard() locates the board's four corners (a big, roughly four-sided area that differs
// from the surroundings on the photo's border); rectify() straightens it into a flat image,
// so the layout copy works on the board itself, not on the wall around it.

export type Pt = { x: number; y: number };
/** Normalised corners: top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Pt, Pt, Pt, Pt];

type Src = CanvasImageSource & { width: number; height: number };

export function findBoard(src: Src): Quad | null {
  const S = 360;
  const k = S / Math.max(src.width, src.height);
  const W = Math.max(8, Math.round(src.width * k)), H = Math.max(8, Math.round(src.height * k));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(src, 0, 0, W, H);
  const px = x.getImageData(0, 0, W, H).data;
  // Surroundings: the median colour of a thin band on the photo's border.
  const band = Math.max(2, Math.round(Math.min(W, H) * 0.02));
  const rs: number[] = [], gs: number[] = [], bs: number[] = [];
  for (let y = 0; y < H; y++)
    for (let xx = 0; xx < W; xx++) {
      if (xx >= band && xx < W - band && y >= band && y < H - band) continue;
      const i = (y * W + xx) * 4;
      rs.push(px[i]); gs.push(px[i + 1]); bs.push(px[i + 2]);
    }
  const med = (v: number[]) => v.sort((a, b) => a - b)[v.length >> 1];
  const B = [med(rs), med(gs), med(bs)];
  const d = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const dr = px[i * 4] - B[0], dg = px[i * 4 + 1] - B[1], db = px[i * 4 + 2] - B[2];
    d[i] = Math.sqrt((dr * dr + dg * dg + db * db) / 3);
  }
  // The border must be mostly that one colour (a wall, a table) — otherwise the image is the board itself.
  let calm = 0, nb = 0;
  for (let y = 0; y < H; y++)
    for (let xx = 0; xx < W; xx++) {
      if (xx >= band && xx < W - band && y >= band && y < H - band) continue;
      nb++; if (d[y * W + xx] < 22) calm++;
    }
  if (calm / nb < 0.55) return null;
  // Board = far from the surroundings colour; holes (dark text, dark pictures) filled afterwards.
  const t = Math.max(30, otsu(d));
  const m = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) m[i] = d[i] > t ? 1 : 0;
  const comp = largest(m, W, H);
  if (!comp) return null;
  const full = fillHoles(comp, W, H);
  let area = 0;
  for (let i = 0; i < W * H; i++) area += full[i];
  if (area < W * H * 0.45 || area > W * H * 0.97) return null;
  // Everything outside the board is the wall or table: one calm colour. (On a normal board the
  // area outside a big picture holds drawings and text, so a big render isn't taken for the board.)
  let out = 0, outCalm = 0;
  for (let i = 0; i < W * H; i++) if (!full[i]) { out++; if (d[i] < 26) outCalm++; }
  if (!out || outCalm / out < 0.85) return null;
  // Corners: extremes of x+y and x−y.
  let tl = 0, br = 0, tr = 0, bl = 0, tlV = Infinity, brV = -Infinity, trV = -Infinity, blV = Infinity;
  for (let i = 0; i < W * H; i++) {
    if (!full[i]) continue;
    const xx = i % W, y = (i / W) | 0;
    const s = xx + y, df = xx - y;
    if (s < tlV) { tlV = s; tl = i; }
    if (s > brV) { brV = s; br = i; }
    if (df > trV) { trV = df; tr = i; }
    if (df < blV) { blV = df; bl = i; }
  }
  const P = (i: number): Pt => ({ x: ((i % W) + 0.5) / W, y: (((i / W) | 0) + 0.5) / H });
  const q: Quad = [P(tl), P(tr), P(br), P(bl)];
  // It has to be four-sided: the quad covers the area and the area fills the quad.
  const qa = quadArea(q) * W * H;
  if (qa < area * 0.9 || qa > area * 1.12) return null;
  // Already flat and filling the photo: nothing to do.
  const near = (p: Pt, x: number, y: number) => Math.abs(p.x - x) < 0.015 && Math.abs(p.y - y) < 0.015;
  if (near(q[0], 0, 0) && near(q[1], 1, 0) && near(q[2], 1, 1) && near(q[3], 0, 1)) return null;
  return q;
}

function otsu(d: Float32Array) {
  const hist = new Uint32Array(256);
  for (const v of d) hist[Math.min(255, v | 0)]++;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let wB = 0, sumB = 0, best = 0, t = 0;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = d.length - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const v = wB * wF * (mB - mF) ** 2;
    if (v > best) { best = v; t = i; }
  }
  return t;
}

function largest(m: Uint8Array, W: number, H: number): Uint8Array | null {
  const lab = new Int32Array(W * H).fill(-1);
  let bestN = 0, bestL = -1, l = 0;
  for (let i = 0; i < W * H; i++) {
    if (!m[i] || lab[i] >= 0) continue;
    const st = [i];
    lab[i] = l;
    let n = 0;
    while (st.length) {
      const j = st.pop()!, x = j % W;
      n++;
      const nb = [x > 0 ? j - 1 : -1, x < W - 1 ? j + 1 : -1, j >= W ? j - W : -1, j < W * (H - 1) ? j + W : -1];
      for (const q of nb) if (q >= 0 && m[q] && lab[q] < 0) { lab[q] = l; st.push(q); }
    }
    if (n > bestN) { bestN = n; bestL = l; }
    l++;
  }
  if (bestL < 0) return null;
  const out = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) out[i] = lab[i] === bestL ? 1 : 0;
  return out;
}

function fillHoles(m: Uint8Array, W: number, H: number) {
  const out = new Uint8Array(W * H).fill(1);
  const st: number[] = [];
  const push = (i: number) => { if (!m[i] && out[i]) { out[i] = 0; st.push(i); } };
  for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
  while (st.length) {
    const j = st.pop()!, x = j % W;
    if (x > 0) push(j - 1); if (x < W - 1) push(j + 1); if (j >= W) push(j - W); if (j < W * (H - 1)) push(j + W);
  }
  return out;
}

const quadArea = (q: Quad) => Math.abs(q.reduce((s, p, i) => { const n = q[(i + 1) % 4]; return s + p.x * n.y - n.x * p.y; }, 0)) / 2;

/** Homography taking the unit square (0,0)(1,0)(1,1)(0,1) to the quad. */
function homography(q: Quad) {
  const [p0, p1, p2, p3] = q;
  const dx1 = p1.x - p2.x, dx2 = p3.x - p2.x, dy1 = p1.y - p2.y, dy2 = p3.y - p2.y;
  const sx = p0.x - p1.x + p2.x - p3.x, sy = p0.y - p1.y + p2.y - p3.y;
  const den = dx1 * dy2 - dx2 * dy1;
  const g = (sx * dy2 - dx2 * sy) / den, h = (dx1 * sy - sx * dy1) / den;
  return { a: p1.x - p0.x + g * p1.x, b: p3.x - p0.x + h * p3.x, c: p0.x, d: p1.y - p0.y + g * p1.y, e: p3.y - p0.y + h * p3.y, f: p0.y, g, h };
}

/** Point on the flat board (0–1) → point on the photo (0–1). */
export function boardToPhoto(q: Quad, u: number, v: number): Pt {
  const m = homography(q);
  const w = m.g * u + m.h * v + 1;
  return { x: (m.a * u + m.b * v + m.c) / w, y: (m.d * u + m.e * v + m.f) / w };
}

/** Straighten the board into its own image (bilinear sampling, up to 3200 px). */
export async function rectify(src: ImageBitmap, q: Quad): Promise<ImageBitmap> {
  const SW = src.width, SH = src.height;
  const len = (a: Pt, b: Pt) => Math.hypot((a.x - b.x) * SW, (a.y - b.y) * SH);
  let OW = (len(q[0], q[1]) + len(q[3], q[2])) / 2, OH = (len(q[0], q[3]) + len(q[1], q[2])) / 2;
  const k = Math.min(1, 3200 / Math.max(OW, OH));
  OW = Math.round(OW * k); OH = Math.round(OH * k);
  const sc = document.createElement('canvas');
  sc.width = SW; sc.height = SH;
  const sx = sc.getContext('2d', { willReadFrequently: true })!;
  sx.drawImage(src, 0, 0);
  const s = sx.getImageData(0, 0, SW, SH).data;
  const oc = document.createElement('canvas');
  oc.width = OW; oc.height = OH;
  const ox = oc.getContext('2d')!;
  const out = ox.createImageData(OW, OH), o = out.data;
  const m = homography(q);
  // A hair inside the edge: pins, tape and the board's own shadow stay out.
  const pad = 0.004;
  for (let y = 0; y < OH; y++) {
    const v = pad + ((y + 0.5) / OH) * (1 - 2 * pad);
    for (let x = 0; x < OW; x++) {
      const u = pad + ((x + 0.5) / OW) * (1 - 2 * pad);
      const w = m.g * u + m.h * v + 1;
      const fx = ((m.a * u + m.b * v + m.c) / w) * SW - 0.5, fy = ((m.d * u + m.e * v + m.f) / w) * SH - 0.5;
      const x0 = Math.max(0, Math.min(SW - 2, Math.floor(fx))), y0 = Math.max(0, Math.min(SH - 2, Math.floor(fy)));
      const ax = Math.max(0, Math.min(1, fx - x0)), ay = Math.max(0, Math.min(1, fy - y0));
      const i00 = (y0 * SW + x0) * 4, i10 = i00 + 4, i01 = i00 + SW * 4, i11 = i01 + 4;
      const j = (y * OW + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const top = s[i00 + ch] + (s[i10 + ch] - s[i00 + ch]) * ax, bot = s[i01 + ch] + (s[i11 + ch] - s[i01 + ch]) * ax;
        o[j + ch] = top + (bot - top) * ay;
      }
      o[j + 3] = 255;
    }
  }
  flattenLight(out);
  ox.putImageData(out, 0, 0);
  return createImageBitmap(oc);
}

/**
 * Phone photos are lit unevenly: brighter in the middle, darker towards a corner. The paper's
 * brightness is modelled as a smooth quadratic surface (fitted to the bright end of each block,
 * dropping blocks that are mostly picture), and every pixel is divided by it — like a scan.
 */
function flattenLight(img: ImageData) {
  const { data: d, width: W, height: H } = img;
  const B = 24, gw = Math.ceil(W / B), gh = Math.ceil(H / B);
  const pts: { x: number; y: number; v: number }[] = [];
  const lum: number[] = [];
  for (let by = 0; by < gh; by++)
    for (let bx = 0; bx < gw; bx++) {
      lum.length = 0;
      for (let y = by * B; y < Math.min(H, by * B + B); y += 2)
        for (let x = bx * B; x < Math.min(W, bx * B + B); x += 2) { const i = (y * W + x) * 4; lum.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]); }
      lum.sort((a, b) => a - b);
      pts.push({ x: (bx + 0.5) / gw, y: (by + 0.5) / gh, v: lum[Math.floor(lum.length * 0.9)] });
    }
  // Quadratic fit, refitted without the blocks that sit well below it (pictures, dark panels).
  let use = pts;
  let c = fitQuad(use);
  for (let it = 0; it < 4 && c; it++) {
    const f = c;
    const next = pts.filter((p) => p.v > quad(f, p.x, p.y) - 12);
    if (next.length < 12) break;
    use = next;
    c = fitQuad(use);
  }
  if (!c) return;
  const top = Math.max(...use.map((p) => quad(c!, p.x, p.y)));
  if (!(top > 40)) return;
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const g = Math.min(1.8, top / Math.max(30, quad(c, x / W, y / H)));
      const i = (y * W + x) * 4;
      d[i] = Math.min(255, d[i] * g); d[i + 1] = Math.min(255, d[i + 1] * g); d[i + 2] = Math.min(255, d[i + 2] * g);
    }
}

const quad = (c: number[], x: number, y: number) => c[0] + c[1] * x + c[2] * y + c[3] * x * x + c[4] * x * y + c[5] * y * y;

/** Least squares for v ≈ quad(x, y): normal equations, Gaussian elimination. */
function fitQuad(pts: { x: number; y: number; v: number }[]): number[] | null {
  const A = Array.from({ length: 6 }, () => new Array(7).fill(0));
  for (const p of pts) {
    const f = [1, p.x, p.y, p.x * p.x, p.x * p.y, p.y * p.y];
    for (let r = 0; r < 6; r++) { for (let k = 0; k < 6; k++) A[r][k] += f[r] * f[k]; A[r][6] += f[r] * p.v; }
  }
  for (let col = 0; col < 6; col++) {
    let piv = col;
    for (let r = col + 1; r < 6; r++) if (Math.abs(A[r][col]) > Math.abs(A[piv][col])) piv = r;
    if (Math.abs(A[piv][col]) < 1e-9) return null;
    [A[col], A[piv]] = [A[piv], A[col]];
    for (let r = 0; r < 6; r++) {
      if (r === col) continue;
      const m = A[r][col] / A[col][col];
      for (let k = col; k < 7; k++) A[r][k] -= m * A[col][k];
    }
  }
  return A.map((row, i) => row[6] / row[i]);
}
