// Photoshop (.psd) import: layers, groups, editable text, masks, clipping, opacity, blend modes.
import { readPsd, type Layer as PsdLayer } from 'ag-psd';
import type { Asset } from '../types';
import type { Blend, Doc, Layer, TextLayer } from './model';
import { newImage, newText } from './model';
import { uid } from '../lib/images';
import { measure } from '../lib/text';
import { FONT_FAMILIES } from '../lib/styles';

const BLEND: Partial<Record<string, Blend>> = {
  normal: 'normal', multiply: 'multiply', screen: 'screen', overlay: 'overlay', darken: 'darken',
  lighten: 'lighten', 'soft light': 'soft-light', difference: 'difference', luminosity: 'luminosity',
};

const KNOWN_FONTS = FONT_FAMILIES;

/** Map a Photoshop PostScript font name ("Montserrat-Bold") to a family we can render. */
function mapFont(ps: string | undefined, custom: string[]) {
  const name = (ps ?? '').replace(/[-_](Regular|Bold|Light|Medium|SemiBold|Black|Italic|Thin|ExtraBold|Heavy|Book)+$/i, '').replace(/([a-z])([A-Z])/g, '$1 $2');
  const all = [...custom, ...KNOWN_FONTS];
  const hit = all.find((f) => f.toLowerCase().replace(/\s/g, '') === name.toLowerCase().replace(/\s/g, ''));
  if (hit) return hit;
  if (/arab|naskh|kufi|cairo|tajawal|almarai/i.test(ps ?? '')) return 'IBM Plex Sans Arabic';
  if (/serif|times|garamond|georgia|didot|bodoni|playfair/i.test(ps ?? '')) return 'Playfair Display';
  if (/mono|courier|consol/i.test(ps ?? '')) return 'IBM Plex Mono';
  return 'Inter';
}
const weightOf = (ps = '') => /black|heavy/i.test(ps) ? 900 : /extrabold/i.test(ps) ? 800 : /bold/i.test(ps) ? 700 : /semibold|demi/i.test(ps) ? 600 : /medium/i.test(ps) ? 500 : /light|thin/i.test(ps) ? 300 : 400;

function colorOf(c: any): string {
  if (!c) return '#111111';
  const r = 'fr' in c ? c.fr * 255 : c.r, g = 'fg' in c ? c.fg * 255 : c.g, b = 'fb' in c ? c.fb * 255 : c.b;
  return '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, Math.round(v ?? 0))).toString(16).padStart(2, '0')).join('');
}

const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));

/** Grey-scale PSD layer mask → alpha mask covering the layer's own bounds. */
function maskBitmap(l: PsdLayer, W: number, H: number) {
  const m = l.mask;
  if (!m?.canvas || m.disabled) return undefined;
  const c = document.createElement('canvas');
  c.width = Math.max(1, W); c.height = Math.max(1, H);
  const x = c.getContext('2d')!;
  const def = m.defaultColor ?? 0;
  x.fillStyle = `rgb(${def},${def},${def})`;
  x.fillRect(0, 0, W, H);
  x.drawImage(m.canvas, (m.left ?? 0) - (l.left ?? 0), (m.top ?? 0) - (l.top ?? 0));
  const d = x.getImageData(0, 0, W, H);
  for (let i = 0; i < d.data.length; i += 4) { d.data[i + 3] = d.data[i]; d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; }
  x.putImageData(d, 0, 0);
  return c.toDataURL('image/png');
}

export async function importPsd(
  file: Blob,
  addImage: (blob: Blob, name: string) => Promise<Asset>,
  customFonts: string[] = [],
  onStep?: (t: number) => void,
): Promise<{ doc: Doc; warnings: string[] }> {
  const psd = readPsd(await file.arrayBuffer(), { skipThumbnail: true });
  const k = 1000 / Math.min(psd.width, psd.height);
  const layers: Layer[] = [];
  const groups: Doc['groups'] = {};
  const warnings: string[] = [];

  const flat: { l: PsdLayer; groupId?: string; hidden: boolean }[] = [];
  const walk = (list: PsdLayer[] | undefined, groupId: string | undefined, hidden: boolean) => {
    for (const l of list ?? []) {
      if (l.children) {
        const gid = uid();
        groups![gid] = { name: l.name || 'Group' };
        walk(l.children, gid, hidden || !!l.hidden);
      } else flat.push({ l, groupId, hidden: hidden || !!l.hidden });
    }
  };
  walk(psd.children, undefined, false);

  let done = 0;
  for (const { l, groupId, hidden } of flat) {
    onStep?.(++done / (flat.length + 1));
    const left = l.left ?? 0, top = l.top ?? 0;
    const w = (l.right ?? 0) - left, h = (l.bottom ?? 0) - top;
    const common = {
      name: l.name || 'Layer', visible: !hidden, opacity: l.opacity ?? 1,
      blend: BLEND[l.blendMode ?? 'normal'] ?? 'normal', clip: !!l.clipping, groupId,
    };
    if (l.blendMode && !BLEND[l.blendMode] && l.blendMode !== 'pass through') warnings.push(`${l.name}: blend "${l.blendMode}" → normal`);

    if (l.text?.text) {
      const st = l.text.style ?? {};
      const scale = l.text.transform ? Math.hypot(l.text.transform[2], l.text.transform[3]) : 1;
      const ps = st.font?.name;
      const size = (st.fontSize ?? 24) * scale * k;
      const family = mapFont(ps, customFonts), weight = st.fauxBold ? 700 : weightOf(ps);
      const text = l.text.text.replace(/\r/g, '\n');
      // Fonts differ slightly from Photoshop's: never let the box be narrower than the longest line.
      const natural = Math.max(...text.split('\n').map((ln) => measure(ln, size, weight, family))) + size * 0.2;
      const tf = l.text.transform;
      const x0 = l.left !== undefined && w > 0 ? left * k : (tf?.[4] ?? 0) * k;
      const y0 = l.top !== undefined && h > 0 ? top * k : ((tf?.[5] ?? 0) - (st.fontSize ?? 24) * scale * 0.85) * k;
      const t: TextLayer = {
        ...newText(x0, y0, text, size, family, colorOf(st.fillColor)),
        ...common,
        w: Math.max(natural, w * k * 1.04),
        weight,
        italic: !!st.fauxItalic || /italic/i.test(ps ?? ''),
        lh: st.leading && st.fontSize ? Math.max(0.8, st.leading / st.fontSize) : 1.2,
        tracking: (st.tracking ?? 0) / 1000,
        align: (['left', 'right', 'center'] as const)[l.text.paragraphStyle?.justification === 'right' ? 1 : l.text.paragraphStyle?.justification === 'center' ? 2 : 0],
      };
      layers.push(t);
      continue;
    }
    if (!l.canvas || w <= 0 || h <= 0) continue;
    const asset = await addImage(await toBlob(l.canvas), l.name || 'Layer');
    const img = newImage(asset.id, common.name, left * k, top * k, w * k, h * k);
    img.fit = 'stretch';
    const mb = maskBitmap(l, w, h);
    layers.push({ ...img, ...common, ...(mb ? { mask: { shape: 'none', bitmap: mb } } : {}) });
  }

  // Flattened files (no layers): use the composite image.
  if (!layers.length && psd.canvas) {
    const asset = await addImage(await toBlob(psd.canvas), 'Background');
    const img = newImage(asset.id, 'Background', 0, 0, psd.width * k, psd.height * k);
    img.fit = 'stretch';
    layers.push(img);
  }
  onStep?.(1);
  return { doc: { W: psd.width * k, H: psd.height * k, bg: '#ffffff', layers, groups }, warnings };
}
