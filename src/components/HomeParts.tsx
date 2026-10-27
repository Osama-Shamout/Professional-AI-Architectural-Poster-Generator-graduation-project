import { useEffect, useMemo, useRef, useState } from 'react';
import type { Asset, Content, Family, Kind } from '../types';
import { KINDS } from '../types';
import type { Strings, UILang } from '../lib/i18n';
import { IMAGE_ACCEPT } from '../lib/tiff';
import { imagesFromTransfer } from '../lib/webimport';
import { buildLayout } from '../lib/layout';
import { fontsById, themeById } from '../lib/styles';
import { PosterView } from './PosterView';
import { DocLayers } from '../editor/DocView';
import { LAYOUTS, buildPreset, type Preset } from '../presets';
import { PALETTES } from '../presets/kit';
import { DEFAULT_SETTINGS } from '../App';

export type Files = { blob: Blob; name: string }[];
export const filesFrom = (list: FileList | null): Files => [...(list ?? [])].map((f) => ({ blob: f as Blob, name: f.name }));

/* ---------- sorted upload: one box per drawing type ---------- */

/** Line icons, one per drawing type (24px grid, 1.6 stroke like the rest of the app). */
const KIND_ICON: Record<Kind, JSX.Element> = {
  render: <path d="M12 3 4 7.5v9L12 21l8-4.5v-9zM4 7.5 12 12l8-4.5M12 12v9" />,
  site: <><path d="M3 18c3-1 4-4 7-4s4 3 7 2 3-3 4-3" /><path d="M3 12c3-1 4-3 7-3s4 2 7 1 3-2 4-2" /><path d="M9 4h6v4H9z" /></>,
  plan: <path d="M4 4h16v16H4zM12 4v6M12 14v6M4 12h5M15 12h5" />,
  section: <path d="M2 19h20M5 19v-8l5-4 5 4v8M15 13h4v6M10 19v-4" />,
  elevation: <path d="M4 20V8l8-4 8 4v12zM8 11h3v3H8zM13 11h3v3h-3zM10 20v-4h4v4" />,
  diagram: <><circle cx="7" cy="7" r="3" /><circle cx="17" cy="17" r="3" /><path d="M9.5 9.5l5 5M17 7h-4M17 7v4" /></>,
  sketch: <path d="M4 20l3-1 11-11-2-2L5 17zM14 6l2 2M3 14c2-2 3 0 5-2" />,
  logo: <><circle cx="12" cy="12" r="8" /><path d="M8.5 15 12 8l3.5 7M10 12.5h4" /></>,
};
/** Marker colour per type: the same colour coding students use on their own sheet sets. */
const KIND_TINT: Record<Kind, string> = {
  render: 'var(--m-apricot)', site: 'var(--m-mint)', plan: 'var(--m-lilac)', section: 'var(--m-sun)',
  elevation: '#8fd0ff', diagram: '#ff9db5', sketch: '#c9d2e3', logo: 'var(--accent)',
};
const KIND_HINT: Record<Kind, [string, string]> = {
  render: ['Renders, 3D views, photos of the model', 'ريندرات، مناظير 3D، صور الماكيت'],
  site: ['Site plan, context, aerial', 'مخطط الموقع، المحيط، صورة جوية'],
  plan: ['Ground floor, first floor, roof…', 'الأرضي، الأول، السطح…'],
  section: ['A-A, B-B, wall sections', 'مقطع أ-أ، ب-ب، مقاطع الجدار'],
  elevation: ['North, south, east, west', 'الشمالية، الجنوبية، الشرقية، الغربية'],
  diagram: ['Concept, massing, circulation', 'الفكرة، الكتلة، الحركة'],
  sketch: ['Hand sketches, process', 'اسكتشات يدوية، مراحل التصميم'],
  logo: ['University or studio logo', 'شعار الجامعة أو الاستوديو'],
};
const DRAG = 'application/x-atelier-asset';

