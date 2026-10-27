// Precise text reading with Tesseract (free, Apache-2.0, runs in the browser).
// Gives real paragraph boxes, line counts and the original words.
import type { Region } from './detect';
import { inPoly, polyArea } from './poly';

/**
 * Share of the letters that sit in word-like tokens: two or more letters, and for Latin script
 * at least one vowel and no letter repeated three times. Window rows, tiles and hatching read
 * by OCR come out as 'IIl', 'lll', 'HHH' and score low; real titles and labels score high.
 */
export function wordiness(s: string) {
  let good = 0, all = 0;
  for (const tok of s.split(/\s+/)) {
    const l = tok.replace(/[^\p{L}]/gu, '');
    all += l.length;
    if (l.length < 2) continue;
    if (/[؀-ۿЀ-ӿ]/.test(l) || (/[aeiouyäöüéèàáíóú]/i.test(l) && !/(.)\1\1/i.test(l))) good += l.length;
  }
  return all ? good / all : 0;
}

const rid = () => Math.random().toString(36).slice(2, 9);
/** Scripts read on posters: English, Arabic, and Cyrillic (some reference boards are Russian). */
const OCR_LANGS = ['eng', 'ara', 'rus'];
type Box = { x0: number; y0: number; x1: number; y1: number };

/** Ink colour of a text box: the minority tone inside it. */
function inkColor(ctx: CanvasRenderingContext2D, b: Box) {
  const w = Math.max(1, b.x1 - b.x0), h = Math.max(1, b.y1 - b.y0);
  const d = ctx.getImageData(b.x0, b.y0, w, h).data;
  const lum: number[] = [];
  for (let i = 0; i < d.length; i += 16) lum.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
  const sorted = [...lum].sort((a, c) => a - c);
  const med = sorted[Math.floor(sorted.length / 2)], lo = sorted[Math.floor(sorted.length * 0.05)], hi = sorted[Math.floor(sorted.length * 0.95)];
  const dark = med - lo > hi - med;
  let r = 0, g = 0, bl = 0, n = 0;
  for (let i = 0, k = 0; i < d.length; i += 16, k++) {
    if (dark ? lum[k] < lo + (med - lo) * 0.5 : lum[k] > hi - (hi - med) * 0.5) { r += d[i]; g += d[i + 1]; bl += d[i + 2]; n++; }
  }
  const hx = (v: number) => Math.round(v / Math.max(1, n)).toString(16).padStart(2, '0');
  return `#${hx(r)}${hx(g)}${hx(bl)}`;
}

/** Share of the board that is dark (light text may sit there). */
export function darkShare(src: CanvasImageSource & { width: number; height: number }) {
  const s = document.createElement('canvas');
  s.width = 120; s.height = Math.max(1, Math.round((src.height / src.width) * 120));
  const x = s.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(src, 0, 0, s.width, s.height);
  const d = x.getImageData(0, 0, s.width, s.height).data;
  let n = 0;
  for (let i = 0; i < d.length; i += 4) if (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] < 90) n++;
  return n / (d.length / 4);
}

