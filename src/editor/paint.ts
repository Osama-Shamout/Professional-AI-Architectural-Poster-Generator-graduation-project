import type { Doc, ImageLayer, Layer, ShapeLayer, TextLayer } from './model';
import { bounds, clipStacks, filterCss, layerBox, svgUrl, textLines } from './model';
import { coverSrc, type Source } from '../lib/render';
import { fontString, isRTL } from '../lib/text';
import { fadeGradient, maskPath } from '../lib/shapes';

export type Sources = Record<string, Source>;

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/* ---------- content of each layer type, drawn in local coords (0,0)-(w,h) ---------- */

function drawImage(ctx: CanvasRenderingContext2D, l: ImageLayer, w: number, h: number, src: Source | undefined, scale: number) {
  if (!src) return;
  ctx.save();
  if (l.radius) { roundRect(ctx, 0, 0, w, h, l.radius); ctx.clip(); }
  else { ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); }
  ctx.filter = filterCss(l.filters, scale);
  ctx.translate(l.flipX ? w : 0, l.flipY ? h : 0);
  ctx.scale(l.flipX ? -1 : 1, l.flipY ? -1 : 1);
  if (l.fit === 'stretch') ctx.drawImage(src, 0, 0, w, h);
  else if (l.fit === 'cover') {
    const s = coverSrc(src.width, src.height, w, h, l.crop);
    ctx.drawImage(src, s.sx, s.sy, s.sw, s.sh, 0, 0, w, h);
  } else {
    const ar = src.width / src.height;
    const iw = Math.min(w, h * ar), ih = iw / ar;
    ctx.drawImage(src, (w - iw) / 2, (h - ih) / 2, iw, ih);
  }
  ctx.restore();
  if (l.stroke?.width) {
    ctx.strokeStyle = l.stroke.color;
    ctx.lineWidth = l.stroke.width;
    roundRect(ctx, l.stroke.width / 2, l.stroke.width / 2, w - l.stroke.width, h - l.stroke.width, l.radius);
    ctx.stroke();
  }
}

