import type { FontPair, Theme } from '../types';
import { themeFromPalette } from './palettes';

export const THEMES: Theme[] = [
  { id: 'gallery', name: 'Gallery', bg: '#ffffff', ink: '#111111', muted: '#6b6b6b', accent: '#ff5a36', rule: '#111111', card: '#ffffff', dark: false },
  { id: 'paper', name: 'Paper', bg: '#f3efe7', ink: '#1d1b18', muted: '#7a7368', accent: '#b4532a', rule: '#1d1b18', card: '#fbf9f4', dark: false },
  { id: 'concrete', name: 'Concrete', bg: '#dcdcd8', ink: '#161616', muted: '#5d5d5a', accent: '#2f5bff', rule: '#161616', card: '#ececea', dark: false },
  { id: 'sage', name: 'Sage', bg: '#e3e7dc', ink: '#1f2a1f', muted: '#5d6b5a', accent: '#3d6b3a', rule: '#1f2a1f', card: '#f1f3ec', dark: false },
  { id: 'terracotta', name: 'Terracotta', bg: '#efe1d4', ink: '#2b1a12', muted: '#80604e', accent: '#c4552d', rule: '#2b1a12', card: '#f7eee6', dark: false },
  { id: 'charcoal', name: 'Charcoal', bg: '#161616', ink: '#f4f4f2', muted: '#9a9a96', accent: '#ff5a36', rule: '#f4f4f2', card: '#222222', dark: true },
  { id: 'blueprint', name: 'Blueprint', bg: '#0f2a4a', ink: '#eaf2ff', muted: '#8fb0d8', accent: '#ffd23f', rule: '#eaf2ff', card: '#163659', dark: true },
  { id: 'night', name: 'Midnight', bg: '#0c0d10', ink: '#ffffff', muted: '#8a8f99', accent: '#7cf2c9', rule: '#ffffff', card: '#17191e', dark: true },
];

export const FONTS: FontPair[] = [
  { id: 'swiss', name: 'Swiss', display: 'Inter Tight', displayWeight: 800, body: 'Inter', bodyWeight: 400, tracking: -0.035 },
  { id: 'editorial', name: 'Editorial', display: 'Playfair Display', displayWeight: 700, body: 'Inter', bodyWeight: 400, tracking: -0.02 },
  { id: 'geometric', name: 'Geometric', display: 'Josefin Sans', displayWeight: 700, body: 'Josefin Sans', bodyWeight: 400, upperTitle: true, tracking: 0.02 },
  { id: 'grotesk', name: 'Grotesk', display: 'Space Grotesk', displayWeight: 700, body: 'Space Grotesk', bodyWeight: 400, tracking: -0.03 },
  { id: 'technical', name: 'Technical', display: 'IBM Plex Mono', displayWeight: 600, body: 'IBM Plex Sans', bodyWeight: 400, upperTitle: true, tracking: -0.01 },
  { id: 'classic', name: 'Classic', display: 'Cormorant Garamond', displayWeight: 700, body: 'Inter', bodyWeight: 300, italicTitle: true, tracking: -0.01 },
  { id: 'wide', name: 'Wide', display: 'Archivo', displayWeight: 800, body: 'Archivo', bodyWeight: 400, tracking: -0.03 },
  { id: 'syne', name: 'Syne', display: 'Syne', displayWeight: 800, body: 'Manrope', bodyWeight: 400, tracking: -0.03 },
  { id: 'bricolage', name: 'Bricolage', display: 'Bricolage Grotesque', displayWeight: 800, body: 'Inter', bodyWeight: 400, tracking: -0.035 },
  { id: 'unbounded', name: 'Unbounded', display: 'Unbounded', displayWeight: 700, body: 'Manrope', bodyWeight: 400, tracking: -0.03 },
  { id: 'poster', name: 'Poster', display: 'Bebas Neue', displayWeight: 400, body: 'Barlow', bodyWeight: 400, upperTitle: true, tracking: 0.01 },
  { id: 'oswald', name: 'Condensed', display: 'Oswald', displayWeight: 600, body: 'Barlow', bodyWeight: 400, upperTitle: true, tracking: 0 },
  { id: 'dmserif', name: 'DM Serif', display: 'DM Serif Display', displayWeight: 400, body: 'DM Sans', bodyWeight: 400, tracking: -0.015 },
  { id: 'fraunces', name: 'Fraunces', display: 'Fraunces', displayWeight: 700, body: 'Work Sans', bodyWeight: 400, tracking: -0.025 },
  { id: 'instrument', name: 'Instrument', display: 'Instrument Serif', displayWeight: 400, body: 'Inter', bodyWeight: 400, italicTitle: true, tracking: -0.02 },
  { id: 'baskerville', name: 'Baskerville', display: 'Libre Baskerville', displayWeight: 700, body: 'Work Sans', bodyWeight: 400, tracking: -0.02 },
  // Arabic pairs: both faces carry their own Arabic letters.
  { id: 'kufi', name: 'Reem Kufi', display: 'Reem Kufi', displayWeight: 700, body: 'Cairo', bodyWeight: 400, tracking: 0, arabic: true },
  { id: 'cairo', name: 'Cairo', display: 'Cairo', displayWeight: 800, body: 'Cairo', bodyWeight: 400, tracking: -0.01, arabic: true },
  { id: 'tajawal', name: 'Tajawal', display: 'Tajawal', displayWeight: 800, body: 'Tajawal', bodyWeight: 400, tracking: -0.01, arabic: true },
  { id: 'messiri', name: 'El Messiri', display: 'El Messiri', displayWeight: 700, body: 'Almarai', bodyWeight: 400, tracking: 0, arabic: true },
  { id: 'amiri', name: 'Amiri', display: 'Amiri', displayWeight: 700, body: 'Amiri', bodyWeight: 400, tracking: 0, arabic: true },
  { id: 'lalezar', name: 'Lalezar', display: 'Lalezar', displayWeight: 400, body: 'Tajawal', bodyWeight: 400, tracking: 0, arabic: true },
  { id: 'changa', name: 'Changa', display: 'Changa', displayWeight: 700, body: 'Readex Pro', bodyWeight: 400, tracking: -0.01, arabic: true },
  { id: 'ruqaa', name: 'Aref Ruqaa', display: 'Aref Ruqaa', displayWeight: 700, body: 'Almarai', bodyWeight: 400, tracking: 0, arabic: true },
];

