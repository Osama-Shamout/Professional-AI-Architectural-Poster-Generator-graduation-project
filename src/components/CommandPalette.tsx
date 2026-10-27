import { useEffect, useMemo, useRef, useState } from 'react';
import type { UILang } from '../lib/i18n';
import { findCommands, type Cmd } from '../lib/commands';

/** Ctrl+F / Ctrl+K: search everything on the site and run it. */
export function CommandPalette({ lang }: { lang: UILang }) {
  const ar = lang === 'ar';
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const [, refresh] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'f' || e.key.toLowerCase() === 'k')) {
        e.preventDefault();
        e.stopPropagation();
        setOpen(true); setQ(''); setI(0);
      }
    };
    const ev = () => { setOpen(true); setQ(''); setI(0); };
    window.addEventListener('keydown', k, true);
    window.addEventListener('atelier-search', ev);
    // Element search loads lazily; re-render when it arrives.
    const r = () => refresh((x) => x + 1);
    window.addEventListener('atelier-commands', r);
    return () => { window.removeEventListener('keydown', k, true); window.removeEventListener('atelier-search', ev); window.removeEventListener('atelier-commands', r); };
  }, []);
  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 20); }, [open]);

  const results = useMemo(() => (open ? findCommands(q) : []), [q, open, refresh]);
  const groups = useMemo(() => {
    const g = new Map<string, Cmd[]>();
    results.forEach((c) => g.set(c.group, [...(g.get(c.group) ?? []), c]));
    return [...g.entries()];
  }, [results]);
  const flat = groups.flatMap(([, cs]) => cs);
  useEffect(() => { list.current?.querySelector('.cp-item.on')?.scrollIntoView({ block: 'nearest' }); }, [i]);

  if (!open) return null;
  const run = (c: Cmd) => { setOpen(false); setTimeout(c.run, 10); };
  let n = -1;
  return (
    <div className="cp-back" onPointerDown={(e) => e.target === e.currentTarget && setOpen(false)}>
      <div className="cp">
        <div className="cp-search">
          <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>
          <input ref={input} value={q} placeholder={ar ? 'ابحث عن أي إشي: أداة، قالب، رمز، طبقة، إعداد…' : 'Search anything: tool, template, element, layer, setting…'}
            onChange={(e) => { setQ(e.target.value); setI(0); }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setOpen(false);
              if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(flat.length - 1, x + 1)); }
              if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
              if (e.key === 'Enter' && flat[i]) run(flat[i]);
            }} />
          <kbd>Esc</kbd>
        </div>
        <div className="cp-list" ref={list}>
          {!flat.length && <div className="cp-empty">{ar ? 'ما في نتائج' : 'No results'}</div>}
          {groups.map(([g, cs]) => (
            <div key={g}>
              <div className="cp-group">{g}</div>
              {cs.map((c) => {
                n++;
                const idx = n;
                return (
                  <button key={c.id} className={`cp-item${idx === i ? ' on' : ''}`} onMouseEnter={() => setI(idx)} onClick={() => run(c)}>
                    {c.icon ? <img src={c.icon} alt="" /> : <i className="cp-dot" />}
                    <span>{c.title}</span>
                    {c.hint && <kbd>{c.hint}</kbd>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        <div className="cp-foot">{ar ? '↑↓ للتنقل · Enter للتنفيذ · Ctrl+F بأي وقت' : '↑↓ to move · Enter to run · Ctrl+F anytime'}</div>
      </div>
    </div>
  );
}