export function KindBoxes({ t, lang, assets, onFiles, setKind, remove }: {
  t: Strings; lang: UILang; assets: Asset[];
  onFiles: (f: Files, kind?: Kind) => void;
  setKind: (id: string, k: Kind) => void;
  remove: (id: string) => void;
}) {
  const ar = lang === 'ar';
  const [over, setOver] = useState<Kind | null>(null);
  const [pickFor, setPickFor] = useState<Kind | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const drop = async (e: React.DragEvent, k: Kind) => {
    e.preventDefault(); e.stopPropagation(); setOver(null);
    const moved = e.dataTransfer.getData(DRAG);
    if (moved) { setKind(moved, k); return; }
    const { blobs } = await imagesFromTransfer(e.dataTransfer);
    if (blobs.length) onFiles(blobs, k);
  };
  return (
    <div className="kinds">
      {KINDS.map((k, i) => {
        const mine = assets.filter((a) => a.kind === k);
        return (
          <div key={k} data-glow className={`kind${over === k ? ' over' : ''}${mine.length ? ' full' : ''}`} style={{ ['--tint' as any]: KIND_TINT[k], ['--k' as any]: i }}
            onDragOver={(e) => { e.preventDefault(); setOver(k); }} onDragLeave={() => setOver((o) => (o === k ? null : o))} onDrop={(e) => drop(e, k)}>
            <button className="kind-add" onClick={() => { setPickFor(k); input.current?.click(); }} aria-label={(ar ? 'أضف ' : 'Add ') + t.kinds[k]}>
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{KIND_ICON[k]}</svg>
              <b>{t.kinds[k]}{mine.length > 0 && <em>{mine.length}</em>}</b>
              <small>{KIND_HINT[k][ar ? 1 : 0]}</small>
            </button>
            {mine.length > 0 && (
              <ul className="kind-thumbs">
                {mine.map((a) => (
                  <li key={a.id} draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG, a.id); e.dataTransfer.effectAllowed = 'move'; }}
                    data-tip={ar ? 'اسحبها لصندوق ثاني لو تصنيفها غلط' : 'Drag to another box if it is in the wrong one'}>
                    <img src={a.thumb} alt={a.name} />
                    <button onClick={() => remove(a.id)} aria-label={(ar ? 'احذف ' : 'Remove ') + a.name}>✕</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        );
      })}
      <input ref={input} type="file" accept={IMAGE_ACCEPT} multiple hidden
        onChange={(e) => { const f = filesFrom(e.target.files); e.target.value = ''; if (f.length) onFiles(f, pickFor ?? undefined); }} />
    </div>
  );
}

/* ---------- example boards built from the sample project ---------- */

export type Example = { id: string; name: [string, string]; preset?: Preset; family?: Family; theme?: string; fonts?: string };

const AUTO: Example[] = [
  { id: 'a-classic', name: ['Classic, white', 'كلاسيكي أبيض'], family: 'classic', theme: 'gallery', fonts: 'swiss' },
  { id: 'a-sidebar', name: ['Dark sidebar', 'عمود جانبي غامق'], family: 'sidebar', theme: 'charcoal', fonts: 'grotesk' },
  { id: 'a-bold', name: ['Full-bleed render', 'ريندر بعرض اللوحة'], family: 'bold', theme: 'paper', fonts: 'editorial' },
  { id: 'a-mosaic', name: ['Mosaic on sage', 'موزاييك أخضر'], family: 'mosaic', theme: 'sage', fonts: 'classic' },
];
const FROM_PRESETS = ['magazine', 'scurve', 'arches', 'ring', 'technical', 'hexagon'];

export const EXAMPLES: Example[] = [
  ...AUTO,
  ...FROM_PRESETS.map((b) => { const l = LAYOUTS.find((x) => x.base === b)!; return { id: 'p-' + b, name: [l.name, l.name] as [string, string], preset: l.styles[0] }; }),
];

export function Examples({ lang, sample, content, onOpen }: { lang: UILang; sample: Asset[] | null; content: Content; onOpen: (e: Example) => void }) {
  const ar = lang === 'ar';
  const all = useMemo(() => Object.fromEntries((sample ?? []).map((a) => [a.id, a])), [sample]);
  const W = 230;
  if (!sample) return <div className="ex-wait"><span className="spin" />{ar ? 'عم نجهّز الأمثلة…' : 'Preparing the examples…'}</div>;
  return (
    <div className="ex-grid">
      {EXAMPLES.map((e, i) => {
        let board: JSX.Element;
        let H: number;
        if (e.preset) {
          const doc = buildPreset(e.preset, sample, content, 1000, 1414);
          H = (W / 1000) * 1414;
          board = (
            <div className="ex-board" style={{ height: H, background: PALETTES[e.preset.pal].bg }}>
              <div style={{ width: 1000, height: 1414, transform: `scale(${W / 1000})`, transformOrigin: '0 0' }}><DocLayers layers={doc.layers} assets={all} /></div>
            </div>
          );
        } else {
          const th = themeById(e.theme!), fo = fontsById(e.fonts!);
          const L = buildLayout({ assets: sample, content, settings: { ...DEFAULT_SETTINGS, family: e.family!, theme: e.theme!, fonts: e.fonts! }, theme: th, fonts: fo });
          H = (W / L.W) * L.H;
          board = <div className="ex-board" style={{ height: H }}><PosterView layout={L} assets={all} scale={W / L.W} card={th.card} thumbs /></div>;
        }
        return (
          <button key={e.id} data-tilt className="ex-card" style={{ ['--k' as any]: i }} onClick={() => onOpen(e)}>
            {board}
            <span className="ex-name">{e.name[ar ? 1 : 0]}</span>
            <span className="ex-open">{ar ? 'افتحه وعدّل عليه' : 'Open and edit'}</span>
          </button>
        );
      })}
    </div>
  );
}

type Sample = { assets: Asset[]; content: Content };
let sampleJob: Promise<Sample> | null = null;
/** The sample images, imported in memory only (nothing is saved until an example is opened). Made once per visit. */
export function loadSampleOnce() {
  sampleJob ??= (async () => {
    const [{ sampleFiles, sampleContent }, { importFile }] = await Promise.all([import('../lib/sample'), import('../lib/images')]);
    const [files, c] = await Promise.all([sampleFiles(), sampleContent()]);
    const assets = await Promise.all(files.map(async (f) => (await importFile(f.blob, f.name)).asset));
    return { assets, content: { title: '', subtitle: '', concept: '', description: '', student: '', supervisor: '', university: '', course: '', year: String(new Date().getFullYear()), brief: '', ...c } };
  })();
  return sampleJob;
}

export function useSample(active: boolean) {
  const [s, set] = useState<Sample | null>(null);
  useEffect(() => {
    if (!active) return;
    let live = true;
    loadSampleOnce().then((x) => live && set(x));
    return () => { live = false; };
  }, [active]);
  return s;
}
