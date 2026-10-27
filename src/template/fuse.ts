// Fusing the learned layout detector (layoutModel.ts) with the pixel pipeline (pipeline.ts):
//  - the model decides WHAT is a picture and what is text (it was trained on real pages);
//  - OCR keeps the words, sizes and colours of the text;
//  - the pixels decide the exact EDGES (model boxes are snapped to the content);
//  - the pixel detector only fills gaps: pictures the model did not see at all.
import type { Region } from './detect';
import type { LayoutBox } from './layoutModel';
import { lumOf, type Lum } from './detect';
import { inkOf } from './ocr';

type B = { x: number; y: number; w: number; h: number };
const rid = () => Math.random().toString(36).slice(2, 9);
const area = (b: B) => b.w * b.h;
const inter = (a: B, b: B) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
const iou = (a: B, b: B) => { const i = inter(a, b); return i / (area(a) + area(b) - i || 1); };
/** Share of a inside b. */
const within = (a: B, b: B) => inter(a, b) / (area(a) || 1);

const PICTURE = new Set(['picture', 'table', 'form']);
const TEXTY = new Set(['text', 'title', 'section_header', 'caption', 'list_item', 'page_header', 'page_footer', 'footnote', 'key_value_region', 'document_index', 'code', 'formula']);
const ROLE: Record<string, Region['role']> = { title: 'title', section_header: 'heading', caption: 'caption', page_header: 'caption', page_footer: 'caption', footnote: 'caption' };

/** Overlapping duplicates: keep the more confident box. */
function nms(bs: LayoutBox[], t = 0.6) {
  const out: LayoutBox[] = [];
  for (const b of [...bs].sort((p, q) => q.score - p.score)) if (!out.some((o) => iou(o, b) > t)) out.push(b);
  return out;
}

/**
 * The model also boxes whole panels that hold several pictures. Slots are the pictures
 * themselves, so a box whose children cover a good part of it is a container and goes.
 * A big photo with a few pictures laid on it (round insets on a landscape) keeps both:
 * the photo is a slot and so is every inset.
 */
function leaves(pics: LayoutBox[], lum: Lum) {
  const drop = new Set<LayoutBox>();
  for (const p of [...pics].sort((a, b) => area(b) - area(a))) {
    const kids = pics.filter((q) => q !== p && !drop.has(q) && area(q) < area(p) * 0.8 && within(q, p) > 0.8);
    const cover = kids.reduce((s, k) => s + area(k), 0) / area(p);
    // Several pictures that fill a fair share of it (a façade-study panel with eight elevations),
    // or two that fill it. A render with a few tiny detections inside (people, signs) stays.
    // A photo behind them (a render the drawings are laid on) is busy between the children and is
    // a picture of its own; a panel is plain there.
    if (((kids.length >= 3 && cover > 0.15) || (kids.length >= 2 && cover > 0.3)) && busyShare(lum, p, kids) < 0.3) drop.add(p);
  }
  return pics.filter((p) => !drop.has(p));
}

/** Share of a box (outside its children) where the image has texture: photo, not plain panel. */
function busyShare(lum: Lum, b: B, holes: B[]) {
  const { L, W, H } = lum;
  let n = 0, busy = 0;
  for (let gy = 0; gy < 40; gy++)
    for (let gx = 0; gx < 40; gx++) {
      const u = b.x + ((gx + 0.5) / 40) * b.w, v = b.y + ((gy + 0.5) / 40) * b.h;
      if (holes.some((h) => u >= h.x && u <= h.x + h.w && v >= h.y && v <= h.y + h.h)) continue;
      const x = Math.min(W - 2, Math.max(1, Math.round(u * W))), y = Math.min(H - 2, Math.max(1, Math.round(v * H)));
      const i = y * W + x;
      n++;
      if (Math.abs(L[i + 1] - L[i - 1]) + Math.abs(L[i + W] - L[i - W]) > 10) busy++;
    }
  return n ? busy / n : 0;
}

/**
 * Snap a box to its content: sides move in while the outermost row/column is plain paper
 * (flat and like the page around), and out by a little while content continues past it.
 */
