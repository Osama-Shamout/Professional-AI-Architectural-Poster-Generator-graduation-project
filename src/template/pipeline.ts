// The full "copy a poster's layout" pipeline, shared by the wizard and the QA harness:
//   shape detection → precise text (OCR) → pictures again with the final text known.
// Text found by OCR is trusted; quick-detector "text" that sits inside a picture (shelves,
// tiles, window grids) is dropped and the picture is rebuilt without the hole it caused.
import { detect, type Region } from './detect';
import { findPictures, type EngineOpts } from './engine';
import { fuseLayout } from './fuse';
import type { LayoutBox } from './layoutModel';
import { inkOf, mergeOcr, mergeTexts, readGuesses, wordiness, type RereadCache } from './ocr';

const rid = () => Math.random().toString(36).slice(2, 9);
const overlap = (a: Region, b: Region) => {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ix * iy;
};

/** Pictures on a paper board, given the text areas. null = photo board (no paper showing). */
export function picturesFor(src: CanvasImageSource & { width: number; height: number }, texts: Region[], o: EngineOpts = {}): Region[] | null {
  const W = Math.min(1100, src.width), H = Math.round((src.height / src.width) * W);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(src, 0, 0, W, H);
  const px = x.getImageData(0, 0, W, H).data;
  const L = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) L[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  // Pad text a little so letter edges cut by a tight box don't become tiny "pictures".
  const pad = Math.max(2, Math.round(W * 0.004));
  const boxes = texts.map((t) => ({ x0: Math.max(0, Math.floor(t.x * W) - pad), y0: Math.max(0, Math.floor(t.y * H) - pad), x1: Math.min(W - 1, Math.ceil((t.x + t.w) * W) + pad), y1: Math.min(H - 1, Math.ceil((t.y + t.h) * H) + pad) }));
  const res = findPictures(px, L, W, H, boxes, o);
  if (res.paper < 0.3) return null;
  return res.shapes.map((s) => ({ id: rid(), type: 'image' as const, ...s }));
}

