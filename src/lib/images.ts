import type { Asset, Kind } from '../types';

const PREVIEW_MAX = 1800;
const THUMB_MAX = 360;

export const uid = () => Math.random().toString(36).slice(2, 10);

export async function decode(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob);
}

export async function scaled(bmp: ImageBitmap, max: number, type = 'image/jpeg', q = 0.9, keepAlpha = false): Promise<Blob> {
  const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * s);
  c.height = Math.round(bmp.height * s);
  const ctx = c.getContext('2d')!;
  if (!keepAlpha) {
    ctx.fillStyle = '#fff'; // JPEG has no alpha: flatten onto paper
    ctx.fillRect(0, 0, c.width, c.height);
  }
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise((res) => c.toBlob((b) => res(b!), type, q));
}

interface Stats { white: number; colorful: number; colors: string[]; edgeWhite: number; alpha: boolean }

function hasAlpha(bmp: ImageBitmap) {
  const c = document.createElement('canvas');
  c.width = Math.min(128, bmp.width); c.height = Math.min(128, bmp.height);
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(bmp, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return true;
  return false;
}

function analyse(bmp: ImageBitmap): Stats {
  const S = 96;
  const s = S / Math.max(bmp.width, bmp.height);
  const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  let white = 0, colorful = 0, edge = 0, edgeN = 0;
  const buckets = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      const isWhite = mn > 232;
      if (isWhite) white++;
      if (mx - mn > 40) colorful++;
      if (x < 3 || y < 3 || x > w - 4 || y > h - 4) { edgeN++; if (isWhite) edge++; }
      if (!isWhite && mx > 25) {
        const key = ((r >> 5) << 6) | ((g >> 5) << 3) | (b >> 5);
        const bk = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
        bk.n++; bk.r += r; bk.g += g; bk.b += b;
        buckets.set(key, bk);
      }
    }
  const n = w * h;
  const colors = [...buckets.values()]
    .sort((a, b) => b.n - a.n)
    .slice(0, 6)
    .filter((b) => b.n > n * 0.02)
    .map((b) => '#' + [b.r, b.g, b.b].map((v) => Math.round(v / b.n).toString(16).padStart(2, '0')).join(''));
  return { white: white / n, colorful: colorful / n, colors, edgeWhite: edge / Math.max(1, edgeN), alpha: hasAlpha(bmp) };
}

/**
 * Bounding box of the actual drawing inside white paper margins.
 * Students' CAD exports usually carry huge empty borders that waste board space.
 */
function contentBox(bmp: ImageBitmap) {
  const S = 480;
  const s = Math.min(1, S / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * s)), h = Math.max(1, Math.round(bmp.height * s));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const rows = new Uint16Array(h), cols = new Uint16Array(w);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      if (Math.min(d[i], d[i + 1], d[i + 2]) < 225) { rows[y]++; cols[x]++; }
    }
  const first = (a: Uint16Array) => a.findIndex((v) => v >= 2);
  const last = (a: Uint16Array) => a.length - 1 - [...a].reverse().findIndex((v) => v >= 2);
  const x0 = first(cols), y0 = first(rows);
  if (x0 < 0 || y0 < 0) return null;
  const x1 = last(cols), y1 = last(rows);
  const pad = Math.max(w, h) * 0.02;
  const box = {
    x: Math.max(0, (x0 - pad) / s), y: Math.max(0, (y0 - pad) / s),
    w: 0, h: 0,
  };
  box.w = Math.min(bmp.width, (x1 + 1 + pad) / s) - box.x;
  box.h = Math.min(bmp.height, (y1 + 1 + pad) / s) - box.y;
  // Only worth it when it removes a meaningful margin.
  if (box.w * box.h > bmp.width * bmp.height * 0.93) return null;
  return { x: Math.round(box.x), y: Math.round(box.y), w: Math.round(box.w), h: Math.round(box.h) };
}

const NAME_HINTS: [RegExp, Kind][] = [
  [/logo|emblem|crest|شعار/i, 'logo'],
  [/site|master|context|موقع/i, 'site'],
  [/sec(tion)?|cut|مقطع/i, 'section'],
  [/elev|facade|façade|واجه/i, 'elevation'],
  [/plan|floor|level|ground|مسقط/i, 'plan'],
  [/diag|concept|idea|massing|evolution|فكرة/i, 'diagram'],
  [/sketch|hand|draw|اسكتش|رسم/i, 'sketch'],
  [/render|3d|view|persp|shot|interior|exterior|visual|منظور/i, 'render'],
];

export function guessKind(name: string, st: Stats, w: number, h: number): Kind {
  for (const [re, k] of NAME_HINTS) if (re.test(name)) return k;
  const ar = w / h;
  if (Math.max(w, h) < 700 && st.white > 0.35 && ar > 0.5 && ar < 2) return 'logo';
  const lineWork = st.white > 0.55 && st.colorful < 0.18 && st.edgeWhite > 0.7;
  if (!lineWork) return st.colorful < 0.05 && st.white > 0.3 ? 'sketch' : 'render';
  if (ar > 1.9) return 'section';
  if (ar > 1.45) return 'elevation';
  return 'plan';
}

export const DEFAULT_CAPTIONS: Record<Kind, string> = {
  render: '3D View',
  sketch: 'Sketch',
  site: 'Site Plan',
  plan: 'Floor Plan',
  section: 'Section',
  elevation: 'Elevation',
  diagram: 'Concept Diagram',
  logo: '',
};

