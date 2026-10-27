import { useEffect, useMemo, useRef, useState } from 'react';
import type { UILang } from '../lib/i18n';
import { ARCH_CATS, CAT_AR, ICON_CATS, loadLibrary, searchLibrary, type LibItem } from './library';
import './elements.css';

const url = (svg: string, color = '#1a1a1a') => 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg.replace(/currentColor/g, color));
type Tab = 'arch' | 'icons' | 'recent';
const RECENT = 'atelier-recent-elements';
const safe = <T,>(f: () => T, fb: T) => { try { return f(); } catch { return fb; } };

export function ElementsPanel({ lang, onPick, onClose }: { lang: UILang; onPick: (it: LibItem) => void; onClose: () => void }) {
  const ar = lang === 'ar';
  const L = (en: string, a: string) => (ar ? a : en);
  const [items, setItems] = useState<LibItem[] | null>(null);
  const [q, setQ] = useState('');
  const [tab, setTab] = useState<Tab>('arch');
  const [cat, setCat] = useState('all-arch');
  const [limit, setLimit] = useState(200);
  const [big, setBig] = useState(false);
  const [recent, setRecent] = useState<string[]>(() => safe(() => JSON.parse(localStorage.getItem(RECENT) ?? '[]'), []));
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => { loadLibrary().then(setItems); input.current?.focus(); }, []);
  useEffect(() => setLimit(200), [q, cat, tab]);

  const results = useMemo(() => {
    if (!items) return [];
    if (q) return searchLibrary(items, q, 'all', limit);
    if (tab === 'recent') return recent.map((id) => items.find((i) => i.id === id)).filter(Boolean) as LibItem[];
    if (cat === 'all-arch') return items.filter((i) => i.arch).slice(0, limit);
    if (cat === 'all-icons') return items.filter((i) => !i.arch).slice(0, limit);
    return items.filter((i) => i.cat === cat).slice(0, limit);
  }, [items, q, tab, cat, limit, recent]);

  const pick = (it: LibItem) => {
    const next = [it.id, ...recent.filter((r) => r !== it.id)].slice(0, 40);
    setRecent(next);
    safe(() => localStorage.setItem(RECENT, JSON.stringify(next)), undefined);
    onPick(it);
  };
  const count = (c: string) => items?.filter((i) => i.cat === c).length ?? 0;
  const cats = tab === 'arch' ? ARCH_CATS : ICON_CATS;

  return (
    <div className="elp" onPointerDown={(e) => e.stopPropagation()} onKeyDown={(e) => e.key === 'Escape' && onClose()}>
      <div className="elp-head">
        <b>{L('Elements', 'الرموز والعناصر')}</b>
        <span className="hint small">{(items?.length ?? 0).toLocaleString()} {L('items', 'عنصر')}</span>
        <button className={`elp-size${big ? ' on' : ''}`} onClick={() => setBig(!big)} title={L('Bigger previews', 'معاينة أكبر')}>{big ? '▦' : '▣'}</button>
        <button className="icon-btn" onClick={onClose} title={L('Close', 'إغلاق')}>✕</button>
      </div>
      <div className="elp-search">
        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
        <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Search: tree, door, north, person, car…', 'ابحث: شجرة، باب، سهم، شخص، سيارة…')} />
        {q && <button onClick={() => setQ('')}>✕</button>}
      </div>
      {!q && (
        <>
          <div className="elp-tabs">
            {([['arch', L('Architecture', 'معماري')], ['icons', L('Icons', 'أيقونات')], ['recent', L('Recent', 'الأخيرة')]] as [Tab, string][]).map(([k, label]) => (
              <button key={k} className={tab === k ? 'on' : ''} onClick={() => { setTab(k); setCat(k === 'arch' ? 'all-arch' : 'all-icons'); }}>
                {label}{k === 'recent' && recent.length ? <i>{recent.length}</i> : null}
              </button>
            ))}
          </div>
          {tab !== 'recent' && (
            <div className="elp-cats">
              <button className={cat.startsWith('all') ? 'on' : ''} onClick={() => setCat(tab === 'arch' ? 'all-arch' : 'all-icons')}>{L('All', 'الكل')}</button>
              {cats.map((c) => <button key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>{ar ? CAT_AR[c] ?? c : c} <i>{count(c)}</i></button>)}
            </div>
          )}
        </>
      )}
      <div className={`elp-grid${big ? ' big' : ''}`} onScroll={(e) => { const t = e.currentTarget; if (t.scrollTop + t.clientHeight > t.scrollHeight - 200) setLimit((l) => l + 200); }}>
        {!items && <div className="elp-empty">{L('Loading…', 'عم نحمّل…')}</div>}
        {items && !results.length && <div className="elp-empty">{tab === 'recent' && !q ? L('Elements you use will appear here.', 'العناصر اللي بتستخدمها بتظهر هون.') : L('Nothing found — try another word.', 'ما لقينا إشي. جرّب كلمة ثانية.')}</div>}
        {results.map((it) => (
          <button key={it.id} data-tip={`${ar && it.ar ? it.ar : it.name}|${L('Click to add · drag onto the board', 'اضغط لتضيف · أو اسحب للوح')}`}
            onClick={() => pick(it)} draggable onDragStart={(e) => e.dataTransfer.setData('text/element', it.id)}>
            <img alt="" loading="lazy" src={url(it.svg)} />
            <span>{ar && it.ar ? it.ar : it.name}</span>
          </button>
        ))}
      </div>
      <p className="elp-foot">{L('Tip: after adding, use “Deform” in the right panel to bend, coil or reshape it. Icons: Tabler Icons (MIT).', 'نصيحة: بعد ما تضيفه، استخدم "تشويه" باللوحة لتلويه أو تخليه حلزوني. الأيقونات من Tabler Icons (MIT).')}</p>
    </div>
  );
}
