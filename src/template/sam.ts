// Main-thread side of the Segment Anything worker: loads lazily, encodes the poster
// once, and turns each predicted mask into a slot (rect when it is a box, free outline otherwise).
import { outlineWithRaw, polyArea, polyBounds, type P } from './poly';

export type SamStatus = { state: 'idle' | 'loading' | 'encoding' | 'ready' | 'error'; p?: number; message?: string };
export interface SamShape { x: number; y: number; w: number; h: number; poly?: P[]; raw?: P[] }

export class Sam {
  private worker: Worker | null = null;
  private seq = 0;
  private wait = new Map<number, (m: any) => void>(); // eslint-disable-line @typescript-eslint/no-explicit-any
  private readyP: Promise<void> | null = null;
  status: SamStatus = { state: 'idle' };
  onStatus?: (s: SamStatus) => void;

  private set(s: SamStatus) { this.status = s; this.onStatus?.(s); }

  /** Start downloading the model (~15 MB, cached by the browser) and encode the poster. */
  load(poster: ImageBitmap) {
    if (this.readyP) return this.readyP;
    this.set({ state: 'loading', p: 0 });
    this.worker = new Worker(new URL('./sam.worker.ts', import.meta.url), { type: 'module' });
    this.readyP = new Promise<void>((resolve, reject) => {
      this.worker!.onmessage = (e) => {
        const m = e.data;
        if (m.type === 'progress') this.set({ state: 'loading', p: m.p });
        else if (m.type === 'encoding') this.set({ state: 'encoding' });
        else if (m.type === 'ready') { this.set({ state: 'ready' }); resolve(); }
        else if (m.type === 'mask' || (m.type === 'error' && m.id !== undefined)) { this.wait.get(m.id)?.(m); this.wait.delete(m.id); }
        else if (m.type === 'error') { this.set({ state: 'error', message: m.message }); reject(new Error(m.message)); }
      };
    });
    // SAM works at 1024 px anyway.
    const k = Math.min(1, 1024 / Math.max(poster.width, poster.height));
    const w = Math.round(poster.width * k), h = Math.round(poster.height * k);
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d', { willReadFrequently: true })!;
    x.drawImage(poster, 0, 0, w, h);
    const data = x.getImageData(0, 0, w, h).data;
    this.worker.postMessage({ type: 'image', data: data.buffer, width: w, height: h }, [data.buffer]);
    return this.readyP;
  }

  /** Points are normalised 0–1 (neg = "not this"); box too. */
  /** Returns the candidate shapes from the whole element down to its smallest part. */
  async segment(q: { points?: (P & { neg?: boolean })[]; box?: { x0: number; y0: number; x1: number; y1: number } }): Promise<SamShape[]> {
    if (!this.readyP) return [];
    await this.readyP;
    const id = ++this.seq;
    const m = await new Promise<any>((r) => { this.wait.set(id, r); this.worker!.postMessage({ type: 'segment', id, ...q }); }); // eslint-disable-line @typescript-eslint/no-explicit-any
    if (m.type !== 'mask') return [];
    const shapes = (m.masks as { mask: Uint8Array; score: number }[])
      .filter((o) => o.score > 0.6)
      .map((o) => maskToShape(o.mask, m.w, m.h))
      .filter((s): s is SamShape => !!s && s.w * s.h < 0.7) // the whole page is never the answer
      .sort((a, b) => b.w * b.h - a.w * a.h);
    // Drop near-duplicates.
    return shapes.filter((s, i) => !shapes.slice(0, i).some((t) => Math.abs(t.w * t.h - s.w * s.h) < s.w * s.h * 0.08));
  }

  dispose() { this.worker?.terminate(); this.worker = null; this.readyP = null; }
}

/** Binary mask → slot shape. */
export function maskToShape(mask: Uint8Array, w: number, h: number): SamShape | null {
  const C = Math.max(2, Math.round(Math.max(w, h) / 380));
  const gw = Math.ceil(w / C), gh = Math.ceil(h / C);
  const cells: number[] = [];
  for (let cy = 0; cy < gh; cy++)
    for (let cx = 0; cx < gw; cx++) {
      let on = 0, n = 0;
      for (let y = cy * C; y < Math.min(h, cy * C + C); y++)
        for (let x = cx * C; x < Math.min(w, cx * C + C); x++) { n++; if (mask[y * w + x]) on++; }
      if (on * 2 >= n) cells.push(cy * gw + cx);
    }
  if (cells.length < 6) return null;
  const { poly, raw } = outlineWithRaw(cells, gw, gh, C, w, h, undefined, 64);
  if (poly.length < 3) return null;
  const b = polyBounds(poly);
  // A box-shaped mask is just a frame: keep it a clean rectangle.
  return polyArea(poly) > b.w * b.h * 0.9 ? b : { ...b, poly, raw };
}
