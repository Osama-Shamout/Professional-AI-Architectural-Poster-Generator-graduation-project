import type { Asset, Layout, Settings } from '../types';
import { PAPERS } from '../types';
import type { Doc } from '../editor/model';
import { docSources, paintDoc } from '../editor/paint';
import { blobGet } from './store';
import { paint, type Source } from './render';

export type Format = 'png' | 'jpg' | 'pdf' | 'webp';

export interface ExportOptions {
  /** Print bleed in mm on every side (content is scaled slightly to cover it). */
  bleed: number;
  /** Crop marks in a 10 mm margin around the bleed. */
  marks: boolean;
  quality: number; // 0.5–1 for JPG / WebP / PDF
  transparent: boolean; // PNG / WebP only
  grayscale: boolean;
  file: string;
}
export const DEFAULT_EXPORT: ExportOptions = { bleed: 0, marks: false, quality: 0.93, transparent: false, grayscale: false, file: '' };
const MAX_PIXELS = 120e6;

export function exportSize(s: Settings, dpi: number) {
  const p = PAPERS.find((p) => p.id === s.paper)!;
  const [w, h] = s.landscape ? [p.h, p.w] : [p.w, p.h];
  let px = { w: Math.round((w / 25.4) * dpi), h: Math.round((h / 25.4) * dpi) };
  let effective = dpi;
  if (px.w * px.h > MAX_PIXELS) {
    const k = Math.sqrt(MAX_PIXELS / (px.w * px.h));
    px = { w: Math.round(px.w * k), h: Math.round(px.h * k) };
    effective = Math.round(dpi * k);
  }
  return { mm: { w, h }, px, dpi: effective };
}

async function loadSources(ids: string[], assets: Record<string, Asset>, onStep?: (t: number) => void) {
  const sources: Record<string, Source> = {};
  const unique = [...new Set(ids)].filter((id) => assets[id]);
  let done = 0;
  for (const id of unique) {
    const stored = await blobGet(id);
    // Use the original file for print, the preview when nothing else is available.
    sources[id] = await createImageBitmap(stored?.original ?? (await (await fetch(assets[id].url)).blob()));
    onStep?.((++done / (unique.length + 2)) * 0.9);
  }
  return sources;
}

