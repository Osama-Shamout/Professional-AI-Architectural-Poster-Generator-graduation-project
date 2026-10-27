// Student-uploaded fonts (.ttf / .otf / .woff / .woff2), kept in IndexedDB and
// registered with the FontFace API so both the editor and the print export use them.
import { useEffect, useState } from 'react';
import { kvGet, kvSet } from './store';
import { clearMeasureCache } from './text';

interface FontRec { family: string; weight: string; style: string; file: Blob; fileName: string }

let families: string[] = [];
const EVENT = 'atelier-fonts';

export const customFontNames = () => families;

const WEIGHTS: [RegExp, string][] = [
  [/thin|hairline/i, '100'], [/extra-?light|ultra-?light/i, '200'], [/light/i, '300'], [/medium/i, '500'],
  [/semi-?bold|demi/i, '600'], [/extra-?bold|ultra-?bold/i, '800'], [/black|heavy/i, '900'], [/bold/i, '700'],
];

/** "Montserrat-SemiBoldItalic.ttf" → { family: "Montserrat", weight: "600", style: "italic" } */
function parseName(fileName: string) {
  const base = fileName.replace(/\.(ttf|otf|woff2?)$/i, '');
  const [fam, ...rest] = base.split(/[-_]/);
  const tail = rest.join(' ');
  const weight = WEIGHTS.find(([re]) => re.test(tail))?.[1] ?? '400';
  const style = /italic|oblique/i.test(tail) ? 'italic' : 'normal';
  const family = fam.replace(/([a-z])([A-Z])/g, '$1 $2').trim() || base;
  return { family, weight, style };
}

async function register(r: FontRec) {
  const face = new FontFace(r.family, await r.file.arrayBuffer(), { weight: r.weight, style: r.style });
  await face.load();
  document.fonts.add(face);
}

function publish(list: FontRec[]) {
  families = [...new Set(list.map((r) => r.family))].sort();
  clearMeasureCache();
  window.dispatchEvent(new Event(EVENT));
}

export async function loadCustomFonts() {
  const list = (await kvGet<FontRec[]>('fonts')) ?? [];
  await Promise.all(list.map((r) => register(r).catch((e) => console.warn('Font failed', r.fileName, e))));
  publish(list);
}

export async function addFontFiles(files: File[]): Promise<{ added: string[]; failed: string[] }> {
  const list = (await kvGet<FontRec[]>('fonts')) ?? [];
  const added: string[] = [], failed: string[] = [];
  for (const f of files) {
    if (!/\.(ttf|otf|woff2?)$/i.test(f.name)) { failed.push(f.name); continue; }
    const rec: FontRec = { ...parseName(f.name), file: f, fileName: f.name };
    try {
      await register(rec);
      const i = list.findIndex((r) => r.family === rec.family && r.weight === rec.weight && r.style === rec.style);
      if (i >= 0) list[i] = rec; else list.push(rec);
      added.push(rec.family);
    } catch { failed.push(f.name); }
  }
  await kvSet('fonts', list);
  publish(list);
  return { added: [...new Set(added)], failed };
}

export async function removeFontFamily(family: string) {
  const list = ((await kvGet<FontRec[]>('fonts')) ?? []).filter((r) => r.family !== family);
  await kvSet('fonts', list);
  for (const face of [...document.fonts]) if (face.family.replace(/"/g, '') === family) document.fonts.delete(face);
  publish(list);
}

/** React hook: the uploaded font families, live. */
export function useCustomFonts() {
  const [list, setList] = useState(families);
  useEffect(() => {
    const h = () => setList([...families]);
    window.addEventListener(EVENT, h);
    return () => window.removeEventListener(EVENT, h);
  }, []);
  return list;
}
