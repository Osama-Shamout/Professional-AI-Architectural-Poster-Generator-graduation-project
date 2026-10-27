// 992 community palettes (nice-color-palettes, MIT — from ColourLovers) turned into board themes.
import RAW from 'nice-color-palettes/1000.json';
import type { Theme } from '../types';
import type { Palette } from '../presets/kit';

export const RAW_PALETTES = RAW as string[][];

const rgb = (h: string) => { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
const lum = (h: string) => {
  const c = rgb(h).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
};
const sat = (h: string) => { const [r, g, b] = rgb(h); const mx = Math.max(r, g, b), mn = Math.min(r, g, b); return mx ? (mx - mn) / mx : 0; };
const mix = (a: string, b: string, t: number) => { const A = rgb(a), B = rgb(b); return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join(''); };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };

/** Turn 5 colours into a readable board palette (light or dark). */
export function paletteFrom(cols: string[], dark = false): Palette {
  const byL = [...cols].sort((a, b) => lum(b) - lum(a));
  const accent = [...cols].sort((a, b) => sat(b) * (1 - Math.abs(lum(b) - 0.35)) - sat(a) * (1 - Math.abs(lum(a) - 0.35)))[0];
  let bg = dark ? mix(byL[byL.length - 1], '#000000', 0.55) : mix(byL[0], '#ffffff', 0.55);
  let ink = dark ? mix(byL[0], '#ffffff', 0.6) : mix(byL[byL.length - 1], '#000000', 0.55);
  if (contrast(bg, ink) < 7) ink = dark ? '#f4f2ee' : '#151515';
  let acc = accent;
  if (contrast(acc, bg) < 2.6) acc = dark ? mix(acc, '#ffffff', 0.35) : mix(acc, '#000000', 0.35);
  const panel = dark ? mix(byL[0], '#ffffff', 0.2) : mix(byL[byL.length - 1], '#000000', 0.25);
  const panelInk = contrast(panel, '#ffffff') > contrast(panel, '#111111') ? '#ffffff' : '#111111';
  return { bg, ink, muted: mix(ink, bg, 0.42), accent: acc, soft: dark ? mix(bg, '#ffffff', 0.08) : mix(byL[1], bg, 0.55), panel, panelInk };
}

export function themeFromPalette(i: number, dark = false): Theme {
  const p = paletteFrom(RAW_PALETTES[i % RAW_PALETTES.length], dark);
  return { id: `pal:${i}${dark ? 'd' : ''}`, name: `Palette ${i + 1}`, bg: p.bg, ink: p.ink, muted: p.muted, accent: p.accent, rule: p.ink, card: dark ? p.soft : mix(p.bg, '#ffffff', 0.6), dark };
}