/** Dark areas of the board as pixel rectangles (light text can only be there). */
function darkBoxes(c: HTMLCanvasElement) {
  const gw = 120, gh = Math.max(1, Math.round((c.height / c.width) * gw));
  const s = document.createElement('canvas');
  s.width = gw; s.height = gh;
  const x = s.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(c, 0, 0, gw, gh);
  const d = x.getImageData(0, 0, gw, gh).data;
  const dark = new Uint8Array(gw * gh);
  for (let i = 0; i < gw * gh; i++) dark[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2] < 90 ? 1 : 0;
  // Grow a little so letters (which are light) don't split a panel into pieces.
  const m = new Uint8Array(gw * gh);
  for (let y = 0; y < gh; y++) for (let xx = 0; xx < gw; xx++) {
    let on = 0;
    for (let dy = -2; dy <= 2 && !on; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = y + dy, x2 = xx + dx; if (yy >= 0 && x2 >= 0 && yy < gh && x2 < gw && dark[yy * gw + x2]) { on = 1; break; } }
    m[y * gw + xx] = on;
  }
  const seen = new Uint8Array(gw * gh), out: { left: number; top: number; width: number; height: number }[] = [];
  const k = c.width / gw;
  for (let i = 0; i < gw * gh; i++) {
    if (!m[i] || seen[i]) continue;
    const st = [i]; seen[i] = 1;
    let n = 0, x0 = gw, y0 = gh, x1 = 0, y1 = 0;
    while (st.length) {
      const j = st.pop()!, jx = j % gw, jy = (j / gw) | 0;
      n++; x0 = Math.min(x0, jx); x1 = Math.max(x1, jx); y0 = Math.min(y0, jy); y1 = Math.max(y1, jy);
      for (const q of [jx > 0 ? j - 1 : -1, jx < gw - 1 ? j + 1 : -1, j >= gw ? j - gw : -1, j < gw * (gh - 1) ? j + gw : -1]) if (q >= 0 && m[q] && !seen[q]) { seen[q] = 1; st.push(q); }
    }
    if (n < gw * gh * 0.004) continue;
    const left = Math.max(0, Math.floor(x0 * k)), top = Math.max(0, Math.floor(y0 * k));
    out.push({ left, top, width: Math.min(c.width, Math.ceil((x1 + 1) * k)) - left, height: Math.min(c.height, Math.ceil((y1 + 1) * k)) - top });
  }
  return out;
}

/** Median brightness of a box on the board. */
function medianLum(ctx: CanvasRenderingContext2D, b: Box) {
  const w = Math.max(1, Math.round(b.x1 - b.x0)), h = Math.max(1, Math.round(b.y1 - b.y0));
  const d = ctx.getImageData(Math.round(b.x0), Math.round(b.y0), w, h).data;
  const v: number[] = [];
  for (let i = 0; i < d.length; i += 8) v.push(0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]);
  v.sort((a, c) => a - c);
  return v[v.length >> 1] ?? 255;
}

/** Ink colour of a region of the board (for text found after the page-wide reading). */
export function inkOf(src: CanvasImageSource & { width: number; height: number }, r: { x: number; y: number; w: number; h: number }) {
  const c = document.createElement('canvas');
  const w = Math.max(2, Math.round(r.w * src.width)), h = Math.max(2, Math.round(r.h * src.height));
  c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(src, r.x * src.width, r.y * src.height, w, h, 0, 0, w, h);
  return inkColor(x, { x0: 0, y0: 0, x1: w, y1: h });
}

