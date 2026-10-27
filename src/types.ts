export type Kind =
  | 'render'
  | 'sketch'
  | 'site'
  | 'plan'
  | 'section'
  | 'elevation'
  | 'diagram'
  | 'logo';

export const KINDS: Kind[] = ['render', 'site', 'plan', 'section', 'elevation', 'diagram', 'sketch', 'logo'];

/** Drawings are line work on white paper: never cropped, can blend into the sheet. */
export const isDrawing = (k: Kind) => k === 'site' || k === 'plan' || k === 'section' || k === 'elevation' || k === 'diagram';

export interface Asset {
  id: string;
  name: string;
  kind: Kind;
  w: number;
  h: number;
  /** Object URL of the downscaled preview (≤ 1800px). */
  url: string;
  /** Object URL of a tiny thumbnail for lists / layout variants. */
  thumb: string;
  /** Fraction of near-white pixels – used for drawing detection & blending. */
  white: number;
  colors: string[];
  caption: string;
  hero?: boolean;
  /** Cover-mode crop: zoom ≥ 1, focal offset in [-1, 1]. */
  crop?: { zoom: number; x: number; y: number };
  fit?: 'auto' | 'contain' | 'cover';
}

export interface Content {
  title: string;
  subtitle: string;
  concept: string;
  description: string;
  student: string;
  supervisor: string;
  university: string;
  course: string;
  year: string;
  brief: string;
}

export type PaperId = 'A0' | 'A1' | 'A2' | 'A3' | 'IG';
export interface Paper { id: PaperId; label: string; w: number; h: number }
export const PAPERS: Paper[] = [
  { id: 'A0', label: 'A0', w: 841, h: 1189 },
  { id: 'A1', label: 'A1', w: 594, h: 841 },
  { id: 'A2', label: 'A2', w: 420, h: 594 },
  { id: 'A3', label: 'A3', w: 297, h: 420 },
  { id: 'IG', label: 'Portfolio 4:5', w: 216, h: 270 },
];

export type Family = 'classic' | 'sidebar' | 'bold' | 'mosaic' | 'learned';

export interface Settings {
  paper: PaperId;
  landscape: boolean;
  theme: string;
  fonts: string;
  family: Family;
  seed: number;
  /** For the learned family: index into templates. */
  template: number;
  density: number; // 0.6 – 1.4, scales margins/gutters
  captions: boolean;
  textScale: number; // 0.7 – 1.4
  drawingMode: 'auto' | 'card' | 'blend' | 'invert';
  accent?: string;
}

export interface Project {
  version: 1;
  content: Content;
  settings: Settings;
  order: string[]; // asset ids, in layout order
  /** Free-edit layer document; present once the student switches to the editor. */
  doc?: import('./editor/model').Doc;
  mode?: 'auto' | 'edit';
}

/* ---------- layout output ---------- */

export interface TextLine { text: string; w: number }
export interface TextRun {
  role: 'title' | 'subtitle' | 'concept' | 'body' | 'label' | 'credit' | 'caption' | 'index';
  x: number; y: number; w: number;
  size: number; lh: number; weight: number; family: string;
  color: string; italic?: boolean; upper?: boolean; tracking?: number;
  align: 'left' | 'right' | 'center';
  rtl?: boolean;
  lines: TextLine[];
  field?: keyof Content | `caption:${string}`;
}

export interface ImageBox {
  type: 'image';
  id: string; // asset id
  x: number; y: number; w: number; h: number;
  fit: 'contain' | 'cover';
  treatment: 'none' | 'card' | 'blend' | 'invert';
}

export interface RectBox {
  type: 'rect';
  key: string;
  x: number; y: number; w: number; h: number;
  fill?: string; stroke?: string; strokeW?: number;
  gradient?: [string, string];
}

export interface Layout {
  W: number; H: number;
  bg: string;
  rects: RectBox[];
  images: ImageBox[];
  texts: (TextRun & { key: string })[];
}

export interface Theme {
  id: string;
  name: string;
  bg: string;
  ink: string;
  muted: string;
  accent: string;
  rule: string;
  card: string;
  dark: boolean;
}

export interface FontPair {
  id: string;
  name: string;
  display: string;
  displayWeight: number;
  body: string;
  bodyWeight: number;
  upperTitle?: boolean;
  italicTitle?: boolean;
  tracking: number;
  /** Made for Arabic (its own Arabic letters, not the fallback). */
  arabic?: boolean;
}
