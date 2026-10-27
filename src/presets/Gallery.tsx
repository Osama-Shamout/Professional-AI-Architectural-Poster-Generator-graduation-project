import { useMemo, useState } from 'react';
import type { Asset, Content } from '../types';
import type { UILang } from '../lib/i18n';
import { DocLayers } from '../editor/DocView';
import { LAYOUTS, buildPreset, type Preset } from '.';
import { PALETTES } from './kit';
import { RAW_PALETTES, paletteFrom } from '../lib/palettes';
import './gallery.css';

interface Props {
  lang: UILang;
  assets: Asset[];
  all: Record<string, Asset>;
  content: Content;
  onPick: (p: Preset, palette?: import('./kit').Palette) => void;
  onClose?: () => void;
  /** Shown inside the home page instead of as a dialog. */
  embedded?: boolean;
}

const CATS: { id: Preset['cat'] | 'all'; en: string; ar: string }[] = [
  { id: 'all', en: 'All', ar: 'الكل' },
  { id: 'info', en: 'Infographic', ar: 'إنفوجرافيك' },
  { id: 'organic', en: 'Organic', ar: 'عضوي' },
  { id: 'bold', en: 'Bold', ar: 'جريء' },
  { id: 'collage', en: 'Collage', ar: 'كولاج' },
];

export function Gallery({ lang, assets, all, content, onPick, onClose, embedded }: Props) {
  const ar = lang === 'ar';
  const [cat, setCat] = useState<Preset['cat'] | 'all'>('all');
  const [pal, setPal] = useState<number | null>(null);
  const [dark, setDark] = useState(false);
  const [palPage, setPalPage] = useState(0);
  // Which style (colours + type) each layout card shows.
  const [style, setStyle] = useState<Record<string, number>>({});
  const palette = pal === null ? undefined : paletteFrom(RAW_PALETTES[pal], dark);
  const PER = 28;
  const list = LAYOUTS.filter((l) => cat === 'all' || l.cat === cat);
  const shown = (base: string) => { const l = LAYOUTS.find((x) => x.base === base)!; return l.styles[style[base] ?? 0]; };
  // Thumbnails use the small image versions.
  const thumbs = useMemo(() => Object.fromEntries(Object.values(all).map((a) => [a.id, { ...a, url: a.thumb }])), [all]);
  const docs = useMemo(() => Object.fromEntries(LAYOUTS.map((l) => { const p = shown(l.base); return [l.base, buildPreset(p, assets, content, 1000, 1414, palette)]; })), [assets, content, pal, dark, style]);
  const W = 1000, H = 1414, cardW = 210, s = cardW / W;
  const body = (
    <div className={`gal${embedded ? ' embedded' : ''}`}>
      <header>
        <div>
          <h2>{ar ? 'قوالب مصممة' : 'Designer templates'}</h2>
          <p>{ar
            ? `${LAYOUTS.length} تخطيط مختلف فعلاً. اختار الألوان من النقاط تحت كل قالب، أو من أي لوحة ألوان فوق.`
            : `${LAYOUTS.length} genuinely different layouts. Pick colours with the dots under each one, or any palette above.`}</p>
        </div>
        {onClose && <button className="icon-btn" onClick={onClose} aria-label={ar ? 'إغلاق' : 'Close'}>✕</button>}
      </header>
      <nav className="gal-cats">
        {CATS.map((c) => (
          <button key={c.id} className={`chip${cat === c.id ? ' on' : ''}`} onClick={() => setCat(c.id)}>
            {ar ? c.ar : c.en} <i>{c.id === 'all' ? LAYOUTS.length : LAYOUTS.filter((l) => l.cat === c.id).length}</i>
          </button>
        ))}
      </nav>
      <div className="gal-pals">
        <span className="field-label">{ar ? 'الألوان' : 'Colours'}</span>
        <button className={`chip${pal === null ? ' on' : ''}`} onClick={() => setPal(null)}>{ar ? 'ألوان القالب' : "Template's own"}</button>
        <div className="pal-strip">
          {RAW_PALETTES.slice(palPage * PER, palPage * PER + PER).map((cols, i) => {
            const idx = palPage * PER + i;
            return (
              <button key={idx} className={`pal${pal === idx ? ' on' : ''}`} onClick={() => setPal(idx)} data-tip={(ar ? 'لوحة ألوان ' : 'Palette ') + (idx + 1)}>
                {cols.map((c, j) => <i key={j} style={{ background: c }} />)}
              </button>
            );
          })}
        </div>
        <button className="chip" onClick={() => setPalPage((x) => (x + 1) % Math.ceil(RAW_PALETTES.length / PER))} data-tip={ar ? 'ألوان أكثر|992 لوحة ألوان من مجتمع ColourLovers' : 'More palettes|992 palettes from the ColourLovers community'}>↻ {ar ? 'المزيد' : 'More'}</button>
        <button className="chip" onClick={() => { setPal(Math.floor(Math.random() * RAW_PALETTES.length)); }}>🎲 {ar ? 'عشوائي' : 'Random'}</button>
        <label className="toggle sm"><input type="checkbox" checked={dark} onChange={(e) => setDark(e.target.checked)} /><i /><span>{ar ? 'غامق' : 'Dark'}</span></label>
      </div>
      <div className="gal-grid">
        {list.map((l, i) => {
          const p = shown(l.base);
          return (
            <div key={l.base} className="gal-card" style={{ animationDelay: `${Math.min(i, 20) * 25}ms` }}>
              <button data-tilt className="gal-thumb" style={{ width: cardW, height: H * s, background: palette?.bg ?? PALETTES[p.pal].bg }} onClick={() => onPick(p, palette)}
                aria-label={(ar ? 'استخدم ' : 'Use ') + l.name}>
                <div style={{ position: 'absolute', left: 0, top: 0, width: W, height: H, transform: `scale(${s})`, transformOrigin: '0 0' }}>
                  <DocLayers layers={docs[l.base].layers} assets={thumbs} />
                </div>
                <span className="gal-use">{ar ? 'استخدم هاد' : 'Use this'}</span>
              </button>
              <div className="gal-meta">
                <span className="gal-name">{l.name}</span>
                {pal === null && l.styles.length > 1 && (
                  <span className="gal-styles" role="radiogroup" aria-label={ar ? 'ألوان' : 'Colours'}>
                    {l.styles.map((v, j) => (
                      <button key={v.id} role="radio" aria-checked={(style[l.base] ?? 0) === j} className={(style[l.base] ?? 0) === j ? 'on' : ''}
                        onClick={() => setStyle((x) => ({ ...x, [l.base]: j }))} data-tip={v.name}>
                        {[PALETTES[v.pal].bg, PALETTES[v.pal].accent].map((c, k) => <i key={k} style={{ background: c }} />)}
                      </button>
                    ))}
                  </span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
  if (embedded) return body;
  return <div className="gal-back" onPointerDown={(e) => e.target === e.currentTarget && onClose?.()}>{body}</div>;
}
