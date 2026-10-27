import { useState, type ReactNode } from 'react';
import type { UILang } from '../lib/i18n';

export function Logo() {
  return (
    <div className="logo">
      <svg viewBox="0 0 32 32" width="26" height="26"><rect width="32" height="32" rx="8" fill="currentColor" /><rect x="8" y="7" width="16" height="18" fill="none" stroke="var(--bg)" strokeWidth="2" /><rect x="8" y="7" width="16" height="8" fill="var(--accent)" /></svg>
      <span>Atelier</span>
    </div>
  );
}

export function LangToggle({ lang, setLang }: { lang: UILang; setLang: (l: UILang) => void }) {
  return (
    <button className="chip" onClick={() => setLang(lang === 'ar' ? 'en' : 'ar')} title="Language">
      {lang === 'ar' ? 'English' : 'عربي'}
    </button>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="field">
      <span className="field-label">{label}</span>
      {children}
      {hint && <small className="field-hint">{hint}</small>}
    </label>
  );
}

export function Segmented<T extends string | number | boolean>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const i = options.findIndex((o) => o.value === value);
  return (
    <div className="seg" style={{ ['--n' as any]: options.length, ['--i' as any]: Math.max(0, i) }}>
      <i className="seg-thumb" />
      {options.map((o) => (
        <button key={String(o.value)} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)}>{o.label}</button>
      ))}
    </div>
  );
}

export function Slider({ value, min, max, step, onChange }: { value: number; min: number; max: number; step: number; onChange: (v: number) => void }) {
  return (
    <input className="slider" type="range" min={min} max={max} step={step} value={value}
      style={{ ['--p' as any]: `${((value - min) / (max - min)) * 100}%` }}
      onChange={(e) => onChange(+e.target.value)} />
  );
}

export const Icon = {
  shuffle: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M16 3h5v5M4 20 21 3M21 16v5h-5M15 15l6 6M4 4l5 5" /></svg>,
  undo: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M9 14 4 9l5-5" /><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" /></svg>,
  redo: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="m15 14 5-5-5-5" /><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13" /></svg>,
  star: <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="m12 2 3 6.9 7.5.6-5.7 4.9 1.7 7.3L12 17.8 5.5 21.7l1.7-7.3L1.5 9.5 9 8.9z" /></svg>,
  trash: <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3" /></svg>,
  plus: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>,
  download: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M12 4v12m0 0-5-5m5 5 5-5M4 20h16" /></svg>,
  sparkle: <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M12 2l1.8 5.6L19 9.5l-5.2 1.9L12 17l-1.8-5.6L5 9.5l5.2-1.9zM19 14l.9 2.6L22 17.5l-2.1.9L19 21l-.9-2.6-2.1-.9 2.1-.9z" /></svg>,
  crop: <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M6 2v14a2 2 0 0 0 2 2h14M2 6h14a2 2 0 0 1 2 2v14" /></svg>,
  fit: <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="18" height="14" rx="1" /><rect x="7" y="8" width="10" height="8" /></svg>,
  fill: <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="5" width="18" height="14" rx="1" fill="currentColor" fillOpacity=".25" /></svg>,
  x: <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg>,
};

/** A number you can click and type into (Enter to apply, Esc to cancel). */
export function EditNum({ value, onChange, min = -Infinity, max = Infinity, unit = '', digits = 0, className = '' }: {
  value: number; onChange: (v: number) => void; min?: number; max?: number; unit?: string; digits?: number; className?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = Number.isFinite(value) ? (Math.round(value * 10 ** digits) / 10 ** digits).toString() : '';
  if (draft !== null) {
    const commit = () => { const v = parseFloat(draft.replace(',', '.')); if (!isNaN(v)) onChange(Math.max(min, Math.min(max, v))); setDraft(null); };
    return (
      <input className={`editnum ${className}`} autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={commit}
        onFocus={(e) => e.target.select()} inputMode="decimal"
        onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') commit(); if (e.key === 'Escape') setDraft(null); }} />
    );
  }
  return <button type="button" className={`editnum-btn ${className}`} title="Click to type a value" onClick={(e) => { e.stopPropagation(); setDraft(shown); }}>{shown}{unit}</button>;
}
