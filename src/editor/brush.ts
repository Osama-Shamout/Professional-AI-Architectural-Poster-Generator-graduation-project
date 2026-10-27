// Brush & eraser strokes. Paint layers hold real pixels; erasing anything else
// edits that layer's mask instead (non-destructive, like Photoshop layer masks).
import type { Layer } from './model';
import { layerBox } from './model';

export interface BrushSettings { size: number; color: string; opacity: number; hardness: number }

export type StrokeMode = 'paint' | 'erase' | 'mask-erase' | 'mask-restore';

function loadImg(url: string) {
  return new Promise<HTMLImageElement | null>((res) => {
    if (!url) return res(null);
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = url;
  });
}

const canvasOf = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h));
  return c;
};

export class Stroke {
  base: HTMLCanvasElement; // layer pixels (paint) or mask alpha (mask modes)
  stroke: HTMLCanvasElement; // the stroke in progress (paint mode only)
  res: number;
  last: { x: number; y: number } | null = null;
  ready: Promise<void>;
  private loaded = false;
  private pending: { x: number; y: number }[] = [];
  private box: { x: number; y: number; w: number; h: number };

  /** True when painting on an unrotated paint layer: work on the full page, trim afterwards. */
  private page: boolean;

  constructor(public layer: Layer, public mode: StrokeMode, public s: BrushSettings, doc: { W: number; H: number }) {
    this.page = (mode === 'paint' || mode === 'erase') && layer.type === 'paint' && !layer.rot;
    const own = layerBox(layer);
    this.box = this.page ? { x: 0, y: 0, w: doc.W, h: doc.H } : own;
    // ~2 px per document unit for paint, capped so huge layers stay light.
    this.res = Math.min(2, 2600 / Math.max(this.box.w, this.box.h));
    this.base = canvasOf(this.box.w * this.res, this.box.h * this.res);
    this.stroke = canvasOf(this.base.width, this.base.height);
    const src = mode === 'paint' || mode === 'erase' ? (layer.type === 'paint' ? layer.bitmap : '') : layer.mask?.bitmap ?? '';
    this.ready = loadImg(src).then((img) => {
      const ctx = this.base.getContext('2d')!;
      if (img && this.page) ctx.drawImage(img, own.x * this.res, own.y * this.res, own.w * this.res, own.h * this.res);
      else if (img) ctx.drawImage(img, 0, 0, this.base.width, this.base.height);
      else if (mode === 'mask-erase' || mode === 'mask-restore') { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, this.base.width, this.base.height); }
      this.loaded = true;
      for (const p of this.pending.splice(0)) this.to(p);
    });
  }

  /** Document point → pixel in the layer's (unrotated) bitmap. */
  local(pt: { x: number; y: number }) {
    const b = this.box;
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    const a = (-this.layer.rot * Math.PI) / 180;
    const dx = pt.x - cx, dy = pt.y - cy;
    return {
      x: (dx * Math.cos(a) - dy * Math.sin(a) + b.w / 2) * this.res,
      y: (dx * Math.sin(a) + dy * Math.cos(a) + b.h / 2) * this.res,
    };
  }

  private brushCtx(ctx: CanvasRenderingContext2D) {
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = Math.max(0.5, this.s.size * this.res);
    const soft = (1 - this.s.hardness) * this.s.size * this.res * 0.5;
    ctx.filter = soft > 0.5 ? `blur(${soft}px)` : 'none';
  }

  to(pt: { x: number; y: number }) {
    if (!this.loaded) { this.pending.push(pt); return; }
    const p = this.local(pt);
    const from = this.last ?? { x: p.x + 0.01, y: p.y };
    this.last = p;
    const target = this.mode === 'paint' ? this.stroke : this.base;
    const ctx = target.getContext('2d')!;
    ctx.save();
    this.brushCtx(ctx);
    if (this.mode === 'paint') { ctx.strokeStyle = this.s.color; }
    else if (this.mode === 'mask-restore') { ctx.strokeStyle = `rgba(255,255,255,${this.s.opacity})`; }
    else { ctx.globalCompositeOperation = 'destination-out'; ctx.strokeStyle = `rgba(0,0,0,${this.s.opacity})`; }
    ctx.beginPath();
    ctx.moveTo(from.x, from.y);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    ctx.restore();
  }

  /** The box the live preview covers, in document units. */
  get area() { return this.box; }

  /**
   * Flatten the stroke into the layer pixels. Paint layers are trimmed to their
   * painted pixels so empty areas never block clicks on layers underneath.
   */
  finish(): { bitmap: string; box?: { x: number; y: number; w: number; h: number } } {
    const ctx = this.base.getContext('2d')!;
    if (this.mode === 'paint') {
      ctx.globalAlpha = this.s.opacity;
      ctx.drawImage(this.stroke, 0, 0);
      ctx.globalAlpha = 1;
    }
    if (!this.page) return { bitmap: this.base.toDataURL('image/png') };
    const { width: W, height: H } = this.base;
    const d = ctx.getImageData(0, 0, W, H).data;
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    for (let y = 0; y < H; y++) {
      const row = y * W * 4;
      for (let x = 0; x < W; x++) {
        if (d[row + x * 4 + 3] > 2) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      }
    }
    if (x1 < 0) return { bitmap: '', box: { x: 0, y: 0, w: 1, h: 1 } };
    const pad = 2;
    x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(W - 1, x1 + pad); y1 = Math.min(H - 1, y1 + pad);
    const out = canvasOf(x1 - x0 + 1, y1 - y0 + 1);
    out.getContext('2d')!.drawImage(this.base, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
    const r = this.res;
    return { bitmap: out.toDataURL('image/png'), box: { x: x0 / r, y: y0 / r, w: out.width / r, h: out.height / r } };
  }

  snapshot() {
    return this.base.toDataURL('image/png');
  }
}
