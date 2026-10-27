// Free deformation of vector elements (Photoshop-style warp + free mesh).
// Every stroke/shape is sampled into points, pushed through a warp function
// and rebuilt as paths, so any icon can be bent, coiled into a spiral, etc.

export type WarpKind = 'none' | 'arc' | 'arch' | 'wave' | 'bulge' | 'twist' | 'circle' | 'spiral' | 'free';
export const WARP_KINDS: WarpKind[] = ['none', 'arc', 'arch', 'wave', 'bulge', 'twist', 'circle', 'spiral', 'free'];
export interface Warp { kind: WarpKind; amount: number; mesh?: number[] }
export const MESH_N = 4; // 4×4 control points
export const emptyMesh = () => new Array(MESH_N * MESH_N * 2).fill(0);

interface VB { x: number; y: number; w: number; h: number }
export interface Warped { svg: string; vb: VB }

const cache = new Map<string, Warped>();
const SENTINEL = 'rgb(1, 2, 3)';

function viewBoxOf(svg: string): VB {
  const m = svg.match(/viewBox="([-\d.\s]+)"/);
  const [x, y, w, h] = (m?.[1] ?? '0 0 100 100').trim().split(/\s+/).map(Number);
  return { x, y, w, h };
}

/** The warp as a point function in the original viewBox space. */
function warper(w: Warp, vb: VB): (x: number, y: number) => [number, number] {
  const a = w.amount, cx = vb.x + vb.w / 2, cy = vb.y + vb.h / 2, R = Math.hypot(vb.w, vb.h) / 2;
  switch (w.kind) {
    case 'arc': return (x: number, y: number) => { const u = (x - vb.x) / vb.w; return [x, y - a * vb.h * 0.6 * Math.sin(Math.PI * u)]; };
    case 'arch': return (x: number, y: number) => { const u = (x - vb.x) / vb.w, v = (y - vb.y) / vb.h; return [x, y - a * vb.h * 0.7 * Math.sin(Math.PI * u) * (1 - v)]; };
    case 'wave': return (x: number, y: number) => { const u = (x - vb.x) / vb.w; return [x, y + a * vb.h * 0.3 * Math.sin(2 * Math.PI * u)]; };
    case 'bulge': return (x: number, y: number) => { const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy) / R; const k = 1 + a * 0.6 * Math.max(0, 1 - r * r); return [cx + dx * k, cy + dy * k]; };
    case 'twist': return (x: number, y: number) => { const dx = x - cx, dy = y - cy, r = Math.hypot(dx, dy) / R; const t = a * Math.PI * (1 - Math.min(1, r)); return [cx + dx * Math.cos(t) - dy * Math.sin(t), cy + dx * Math.sin(t) + dy * Math.cos(t)]; };
    case 'circle': {
      // Wrap the shape around a ring; amount 1 = full circle.
      const span = Math.max(0.02, Math.abs(a)) * 2 * Math.PI * Math.sign(a || 1);
      const R0 = vb.w / Math.abs(span);
      return (x: number, y: number) => { const u = (x - vb.x) / vb.w - 0.5, th = u * span, rad = R0 + (cy - y) * Math.sign(span); return [cx + Math.sin(th) * rad, cy + R0 - Math.cos(th) * rad]; };
    }
    case 'spiral': {
      // Coil the shape: left end on the outside, right end near the centre.
      const turns = Math.max(0.2, Math.abs(a) * 3);
      const Rmax = vb.w / (2 * Math.PI * turns * 0.575);
      return (x: number, y: number) => {
        const u = (x - vb.x) / vb.w, th = u * turns * 2 * Math.PI * Math.sign(a || 1);
        const rad = Rmax * (1 - 0.85 * u) + (cy - y);
        return [cx + Math.cos(th) * rad, cy + Math.sin(th) * rad];
      };
    }
    case 'free': {
      const m = w.mesh ?? emptyMesh();
      const N = MESH_N - 1;
      return (x: number, y: number) => {
        const u = Math.max(0, Math.min(1, (x - vb.x) / vb.w)) * N, v = Math.max(0, Math.min(1, (y - vb.y) / vb.h)) * N;
        const i = Math.min(N - 1, Math.floor(u)), j = Math.min(N - 1, Math.floor(v)), fu = u - i, fv = v - j;
        // Smoothstep inside each cell keeps the bend soft.
        const su = fu * fu * (3 - 2 * fu), svv = fv * fv * (3 - 2 * fv);
        const at = (ii: number, jj: number, k: number) => m[(jj * MESH_N + ii) * 2 + k];
        const lerp = (k: number) => (at(i, j, k) * (1 - su) + at(i + 1, j, k) * su) * (1 - svv) + (at(i, j + 1, k) * (1 - su) + at(i + 1, j + 1, k) * su) * svv;
        return [x + lerp(0) * vb.w, y + lerp(1) * vb.h];
      };
    }
    default: return (x: number, y: number) => [x, y];
  }
}

const f = (n: number) => Math.round(n * 100) / 100;