/** After OCR: rebuild pictures around the final text and clean up the detector's guesses. */
export function finishLayout(src: CanvasImageSource & { width: number; height: number }, regions: Region[], o: EngineOpts = {}): Region[] {
  let texts = regions.filter((r) => r.type === 'text');
  // Trusted for the first pass: OCR-read text, and short labels (one or two small lines) —
  // a label in the gutter between two drawings must not glue them together. Big multi-line
  // "text" the OCR couldn't read stays suspect (shelves, tiles, window mullions).
  const read = texts.filter((t) => t.text || (!t.unread && (t.lines ?? 1) <= 2 && t.h / (t.lines ?? 1) < 0.02));
  // Pictures with only OCR-confirmed text cut out, so a false 'text' can't split a drawing.
  const pics0 = read.length ? picturesFor(src, read, o) : null;
  // Detector-only text (no OCR words) inside a much bigger picture is texture (shelves, tiles), not text.
  // A one- or two-line label on the top/bottom edge of a picture is its heading or caption — keep it.
  const edgeLabel = (t: Region, p: Region) => (t.lines ?? 1) <= 2 && (t.y + t.h <= p.y + p.h * 0.12 || t.y >= p.y + p.h * 0.88);
  const texture = (t: Region, p: Region) => !edgeLabel(t, p) && ((overlap(t, p) > t.w * t.h * 0.6 && p.w * p.h > t.w * t.h * 3) || (overlap(t, p) > t.w * t.h * 0.85 && p.w * p.h > t.w * t.h * 1.15));
  // Spread over several pictures (a block straddling two drawings) also means texture.
  // A board-sized background photo hosts everything; it says nothing about what is text.
  const fronts = pics0?.filter((p) => p.w * p.h < 0.8) ?? null;
  const onPics = (t: Region) => fronts!.reduce((s, p) => s + overlap(t, p), 0) > t.w * t.h * 0.6 && ((t.lines ?? 1) >= 3 || t.h / (t.lines ?? 1) > 0.03);
  if (fronts) texts = texts.filter((t) => t.text || (t.unread ? !fronts.some((p) => overlap(t, p) > t.w * t.h * 0.5) : !fronts.some((p) => texture(t, p)) && !onPics(t)));
  let pics = texts.length === read.length && pics0 ? pics0 : picturesFor(src, texts, o);
  if (!pics) {
    // Photo board (a render fills the whole sheet, panels and drawings sit on top): the photo
    // behind everything is a picture of its own, so the student can swap the background.
    // It comes first, so it stays at the back.
    if (regions.some((r) => r.type !== 'text' && r.w * r.h > 0.8)) return regions;
    return [{ id: rid(), type: 'image', kind: 'picture', shape: 'rect', x: 0, y: 0, w: 1, h: 1 }, ...regions];
  }
  // OCR crumbs inside pictures (a misread symbol in a plan): very short text deep inside a picture.
  texts = texts.filter((t) => !(!!t.text && t.text.replace(/[^\p{L}\p{N}]/gu, '').length <= 3 && pics!.some((p) => overlap(t, p) > t.w * t.h * 0.8 && p.w * p.h > t.w * t.h * 6)));
  // Text lying on a picture. Misread texture (window rows, tiles, hatching) is not text, and
  // small labels inside line drawings (room names, dimensions) belong to the drawing. Real
  // words on a photo or render — a title over the hero image — stay editable text.
  const host = (t: Region) => pics!.filter((p) => overlap(t, p) > t.w * t.h * 0.6 && p.w * p.h > t.w * t.h * 1.5).sort((a, b) => a.w * a.h - b.w * b.h)[0];
  const onPic = texts.filter((t) => {
    const p = host(t);
    if (!p || !t.text) return false;
    const w = wordiness(t.text);
    // One or two lines of garbage ('IIl lll'), or a small half-garbled line: a window row or tile
    // joint. A real paragraph the OCR struggled with (grey on grey) has more lines and stays.
    if ((t.lines ?? 1) <= 2 && (w < 0.35 || (w < 0.55 && (t.size ?? 0) < 0.012))) return true;
    return p.kind === 'drawing' && (t.size ?? 0) < 0.011 && (t.lines ?? 1) <= 2;
  });
  if (onPic.length) {
    texts = texts.filter((t) => !onPic.includes(t));
    pics = picturesFor(src, texts, o) ?? pics;
  }
  // A piece inside a much bigger line drawing is part of it (a plan's furniture, a split-off corner).
  // Photos and coloured panels are different: drawings laid on a background photo or a tinted
  // panel are pictures of their own, so only specks are folded into those.
  pics = pics.filter((p) => !pics!.some((q) => q !== p && q.w * q.h > p.w * p.h * 2.5 && overlap(p, q) > p.w * p.h * 0.8 && (q.kind === 'drawing' || p.w * p.h < 0.002)));
  // Letter fragments next to paragraphs: tiny pictures hugging a text box.
  pics = pics.filter((p) => {
    if (p.w * p.h > 0.003) return true;
    return !texts.some((t) => {
      const g = 0.006;
      const ix = Math.max(0, Math.min(p.x + p.w, t.x + t.w + g) - Math.max(p.x, t.x - g)), iy = Math.max(0, Math.min(p.y + p.h, t.y + t.h + g) - Math.max(p.y, t.y - g));
      return ix * iy > p.w * p.h * 0.5;
    });
  });
  // A "picture" a line tall and many times wider is a line of text the OCR missed (small grey
  // print). Stacked ones become one paragraph.
  const W0 = src.width, H0 = src.height;
  const lineLike = (p: Region) => !p.poly && p.h < 0.014 && (p.w * W0) / (p.h * H0) > 6;
  const asText = pics.filter(lineLike).map((p): Region => ({ ...p, type: 'text', shape: 'rect', lines: 1, size: p.h * 0.85, color: '#222222', conf: 0.5, unread: true }));
  if (asText.length) {
    pics = pics.filter((p) => !lineLike(p));
    texts = [...texts, ...mergeTexts(asText, W0 / H0)];
  }
  // Logo: a small compact picture hugging a corner.
  const logo = pics.filter((r) => !r.poly && r.w * r.h < 0.02 && (r.y < 0.12 || r.y + r.h > 0.88) && (r.x > 0.65 || r.x + r.w < 0.35)).sort((a, b) => b.y - a.y)[0];
  if (logo) logo.type = 'logo';
  return [...texts, ...pics];
}

/** Whole pipeline. ocr = the OCR result (or null to skip precise text). */
export async function analysePoster(src: ImageBitmap, ocr: Region[] | null, o: EngineOpts & { sensitivity?: number; reread?: boolean; rereadCache?: RereadCache; layout?: LayoutBox[] | null } = {}): Promise<Region[]> {
  const det = detect(src, { sensitivity: o.sensitivity, colors: o.colors, fuzz: o.fuzz });
  let merged = ocr ? mergeOcr(det, ocr.map((r) => ({ ...r }))) : det;
  // Words of one label the detector cut apart are read (and kept) as one.
  const joinTexts = (rs: Region[]) => [...rs.filter((r) => r.type !== 'text'), ...mergeTexts(rs.filter((r) => r.type === 'text'), src.width / src.height)];
  merged = joinTexts(merged);
  // Close-up reading of what the page-wide OCR missed (headings, small credits).
  if (ocr && o.reread !== false) {
    try { merged = joinTexts(await readGuesses(src, merged, o.rereadCache)); } catch (e) { console.warn('Close-up text reading failed', e); }
  }
  let out = finishLayout(src, merged, o);
  if (ocr && o.reread !== false) {
    try { out = await picturesThatRead(src, out, o.rereadCache); } catch (e) { console.warn('Reading lettering failed', e); }
  }
  // The learned layout model, when it ran, decides what is a picture and what is text.
  if (o.layout?.length) {
    out = fuseLayout(src, out, o.layout);
    if (ocr && o.reread !== false) {
      try { out = joinTexts(await readGuesses(src, out, o.rereadCache)).filter((r) => r.type !== 'text' || r.text || !r.unread || r.fromModel || r.role === 'title' || r.role === 'heading'); } catch (e) { console.warn('Close-up text reading failed', e); }
    }
  }
  return out;
}

