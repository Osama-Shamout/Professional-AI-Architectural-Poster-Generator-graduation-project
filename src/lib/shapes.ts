// Mask shapes shared by every renderer (editor DOM, auto-layout DOM, canvas export).
// Each shape is an SVG path in the layer's local coordinates, so the same string
// drives CSS `clip-path: path()` on screen and `Path2D` when printing.

export type MaskShape =
  | 'none' | 'rounded' | 'pill' | 'ellipse' | 'arch' | 'arch-down' | 'leaf' | 'leaf-flip'
  | 'hexagon' | 'octagon' | 'diamond' | 'triangle' | 'slant' | 'slant-left'
  | 'wave-right' | 'wave-left' | 'blob' | 'ticket' | 'custom';

export const MASK_SHAPES: MaskShape[] = [
  'none', 'rounded', 'pill', 'ellipse', 'arch', 'arch-down', 'leaf', 'leaf-flip', 'hexagon',
  'octagon', 'diamond', 'triangle', 'slant', 'slant-left', 'wave-right', 'wave-left', 'blob', 'ticket',
];

export type FadeDir = 'top' | 'bottom' | 'left' | 'right' | 'radial';
export interface Fade { dir: FadeDir; amount: number } // amount 0–1: share of the layer that fades out

const f = (n: number) => Math.round(n * 100) / 100;
const poly = (pts: [number, number][]) => `M${pts.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L')} Z`;