/** Every family the app offers (editor font menu, PSD matching). */
export const FONT_FAMILIES = [...new Set(FONTS.flatMap((f) => [f.display, f.body]).concat(['IBM Plex Sans Arabic']))];

const ARABIC = "'IBM Plex Sans Arabic'";
export const stack = (family: string) => `'${family}', ${ARABIC}, sans-serif`;

export const themeById = (id: string): Theme => {
  if (id.startsWith('pal:')) return themeFromPalette(parseInt(id.slice(4)), id.endsWith('d'));
  return THEMES.find((t) => t.id === id) ?? THEMES[0];
};
export const fontsById = (id: string): FontPair => {
  // Uploaded fonts: "custom:Family" uses that family for titles and text.
  if (id.startsWith('custom:')) {
    const fam = id.slice(7);
    return { id, name: fam, display: fam, displayWeight: 700, body: fam, bodyWeight: 400, tracking: -0.02 };
  }
  return FONTS.find((f) => f.id === id) ?? FONTS[0];
};

/** Every font face the layout engine can ask for – loaded before measuring. */
export function fontFaces(f: FontPair): string[] {
  return [
    `${f.italicTitle ? 'italic ' : ''}${f.displayWeight} 40px '${f.display}'`,
    `${f.bodyWeight} 40px '${f.body}'`,
    `600 40px '${f.body}'`,
    `400 40px 'IBM Plex Sans Arabic'`,
    `600 40px 'IBM Plex Sans Arabic'`,
  ];
}

export function luminance(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** A theme built from colours sampled out of the student's own renders. */
export function themeFromColors(colors: string[]): Theme | null {
  if (colors.length < 2) return null;
  const sorted = [...colors].sort((a, b) => luminance(b) - luminance(a));
  const light = sorted[0];
  const accent = [...colors].sort((a, b) => saturation(b) - saturation(a))[0];
  const bg = mix(light, '#ffffff', 0.55);
  return {
    id: 'auto', name: 'From renders', bg, ink: '#151515', muted: '#666666',
    accent: luminance(accent) > 0.6 ? mix(accent, '#000000', 0.4) : accent,
    rule: '#151515', card: mix(bg, '#ffffff', 0.5), dark: false,
  };
}

function rgb(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
export function saturation(hex: string) {
  const [r, g, b] = rgb(hex);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
  return mx === 0 ? 0 : (mx - mn) / mx;
}
export function mix(a: string, b: string, t: number) {
  const A = rgb(a), B = rgb(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
}
