// Poster + regions → editable layer document with drop-in slots.
import type { Asset, Content } from '../types';
import type { Doc, ImageLayer, Layer, TextLayer } from '../editor/model';
import { newImage, newText } from '../editor/model';
import { isDrawing } from '../types';
import type { Region } from './detect';
import { measure } from '../lib/text';

/** Remove text from the background: fill each box by blending its surrounding pixels. */
export function inpaint(src: CanvasImageSource & { width: number; height: number }, boxes: { x: number; y: number; w: number; h: number }[]) {
  const W = src.width, H = src.height;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0);
  for (const b of boxes) {
    const pad = Math.max(2, Math.round(Math.min(b.w, b.h) * W * 0.08));
    const x0 = Math.max(1, Math.round(b.x * W) - pad), y0 = Math.max(1, Math.round(b.y * H) - pad);
    const x1 = Math.min(W - 2, Math.round((b.x + b.w) * W) + pad), y1 = Math.min(H - 2, Math.round((b.y + b.h) * H) + pad);
    const w = x1 - x0 + 1, h = y1 - y0 + 1;
    if (w < 2 || h < 2) continue;
    const ring = ctx.getImageData(x0 - 1, y0 - 1, w + 2, h + 2);
    const d = ring.data, rw = w + 2;
    const get = (x: number, y: number, k: number) => d[(y * rw + x) * 4 + k];
    const out = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const tx = (x + 1) / (w + 1), ty = (y + 1) / (h + 1);
        // Inverse-distance blend of the four border pixels in line with this one.
        const wl = 1 / (tx + 0.02), wr = 1 / (1 - tx + 0.02), wt = 1 / (ty + 0.02), wb = 1 / (1 - ty + 0.02);
        const sum = wl + wr + wt + wb;
        for (let k = 0; k < 3; k++) {
          const v = (get(0, y + 1, k) * wl + get(w + 1, y + 1, k) * wr + get(x + 1, 0, k) * wt + get(x + 1, h + 1, k) * wb) / sum;
          out.data[(y * w + x) * 4 + k] = v;
        }
        out.data[(y * w + x) * 4 + 3] = 255;
      }
    ctx.putImageData(out, x0, y0);
    // Soften streaks.
    ctx.save();
    ctx.beginPath(); ctx.rect(x0, y0, w, h); ctx.clip();
    ctx.filter = `blur(${Math.max(1, Math.round(Math.min(w, h) * 0.15))}px)`;
    ctx.drawImage(c, x0 - 4, y0 - 4, w + 8, h + 8, x0 - 4, y0 - 4, w + 8, h + 8);
    ctx.restore();
  }
  return c;
}

function crop(src: CanvasImageSource & { width: number; height: number }, r: Region) {
  const c = document.createElement('canvas');
  const sx = Math.round(r.x * src.width), sy = Math.round(r.y * src.height);
  c.width = Math.max(1, Math.round(r.w * src.width)); c.height = Math.max(1, Math.round(r.h * src.height));
  c.getContext('2d')!.drawImage(src, sx, sy, c.width, c.height, 0, 0, c.width, c.height);
  return c;
}
const blob = (c: HTMLCanvasElement, type = 'image/png') => new Promise<Blob>((res) => c.toBlob((b) => res(b!), type, 0.92));

const LOREM = 'Write your text here. Replace this paragraph with a short description of this part of your project, its ideas and its spaces.';

export interface BuildInput {
  poster: ImageBitmap;
  regions: Region[];
  addImage: (b: Blob, name: string) => Promise<Asset>;
  /** The student's own material to drop into the slots (optional). */
  fill?: { assets: Asset[]; content: Content };
  onStep?: (t: number) => void;
}