export async function ocrText(src: ImageBitmap, onProgress?: (p: number, label: string) => void): Promise<Region[]> {
  const { createWorker } = await import('tesseract.js');
  // Large enough for small body text, small enough to stay quick.
  const W = Math.min(2400, Math.max(1600, src.width)), H = Math.round((src.height / src.width) * W);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(src, 0, 0, W, H);
  const worker = await createWorker(OCR_LANGS, 1, {
    logger: (m: { status: string; progress: number }) => onProgress?.(m.progress, m.status),
  });
  try {
    const { data } = await worker.recognize(c, {}, { blocks: true });
    // Trust individual confident words, then build lines and paragraphs ourselves:
    // Tesseract's own blocks are unreliable on dense, multi-column posters.
    type Wd = { x0: number; y0: number; x1: number; y1: number; text: string };
    const words: Wd[] = [];
    for (const block of data.blocks ?? []) for (const par of block.paragraphs ?? []) for (const line of par.lines ?? []) for (const w of line.words ?? []) {
      const t = w.text.trim();
      const letters = t.replace(/[^\p{L}\p{N}]/gu, '').length;
      const h = w.bbox.y1 - w.bbox.y0;
      if (w.confidence < 62 || !letters || letters / t.length < 0.5 || h < 5 || h > H * 0.12) continue;
      words.push({ ...w.bbox, text: t });
    }
    // Light text on dark panels and renders is mostly missed by Tesseract. When the board has
    // dark areas, read a negative too and keep the words that sit on a dark background.
    if (darkShare(c) > 0.1) {
      onProgress?.(0, 'recognizing text (light on dark)');
      const inv = document.createElement('canvas');
      inv.width = W; inv.height = H;
      const ix = inv.getContext('2d')!;
      ix.filter = 'invert(1) grayscale(1) contrast(1.4)';
      ix.drawImage(c, 0, 0);
      const ov = (a: Wd, b: Wd) => Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)) * Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
      // Only the dark areas are read (much quicker than the whole negative).
      const found = [];
      for (const rectangle of darkBoxes(c)) {
        const { data: di } = await worker.recognize(inv, { rectangle }, { blocks: true });
        found.push(...(di.blocks ?? []));
      }
      for (const block of found) for (const par of block.paragraphs ?? []) for (const line of par.lines ?? []) for (const w of line.words ?? []) {
        const t = w.text.trim();
        const h = w.bbox.y1 - w.bbox.y0;
        // Textures in a negative hallucinate short words in any script: keep only confident,
        // real-looking words (3+ letters, word-shaped, no stray digits).
        const lettersOnly = t.replace(/[^\p{L}]/gu, '');
        if (w.confidence < 80 || lettersOnly.length < 3 || lettersOnly.length / t.length < 0.8 || wordiness(t) < 1 || h < 5 || h > H * 0.12) continue;
        const wd = { ...w.bbox, text: t };
        if (medianLum(ctx, wd) > 110 || words.some((o) => ov(o, wd) > (wd.x1 - wd.x0) * (wd.y1 - wd.y0) * 0.3)) continue;
        words.push(wd);
      }
    }
    // Lines: words on the same baseline band with similar height and a small gap.
    words.sort((p, q) => p.y0 - q.y0 || p.x0 - q.x0);
    const lines: { ws: Wd[]; x0: number; y0: number; x1: number; y1: number; h: number }[] = [];
    for (const w of words) {
      const h = w.y1 - w.y0, cy = (w.y0 + w.y1) / 2;
      const ln = lines.find((l) => Math.abs((l.y0 + l.y1) / 2 - cy) < l.h * 0.45 && Math.max(h, l.h) / Math.min(h, l.h) < 1.6 && w.x0 - l.x1 < l.h * 3 && w.x1 > l.x0 - l.h * 3);
      if (ln) { ln.ws.push(w); ln.x0 = Math.min(ln.x0, w.x0); ln.x1 = Math.max(ln.x1, w.x1); ln.y0 = Math.min(ln.y0, w.y0); ln.y1 = Math.max(ln.y1, w.y1); }
      else lines.push({ ws: [w], x0: w.x0, y0: w.y0, x1: w.x1, y1: w.y1, h });
    }
    // Paragraphs: stacked lines of the same size that share a column.
    lines.sort((p, q) => p.y0 - q.y0);
    const pars: (typeof lines)[] = [];
    for (const l of lines) {
      const p = pars.find((pp) => {
        const last = pp[pp.length - 1];
        const ov = Math.min(last.x1, l.x1) - Math.max(last.x0, l.x0);
        // Same paragraph while the line gap matches its usual leading; a clearly bigger gap starts a new one.
        // Line pitch (top to top) is steadier than the gap, which depends on descenders.
        const gap = l.y0 - last.y1, pitch = l.y0 - last.y0;
        const pitches = pp.slice(1).map((q, i) => q.y0 - pp[i].y0).sort((a, b) => a - b);
        const usual = pitches.length ? pitches[Math.floor(pitches.length / 2)] : null;
        const okGap = usual === null ? gap < Math.max(l.h, last.h) * 1.1 : pitch <= usual * 1.22 + 1;
        return okGap && l.y0 >= last.y0 + last.h * 0.5 && Math.max(l.h, last.h) / Math.min(l.h, last.h) < 1.35
          && (ov > Math.min(l.x1 - l.x0, last.x1 - last.x0) * 0.3 || Math.abs(l.x0 - last.x0) < l.h * 1.5);
      });
      if (p) p.push(l); else pars.push([l]);
    }
    const out: Region[] = [];
    for (const ls of pars) {
      const text = ls.map((l) => l.ws.sort((p, q) => p.x0 - q.x0).map((w) => w.text).join(' ')).join('\n');
      if (text.replace(/[^\p{L}\p{N}]/gu, '').length < 3) continue;
      const b = { x0: Math.min(...ls.map((l) => l.x0)), y0: Math.min(...ls.map((l) => l.y0)), x1: Math.max(...ls.map((l) => l.x1)), y1: Math.max(...ls.map((l) => l.y1)) };
      const hs = ls.map((l) => l.h).sort((p, q) => p - q);
      const lh = hs[Math.floor(hs.length / 2)];
      const pitch = ls.length > 1 ? (ls[ls.length - 1].y0 - ls[0].y0) / (ls.length - 1) : lh * 1.25;
      const spread = (v: number[]) => Math.max(...v) - Math.min(...v);
      const align = ls.length < 2 ? 'left' : spread(ls.map((l) => l.x0)) < lh ? 'left' : spread(ls.map((l) => l.x1)) < lh ? 'right' : 'center';
      const pad = Math.round(lh * 0.15);
      out.push({
        id: rid(), type: 'text', shape: 'rect', conf: 1,
        x: Math.max(0, b.x0 - pad) / W, y: Math.max(0, b.y0 - pad) / H, w: (b.x1 - b.x0 + pad * 2) / W, h: (b.y1 - b.y0 + pad * 2) / H,
        lines: ls.length, size: Math.max(lh / 1.15, Math.min(pitch / 1.2, lh * 1.4)) / H,
        color: inkColor(ctx, b), align: /[؀-ۿ]/.test(text) ? 'right' : align, text,
      });
    }
    // Missing words leave holes; merge neighbouring boxes of the same text size.
    mergeTexts(out, W / H);
    return out;
  } finally {
    await worker.terminate();
  }
}