function snap(lum: Lum, b: B): B {
  const { L, W, H } = lum;
  let x0 = Math.max(0, Math.round(b.x * W)), y0 = Math.max(0, Math.round(b.y * H));
  let x1 = Math.min(W - 1, Math.round((b.x + b.w) * W)), y1 = Math.min(H - 1, Math.round((b.y + b.h) * H));
  const stat = (horiz: boolean, at: number, a0: number, a1: number) => {
    let s = 0, s2 = 0, n = 0;
    for (let t = a0; t <= a1; t += 1) { const v = horiz ? L[at * W + t] : L[t * W + at]; s += v; s2 += v * v; n++; }
    const m = s / Math.max(1, n);
    return { m, sd: Math.sqrt(Math.max(0, s2 / Math.max(1, n) - m * m)) };
  };
  const flat = (st: { m: number; sd: number }) => st.sd < 5;
  const maxIn = 0.15, maxOut = Math.round(Math.min(W, H) * 0.012);
  const bw = x1 - x0, bh = y1 - y0;
  // In — only over plain paper: a flat row that matches the page just outside the box. A flat
  // sky or white wall at the edge of a render is part of the picture and stays.
  const paper = (horiz: boolean, out: number, a0: number, a1: number) => (out < 0 || out >= (horiz ? H : W) ? null : stat(horiz, out, a0, a1));
  const pT = paper(true, y0 - 2, x0, x1), pB = paper(true, y1 + 2, x0, x1), pL = paper(false, x0 - 2, y0, y1), pR = paper(false, x1 + 2, y0, y1);
  const blank = (st: { m: number; sd: number }, p: { m: number; sd: number } | null) => flat(st) && !!p && flat(p) && Math.abs(st.m - p.m) < 8;
  for (let k = 0; k < bh * maxIn && y1 - y0 > 8 && blank(stat(true, y0, x0, x1), pT); k++) y0++;
  for (let k = 0; k < bh * maxIn && y1 - y0 > 8 && blank(stat(true, y1, x0, x1), pB); k++) y1--;
  for (let k = 0; k < bw * maxIn && x1 - x0 > 8 && blank(stat(false, x0, y0, y1), pL); k++) x0++;
  for (let k = 0; k < bw * maxIn && x1 - x0 > 8 && blank(stat(false, x1, y0, y1), pR); k++) x1--;
  // Out (only while the next line outside is busy, i.e. the picture continues).
  for (let k = 0; k < maxOut && y0 > 0 && !flat(stat(true, y0 - 1, x0, x1)); k++) y0--;
  for (let k = 0; k < maxOut && y1 < H - 1 && !flat(stat(true, y1 + 1, x0, x1)); k++) y1++;
  for (let k = 0; k < maxOut && x0 > 0 && !flat(stat(false, x0 - 1, y0, y1)); k++) x0--;
  for (let k = 0; k < maxOut && x1 < W - 1 && !flat(stat(false, x1 + 1, y0, y1)); k++) x1++;
  return { x: x0 / W, y: y0 / H, w: (x1 - x0 + 1) / W, h: (y1 - y0 + 1) / H };
}

/** regions = the pixel pipeline's result (with OCR text). Returns the fused regions. */
export function fuseLayout(src: CanvasImageSource & { width: number; height: number }, regions: Region[], boxes: LayoutBox[]): Region[] {
  const lum = lumOf(src);
  const old = regions.filter((r) => r.type !== 'text');
  // A model box over most of the page that holds several line drawings the pixel method found
  // separately (a hand-drawn board read as one big drawing) hides them: drop it. A big render
  // or photo (its pieces are photo-like) stays.
  const pageSized = (b: LayoutBox) => {
    if (area(b) <= 0.45) return false;
    const inside = old.filter((r) => area(r) > 0.004 && within(r, b) > 0.8);
    const drawn = inside.filter((r) => r.kind === 'drawing').reduce((s, r) => s + area(r), 0);
    return inside.filter((r) => r.kind === 'drawing').length >= 2 && drawn > inside.reduce((s, r) => s + area(r), 0) * 0.6;
  };
  const modelPics = leaves(nms(boxes.filter((b) => PICTURE.has(b.label) && b.score >= 0.35 && !pageSized(b))), lum);
  const texty = nms(boxes.filter((b) => TEXTY.has(b.label) && b.score >= 0.35), 0.5);
  const pics: Region[] = modelPics.map((b) => ({ id: rid(), type: 'image', kind: 'picture', shape: 'rect', ...snap(lum, b) }));

  // Text: OCR'd text stays unless it lies inside a model picture where the model saw no text
  // (a room name in a plan, a dimension). Titles and captions the model found keep their text.
  const ocrTexts = regions.filter((r) => r.type === 'text');
  const inPic = (t: B) => pics.some((p) => within(t, p) > 0.7);
  const seenAsText = (t: B) => texty.some((b) => within(t, b) > 0.5 || within(b, t) > 0.5);
  const texts = ocrTexts.filter((t) => !inPic(t) || seenAsText(t) || (t.size ?? 0) >= 0.015);
  // Roles from the model where it is sure (title, heading, caption).
  for (const t of texts) {
    const b = texty.filter((x) => within(t, x) > 0.5 || within(x, t) > 0.5).sort((p, q) => q.score - p.score)[0];
    if (b && ROLE[b.label] && b.score > 0.5) t.role = ROLE[b.label];
  }
  // Text the model saw that no OCR box covers: a guess for the close-up reader.
  for (const b of texty) {
    if (b.score < 0.5 || texts.some((t) => inter(t, b) > area(b) * 0.3)) continue;
    // Kept even when the close-up reader can't read it (light grey on grey): it is a text area.
    texts.push({ id: rid(), type: 'text', shape: 'rect', x: b.x, y: b.y, w: b.w, h: b.h, lines: Math.max(1, Math.round(b.h / 0.012)), size: Math.min(b.h * 0.8, 0.01), color: inkOf(src, b), conf: 0.6, role: ROLE[b.label], fromModel: true });
  }

  // Gaps: pixel-detector pictures the model missed entirely (no model picture or text there).
  for (const r of old) {
    if (r.type === 'logo') { if (!pics.some((p) => inter(p, r) > area(r) * 0.3)) pics.push(r); continue; }
    // The board's background photo (photo boards) stays, at the back, unless the model has one.
    if (r.w * r.h > 0.8) { if (r.kind === 'picture' && !pics.some((p) => area(p) > 0.8)) pics.unshift(r); continue; }
    if (area(r) < 0.004) continue;
    // A pixel-method group that holds model pictures is a panel around them, not a picture.
    const held = modelPics.filter((p) => within(p, r) > 0.8);
    if (held.length >= 2 && held.reduce((s, p) => s + area(p), 0) > area(r) * 0.15) continue;
    // Already a model picture (half of it or more), or really a text block (mostly inside one).
    const byPics = pics.reduce((s, p) => s + inter(p, r), 0), byText = texty.reduce((s, t) => s + inter(t, r), 0);
    if (byPics < area(r) * 0.5 && byText < area(r) * 0.6) pics.push(r);
  }
  return [...texts, ...pics];
}