export function warpSvg(svg: string, w: Warp | undefined): Warped {
  const vb0 = viewBoxOf(svg);
  if (!w || w.kind === 'none' || (w.kind !== 'free' && Math.abs(w.amount) < 0.005)) return { svg, vb: vb0 };
  const key = svg + JSON.stringify(w);
  const hit = cache.get(key);
  if (hit) return hit;

  // Live, hidden SVG so the browser can measure lengths and resolve styles.
  const host = document.createElement('div');
  host.style.cssText = `position:absolute;left:-9999px;top:0;width:${vb0.w}px;height:${vb0.h}px;visibility:hidden;color:${SENTINEL}`;
  host.innerHTML = svg;
  document.body.appendChild(host);
  const root = host.querySelector('svg') as SVGSVGElement;
  root.setAttribute('width', String(vb0.w));
  root.setAttribute('height', String(vb0.h));
  const fn = warper(w, vb0);
  const rootInv = root.getCTM()?.inverse();
  const parts: string[] = [];
  const pts: [number, number][] = [];
  const toVb = (el: SVGGraphicsElement, p: DOMPoint) => {
    const m = el.getCTM();
    const q = m ? p.matrixTransform(m) : p;
    const r = rootInv ? q.matrixTransform(rootInv) : q;
    return [r.x, r.y] as [number, number];
  };
  const col = (v: string) => (v === SENTINEL ? 'currentColor' : v);

  root.querySelectorAll('path, line, polyline, polygon, rect, circle, ellipse').forEach((node) => {
    const el = node as SVGGeometryElement;
    if (el.closest('clipPath, defs, mask')) return;
    const len = el.getTotalLength?.() ?? 0;
    if (!len) return;
    const step = Math.max(0.6, Math.min(vb0.w, vb0.h) / 140);
    const n = Math.max(8, Math.min(900, Math.ceil(len / step)));
    const cs = getComputedStyle(el);
    const closed = el.tagName !== 'path' ? !['line', 'polyline'].includes(el.tagName) : /z/i.test(el.getAttribute('d') ?? '');
    let d = '', prev: [number, number] | null = null, startPt: [number, number] | null = null;
    for (let i = 0; i <= n; i++) {
      const p = toVb(el, el.getPointAtLength((i / n) * len));
      // A jump means a new subpath (icons often hold several in one path).
      const jump = prev && Math.hypot(p[0] - prev[0], p[1] - prev[1]) > step * 4;
      const [x, y] = fn(p[0], p[1]);
      pts.push([x, y]);
      if (!prev || jump) { if (jump && closed && startPt) d += 'Z'; d += `M${f(x)} ${f(y)}`; startPt = [x, y]; } else d += `L${f(x)} ${f(y)}`;
      prev = p;
    }
    if (closed) d += 'Z';
    const fill = col(cs.fill), stroke = col(cs.stroke);
    const attrs = [
      `fill="${fill === 'none' || cs.fillOpacity === '0' ? 'none' : fill}"`,
      cs.fillOpacity !== '1' ? `fill-opacity="${cs.fillOpacity}"` : '',
      `stroke="${stroke}"`, `stroke-width="${parseFloat(cs.strokeWidth) || 0}"`,
      cs.strokeDasharray && cs.strokeDasharray !== 'none' ? `stroke-dasharray="${cs.strokeDasharray.replace(/px/g, '')}"` : '',
      cs.opacity !== '1' ? `opacity="${cs.opacity}"` : '',
      `stroke-linecap="${cs.strokeLinecap}" stroke-linejoin="round"`,
    ].filter(Boolean).join(' ');
    parts.push(`<path d="${d}" ${attrs}/>`);
  });
  root.querySelectorAll('text').forEach((t) => {
    const b = t.getBBox();
    const p = toVb(t, new DOMPoint(b.x + b.width / 2, b.y + b.height * 0.75));
    const [x, y] = fn(p[0], p[1]);
    pts.push([x, y]);
    const cs = getComputedStyle(t);
    parts.push(`<text x="${f(x)}" y="${f(y)}" text-anchor="middle" font-family="${cs.fontFamily.replace(/"/g, "'")}" font-weight="${cs.fontWeight}" font-size="${parseFloat(cs.fontSize)}" fill="${col(cs.fill)}">${t.textContent ?? ''}</text>`);
  });
  document.body.removeChild(host);

  // Include the warped frame so an identity warp keeps the original box.
  for (let i = 0; i <= 20; i++) {
    const t = i / 20;
    pts.push(fn(vb0.x + t * vb0.w, vb0.y), fn(vb0.x + t * vb0.w, vb0.y + vb0.h), fn(vb0.x, vb0.y + t * vb0.h), fn(vb0.x + vb0.w, vb0.y + t * vb0.h));
  }
  const pad = Math.max(2, Math.min(vb0.w, vb0.h) * 0.04);
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const vb = { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + pad * 2, h: Math.max(...ys) - Math.min(...ys) + pad * 2 };
  const out: Warped = { vb, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${f(vb.x)} ${f(vb.y)} ${f(vb.w)} ${f(vb.h)}">${parts.join('')}</svg>` };
  if (cache.size > 300) cache.clear();
  cache.set(key, out);
  return out;
}

/** Where a mesh control point sits, in output viewBox space. */
export function meshPoint(svg: string, w: Warp, i: number, j: number): [number, number] {
  const vb = viewBoxOf(svg);
  const m = w.mesh ?? emptyMesh();
  const k = (j * MESH_N + i) * 2;
  return [vb.x + (i / (MESH_N - 1) + m[k]) * vb.w, vb.y + (j / (MESH_N - 1) + m[k + 1]) * vb.h];
}

/**
 * New layer box for a warp change: keep the drawing's scale and position on the
 * page while its bounds grow or shrink.
 */
export function rewarpBox(svg: string, box: { x: number; y: number; w: number; h: number }, from: Warp | undefined, to: Warp) {
  const a = warpSvg(svg, from).vb, b = warpSvg(svg, to).vb;
  // The box may have been stretched non-uniformly: keep both scales.
  const sx = box.w / a.w, sy = box.h / a.h;
  return { x: box.x + (b.x - a.x) * sx, y: box.y + (b.y - a.y) * sy, w: b.w * sx, h: b.h * sy };
}