/**
 * Join text boxes that belong together: words of one line (a widely spaced title, a label the
 * detector cut into words) and fragments that overlap. aspect = poster width / height.
 */
export function mergeTexts(out: Region[], aspect: number): Region[] {
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < out.length && !changed; i++)
      for (let j = i + 1; j < out.length; j++) {
        const a = out[i], b = out[j];
        const sa = a.size ?? 0, sb = b.size ?? 0;
        // Overlapping fragments of the same text always join.
        const ov = overlap(a, b) > Math.min(a.w * a.h, b.w * b.h) * 0.5;
        // Same line (heights overlap a lot): commas and quotes skew the size estimate, so allow more.
        const vOv = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        const inLine = (a.lines ?? 1) === 1 && (b.lines ?? 1) === 1 && vOv > Math.min(a.h, b.h) * 0.6;
        if (!ov && Math.max(sa, sb) / Math.max(1e-6, Math.min(sa, sb)) > (inLine ? 2.3 : 1.45)) continue;
        // Gaps in poster-height units (x is a share of the width).
        const s0 = Math.max(sa, sb), k = aspect;
        const hGap = (Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w)) * k;
        const vGap = Math.max(a.y, b.y) - Math.min(a.y + a.h, b.y + b.h);
        const oneLine = (a.lines ?? 1) === 1 && (b.lines ?? 1) === 1;
        const rowAligned = inLine || Math.abs(a.y + a.h / 2 - (b.y + b.h / 2)) < s0 * 0.6;
        // Same row: words of a widely spaced title. Stacked: only boxes that nearly touch (a missed word), never two paragraphs.
        const near = ov || (rowAligned && oneLine ? hGap < Math.min(sa, sb) * 2.5 : vGap < s0 * 0.3 && hGap < -s0);
        if (!near) continue;
        const g = s0 * 1.1;
        const x0 = Math.min(a.x, b.x), y0 = Math.min(a.y, b.y), x1 = Math.max(a.x + a.w, b.x + b.w), y1 = Math.max(a.y + a.h, b.y + b.h);
        const sameRow = Math.abs(a.y - b.y) < g;
        out[i] = { ...a, x: x0, y: y0, w: x1 - x0, h: y1 - y0, lines: sameRow ? Math.max(a.lines ?? 1, b.lines ?? 1) : (a.lines ?? 1) + (b.lines ?? 1),
          text: (sameRow ? (a.x <= b.x ? [a.text, b.text] : [b.text, a.text]) : a.y <= b.y ? [a.text, b.text] : [b.text, a.text]).filter(Boolean).join(sameRow ? ' ' : String.fromCharCode(10)) || undefined,
          unread: a.unread && b.unread ? true : undefined };
        out.splice(j, 1);
        changed = true;
        break;
      }
  }
  return out;
}

const overlap = (a: Region, b: Region) => {
  const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)), iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ix * iy;
};