/** A free shape: points in 0–1 of the box; smooth = curve through them (Catmull-Rom). */
export interface Pt { x: number; y: number }
export function customPath(pts: Pt[], w: number, h: number, smooth: boolean) {
  if (pts.length < 3) return null;
  const P = pts.map((p) => [p.x * w, p.y * h]);
  if (!smooth) return `M${P.map(([x, y]) => `${f(x)} ${f(y)}`).join(' L')} Z`;
  const n = P.length;
  let d = `M${f(P[0][0])} ${f(P[0][1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
    const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${f(c1[0])} ${f(c1[1])} ${f(c2[0])} ${f(c2[1])} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d + ' Z';
}

/** Starting points when a preset shape is turned into an editable one. */
export function shapeToPoints(shape: MaskShape): { pts: Pt[]; smooth: boolean } {
  const poly = (a: number[][]) => ({ pts: a.map(([x, y]) => ({ x, y })), smooth: false });
  switch (shape) {
    case 'triangle': return poly([[0.5, 0], [1, 1], [0, 1]]);
    case 'diamond': return poly([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]);
    case 'hexagon': return poly([[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]]);
    case 'octagon': return poly([[0.29, 0], [0.71, 0], [1, 0.29], [1, 0.71], [0.71, 1], [0.29, 1], [0, 0.71], [0, 0.29]]);
    case 'slant': return poly([[0, 0], [1, 0], [0.82, 1], [0, 1]]);
    case 'slant-left': return poly([[0.18, 0], [1, 0], [1, 1], [0, 1]]);
    case 'ellipse': case 'blob': return { pts: Array.from({ length: 8 }, (_, i) => { const a = (i / 8) * Math.PI * 2 - Math.PI / 2; return { x: 0.5 + Math.cos(a) * 0.5, y: 0.5 + Math.sin(a) * 0.5 }; }), smooth: true };
    case 'arch': return { pts: [{ x: 0, y: 1 }, { x: 0, y: 0.5 }, { x: 0.15, y: 0.15 }, { x: 0.5, y: 0 }, { x: 0.85, y: 0.15 }, { x: 1, y: 0.5 }, { x: 1, y: 1 }], smooth: false };
    case 'wave-right': return { pts: [{ x: 0, y: 0 }, { x: 0.78, y: 0 }, { x: 0.86, y: 0.3 }, { x: 0.72, y: 0.62 }, { x: 0.82, y: 1 }, { x: 0, y: 1 }], smooth: false };
    default: return poly([[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
}

export function maskPath(shape: MaskShape, w: number, h: number, radius = 0, pts?: Pt[], smooth = false): string | null {
  const m = Math.min(w, h);
  switch (shape) {
    case 'custom':
      return pts ? customPath(pts, w, h, smooth) : null;
    case 'none':
      return null;
    case 'rounded':
    case 'pill': {
      const r = Math.min(shape === 'pill' ? m / 2 : radius || m * 0.12, m / 2);
      return `M${f(r)} 0 H${f(w - r)} A${f(r)} ${f(r)} 0 0 1 ${f(w)} ${f(r)} V${f(h - r)} A${f(r)} ${f(r)} 0 0 1 ${f(w - r)} ${f(h)} H${f(r)} A${f(r)} ${f(r)} 0 0 1 0 ${f(h - r)} V${f(r)} A${f(r)} ${f(r)} 0 0 1 ${f(r)} 0 Z`;
    }
    case 'ellipse':
      return `M0 ${f(h / 2)} A${f(w / 2)} ${f(h / 2)} 0 1 0 ${f(w)} ${f(h / 2)} A${f(w / 2)} ${f(h / 2)} 0 1 0 0 ${f(h / 2)} Z`;
    case 'arch': {
      const r = Math.min(w / 2, h);
      return `M0 ${f(h)} V${f(r)} A${f(w / 2)} ${f(r)} 0 0 1 ${f(w)} ${f(r)} V${f(h)} Z`;
    }
    case 'arch-down': {
      const r = Math.min(w / 2, h);
      return `M0 0 H${f(w)} V${f(h - r)} A${f(w / 2)} ${f(r)} 0 0 1 0 ${f(h - r)} Z`;
    }
    case 'leaf':
      return `M0 ${f(h)} Q0 0 ${f(w)} 0 Q${f(w)} ${f(h)} 0 ${f(h)} Z`;
    case 'leaf-flip':
      return `M0 0 Q${f(w)} 0 ${f(w)} ${f(h)} Q0 ${f(h)} 0 0 Z`;
    case 'hexagon':
      return poly([[w * 0.25, 0], [w * 0.75, 0], [w, h / 2], [w * 0.75, h], [w * 0.25, h], [0, h / 2]]);
    case 'octagon': {
      const c = m * 0.29;
      return poly([[c, 0], [w - c, 0], [w, c], [w, h - c], [w - c, h], [c, h], [0, h - c], [0, c]]);
    }
    case 'diamond':
      return poly([[w / 2, 0], [w, h / 2], [w / 2, h], [0, h / 2]]);
    case 'triangle':
      return poly([[w / 2, 0], [w, h], [0, h]]);
    case 'slant':
      return poly([[0, 0], [w, 0], [w * 0.82, h], [0, h]]);
    case 'slant-left':
      return poly([[w * 0.18, 0], [w, 0], [w, h], [0, h]]);
    case 'wave-right':
      // Straight left edge, S-curved right edge (the "Lancet" split).
      return `M0 0 H${f(w * 0.78)} C${f(w * 1.08)} ${f(h * 0.3)} ${f(w * 0.5)} ${f(h * 0.62)} ${f(w * 0.82)} ${f(h)} H0 Z`;
    case 'wave-left':
      return `M${f(w)} 0 H${f(w * 0.22)} C${f(-w * 0.08)} ${f(h * 0.3)} ${f(w * 0.5)} ${f(h * 0.62)} ${f(w * 0.18)} ${f(h)} H${f(w)} Z`;
    case 'blob': {
      // Smooth organic outline through 8 slightly perturbed points.
      const k = [0.96, 0.88, 1, 0.9, 0.97, 0.86, 1, 0.92];
      const pts = k.map((r, i) => {
        const a = (i / k.length) * Math.PI * 2 - Math.PI / 2;
        return [w / 2 + Math.cos(a) * (w / 2) * r, h / 2 + Math.sin(a) * (h / 2) * r];
      });
      const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      let d = '';
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i], n = pts[(i + 1) % pts.length];
        const m0 = mid(pts[(i - 1 + pts.length) % pts.length], p), m1 = mid(p, n);
        d += i === 0 ? `M${f(m0[0])} ${f(m0[1])} ` : '';
        d += `Q${f(p[0])} ${f(p[1])} ${f(m1[0])} ${f(m1[1])} `;
      }
      return d + 'Z';
    }
    case 'ticket': {
      const r = m * 0.08;
      return `M0 0 H${f(w)} V${f(h / 2 - r)} A${f(r)} ${f(r)} 0 0 0 ${f(w)} ${f(h / 2 + r)} V${f(h)} H0 V${f(h / 2 + r)} A${f(r)} ${f(r)} 0 0 0 0 ${f(h / 2 - r)} Z`;
    }
  }
}

/** CSS mask-image value for a fade. */
export function fadeCss(fd: Fade) {
  const keep = Math.max(0, Math.min(100, (1 - fd.amount) * 100));
  if (fd.dir === 'radial') return `radial-gradient(closest-side, #000 ${keep}%, transparent 100%)`;
  const to = { top: 'to top', bottom: 'to bottom', left: 'to left', right: 'to right' }[fd.dir];
  return `linear-gradient(${to}, #000 ${keep}%, transparent 100%)`;
}

/** Canvas equivalent of fadeCss, applied with `destination-in` over a w×h box. */
export function fadeGradient(ctx: CanvasRenderingContext2D, fd: Fade, w: number, h: number) {
  const keep = Math.max(0, Math.min(1, 1 - fd.amount));
  let g: CanvasGradient;
  if (fd.dir === 'radial') {
    g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, Math.min(w, h) / 2);
  } else {
    const [x0, y0, x1, y1] = { top: [0, h, 0, 0], bottom: [0, 0, 0, h], left: [w, 0, 0, 0], right: [0, 0, w, 0] }[fd.dir];
    g = ctx.createLinearGradient(x0, y0, x1, y1);
  }
  g.addColorStop(0, 'rgba(0,0,0,1)');
  g.addColorStop(keep, 'rgba(0,0,0,1)');
  g.addColorStop(1, 'rgba(0,0,0,0)');
  return g;
}

/** Small preview icon for the mask picker. */
export function maskIcon(shape: MaskShape) {
  if (shape === 'custom') return 'M3 20 L6 4 L14 9 L21 3 L19 21 Z';
  return maskPath(shape === 'none' ? 'rounded' : shape, 24, 24, shape === 'none' ? 0.01 : 0) ?? '';
}