function drawShape(ctx: CanvasRenderingContext2D, l: ShapeLayer, w: number, h: number) {
  if (l.type === 'line') {
    ctx.strokeStyle = l.stroke;
    ctx.lineWidth = l.strokeW || 2;
    ctx.lineCap = l.dashed ? 'butt' : 'round';
    if (l.dashed) ctx.setLineDash([(l.strokeW || 2) * 3, (l.strokeW || 2) * 3]);
    ctx.beginPath(); ctx.moveTo(0, h / 2); ctx.lineTo(w, h / 2); ctx.stroke();
    return;
  }
  const sw = l.stroke !== 'none' ? l.strokeW : 0;
  ctx.beginPath();
  if (l.type === 'ellipse') ctx.ellipse(w / 2, h / 2, Math.max(0, w / 2), Math.max(0, h / 2), 0, 0, Math.PI * 2);
  else roundRect(ctx, 0, 0, w, h, l.radius);
  if (l.gradient) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, l.gradient[0]); g.addColorStop(1, l.gradient[1]);
    ctx.fillStyle = g; ctx.fill();
  } else if (l.fill !== 'none') { ctx.fillStyle = l.fill; ctx.fill(); }
  if (sw) {
    // CSS borders sit inside the box; match that.
    ctx.beginPath();
    if (l.type === 'ellipse') ctx.ellipse(w / 2, h / 2, Math.max(0, w / 2 - sw / 2), Math.max(0, h / 2 - sw / 2), 0, 0, Math.PI * 2);
    else roundRect(ctx, sw / 2, sw / 2, w - sw, h - sw, Math.max(0, l.radius - sw / 2));
    if (l.dashed) ctx.setLineDash([sw * 3, sw * 3]);
    ctx.strokeStyle = l.stroke; ctx.lineWidth = sw; ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawText(ctx: CanvasRenderingContext2D, l: TextLayer) {
  const lines = textLines(l);
  ctx.fillStyle = l.color;
  ctx.font = fontString(l.size, l.weight, l.family, l.italic);
  const rtl = isRTL(l.text);
  ctx.direction = rtl ? 'rtl' : 'ltr';
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = rtl ? '0px' : `${l.tracking * l.size}px`;
  ctx.textAlign = l.align;
  const ax = l.align === 'center' ? l.w / 2 : l.align === 'right' ? l.w : 0;
  const fm = ctx.measureText('Hg');
  const asc = fm.fontBoundingBoxAscent ?? l.size * 0.95, desc = fm.fontBoundingBoxDescent ?? l.size * 0.25;
  lines.forEach((ln, i) => {
    const top = i * l.size * l.lh;
    ctx.fillText(l.upper ? ln.text.toUpperCase() : ln.text, ax, top + (l.size * l.lh - (asc + desc)) / 2 + asc);
  });
  if ('letterSpacing' in ctx) (ctx as any).letterSpacing = '0px';
}

function drawContent(ctx: CanvasRenderingContext2D, l: Layer, w: number, h: number, src: Sources, scale: number) {
  if (l.type === 'image') drawImage(ctx, l, w, h, src[l.asset], scale);
  else if (l.type === 'text') drawText(ctx, l);
  else if (l.type === 'paint') { const b = src[`bmp:${l.id}`]; if (b) ctx.drawImage(b, 0, 0, w, h); }
  else if (l.type === 'svg') { const b = src[`svg:${l.id}`]; if (b) ctx.drawImage(b, 0, 0, w, h); }
  else drawShape(ctx, l, w, h);
}

/** Draw the layer with its mask, in local coords. Uses an offscreen buffer only when a soft mask needs it. */
function drawMasked(ctx: CanvasRenderingContext2D, l: Layer, w: number, h: number, src: Sources, scale: number) {
  const path = l.mask ? maskPath(l.mask.shape, w, h, l.mask.radius, l.mask.points, l.mask.smooth) : null;
  const soft = l.mask && (l.mask.fade || l.mask.bitmap);
  if (!soft) {
    if (path) { ctx.save(); ctx.clip(new Path2D(path)); drawContent(ctx, l, w, h, src, scale); ctx.restore(); }
    else drawContent(ctx, l, w, h, src, scale);
    return;
  }
  const off = document.createElement('canvas');
  off.width = Math.max(1, Math.ceil(w * scale)); off.height = Math.max(1, Math.ceil(h * scale));
  const o = off.getContext('2d')!;
  o.setTransform(scale, 0, 0, scale, 0, 0);
  o.imageSmoothingQuality = 'high';
  if (path) o.clip(new Path2D(path));
  drawContent(o, l, w, h, src, scale);
  o.globalCompositeOperation = 'destination-in';
  if (l.mask!.fade) { o.fillStyle = fadeGradient(o, l.mask!.fade, w, h); o.fillRect(0, 0, w, h); }
  const mb = src[`mask:${l.id}`];
  if (l.mask!.bitmap && mb) o.drawImage(mb, 0, 0, w, h);
  ctx.drawImage(off, 0, 0, w, h);
  off.width = off.height = 0;
}

function placed(ctx: CanvasRenderingContext2D, l: Layer, src: Sources, scale: number, opts: { effects?: boolean } = {}) {
  const b = layerBox(l);
  ctx.save();
  if (opts.effects !== false) {
    ctx.globalAlpha *= l.opacity;
    ctx.globalCompositeOperation = (l.blend === 'normal' ? 'source-over' : l.blend) as GlobalCompositeOperation;
    if (l.shadow) {
      ctx.shadowColor = l.shadow.color;
      ctx.shadowBlur = l.shadow.blur * scale;
      ctx.shadowOffsetX = l.shadow.x * scale;
      ctx.shadowOffsetY = l.shadow.y * scale;
    }
  }
  ctx.translate(b.x + b.w / 2, b.y + b.h / 2);
  if (l.rot) ctx.rotate((l.rot * Math.PI) / 180);
  ctx.translate(-b.w / 2, -b.h / 2);
  if (l.shadow && opts.effects !== false && (l.type === 'image' || l.type === 'paint' || l.type === 'svg' || l.mask)) {
    // Shadows of clipped/masked content: render once to a buffer, then cast the shadow from it.
    const off = document.createElement('canvas');
    off.width = Math.max(1, Math.ceil(b.w * scale)); off.height = Math.max(1, Math.ceil(b.h * scale));
    const o = off.getContext('2d')!;
    o.setTransform(scale, 0, 0, scale, 0, 0);
    drawMasked(o, l, b.w, b.h, src, scale);
    ctx.drawImage(off, 0, 0, b.w, b.h);
    off.width = off.height = 0;
  } else drawMasked(ctx, l, b.w, b.h, src, scale);
  ctx.restore();
}

export function paintDoc(canvas: HTMLCanvasElement, doc: Doc, scale: number, sources: Sources) {
  canvas.width = Math.round(doc.W * scale);
  canvas.height = Math.round(doc.H * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = doc.bg;
  ctx.fillRect(0, 0, doc.W, doc.H);
  for (const { base, clipped } of clipStacks(doc.layers)) {
    if (!base.visible) continue;
    placed(ctx, base, sources, scale);
    const vis = clipped.filter((l) => l.visible);
    if (!vis.length) continue;
    // Clipping mask: draw the clipped layers, then keep only where the base has alpha.
    const bb = bounds(base);
    const off = document.createElement('canvas');
    off.width = Math.max(1, Math.ceil(bb.w * scale)); off.height = Math.max(1, Math.ceil(bb.h * scale));
    const o = off.getContext('2d')!;
    o.setTransform(scale, 0, 0, scale, -bb.x * scale, -bb.y * scale);
    o.imageSmoothingQuality = 'high';
    for (const l of vis) placed(o, l, sources, scale);
    o.globalCompositeOperation = 'destination-in';
    placed(o, base, sources, scale, { effects: false });
    ctx.drawImage(off, bb.x, bb.y, bb.w, bb.h);
    off.width = off.height = 0;
  }
  return canvas;
}

function loadImg(url: string) {
  return new Promise<HTMLImageElement | null>((res) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = url;
  });
}

/** Decode the data-URL images a document carries (brush strokes, painted masks, vectors). */
export async function docSources(doc: Doc): Promise<Sources> {
  const out: Sources = {};
  await Promise.all(doc.layers.map(async (l) => {
    if (l.type === 'paint' && l.bitmap) { const i = await loadImg(l.bitmap); if (i) out[`bmp:${l.id}`] = i; }
    if (l.type === 'svg') {
      const i = await loadImg(svgUrl(l));
      if (i) {
        // Rasterise vectors at print size so they stay crisp.
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.ceil(l.w * 8)); c.height = Math.max(1, Math.ceil(l.h * 8));
        c.getContext('2d')!.drawImage(i, 0, 0, c.width, c.height);
        out[`svg:${l.id}`] = c;
      }
    }
    if (l.mask?.bitmap) { const i = await loadImg(l.mask.bitmap); if (i) out[`mask:${l.id}`] = i; }
  }));
  return out;
}