/** Combine OCR text with the picture detection; OCR wins for text. */
/** Overlap of a text box with a picture, following the picture's free outline when it has one. */
function overlapPic(t: Region, im: Region) {
  if (!im.poly) return overlap(t, im);
  let n = 0;
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) if (inPoly({ x: t.x + ((i + 0.5) / 5) * t.w, y: t.y + ((j + 0.5) / 5) * t.h }, im.poly)) n++;
  return (n / 25) * t.w * t.h;
}

export function mergeOcr(detected: Region[], ocr: Region[]): Region[] {
  const images = detected.filter((r) => r.type !== 'text').filter((im) => {
    const covered = ocr.reduce((s, t) => s + overlapPic(t, im), 0);
    return covered < (im.poly ? polyArea(im.poly) : im.w * im.h) * 0.35; // mostly words → it was a text column
  });
  // Keep detected text OCR missed (stylised titles, outlined letters) when it doesn't collide.
  const extra = detected.filter((r) => r.type === 'text' && (r.conf ?? 0) >= 1 && !ocr.some((t) => overlap(r, t) > r.w * r.h * 0.2));
  // OCR often reads only some lines of small text: when a detected block holds OCR line(s) and
  // has more lines of the same size, grow the OCR box to the whole block.
  for (const t of ocr) {
    // Detected blocks around this OCR line (several when the detector split columns).
    const ds = detected.filter((d) => d.type === 'text' && (d.conf ?? 0) >= 1 && overlap(t, d) > 0 && Math.abs((d.size ?? 0) - (t.size ?? 0)) <= (t.size ?? 0) * 1.0);
    if (!ds.length || ds.some((d) => ocr.some((u) => u !== t && overlap(u, d) > u.w * u.h * 0.3))) continue;
    const x0 = Math.min(t.x, ...ds.map((d) => d.x)), y0 = Math.min(t.y, ...ds.map((d) => d.y));
    const x1 = Math.max(t.x + t.w, ...ds.map((d) => d.x + d.w)), y1 = Math.max(t.y + t.h, ...ds.map((d) => d.y + d.h));
    const lines = Math.max(...ds.map((d) => d.lines ?? 1));
    if (lines <= (t.lines ?? 1) || (x1 - x0) * (y1 - y0) < t.w * t.h * 1.4) continue;
    Object.assign(t, { x: x0, y: y0, w: x1 - x0, h: y1 - y0, lines });
  }
  // Words inside pictures (labels in drawings) belong to the picture. Real words on a photo or
  // render (a title or caption printed over the hero image) stay text.
  const titleOnPhoto = (t: Region, im: Region) => im.kind !== 'drawing' && (t.size ?? 0) >= 0.008 && !!t.text && wordiness(t.text) >= 0.7;
  const texts = ocr.filter((t) => !images.some((im) => im.type === 'image' && im.w * im.h < 0.8 && overlapPic(t, im) > t.w * t.h * 0.7 && (t.size ?? 0) < 0.02 && !titleOnPhoto(t, im)));
  // Drop text boxes sitting inside a bigger text box (fragments of the same paragraph).
  const tx = [...texts, ...extra].sort((p, q) => q.w * q.h - p.w * p.h);
  const kept: Region[] = [];
  for (const t of tx) if (!kept.some((k) => overlap(t, k) > t.w * t.h * 0.6)) kept.push(t);
  const all = [...images, ...kept];
  // Roles from size and position.
  const ts = all.filter((r) => r.type === 'text').sort((a, b) => (b.size ?? 0) - (a.size ?? 0));
  ts.forEach((r) => (r.role = undefined));
  const title = ts.find((r) => r.y < 0.35 && (r.lines ?? 1) <= 2 && r.w > 0.12);
  if (title) title.role = 'title';
  const sub = title && ts.find((r) => r !== title && (r.lines ?? 1) <= 2 && r.y > title.y && r.y - (title.y + title.h) < 0.06);
  if (sub) sub.role = 'subtitle';
  const sizes = ts.map((r) => r.size ?? 0).sort((a, b) => a - b);
  const body = sizes[Math.floor(sizes.length / 2)] ?? 0;
  for (const r of ts) if (!r.role) r.role = (r.lines ?? 1) <= 1 && (r.size ?? 0) > body * 1.35 ? 'heading' : (r.size ?? 0) < body * 0.8 ? 'caption' : 'body';
  return all;
}