/**
 * Display lettering — outlined, hairline or widely spaced titles — is made of thin strokes,
 * so the shape detector takes it for a drawing (or for a row of tiny pictures, one per letter).
 * Every picture shaped like a line of text, and every row of small pictures, is read up close;
 * only real words that span the shape turn it into text. Swatch rows and image strips read
 * nothing and stay pictures.
 */
async function picturesThatRead(src: ImageBitmap, regions: Region[], cache?: RereadCache): Promise<Region[]> {
  const W = src.width, H = src.height;
  const pics = regions.filter((r) => r.type === 'image');
  const lineish = (p: Region) => p.h < 0.06 && p.h * H >= 10 && (p.w * W) / (p.h * H) > 2.2;
  // A 'logo' that is a long thin line is usually a title in a light font next to the corner.
  const wideLogo = regions.filter((r) => r.type === 'logo' && r.h * H >= 10 && (r.w * W) / (r.h * H) > 4);
  const cands: { members: Region[]; box: Region }[] = [...pics.filter(lineish), ...wideLogo].map((p) => ({ members: [p], box: p }));
  // Rows of small pictures with matching heights and small gaps: spaced-out letters.
  const small = pics.filter((p) => p.h < 0.06 && p.w * p.h < 0.004 && !lineish(p)).sort((a, b) => a.x - b.x);
  const used = new Set<Region>();
  for (const s of small) {
    if (used.has(s)) continue;
    const row = [s];
    for (const q of small) {
      const last = row[row.length - 1];
      if (q === s || used.has(q) || q.x <= last.x) continue;
      const hs = Math.max(q.h, last.h) / Math.min(q.h, last.h);
      const dy = Math.abs(q.y + q.h / 2 - (last.y + last.h / 2)) * H;
      const gap = (q.x - (last.x + last.w)) * W;
      if (hs < 1.7 && dy < last.h * H * 0.35 && gap < last.h * H * 2.5 && gap > -last.w * W * 0.3) row.push(q);
    }
    if (row.length < 3) continue;
    const x0 = Math.min(...row.map((r) => r.x)), y0 = Math.min(...row.map((r) => r.y));
    const x1 = Math.max(...row.map((r) => r.x + r.w)), y1 = Math.max(...row.map((r) => r.y + r.h));
    if (((x1 - x0) * W) / ((y1 - y0) * H) < 2.2) continue;
    row.forEach((r) => used.add(r));
    cands.push({ members: row, box: { ...s, x: x0, y: y0, w: x1 - x0, h: y1 - y0, poly: undefined, raw: undefined } });
  }
  if (!cands.length) return regions;
  const guesses = cands.map((c): Region => ({ id: c.box.id + 't', type: 'text', shape: 'rect', x: c.box.x, y: c.box.y, w: c.box.w, h: c.box.h, lines: 1 }));
  await readGuesses(src, guesses, cache);
  const drop = new Set<Region>(), add: Region[] = [];
  guesses.forEach((g, i) => {
    const c = cands[i];
    const letters = (g.text ?? '').replace(/[^\p{L}]/gu, '').length;
    if (!g.text || letters < 3 || wordiness(g.text) < 0.7 || g.w < c.box.w * 0.6) return;
    c.members.forEach((m) => drop.add(m));
    add.push({ ...g, conf: 1, size: g.h * 0.8, color: inkOf(src, g), unread: undefined });
  });
  if (!add.length) return regions;
  const out = [...regions.filter((r) => !drop.has(r)), ...add];
  // The biggest lettering near the top is the title.
  const texts = out.filter((r) => r.type === 'text');
  const top = texts.filter((t) => t.y < 0.35).sort((a, b) => (b.size ?? 0) - (a.size ?? 0))[0];
  for (const t of add) t.role = t === top ? 'title' : 'heading';
  if (top && add.includes(top)) texts.forEach((t) => { if (t !== top && t.role === 'title') t.role = 'heading'; });
  return out;
}
