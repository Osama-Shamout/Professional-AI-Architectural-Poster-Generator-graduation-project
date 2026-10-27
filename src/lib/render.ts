import type { ImageBox, Layout, TextRun } from '../types';
import { fontString, isRTL } from './text';

export type Source = CanvasImageSource & { width: number; height: number };

/** Source rectangle for cover-fit with zoom & focal offset. */
export function coverSrc(iw: number, ih: number, bw: number, bh: number, crop?: { zoom: number; x: number; y: number }) {
  const zoom = crop?.zoom ?? 1;
  const s = Math.max(bw / iw, bh / ih) * zoom;
  const sw = bw / s, sh = bh / s;
  const fx = crop?.x ?? 0, fy = crop?.y ?? 0;
  const sx = (iw - sw) / 2 + (fx * (iw - sw)) / 2;
  const sy = (ih - sh) / 2 + (fy * (ih - sh)) / 2;
  return { sx, sy, sw, sh };
}

const inverted = new WeakMap<object, HTMLCanvasElement>();
function invert(src: Source) {
  let c = inverted.get(src);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const x = c.getContext('2d')!;
  x.drawImage(src, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height);
  for (let i = 0; i < d.data.length; i += 4) {
    d.data[i] = 255 - d.data[i]; d.data[i + 1] = 255 - d.data[i + 1]; d.data[i + 2] = 255 - d.data[i + 2];
  }
  x.putImageData(d, 0, 0);
  inverted.set(src, c);
  return c;
}

export interface RenderOpts {
  sources: Record<string, Source>;
  crops: Record<string, { zoom: number; x: number; y: number } | undefined>;
  cardColor: string;
  watermark?: string;
}

export function drawText(ctx: CanvasRenderingContext2D, r: TextRun) {
  ctx.fillStyle = r.color;
  ctx.font = fontString(r.size, r.weight, r.family, r.italic);
  ctx.textBaseline = 'alphabetic';
  const rtl = r.rtl || isRTL(r.lines.map((l) => l.text).join(''));
  ctx.direction = rtl ? 'rtl' : 'ltr';
  const ls = rtl ? 0 : (r.tracking ?? 0) * r.size;
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = `${ls}px`;
  ctx.textAlign = r.align; // left/right are absolute on canvas regardless of direction
  const ax = r.align === 'center' ? r.x + r.w / 2 : r.align === 'right' ? r.x + r.w : r.x;
  // Same baseline as CSS: the font's content box is centred in the line box.
  const fm = ctx.measureText('Hg');
  const asc = fm.fontBoundingBoxAscent ?? r.size * 0.95;
  const desc = fm.fontBoundingBoxDescent ?? r.size * 0.25;
  r.lines.forEach((l, i) => {
    const top = r.y + i * r.size * r.lh;
    const base = top + (r.size * r.lh - (asc + desc)) / 2 + asc;
    ctx.fillText(r.upper ? l.text.toUpperCase() : l.text, ax, base);
  });
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '0px';
}

function drawImage(ctx: CanvasRenderingContext2D, b: ImageBox, o: RenderOpts) {
  const src = o.sources[b.id];
  if (!src) return;
  if (b.treatment === 'card') {
    ctx.fillStyle = o.cardColor;
    ctx.fillRect(b.x, b.y, b.w, b.h);
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(b.x, b.y, b.w, b.h);
  ctx.clip();
  let img: CanvasImageSource = src;
  if (b.treatment === 'blend') ctx.globalCompositeOperation = 'multiply';
  if (b.treatment === 'invert') { img = invert(src); ctx.globalCompositeOperation = 'screen'; }
  if (b.fit === 'cover') {
    const { sx, sy, sw, sh } = coverSrc(src.width, src.height, b.w, b.h, o.crops[b.id]);
    ctx.drawImage(img, sx, sy, sw, sh, b.x, b.y, b.w, b.h);
  } else {
    const ar = src.width / src.height;
    const pad = b.treatment === 'card' ? Math.min(b.w, b.h) * 0.04 : 0;
    const w = Math.min(b.w - 2 * pad, (b.h - 2 * pad) * ar), h = w / ar;
    ctx.drawImage(img, b.x + (b.w - w) / 2, b.y + (b.h - h) / 2, w, h);
  }
  ctx.restore();
}

/** Paint a layout onto a canvas at `scale` px per layout unit. */
export function paint(canvas: HTMLCanvasElement, L: Layout, scale: number, o: RenderOpts) {
  canvas.width = Math.round(L.W * scale);
  canvas.height = Math.round(L.H * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = L.bg;
  ctx.fillRect(0, 0, L.W, L.H);
  // Order: images, then overlay rects (scrims/rules), then text – same as the DOM view.
  const under = L.rects.filter((r) => r.key === 'side');
  const over = L.rects.filter((r) => r.key !== 'side');
  for (const r of under) { ctx.fillStyle = r.fill!; ctx.fillRect(r.x, r.y, r.w, r.h); }
  for (const b of L.images) drawImage(ctx, b, o);
  for (const r of over) {
    if (r.gradient) {
      const g = ctx.createLinearGradient(0, r.y, 0, r.y + r.h);
      g.addColorStop(0, r.gradient[0]); g.addColorStop(1, r.gradient[1]);
      ctx.fillStyle = g;
    } else ctx.fillStyle = r.fill ?? 'transparent';
    ctx.fillRect(r.x, r.y, r.w, r.h);
  }
  for (const t of L.texts) drawText(ctx, t);
  if (o.watermark) {
    ctx.save();
    ctx.translate(L.W / 2, L.H / 2);
    ctx.rotate(-Math.atan2(L.H, L.W));
    ctx.font = `800 ${L.W * 0.07}px Inter, sans-serif`;
    ctx.fillStyle = 'rgba(128,128,128,0.18)';
    ctx.textAlign = 'center';
    ctx.fillText(o.watermark, 0, 0);
    ctx.restore();
  }
  return canvas;
}