/**
 * Second look at text the shape detector found but the full-page OCR didn't read:
 * crop each one, enlarge it and read it alone (single-line mode is far more reliable on
 * spaced-out headings). Words found → real text with its exact box; nothing readable → `unread`.
 */
/** Runs of single letters with even, letter-sized gaps become words ("S P O R T" → "SPORT"). */
function joinLetters<T extends { x0: number; y0: number; x1: number; y1: number; text: string }>(ws: T[]): T[] {
  ws.sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
  const out: T[] = [], joined = new Set<T>();
  for (const w of ws) {
    const last = out[out.length - 1];
    const single = (t: string) => t.replace(/[^\p{L}]/gu, '').length >= 1 && /^\p{L}+$/u.test(t);
    const h = w.y1 - w.y0;
    const sameRow = last && Math.abs((last.y0 + last.y1) / 2 - (w.y0 + w.y1) / 2) < h * 0.5;
    if (last && sameRow && single(w.text) && w.text.length === 1 && single(last.text) && (last.text.length === 1 || joined.has(last)) && w.x0 - last.x1 < h * 2) {
      Object.assign(last, { x1: w.x1, y0: Math.min(last.y0, w.y0), y1: Math.max(last.y1, w.y1), text: last.text + w.text });
      joined.add(last);
      continue;
    }
    out.push({ ...w });
  }
  return out;
}

/** Thicker, black-on-white strokes: Otsu threshold, dark text, then a small dilation of the ink. */
function boldify(c: HTMLCanvasElement, r: number) {
  const W = c.width, H = c.height;
  const d = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, W, H).data;
  const L = new Uint8Array(W * H), hist = new Uint32Array(256);
  for (let i = 0; i < W * H; i++) { L[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; hist[L[i]]++; }
  let sum = 0, sB = 0, wB = 0, best = 0, t = 128;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  for (let i = 0; i < 256; i++) {
    wB += hist[i]; if (!wB) continue;
    const wF = W * H - wB; if (!wF) break;
    sB += i * hist[i];
    const v = wB * wF * (sB / wB - (sum - sB) / wF) ** 2;
    if (v > best) { best = v; t = i; }
  }
  // Ink is the minority side of the threshold (light lettering on a dark panel works too).
  let dark = 0;
  for (let i = 0; i < W * H; i++) if (L[i] <= t) dark++;
  const inkDark = dark < W * H / 2;
  const ink = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) ink[i] = (inkDark ? L[i] <= t : L[i] > t) ? 1 : 0;
  const o = document.createElement('canvas');
  o.width = W; o.height = H;
  const ox = o.getContext('2d')!;
  const img = ox.createImageData(W, H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let on = 0;
      for (let dy = -r; dy <= r && !on; dy++) for (let dx = -r; dx <= r; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && xx >= 0 && yy < H && xx < W && ink[yy * W + xx]) { on = 1; break; } }
      const j = (y * W + x) * 4, v = on ? 0 : 255;
      img.data[j] = img.data[j + 1] = img.data[j + 2] = v; img.data[j + 3] = 255;
    }
  ox.putImageData(img, 0, 0);
  return o;
}

/** Close-up results by guess box (the QA benchmark keeps them between runs). */
export type RereadCache = Record<string, Partial<Region>>;