export async function buildTemplate({ poster, regions, addImage, fill, onStep }: BuildInput): Promise<{ doc: Doc; assets: Asset[] }> {
  const added: Asset[] = [];
  const add = async (b: Blob, n: string) => { const a = await addImage(b, n); added.push(a); return a; };
  const k = 1000 / Math.min(poster.width, poster.height);
  const W = poster.width * k, H = poster.height * k;
  const texts = regions.filter((r) => r.type === 'text');
  onStep?.(0.1);

  // Background: the poster with its text wiped, so new text sits on a clean surface.
  const clean = inpaint(poster, texts.filter((t) => (t.conf ?? 1) >= 0.8));
  const bgAsset = await add(await blob(clean, 'image/jpeg'), 'Template background');
  const layers: Layer[] = [];
  const bg = newImage(bgAsset.id, 'Template background', 0, 0, W, H);
  bg.fit = 'stretch';
  bg.locked = true;
  bg.slotOf = 'bg';
  layers.push(bg);
  // Keep the original poster so areas can be added later without starting over.
  const pc = document.createElement('canvas');
  pc.width = poster.width; pc.height = poster.height;
  pc.getContext('2d')!.drawImage(poster, 0, 0);
  const posterAsset = await add(await blob(pc, 'image/jpeg'), 'Original poster');
  onStep?.(0.3);

  // Pictures: keep the original crop until the student drops their own image in.
  const pics = regions.filter((r) => r.type === 'image' || r.type === 'logo');
  const pool = fill ? [...fill.assets.filter((a) => a.kind !== 'logo')] : [];
  const logoAsset = fill?.assets.find((a) => a.kind === 'logo');
  // Biggest slots get the best (render-first) images.
  const order = [...pics].sort((a, b) => b.w * b.h - a.w * a.h);
  pool.sort((a, b) => Number(b.kind === 'render') - Number(a.kind === 'render') || b.w * b.h - a.w * a.h);
  let i = 0;
  for (const r of order) {
    let asset: Asset | undefined;
    if (r.type === 'logo') asset = logoAsset;
    else if (pool.length) {
      // Prefer a similar aspect ratio among the next few candidates.
      const ar = (r.w * poster.width) / (r.h * poster.height);
      const cand = pool.slice(0, 4).sort((a, b) => Math.abs(Math.log(a.w / a.h / ar)) - Math.abs(Math.log(b.w / b.h / ar)))[0];
      asset = cand;
      pool.splice(pool.indexOf(cand), 1);
    }
    const original = !asset;
    if (!asset) asset = await add(await blob(crop(poster, r)), r.type === 'logo' ? 'Logo slot' : `Image slot ${i + 1}`);
    const l: ImageLayer = newImage(asset.id, r.type === 'logo' ? 'Logo' : `Image ${++i}`, r.x * W, r.y * H, r.w * W, r.h * H);
    l.fit = original ? 'stretch' : r.type === 'logo' || isDrawing(asset.kind) ? 'contain' : 'cover';
    l.slot = true;
    l.slotOf = r.id;
    if (r.shape === 'ellipse') l.mask = { shape: 'ellipse' };
    // Free outlines become an editable custom mask (points relative to the slot box).
    if (r.poly && r.poly.length >= 3) l.mask = { shape: 'custom', points: r.poly.map((q) => ({ x: (q.x - r.x) / (r.w || 1), y: (q.y - r.y) / (r.h || 1) })), smooth: false };
    layers.push(l);
    onStep?.(0.3 + (0.5 * layers.length) / (pics.length + 1));
  }

  // Text: live text in the detected position, size and colour.
  const c = fill?.content;
  const bodies = texts.filter((t) => t.role === 'body').sort((a, b) => b.w * b.h - a.w * a.h);
  const credits = c ? [c.student, c.supervisor, c.university, c.course, c.year].filter(Boolean).join(' · ') : '';
  // Type sizes real boards use (fraction of height): anything bigger is a misread drawing.
  const MAX: Record<string, number> = { title: 0.09, subtitle: 0.03, heading: 0.03, body: 0.016, caption: 0.012 };
  for (const r of [...texts].sort((a, b) => a.y - b.y)) {
    if ((r.size ?? 0) > (MAX[r.role ?? 'body'] ?? 0.03) * 1.6) continue;
    // Never larger than the box allows for its line count.
    const size = Math.max(6, Math.min((r.size ?? 0.012) * H, (r.h * H) / Math.max(1, r.lines ?? 1) / 1.05));
    let text: string;
    // OCR'd words keep the template identical to the poster until the student edits them.
    if (r.text && !(fill && (r.role === 'title' || r.role === 'subtitle' || r.role === 'body'))) text = r.text;
    else if (r.role === 'title') text = c?.title || 'Project Title';
    else if (r.role === 'subtitle') text = c?.subtitle || 'Subtitle · Location';
    else if (r.role === 'heading') text = 'HEADING';
    else if (r.role === 'caption') text = r.y > 0.9 && credits ? credits : 'Caption';
    else {
      const idx = bodies.indexOf(r);
      // Fill the box the way the original did: same number of lines, no overflow.
      const avg = measure('the quick brown fox jumps over a lazy dog', size, 400, 'Inter') / 41;
      const capacity = Math.max(8, Math.floor((r.w * W) / avg) * (r.lines ?? 1) * 0.86);
      const own = (idx === 0 && c?.description) || (idx === 1 && c?.concept) || '';
      text = own && own.length < capacity * 1.4 ? own : fitLorem(capacity);
    }
    const t: TextLayer = {
      ...newText(r.x * W, r.y * H, text, size, r.role === 'title' ? 'Inter Tight' : 'Inter', r.color ?? '#111111'),
      name: r.role ? r.role[0].toUpperCase() + r.role.slice(1) : 'Text',
      w: r.w * W, weight: r.role === 'title' ? 800 : r.role === 'heading' || r.role === 'subtitle' ? 600 : 400,
      align: r.align ?? 'left', lh: r.lines && r.lines > 1 ? Math.min(1.6, Math.max(1.05, (r.h * H) / r.lines / size)) : 1.15,
      upper: r.role === 'heading',
      slot: true,
      slotOf: r.id,
    };
    layers.push(t);
  }
  onStep?.(1);
  return { doc: { W, H, bg: '#ffffff', layers, template: { poster: posterAsset.id, regions } }, assets: added };
}

function fitLorem(chars: number) {
  const words = LOREM.split(' ');
  let out = '';
  for (let i = 0; out.length < chars - 6; i++) out += (out ? ' ' : '') + words[i % words.length];
  return out.replace(/[,.]?$/, '.');
}