/** Bleed, crop marks, black & white — then encode and download. */
async function save(content: HTMLCanvasElement, fmt: Format, mm: { w: number; h: number }, file: string, o: ExportOptions) {
  const pxPerMm = content.width / mm.w;
  const bleed = o.bleed * pxPerMm, mark = o.marks ? 10 * pxPerMm : 0, edge = bleed + mark;
  let canvas = content;
  if (edge || o.grayscale) {
    canvas = document.createElement('canvas');
    canvas.width = Math.round(content.width + edge * 2);
    canvas.height = Math.round(content.height + edge * 2);
    const x = canvas.getContext('2d')!;
    if (!o.transparent || fmt === 'jpg' || fmt === 'pdf') { x.fillStyle = '#ffffff'; x.fillRect(0, 0, canvas.width, canvas.height); }
    if (o.grayscale) x.filter = 'grayscale(1)';
    if (bleed) {
      // Scale the artwork up just enough to run into the bleed on every side.
      const k = Math.max((content.width + bleed * 2) / content.width, (content.height + bleed * 2) / content.height);
      const w = content.width * k, h = content.height * k;
      x.drawImage(content, mark + (content.width + bleed * 2 - w) / 2, mark + (content.height + bleed * 2 - h) / 2, w, h);
    } else x.drawImage(content, mark, mark);
    x.filter = 'none';
    if (o.marks) {
      x.strokeStyle = '#000'; x.lineWidth = Math.max(1, 0.25 * pxPerMm);
      const t0 = edge, t1x = edge + content.width, t1y = edge + content.height, len = 6 * pxPerMm, gap = bleed + 2 * pxPerMm;
      const seg = (x0: number, y0: number, x1: number, y1: number) => { x.beginPath(); x.moveTo(x0, y0); x.lineTo(x1, y1); x.stroke(); };
      for (const [cx, cy, sx, sy] of [[t0, t0, -1, -1], [t1x, t0, 1, -1], [t0, t1y, -1, 1], [t1x, t1y, 1, 1]] as const) {
        seg(cx + sx * gap, cy, cx + sx * (gap + len), cy);
        seg(cx, cy + sy * gap, cx, cy + sy * (gap + len));
      }
    }
    content.width = content.height = 0;
  }
  const outMm = { w: mm.w + (o.bleed + (o.marks ? 10 : 0)) * 2, h: mm.h + (o.bleed + (o.marks ? 10 : 0)) * 2 };
  const name = (o.file.trim() || file).replace(/[\/:*?"<>|]+/g, '-');
  if (fmt === 'pdf') {
    const { jsPDF } = await import('jspdf');
    const pdf = new jsPDF({ orientation: outMm.w > outMm.h ? 'landscape' : 'portrait', unit: 'mm', format: [outMm.w, outMm.h], compress: true });
    pdf.addImage(canvas.toDataURL('image/jpeg', o.quality), 'JPEG', 0, 0, outMm.w, outMm.h, undefined, 'FAST');
    pdf.save(`${name}.pdf`);
  } else {
    const type = fmt === 'png' ? 'image/png' : fmt === 'webp' ? 'image/webp' : 'image/jpeg';
    const blob = await new Promise<Blob>((r) => canvas.toBlob((bb) => r(bb!), type, o.quality));
    const el = document.createElement('a');
    el.href = URL.createObjectURL(blob);
    el.download = `${name}.${fmt}`;
    el.click();
    setTimeout(() => URL.revokeObjectURL(el.href), 4000);
  }
  canvas.width = canvas.height = 0;
}

const fileName = (name: string, s: Settings) => `${name.replace(/[^\w؀-ۿ -]+/g, '').trim().replace(/\s+/g, '-') || 'board'}-${s.paper}`;

export async function exportPoster(L: Layout, assets: Record<string, Asset>, s: Settings, card: string, fmt: Format, dpi: number, name: string, onStep?: (t: number) => void, o: ExportOptions = DEFAULT_EXPORT) {
  if (o.transparent && fmt !== 'jpg' && fmt !== 'pdf') L = { ...L, bg: 'rgba(0,0,0,0)' };
  const size = exportSize(s, dpi);
  const sources = await loadSources(L.images.map((b) => b.id), assets, onStep);
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  const crops = Object.fromEntries(Object.values(assets).map((a) => [a.id, a.crop]));
  paint(canvas, L, size.px.w / L.W, { sources, crops, cardColor: card });
  Object.values(sources).forEach((b) => (b as ImageBitmap).close?.());
  onStep?.(0.95);
  await save(canvas, fmt, size.mm, fileName(name, s), o);
  onStep?.(1);
}

export async function exportDoc(doc: Doc, assets: Record<string, Asset>, s: Settings, fmt: Format, dpi: number, name: string, onStep?: (t: number) => void, o: ExportOptions = DEFAULT_EXPORT) {
  if (o.transparent && fmt !== 'jpg' && fmt !== 'pdf') doc = { ...doc, bg: 'rgba(0,0,0,0)' };
  const size = exportSize(s, dpi);
  // Documents from PSD files keep their own proportions.
  const ratio = doc.H / doc.W;
  if (Math.abs(size.mm.h / size.mm.w - ratio) > 0.01) {
    size.mm = { w: size.mm.w, h: Math.round(size.mm.w * ratio) };
    size.px = { w: size.px.w, h: Math.round(size.px.w * ratio) };
  }
  const sources = await loadSources(doc.layers.flatMap((l) => (l.type === 'image' ? [l.asset] : [])), assets, onStep);
  await document.fonts.ready;
  const canvas = document.createElement('canvas');
  paintDoc(canvas, doc, size.px.w / doc.W, { ...sources, ...(await docSources(doc)) });
  Object.values(sources).forEach((b) => (b as ImageBitmap).close?.());
  onStep?.(0.95);
  await save(canvas, fmt, size.mm, fileName(name, s), o);
  onStep?.(1);
}
