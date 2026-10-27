// Main-thread side of the layout detector (layout.worker.ts): one worker, loaded lazily.
export const LAYOUT_MODEL_URL = 'https://huggingface.co/docling-project/docling-layout-heron-onnx/resolve/main/model.onnx';

export const LABELS = ['caption', 'footnote', 'formula', 'list_item', 'page_footer', 'page_header', 'picture', 'section_header', 'table', 'text', 'title', 'document_index', 'code', 'checkbox_selected', 'checkbox_unselected', 'form', 'key_value_region'] as const;
export type LayoutLabel = (typeof LABELS)[number];
/** A detection in normalised 0–1 page coordinates. */
export interface LayoutBox { label: LayoutLabel; score: number; x: number; y: number; w: number; h: number }

let worker: Worker | null = null;
let seq = 0;
const wait = new Map<number, (m: any) => void>(); // eslint-disable-line @typescript-eslint/no-explicit-any
let onProgress: ((p: number) => void) | undefined;

function get() {
  if (worker) return worker;
  worker = new Worker(new URL('./layout.worker.ts', import.meta.url), { type: 'module' });
  worker.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'progress') onProgress?.(m.p);
    else if (m.id !== undefined) { wait.get(m.id)?.(m); wait.delete(m.id); }
  };
  return worker;
}

type Src = CanvasImageSource & { width: number; height: number };
type Opts = { url?: string; minScore?: number; progress?: (p: number) => void };
type Crop = { x: number; y: number; w: number; h: number };

/** One pass of the model over the page, or over a part of it (crop, 0–1); boxes come back in page coordinates. */
async function detectOnce(src: Src, o: Opts, crop: Crop = { x: 0, y: 0, w: 1, h: 1 }): Promise<LayoutBox[]> {
  const S = 640;
  const c = document.createElement('canvas');
  c.width = S; c.height = S;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.imageSmoothingQuality = 'high';
  const cw = crop.w * src.width, ch = crop.h * src.height;
  x.drawImage(src, crop.x * src.width, crop.y * src.height, cw, ch, 0, 0, S, S);
  const data = x.getImageData(0, 0, S, S).data.buffer;
  onProgress = o.progress;
  const id = ++seq;
  const m = await new Promise<any>((r) => { wait.set(id, r); get().postMessage({ type: 'detect', id, url: o.url ?? LAYOUT_MODEL_URL, data, w: Math.round(cw), h: Math.round(ch) }, [data]); }); // eslint-disable-line @typescript-eslint/no-explicit-any
  if (m.type === 'error') throw new Error(m.message);
  const out: LayoutBox[] = [];
  const min = o.minScore ?? 0.35;
  for (let i = 0; i < m.scores.length; i++) {
    if (m.scores[i] < min) continue;
    const [x0, y0, x1, y1] = m.boxes.slice(i * 4, i * 4 + 4);
    out.push({ label: LABELS[m.labels[i]] ?? 'text', score: m.scores[i], x: crop.x + (x0 / cw) * crop.w, y: crop.y + (y0 / ch) * crop.h, w: ((x1 - x0) / cw) * crop.w, h: ((y1 - y0) / ch) * crop.h });
  }
  return out;
}

/**
 * Boards of soft-washed drawings sometimes come back as one picture over the whole page: at 640 px the
 * model can't tell the drawings apart. Those pages are read again in overlapping tiles.
 */
export const needsTiles = (bs: LayoutBox[]) => {
  const pics = bs.filter((b) => b.label === 'picture' || b.label === 'table' || b.label === 'form');
  return pics.some((b) => b.w * b.h > 0.45) && pics.filter((b) => b.w * b.h <= 0.45).length < 3;
};

/** The model over overlapping tiles (2 across, rows by the page's shape). Boxes cut by a tile's inner edge are dropped: the overlap gives each picture one tile that holds it whole. */
export async function detectTiles(src: Src, o: Opts = {}): Promise<LayoutBox[]> {
  const cols = 2, rows = Math.max(2, Math.round((cols * src.height) / src.width));
  const ov = 0.22;
  const tw = 1 / (cols - (cols - 1) * ov), th = 1 / (rows - (rows - 1) * ov);
  const out: LayoutBox[] = [];
  for (let r = 0; r < rows; r++)
    for (let q = 0; q < cols; q++) {
      const crop = { x: q * tw * (1 - ov), y: r * th * (1 - ov), w: tw, h: th };
      const e = 0.006;
      for (const b of await detectOnce(src, o, crop)) {
        const cut = (q > 0 && b.x < crop.x + e) || (q < cols - 1 && b.x + b.w > crop.x + crop.w - e)
          || (r > 0 && b.y < crop.y + e) || (r < rows - 1 && b.y + b.h > crop.y + crop.h - e);
        if (!cut) out.push(b);
      }
    }
  return out;
}

/** Page pass + tile pass: the tiles' pictures replace the page-sized one when they found several. */
export function mergeTiles(page: LayoutBox[], tiles: LayoutBox[]) {
  const pics = tiles.filter((b) => b.label === 'picture' || b.label === 'table' || b.label === 'form');
  if (pics.length < 3) return page;
  return [...page.filter((b) => !(b.label === 'picture' && b.w * b.h > 0.45)), ...tiles];
}

/** Run the detector on a page. url overrides the model location (dev benchmark uses a local copy). */
export async function detectLayout(src: Src, o: Opts = {}): Promise<LayoutBox[]> {
  const page = await detectOnce(src, o);
  return needsTiles(page) ? mergeTiles(page, await detectTiles(src, o)) : page;
}