const AR_CAPTIONS: Record<Kind, string> = {
  render: 'منظور ثلاثي الأبعاد', sketch: 'اسكتش', site: 'مخطط الموقع', plan: 'المسقط الأفقي',
  section: 'مقطع', elevation: 'الواجهة', diagram: 'دياجرام الفكرة', logo: '',
};

export function autoCaptions(assets: Asset[], ar = false): Record<string, string> {
  if (ar) return autoCaptionsAr(assets);
  // "Section A-A", "Section B-B", "Ground Floor Plan", "First Floor Plan"…
  const counts: Partial<Record<Kind, number>> = {};
  const totals: Partial<Record<Kind, number>> = {};
  for (const a of assets) totals[a.kind] = (totals[a.kind] ?? 0) + 1;
  const floors = ['Ground Floor Plan', 'First Floor Plan', 'Second Floor Plan', 'Third Floor Plan', 'Fourth Floor Plan', 'Roof Plan'];
  const sides = ['North Elevation', 'South Elevation', 'East Elevation', 'West Elevation'];
  const out: Record<string, string> = {};
  for (const a of assets) {
    const i = (counts[a.kind] = (counts[a.kind] ?? 0) + 1) - 1;
    if (a.caption.trim()) { out[a.id] = a.caption; continue; }
    const many = (totals[a.kind] ?? 0) > 1;
    let caption = DEFAULT_CAPTIONS[a.kind];
    if (a.kind === 'plan') caption = many ? floors[i] ?? `Plan ${i + 1}` : 'Floor Plan';
    if (a.kind === 'section') { const L = String.fromCharCode(65 + i); caption = `Section ${L}-${L}`; }
    if (a.kind === 'elevation') caption = many ? sides[i] ?? `Elevation ${i + 1}` : 'Elevation';
    if ((a.kind === 'render' || a.kind === 'diagram' || a.kind === 'sketch') && many) caption = `${caption} ${String(i + 1).padStart(2, '0')}`;
    out[a.id] = caption;
  }
  return out;
}

/**
 * Import an image. `raw` keeps it exactly as given (PSD layers, template crops):
 * no margin trimming, so positions stay pixel-exact.
 */
export async function importFile(file: Blob, name: string, opts: { raw?: boolean } = {}): Promise<{ asset: Asset; original: Blob; preview: Blob; thumbBlob: Blob }> {
  let bmp = await decode(file);
  const st = analyse(bmp);
  const kind = guessKind(name, st, bmp.width, bmp.height);
  const png = kind !== 'render' || st.alpha;
  let original = file;
  const box = !opts.raw && !st.alpha && st.edgeWhite > 0.8 ? contentBox(bmp) : null;
  if (box) {
    const cropped = await createImageBitmap(bmp, box.x, box.y, box.w, box.h);
    bmp.close();
    bmp = cropped;
    original = await scaled(bmp, Infinity, png ? 'image/png' : 'image/jpeg', 0.95);
  }
  const preview = await scaled(bmp, PREVIEW_MAX, png ? 'image/png' : 'image/jpeg', 0.9, st.alpha);
  const thumbBlob = await scaled(bmp, THUMB_MAX, st.alpha ? 'image/png' : 'image/jpeg', 0.8, st.alpha);
  const asset: Asset = {
    id: uid(),
    name: name.replace(/\.[a-z0-9]+$/i, ''),
    kind,
    w: bmp.width,
    h: bmp.height,
    url: URL.createObjectURL(preview),
    thumb: URL.createObjectURL(thumbBlob),
    white: st.white,
    colors: st.colors,
    caption: '',
  };
  bmp.close();
  return { asset, original, preview, thumbBlob };
}

function autoCaptionsAr(assets: Asset[]): Record<string, string> {
  const counts: Partial<Record<Kind, number>> = {};
  const totals: Partial<Record<Kind, number>> = {};
  for (const a of assets) totals[a.kind] = (totals[a.kind] ?? 0) + 1;
  const floors = ['مسقط الطابق الأرضي', 'مسقط الطابق الأول', 'مسقط الطابق الثاني', 'مسقط الطابق الثالث', 'مسقط الطابق الرابع', 'مسقط السطح'];
  const sides = ['الواجهة الشمالية', 'الواجهة الجنوبية', 'الواجهة الشرقية', 'الواجهة الغربية'];
  const letters = ['أ', 'ب', 'ج', 'د', 'هـ', 'و'];
  const out: Record<string, string> = {};
  for (const a of assets) {
    const i = (counts[a.kind] = (counts[a.kind] ?? 0) + 1) - 1;
    if (a.caption.trim()) { out[a.id] = a.caption; continue; }
    const many = (totals[a.kind] ?? 0) > 1;
    let c = AR_CAPTIONS[a.kind];
    if (a.kind === 'plan') c = many ? floors[i] ?? `مسقط ${i + 1}` : c;
    if (a.kind === 'section') { const L = letters[i] ?? String(i + 1); c = `مقطع ${L}-${L}`; }
    if (a.kind === 'elevation') c = many ? sides[i] ?? `واجهة ${i + 1}` : c;
    if ((a.kind === 'render' || a.kind === 'diagram' || a.kind === 'sketch') && many) c = `${c} ${i + 1}`;
    out[a.id] = c;
  }
  return out;
}