export async function readGuesses(src: ImageBitmap, regions: Region[], cache?: RereadCache): Promise<Region[]> {
  const key = (g: Region) => [g.x, g.y, g.w, g.h].map((v) => v.toFixed(4)).join(',') + ':' + (g.lines ?? 1);
  let guesses = regions.filter((r) => r.type === 'text' && !r.text);
  if (cache) guesses = guesses.filter((g) => { const c = cache[key(g)]; if (c) Object.assign(g, c); return !c; });
  if (!guesses.length) return regions;
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker(OCR_LANGS, 1);
  try {
    const W = src.width, H = src.height;
    for (const g of guesses) {
      const gk = key(g);
      const hpx = g.h * H / Math.max(1, g.lines ?? 1);
      // Room around the box: a heading often continues past where the detector stopped.
      const mx = hpx * 6, my = hpx * 0.6;
      const x0 = Math.max(0, g.x * W - mx), y0 = Math.max(0, g.y * H - my), x1 = Math.min(W, (g.x + g.w) * W + mx), y1 = Math.min(H, (g.y + g.h) * H + my);
      const k = Math.min(4, Math.max(1, 44 / Math.max(4, hpx)));
      const c = document.createElement('canvas');
      c.width = Math.max(8, Math.round((x1 - x0) * k)); c.height = Math.max(8, Math.round((y1 - y0) * k));
      const ctx = c.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(src, x0, y0, x1 - x0, y1 - y0, 0, 0, c.width, c.height);
      await worker.setParameters({ tessedit_pageseg_mode: ((g.lines ?? 1) > 1 ? '6' : '7') as never });
      type Wd = { x0: number; y0: number; x1: number; y1: number; text: string };
      const read = async (img: HTMLCanvasElement) => {
        const { data } = await worker.recognize(img, {}, { blocks: true });
        const ws: Wd[] = [];
        for (const b of data.blocks ?? []) for (const p of b.paragraphs ?? []) for (const l of p.lines ?? []) for (const w of l.words ?? []) {
          const t = w.text.trim();
          const letters = t.replace(/[^\p{L}\p{N}]/gu, '').length;
          // Single letters count only when clearly read (spaced-out titles: S P O R T).
          if (w.confidence < (letters === 1 ? 70 : 60) || !letters || letters / t.length < 0.6) continue;
          // Keep only words on the guessed box's rows (not neighbours caught by the margin).
          const cy = y0 + ((w.bbox.y0 + w.bbox.y1) / 2) / k;
          if (cy < g.y * H - hpx * 0.3 || cy > (g.y + g.h) * H + hpx * 0.3) continue;
          ws.push({ x0: x0 + w.bbox.x0 / k, y0: y0 + w.bbox.y0 / k, x1: x0 + w.bbox.x1 / k, y1: y0 + w.bbox.y1 / k, text: t });
        }
        return joinLetters(ws);
      };
      // Plausibility: real words, one script, and roughly as many rows as the box promised.
      const plausible = (ws: Wd[]) => {
        const letters = ws.reduce((s, w) => s + w.text.replace(/[^\p{L}]/gu, '').length, 0);
        // Numbers ("M 1:100", "3.0 m2") are fine; judge only the tokens that contain letters.
        const lettered = ws.filter((w) => /\p{L}/u.test(w.text) && !/^\p{L}$/u.test(w.text));
        const wordy = lettered.filter((w) => /^[\p{L}][\p{L}'’.,:-]*$/u.test(w.text) && w.text.replace(/[^\p{L}]/gu, '').length >= 2).length;
        const scripts = new Set(ws.map((w) => (/[؀-ۿ]/.test(w.text) ? 'ar' : /[A-Za-z]/.test(w.text) ? 'la' : 'x')));
        const rows = new Set(ws.map((w) => Math.round(((w.y0 + w.y1) / 2 - g.y * H) / Math.max(1, hpx)))).size;
        return !(letters < 4 || !wordy || wordy < Math.ceil(lettered.length * 0.6) || (scripts.size > 1 && ws.length <= 3) || ((g.lines ?? 1) >= 3 && rows < 2));
      };
      let words = await read(c);
      // Hairline and outlined lettering: try again with the strokes thickened and binarised.
      if (!plausible(words)) words = await read(boldify(c, Math.max(1, Math.round(k * 0.8))));
      if (!plausible(words)) { g.unread = true; if (cache) cache[gk] = { unread: true }; continue; }
      // Words that run on from the box (same row, close) belong to it; far ones don't.
      words.sort((a, b) => a.x0 - b.x0);
      const bx0 = Math.min(...words.map((w) => w.x0)), by0 = Math.min(...words.map((w) => w.y0)), bx1 = Math.max(...words.map((w) => w.x1)), by1 = Math.max(...words.map((w) => w.y1));
      const found = { x: bx0 / W, y: by0 / H, w: (bx1 - bx0) / W, h: (by1 - by0) / H, text: words.map((w) => w.text).join(' '), conf: 1 };
      Object.assign(g, found);
      if (cache) cache[gk] = found;
    }
  } finally {
    await worker.terminate();
  }
  return regions;
}
