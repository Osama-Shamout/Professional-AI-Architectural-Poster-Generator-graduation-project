// Free-form outlines for poster areas: trace the boundary of a blob of grid
// cells, smooth it and simplify it into a handful of editable points.
export interface P { x: number; y: number }

/** Outer boundary of a set of cells (grid gw×gh) as a loop of cell-corner points. */
export function traceCells(cells: Iterable<number>, gw: number, gh: number): P[] {
  const on = new Uint8Array(gw * gh);
  for (const c of cells) on[c] = 1;
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < gw && y < gh && on[y * gw + x] === 1;
  // Directed boundary edges (clockwise around filled cells), keyed by start corner.
  const next = new Map<number, number[]>();
  const key = (x: number, y: number) => y * (gw + 1) + x;
  const addE = (x0: number, y0: number, x1: number, y1: number) => {
    const k = key(x0, y0);
    (next.get(k) ?? next.set(k, []).get(k)!).push(key(x1, y1));
  };
  for (let y = 0; y < gh; y++)
    for (let x = 0; x < gw; x++) {
      if (!at(x, y)) continue;
      if (!at(x, y - 1)) addE(x, y, x + 1, y);
      if (!at(x + 1, y)) addE(x + 1, y, x + 1, y + 1);
      if (!at(x, y + 1)) addE(x + 1, y + 1, x, y + 1);
      if (!at(x - 1, y)) addE(x, y + 1, x, y);
    }
  // Chain edges into loops; keep the longest (the outer outline).
  let best: number[] = [];
  const used = new Set<string>();
  for (const [start, outs] of next) {
    for (const first of outs) {
      if (used.has(`${start}>${first}`)) continue;
      const loop = [start];
      let a = start, b = first;
      for (let guard = 0; guard < gw * gh * 4; guard++) {
        used.add(`${a}>${b}`);
        loop.push(b);
        if (b === start) break;
        const cand = (next.get(b) ?? []).filter((c) => !used.has(`${b}>${c}`));
        if (!cand.length) break;
        a = b; b = cand[0];
      }
      if (loop.length > best.length) best = loop;
    }
  }
  return best.map((k) => ({ x: k % (gw + 1), y: Math.floor(k / (gw + 1)) }));
}

/** Ramer–Douglas–Peucker simplification of a closed loop. */
export function simplify(pts: P[], eps: number): P[] {
  if (pts.length < 4) return pts;
  const dist = (p: P, a: P, b: P) => {
    const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
    if (!l) return Math.hypot(p.x - a.x, p.y - a.y);
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  };
  const rdp = (s: P[]): P[] => {
    let idx = 0, dmax = 0;
    for (let i = 1; i < s.length - 1; i++) { const d = dist(s[i], s[0], s[s.length - 1]); if (d > dmax) { dmax = d; idx = i; } }
    if (dmax <= eps) return [s[0], s[s.length - 1]];
    return [...rdp(s.slice(0, idx + 1)).slice(0, -1), ...rdp(s.slice(idx))];
  };
  // Split the loop at its farthest point pair so RDP works on two open halves.
  let far = 0, fd = 0;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i].x - pts[0].x, pts[i].y - pts[0].y); if (d > fd) { fd = d; far = i; } }
  const a = rdp(pts.slice(0, far + 1)), b = rdp([...pts.slice(far), pts[0]]);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

/** Chaikin corner cutting: turns the staircase of cells into a soft curve. */
export function chaikin(pts: P[], rounds = 2): P[] {
  let p = pts;
  for (let r = 0; r < rounds; r++) {
    const out: P[] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length];
      out.push({ x: a.x * 0.75 + b.x * 0.25, y: a.y * 0.75 + b.y * 0.25 }, { x: a.x * 0.25 + b.x * 0.75, y: a.y * 0.25 + b.y * 0.75 });
    }
    p = out;
  }
  return p;
}

/** Default edge smoothness (0 = crisp corners, 1 = very soft). */
export const DEFAULT_SMOOTH = 0.45;

/** Cells → the traced outline before any smoothing (normalised poster coords). */
export function outlineRaw(cells: Iterable<number>, gw: number, gh: number, C: number, W: number, H: number): P[] {
  const loop = traceCells(cells, gw, gh);
  if (loop.length < 4) return [];
  // Outlines that run along the page edge sit exactly on it.
  const snap = (v: number, max: number) => (v * C < C * 1.2 ? 0 : v * C > max - C * 1.2 ? 1 : Math.max(0, Math.min(1, (v * C) / max)));
  return simplify(loop, 0.5).map((p) => ({ x: snap(p.x, W), y: snap(p.y, H) }));
}

/**
 * Raw outline → editable polygon with the chosen edge smoothness.
 * Works in poster pixels (W×H) so smoothing is the same on tall and wide posters.
 */
export function smoothOutline(raw: P[], s: number, W: number, H: number, maxPts = 56): P[] {
  if (raw.length < 3) return raw;
  const D = Math.max(W, H);
  let p = raw.map((q) => ({ x: q.x * W, y: q.y * H }));
  s = Math.max(0, Math.min(1, s));
  if (s > 0.02) {
    // Resample evenly, then Taubin smoothing (shrink-free) — stronger with s.
    const step = D * 0.004, dense: P[] = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step));
      for (let k = 0; k < n; k++) dense.push({ x: a.x + ((b.x - a.x) * k) / n, y: a.y + ((b.y - a.y) * k) / n });
    }
    p = dense;
    const iters = Math.round(1 + s * s * 40);
    for (let it = 0; it < iters; it++)
      for (const f of [0.5, -0.53]) {
        p = p.map((q, i) => {
          const a = p[(i - 1 + p.length) % p.length], b = p[(i + 1) % p.length];
          return { x: q.x + f * ((a.x + b.x) / 2 - q.x), y: q.y + f * ((a.y + b.y) / 2 - q.y) };
        });
      }
  }
  // Fewer points when crisp (straight edges), more when soft (curves need them).
  let eps = D * (s > 0.02 ? 0.0012 : 0.0025);
  let out = simplify(p, eps);
  while (out.length > maxPts && eps < D * 0.05) { eps *= 1.3; out = simplify(p, eps); }
  return out.map((q) => ({ x: Math.max(0, Math.min(1, q.x / W)), y: Math.max(0, Math.min(1, q.y / H)) }));
}

/** Cells → raw outline + smoothed editable polygon. */
export function outlineWithRaw(cells: Iterable<number>, gw: number, gh: number, C: number, W: number, H: number, s = DEFAULT_SMOOTH, maxPts = 56) {
  const raw = outlineRaw(cells, gw, gh, C, W, H);
  return { raw, poly: raw.length >= 3 ? smoothOutline(raw, s, W, H, maxPts) : [] };
}

/** Cells → smooth editable outline in normalised poster coordinates. */
export function outline(cells: Iterable<number>, gw: number, gh: number, C: number, W: number, H: number, maxPts = 48): P[] {
  return outlineWithRaw(cells, gw, gh, C, W, H, DEFAULT_SMOOTH, maxPts).poly;
}

export function polyBounds(pts: P[]) {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
  const x = Math.min(...xs), y = Math.min(...ys);
  return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
}

export function inPoly(p: P, poly: P[]) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

export function polyArea(pts: P[]) {
  let s = 0;
  for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a.x * b.y - b.x * a.y; }
  return Math.abs(s) / 2;
}
