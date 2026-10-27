import { useMemo, useRef, useState } from 'react';
import type { Api } from '../App';
import type { Asset, Content, Family, FontPair, Settings } from '../types';
import { KINDS, PAPERS } from '../types';
import type { Strings, UILang } from '../lib/i18n';
import { autoCaptions } from '../lib/images';
import { THEMES, themeFromColors } from '../lib/styles';
import { RAW_PALETTES } from '../lib/palettes';
import { writeOffline } from '../lib/writer';
import { EnginePicker, RewriteMenu, useAi } from '../ai/useAi';
import { EditNum, Field, Icon, Segmented, Slider } from './ui';
import { filesFrom } from './Landing';
import { openLinkDialog } from './WebImport';
import { addFontFiles, removeFontFamily, useCustomFonts } from '../lib/fonts';
import { IMAGE_ACCEPT } from '../lib/tiff';

/* ---------------- Images ---------------- */

export function ImagesPanel({ t, assets, selected, onSelect, setAsset, api }: {
  t: Strings; assets: Asset[]; selected: string | null; onSelect: (id: string | null) => void;
  setAsset: (id: string, p: Partial<Asset>, record?: boolean) => void; api: Api;
}) {
  const input = useRef<HTMLInputElement>(null);
  const auto = useMemo(() => autoCaptions(assets.map((a) => ({ ...a, caption: '' }))), [assets]);
  return (
    <div className="pane">
      <div className="add-row">
        <button className="add-tile" onClick={() => input.current?.click()}>{Icon.plus}<span>{t.addImages}</span></button>
        <button className="add-tile web" onClick={openLinkDialog} data-tip={t.fromWeb + '|' + t.fromWebTip}>🔗<span>{t.fromWeb}</span></button>
      </div>
      <input ref={input} type="file" accept={IMAGE_ACCEPT} multiple hidden onChange={(e) => { api.addFiles(filesFrom(e.target.files)); e.target.value = ''; }} />
      <ul className="asset-list">
        {assets.map((a, i) => (
          <li key={a.id} className={`asset${selected === a.id ? ' sel' : ''}`} style={{ animationDelay: `${i * 30}ms` }} onClick={() => onSelect(a.id)}>
            <div className="asset-thumb" style={{ backgroundImage: `url(${a.thumb})` }}>
              {a.hero && <span className="hero-badge">{Icon.star}</span>}
            </div>
            <div className="asset-meta">
              <select value={a.kind} onClick={(e) => e.stopPropagation()} onChange={(e) => setAsset(a.id, { kind: e.target.value as Asset['kind'] })}>
                {KINDS.map((k) => <option key={k} value={k}>{t.kinds[k]}</option>)}
              </select>
              {a.kind !== 'logo' && (
                <input id={`cap-${a.id}`} className="cap-input" value={a.caption} placeholder={auto[a.id]}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => setAsset(a.id, { caption: e.target.value }, false)} />
              )}
            </div>
            <div className="asset-actions">
              <button className={a.hero ? 'on' : ''} title={t.hero} onClick={(e) => { e.stopPropagation(); setAsset(a.id, { hero: !a.hero }); }}>{Icon.star}</button>
              <button title={t.remove} onClick={(e) => { e.stopPropagation(); api.removeAsset(a.id); }}>{Icon.trash}</button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ---------------- Text ---------------- */

export function TextPanel({ t, content, assets, setContent, lang }: {
  t: Strings; content: Content; assets: Asset[]; setContent: (p: Partial<Content>, record?: boolean) => void; lang: UILang;
}) {
  const ai = useAi();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ideas, setIdeas] = useState<string[]>([]);
  const [seed, setSeed] = useState(1);

  const write = async () => {
    setBusy(true); setErr('');
    const outLang = /[؀-ۿ]/.test(content.brief) ? 'ar' : lang === 'ar' && !content.brief ? 'ar' : 'en';
    try {
      const d = await ai.write(content.brief, assets, content, outLang, seed);
      setSeed((x) => x + 1);
      setIdeas(d.titles);
      setContent({ title: d.title, subtitle: d.subtitle || content.subtitle, concept: d.concept, description: d.description });
    } catch (e: any) {
      setErr(String(e.message ?? e));
      const d = writeOffline(content.brief || 'architecture project', assets, seed, outLang);
      setIdeas(d.titles);
      setContent({ title: d.title, subtitle: d.subtitle || content.subtitle, concept: d.concept, description: d.description });
    }
    setBusy(false);
  };

  const field = (k: keyof Content, multiline = false, rows = 3) => (
    <Field label={t[k as keyof Strings] as string}>
      {multiline
        ? <span className="rw-wrap"><textarea id={`f-${k}`} rows={rows} value={content[k]} onChange={(e) => setContent({ [k]: e.target.value }, false)} dir="auto" />
            <RewriteMenu ai={ai} lang={lang} text={content[k]} onResult={(v) => setContent({ [k]: v })} /></span>
        : <input id={`f-${k}`} value={content[k]} onChange={(e) => setContent({ [k]: e.target.value }, false)} dir="auto" />}
    </Field>
  );

  return (
    <div className="pane">
      <div className="writer">
        <Field label={t.brief}>
          <textarea rows={3} value={content.brief} placeholder={t.briefPh} onChange={(e) => setContent({ brief: e.target.value }, false)} dir="auto" />
        </Field>
        <EnginePicker ai={ai} lang={lang} />
        <button className={`btn primary wide${busy ? ' loading' : ''}`} onClick={write} disabled={busy || !!ai.progress}>
          {Icon.sparkle}<span>{busy ? t.writing : content.title ? t.rewrite : t.write}</span>
        </button>
        {err && <small className="err">{err}</small>}
        {ideas.length > 1 && (
          <div className="ideas">
            <span className="field-label">{t.titleIdeas}</span>
            <div className="idea-row">{ideas.map((i) => <button key={i} className={`chip${i === content.title ? ' on' : ''}`} onClick={() => setContent({ title: i })}>{i}</button>)}</div>
          </div>
        )}
      </div>
      <div className="group">
        {field('title')}
        {field('subtitle')}
        {field('concept', true, 2)}
        {field('description', true, 6)}
      </div>
      <div className="group two">
        {field('student')}
        {field('supervisor')}
        {field('university')}
        {field('course')}
        {field('year')}
      </div>
    </div>
  );
}

/* ---------------- Design ---------------- */

function PaletteBrowser({ value, onPick, ar }: { value: string; onPick: (id: string) => void; ar: boolean }) {
  const [page, setPage] = useState(0);
  const [dark, setDark] = useState(false);
  const PER = 20;
  return (
    <div className="field">
      <span className="field-label field-row">{ar ? `لوحات ألوان (${RAW_PALETTES.length})` : `Colour palettes (${RAW_PALETTES.length})`}
        <label className="toggle sm"><input type="checkbox" checked={dark} onChange={(e) => setDark(e.target.checked)} /><i /><span>{ar ? 'غامق' : 'Dark'}</span></label>
      </span>
      <div className="pal-grid">
        {RAW_PALETTES.slice(page * PER, page * PER + PER).map((cols, i) => {
          const id = `pal:${page * PER + i}${dark ? 'd' : ''}`;
          return <button key={id} className={`pal${value === id ? ' on' : ''}`} onClick={() => onPick(id)}>{cols.map((c) => <i key={c} style={{ background: c }} />)}</button>;
        })}
      </div>
      <div className="pal-nav">
        <button className="chip xs" onClick={() => setPage((p) => Math.max(0, p - 1))} disabled={!page}>‹</button>
        <span className="hint small">{page + 1} / {Math.ceil(RAW_PALETTES.length / PER)}</span>
        <button className="chip xs" onClick={() => setPage((p) => (p + 1) % Math.ceil(RAW_PALETTES.length / PER))}>›</button>
        <button className="chip xs" onClick={() => onPick(`pal:${Math.floor(Math.random() * RAW_PALETTES.length)}${dark ? 'd' : ''}`)}>🎲</button>
      </div>
    </div>
  );
}

const FAMILY_ICONS: Record<Family, JSX.Element> = {
  classic: <svg viewBox="0 0 30 42"><rect x="3" y="3" width="16" height="4" /><rect x="3" y="10" width="24" height="12" opacity=".5" /><rect x="3" y="25" width="7" height="14" opacity=".25" /><rect x="12" y="25" width="15" height="6" opacity=".5" /><rect x="12" y="33" width="15" height="6" opacity=".5" /></svg>,
  sidebar: <svg viewBox="0 0 30 42"><rect x="0" y="0" width="10" height="42" /><rect x="13" y="3" width="14" height="16" opacity=".5" /><rect x="13" y="22" width="14" height="7" opacity=".5" /><rect x="13" y="31" width="14" height="8" opacity=".5" /></svg>,
  bold: <svg viewBox="0 0 30 42"><rect x="0" y="0" width="30" height="20" opacity=".5" /><rect x="3" y="14" width="14" height="3" /><rect x="3" y="23" width="24" height="7" opacity=".5" /><rect x="3" y="33" width="24" height="1" /><rect x="3" y="35" width="15" height="4" opacity=".25" /></svg>,
  mosaic: <svg viewBox="0 0 30 42"><rect x="3" y="3" width="24" height="6" /><rect x="3" y="12" width="14" height="10" opacity=".5" /><rect x="19" y="12" width="8" height="10" opacity=".5" /><rect x="3" y="24" width="8" height="8" opacity=".5" /><rect x="13" y="24" width="14" height="8" opacity=".5" /><rect x="3" y="34" width="24" height="5" opacity=".25" /></svg>,
  learned: <svg viewBox="0 0 30 42"><rect x="3" y="3" width="15" height="12" opacity=".5" /><rect x="20" y="3" width="7" height="4" /><rect x="20" y="9" width="7" height="6" opacity=".25" /><rect x="3" y="17" width="24" height="9" opacity=".5" /><rect x="3" y="28" width="11" height="11" opacity=".5" /><rect x="16" y="28" width="11" height="11" opacity=".5" /></svg>,
};

export function DesignPanel({ t, s, setSettings, assets, fonts }: {
  t: Strings; s: Settings; setSettings: (p: Partial<Settings>) => void; assets: Asset[]; fonts: FontPair[];
}) {
  const auto = useMemo(() => themeFromColors(assets.filter((a) => a.kind === 'render').flatMap((a) => a.colors)), [assets]);
  const custom = useCustomFonts();
  const fontInput = useRef<HTMLInputElement>(null);
  const themes = auto ? [auto, ...THEMES] : THEMES;
  return (
    <div className="pane">
      <Field label={t.family}>
        <div className="family-grid">
          {(['classic', 'sidebar', 'bold', 'mosaic', 'learned'] as Family[]).map((f) => (
            <button key={f} className={`family${s.family === f ? ' on' : ''}`} onClick={() => setSettings({ family: f, template: -1 })}>
              {FAMILY_ICONS[f]}<span>{t[f]}</span>
            </button>
          ))}
        </div>
      </Field>
      <Field label={t.theme}>
        <div className="swatches">
          {themes.map((th) => (
            <button key={th.id} className={`swatch${s.theme === th.id ? ' on' : ''}`} title={th.name}
              onClick={() => setSettings({ theme: th.id, accent: undefined })}
              style={{ background: th.bg, color: th.ink }}>
              <i style={{ background: th.ink }} /><i style={{ background: th.accent }} />
              {th.id === 'auto' && <b>{Icon.sparkle}</b>}
            </button>
          ))}
          <label className="swatch custom" title="Accent">
            <input type="color" value={s.accent ?? '#ff5a36'} onChange={(e) => setSettings({ accent: e.target.value })} />
            <span style={{ background: s.accent ?? 'conic-gradient(red, yellow, lime, cyan, blue, magenta, red)' }} />
          </label>
        </div>
      </Field>
      <PaletteBrowser value={s.theme} onPick={(theme) => setSettings({ theme, accent: undefined })} ar={document.documentElement.lang === 'ar'} />
      <Field label={t.typography}>
        <div className="font-grid">
          {fonts.map((f) => (
            <button key={f.id} className={`font${s.fonts === f.id ? ' on' : ''}`} onClick={() => setSettings({ fonts: f.id })}>
              <b style={{ fontFamily: `'${f.display}'`, fontWeight: f.displayWeight, fontStyle: f.italicTitle ? 'italic' : undefined, textTransform: f.upperTitle ? 'uppercase' : undefined }}>{f.arabic ? 'أب' : 'Aa'}</b>
              <span>{f.name}</span>
            </button>
          ))}
          {custom.map((fam) => (
            <button key={fam} className={`font${s.fonts === 'custom:' + fam ? ' on' : ''}`} onClick={() => setSettings({ fonts: 'custom:' + fam })}
              onContextMenu={(e) => { e.preventDefault(); if (confirm(`Remove font "${fam}"?`)) removeFontFamily(fam); }}>
              <b style={{ fontFamily: `'${fam}'`, fontWeight: 700 }}>Aa</b>
              <span>{fam}</span>
            </button>
          ))}
          <button className="font upload" onClick={() => fontInput.current?.click()} title=".ttf .otf .woff .woff2">
            <b>＋</b><span>{t.uploadFont}</span>
          </button>
          <input ref={fontInput} type="file" accept=".ttf,.otf,.woff,.woff2" multiple hidden onChange={async (e) => {
            const files = [...(e.target.files ?? [])];
            e.target.value = '';
            const { added, failed } = await addFontFiles(files);
            if (added[0]) setSettings({ fonts: 'custom:' + added[0] });
            if (failed.length) alert(failed.join(', '));
          }} />
        </div>
      </Field>
      <Field label={t.paper}>
        <Segmented value={s.paper} onChange={(paper) => setSettings({ paper })} options={PAPERS.map((p) => ({ value: p.id, label: p.id === 'IG' ? '4:5' : p.label }))} />
      </Field>
      <Field label={t.orientation}>
        <Segmented value={s.landscape} onChange={(landscape) => setSettings({ landscape })} options={[{ value: false, label: t.portrait }, { value: true, label: t.landscape }]} />
      </Field>
      <div className="field">
        <span className="field-label field-row">{t.spacing}<EditNum value={s.density * 100} unit="%" min={50} max={160} onChange={(v) => setSettings({ density: v / 100 })} /></span>
        <Slider value={s.density} min={0.5} max={1.6} step={0.05} onChange={(density) => setSettings({ density })} />
      </div>
      <div className="field">
        <span className="field-label field-row">{t.textSize}<EditNum value={s.textScale * 100} unit="%" min={70} max={150} onChange={(v) => setSettings({ textScale: v / 100 })} /></span>
        <Slider value={s.textScale} min={0.7} max={1.5} step={0.05} onChange={(textScale) => setSettings({ textScale })} />
      </div>
      <Field label={t.drawings}>
        <Segmented value={s.drawingMode} onChange={(drawingMode) => setSettings({ drawingMode })}
          options={(['auto', 'card', 'blend', 'invert'] as const).map((v) => ({ value: v, label: t[v] }))} />
      </Field>
      <label className="toggle">
        <input type="checkbox" checked={s.captions} onChange={(e) => setSettings({ captions: e.target.checked })} />
        <i /><span>{t.captions}</span>
      </label>
    </div>
  );
}
