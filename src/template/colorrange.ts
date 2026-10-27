// "Colour range" controls for layout copy, like Photoshop's Select ▸ Color Range: the
// student picks the background colour(s) and tunes fuzziness; the layout engine does the
// rest (hysteresis, shadow removal, type-aware grouping, gutter and seam splitting).
import type { Region } from './detect';
import { autoColors, contentMask, findPictures, type RGB } from './engine';
import { DEFAULT_SMOOTH } from './poly';

export type { RGB };
export interface RangeParams {
  colors: RGB[];
  /** Colour distance still counted as background — Photoshop's "Fuzziness". 0 = automatic. */
  fuzz: number;
  /** How far broken strokes of a drawing are joined (share of width). */
  join: number;
  /** Smallest kept element (share of the page). */
  speck: number;
  /** Edge smoothness of free outlines, 0–1. */
  smooth: number;
}
export const DEFAULT_RANGE: Omit<RangeParams, 'colors'> = { fuzz: 0, join: 0.006, speck: 0.0005, smooth: DEFAULT_SMOOTH };

export interface Raster { data: Uint8ClampedArray; L: Float32Array; W: number; H: number }

/** The poster at the engine's working size. */
export function rasterOf(src: CanvasImageSource & { width: number; height: number }, max = 1100): Raster {
  const k = Math.min(1, max / src.width);
  const W = Math.round(src.width * k), H = Math.round(src.height * k);
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.drawImage(src, 0, 0, W, H);
  const data = x.getImageData(0, 0, W, H).data;
  const L = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) L[i] = 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2];
  return { data, L, W, H };
}

/** Average colour around a point (0–1 coords), like an eyedropper with a 5×5 sample. */
export function sampleColor(r: Raster, u: number, v: number): RGB {
  const cx = Math.round(u * (r.W - 1)), cy = Math.round(v * (r.H - 1));
  let R = 0, G = 0, B = 0, n = 0;
  for (let y = Math.max(0, cy - 2); y <= Math.min(r.H - 1, cy + 2); y++)
    for (let x = Math.max(0, cx - 2); x <= Math.min(r.W - 1, cx + 2); x++) { const i = (y * r.W + x) * 4; R += r.data[i]; G += r.data[i + 1]; B += r.data[i + 2]; n++; }
  return [Math.round(R / n), Math.round(G / n), Math.round(B / n)];
}

/** Paper colour(s) and the automatic fuzziness for this poster. */
export function guessRange(r: Raster): { colors: RGB[]; fuzz: number } {
  const colors = autoColors(r.data, r.W, r.H);
  return { colors, fuzz: Math.round(contentMask(r.data, r.L, r.W, r.H, [], { colors }).fuzz) };
}

const textBoxes = (r: Raster, texts: Region[]) => {
  const pad = Math.max(2, Math.round(r.W * 0.004));
  return texts.map((t) => ({ x0: Math.max(0, Math.floor(t.x * r.W) - pad), y0: Math.max(0, Math.floor(t.y * r.H) - pad), x1: Math.min(r.W - 1, Math.ceil((t.x + t.w) * r.W) + pad), y1: Math.min(r.H - 1, Math.ceil((t.y + t.h) * r.H) + pad) }));
};

/** Live preview: background tinted red, content left clear (Photoshop quick-mask look). */
export function previewImage(r: Raster, p: RangeParams, texts: Region[] = []): ImageData {
  const { fg } = contentMask(r.data, r.L, r.W, r.H, textBoxes(r, texts), { colors: p.colors, fuzz: p.fuzz || undefined });
  const img = new ImageData(r.W, r.H);
  for (let i = 0; i < fg.length; i++) {
    if (fg[i]) continue;
    img.data[i * 4] = 255; img.data[i * 4 + 1] = 40; img.data[i * 4 + 2] = 60; img.data[i * 4 + 3] = 120;
  }
  return img;
}

/** Selection → picture areas (text stays as found by OCR). */
export function rangeRegions(r: Raster, p: RangeParams, texts: Region[]): Region[] {
  const rid = () => Math.random().toString(36).slice(2, 9);
  const res = findPictures(r.data, r.L, r.W, r.H, textBoxes(r, texts), { colors: p.colors, fuzz: p.fuzz || undefined, join: p.join, speck: p.speck, smooth: p.smooth });
  return res.shapes.map(({ kind: _k, ...s }) => ({ id: rid(), type: 'image' as const, ...s }));
}
