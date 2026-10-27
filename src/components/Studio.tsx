import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Api, State } from '../App';
import type { Asset, Content, Family, ImageBox, Settings } from '../types';
import { KINDS } from '../types';
import type { Strings, UILang } from '../lib/i18n';
import { buildLayout, heroOf, rankTemplates } from '../lib/layout';
import { clearMeasureCache } from '../lib/text';
import { FONTS, THEMES, fontFaces, fontsById, themeById, themeFromColors } from '../lib/styles';
import { PosterView } from './PosterView';
import { EditNum, Icon, LangToggle, Logo } from './ui';
import { ImagesPanel, TextPanel, DesignPanel } from './Panels';
import { ExportDialog } from './ExportDialog';
import { layoutToDoc } from '../editor/model';
import { useCommands } from '../lib/commands';
import { imagesFromTransfer } from '../lib/webimport';
import { toast } from './WebImport';
import { PAPERS } from '../types';

interface Props { state: State; api: Api; t: Strings; lang: UILang; setLang: (l: UILang) => void }

type Tab = 'images' | 'text' | 'design';

export function useTheme(s: Settings, assets: Asset[]) {
  return useMemo(() => {
    const colors = assets.filter((a) => a.kind === 'render').flatMap((a) => a.colors);
    const base = s.theme === 'auto' ? themeFromColors(colors) ?? THEMES[0] : themeById(s.theme);
    return s.accent ? { ...base, accent: s.accent } : base;
  }, [s.theme, s.accent, assets]);
}

export function Studio({ state, api, t, lang, setLang }: Props) {
  const { project } = state;
  const { settings: s, content } = project;
  const [tab, setTab] = useState<Tab>('images');
  const [selected, setSelected] = useState<string | null>(null);
  const [cropping, setCropping] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [fontTick, setFontTick] = useState(0);
  // Layout animations only start once fonts and stage size have settled,
  // otherwise the first paint slides every element into place on load.
  const [settled, setSettled] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [focusField, setFocusField] = useState<string | null>(null);

  const ordered = useMemo(() => project.order.map((id) => state.assets[id]).filter(Boolean), [project.order, state.assets]);
  const theme = useTheme(s, ordered);
  const fonts = fontsById(s.fonts);

  useEffect(() => {
    let live = true;
    Promise.all(fontFaces(fonts).map((f) => document.fonts.load(f).catch(() => null))).then(() => {
      if (!live) return;
      clearMeasureCache();
      setFontTick((x) => x + 1);
      setTimeout(() => live && setSettled(true), 150);
    });
    return () => { live = false; };
  }, [fonts.id]);

  // Crop changes must not re-run the layout engine.
  const layoutAssets = useMemo(() => ordered.map(({ crop: _c, ...a }) => a as Asset), [JSON.stringify(ordered.map(({ crop: _c, url: _u, thumb: _t, ...a }) => a))]);
  const layout = useMemo(() => buildLayout({ assets: layoutAssets, content, settings: s, theme, fonts }), [layoutAssets, content, s, theme, fonts, fontTick]);

  /* ---------- updates ---------- */
  const setSettings = useCallback((patch: Partial<Settings>) => api.commit((st) => ({ ...st, project: { ...st.project, settings: { ...st.project.settings, ...patch } } })), [api]);
  const setContent = useCallback((patch: Partial<Content>, record = true) => api.commit((st) => ({ ...st, project: { ...st.project, content: { ...st.project.content, ...patch } } }), record), [api]);
  const setAsset = useCallback((id: string, patch: Partial<Asset>, record = true) => api.commit((st) => {
    let assets = { ...st.assets, [id]: { ...st.assets[id], ...patch } };
    if (patch.hero) for (const k of Object.keys(assets)) if (k !== id && assets[k].hero) assets = { ...assets, [k]: { ...assets[k], hero: false } };
    return { ...st, assets };
  }, record), [api]);
  const swap = useCallback((a: string, b: string) => api.commit((st) => {
    const order = [...st.project.order];
    const i = order.indexOf(a), j = order.indexOf(b);
    [order[i], order[j]] = [order[j], order[i]];
    // Swapping with the hero moves the hero flag too, so the dragged image takes its place.
    let assets = st.assets;
    const hero = heroOf(st.project.order.map((id) => st.assets[id]));
    if (hero === a || hero === b) {
      const next = hero === a ? b : a;
      assets = { ...assets, [hero]: { ...assets[hero], hero: false }, [next]: { ...assets[next], hero: true } };
    }
    return { ...st, assets, project: { ...st.project, order } };
  }), [api]);

  const ranked = useMemo(() => rankTemplates(layoutAssets), [layoutAssets]);
  // Every press must give a board that looks different: try the next seeds until the image
  // boxes move, then fall over to the next layout style.
  const shuffle = useCallback(() => {
    if (s.family === 'learned') {
      const cur = s.template === -1 ? ranked[0]?.i : s.template;
      const pos = ranked.findIndex((r) => r.i === cur);
      setSettings({ template: ranked[(pos + 1) % Math.min(ranked.length, 8)].i });
      return;
    }
    const sig = (L: ReturnType<typeof buildLayout>) => L.images.map((b) => `${b.id}${Math.round(b.x)},${Math.round(b.y)},${Math.round(b.w)}`).join('|') + L.texts.slice(0, 3).map((r) => Math.round(r.x)).join();
    const now = sig(layout);
    for (let k = 1; k <= 12; k++) {
      const v = { seed: s.seed + k };
      if (sig(buildLayout({ assets: layoutAssets, content, settings: { ...s, ...v }, theme, fonts })) !== now) { setSettings(v); return; }
    }
    const fams: Family[] = ['classic', 'sidebar', 'bold', 'mosaic'];
    setSettings({ family: fams[(fams.indexOf(s.family) + 1) % fams.length], seed: s.seed + 1 });
  }, [s, ranked, setSettings, layout, layoutAssets, content, theme, fonts]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === ' ') { e.preventDefault(); shuffle(); }
      if (e.key === 'Escape') { setSelected(null); setCropping(null); }
      if ((e.key === 'Delete' || e.key === 'Backspace') && selected) { api.removeAsset(selected); setSelected(null); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [shuffle, selected, api]);

  /* ---------- variants ---------- */
  const variants = useMemo(() => {
    const list: Partial<Settings>[] = [];
    const fams: Family[] = ['classic', 'sidebar', 'bold', 'mosaic'];
    for (const f of fams) list.push({ family: f, seed: f === s.family ? s.seed : s.seed + fams.indexOf(f) * 7 });
    for (const f of fams) list.push({ family: f, seed: s.seed + 101 + fams.indexOf(f) });
    ranked.slice(0, 4).forEach((r) => list.push({ family: 'learned', template: r.i }));
    return list.map((v) => ({ v, L: buildLayout({ assets: layoutAssets, content, settings: { ...s, ...v }, theme, fonts }) }));
  }, [layoutAssets, content, s, theme, fonts, ranked, fontTick]);

  /* ---------- stage sizing ---------- */
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 800, h: 600 });
  useLayoutEffect(() => {
    const el = stage.current!;
    setBox({ w: el.clientWidth, h: el.clientHeight });
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const fit = Math.min((box.w - 64) / layout.W, (box.h - 64) / layout.H);
  const scale = Math.max(0.05, fit * zoom);

  const onText = useCallback((field: string) => {
    if (field.startsWith('caption:')) { setTab('images'); setFocusField(`cap-${field.slice(8)}`); }
    else { setTab('text'); setFocusField(`f-${field}`); }
  }, []);
  useEffect(() => {
    if (!focusField) return;
    const h = setTimeout(() => {
      const el = document.getElementById(focusField) as HTMLInputElement | null;
      el?.focus(); el?.select?.();
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      setFocusField(null);
    }, 60);
    return () => clearTimeout(h);
  }, [focusField, tab]);

  const toolbar = useCallback((b: ImageBox, px: { x: number; y: number; w: number; h: number }) => {
    const a = state.assets[b.id];
    if (!a) return null;
    const top = px.y < 56;
    return (
      <div className="img-toolbar" onPointerDown={(e) => e.stopPropagation()}
        style={{ left: px.x + px.w / 2, top: top ? px.y + 10 : px.y - 10, transform: `translate(-50%, ${top ? '0' : '-100%'})` }}>
        <select value={a.kind} onChange={(e) => setAsset(a.id, { kind: e.target.value as Asset['kind'] })}>
          {KINDS.map((k) => <option key={k} value={k}>{t.kinds[k]}</option>)}
        </select>
        <button className={a.hero ? 'on' : ''} title={t.hero} onClick={() => setAsset(a.id, { hero: !a.hero })}>{Icon.star}</button>
        <button title={b.fit === 'cover' ? t.fit : t.fill} onClick={() => setAsset(a.id, { fit: b.fit === 'cover' ? 'contain' : 'cover' })}>{b.fit === 'cover' ? Icon.fit : Icon.fill}</button>
        {b.fit === 'cover' && <button className={cropping === a.id ? 'on' : ''} title={t.cropTip} onClick={() => setCropping(cropping === a.id ? null : a.id)}>{Icon.crop}</button>}
        <button title={t.remove} onClick={() => { api.removeAsset(a.id); setSelected(null); }}>{Icon.trash}</button>
      </div>
    );
  }, [state.assets, t, setAsset, cropping, api]);

  const ar = lang === 'ar';
  const editFree = () => {
    const fresh = () => layoutToDoc(layout, Object.fromEntries(ordered.map((a) => [a.id, a.name])), content as unknown as Record<string, string>, theme.card);
    const keep = project.doc && confirm(t.keepEdits);
    api.commit((st) => ({ ...st, project: { ...st.project, mode: 'edit', doc: keep ? st.project.doc : fresh() } }));
  };
  useCommands('studio', () => {
    const G = ar ? 'اللوح التلقائي' : 'Auto board', D = ar ? 'التصميم' : 'Design';
    return [
      { id: 's-shuffle', title: t.shuffle, group: G, keywords: 'shuffle random layout', hint: 'Space', run: shuffle },
      { id: 's-export', title: t.export, group: G, keywords: 'export download pdf png print تصدير', run: () => setExporting(true) },
      { id: 's-edit', title: t.editFree, group: G, keywords: 'edit free editor layers photoshop تعديل', run: editFree },
      { id: 's-undo', title: t.undo, group: G, hint: 'Ctrl+Z', run: api.undo },
      ...(['images', 'text', 'design'] as const).map((k) => ({ id: 's-tab-' + k, title: (ar ? 'افتح ' : 'Open ') + t[k], group: G, keywords: k, run: () => setTab(k) })),
      { id: 's-write', title: t.write, group: G, keywords: 'ai write text generate كتابة نص', run: () => { setTab('text'); setTimeout(() => (document.querySelector('.writer .btn') as HTMLButtonElement | null)?.click(), 80); } },
      ...(['classic', 'sidebar', 'bold', 'mosaic', 'learned'] as const).map((f) => ({ id: 's-fam-' + f, title: (ar ? 'نمط: ' : 'Layout: ') + t[f], group: D, keywords: 'layout style family', run: () => setSettings({ family: f, template: -1 }) })),
      ...THEMES.map((th) => ({ id: 's-theme-' + th.id, title: (ar ? 'ألوان: ' : 'Colours: ') + th.name, group: D, keywords: 'theme colour color palette', run: () => setSettings({ theme: th.id, accent: undefined }) })),
      ...FONTS.map((f) => ({ id: 's-font-' + f.id, title: (ar ? 'خط: ' : 'Fonts: ') + f.name, group: D, keywords: 'font typography type', run: () => setSettings({ fonts: f.id }) })),
      ...PAPERS.map((p) => ({ id: 's-paper-' + p.id, title: (ar ? 'ورق ' : 'Paper ') + p.label, group: D, keywords: 'paper size format a0 a1 a2 a3', run: () => setSettings({ paper: p.id }) })),
      { id: 's-land', title: s.landscape ? t.portrait : t.landscape, group: D, keywords: 'orientation landscape portrait', run: () => setSettings({ landscape: !s.landscape }) },
      ...ordered.map((a) => ({ id: 's-img-' + a.id, title: (ar ? 'صورة: ' : 'Image: ') + a.name, group: ar ? 'صورك' : 'Your images', keywords: a.kind, icon: a.thumb, run: () => { setTab('images'); setSelected(a.id); } })),
    ];
  });

  const variantKey = (v: Partial<Settings>) => v.family === 'learned' ? `l${v.template}` : `${v.family}${v.seed}`;
  const currentKey = s.family === 'learned' ? `l${s.template === -1 ? ranked[0]?.i : s.template}` : `${s.family}${s.seed}`;

  return (
    <div className="studio">
      <header className="topbar">
        <div className="topbar-start">
          <button className="logo-btn" onClick={api.goHome} data-tip={ar ? 'الرئيسية|ارجع لصناديق الرسومات والقوالب والأمثلة' : 'Home|Back to the drawing boxes, templates and examples'}><Logo /></button>
          <button className="chip back" onClick={api.goHome}>{ar ? '→ صوري' : '← My drawings'}</button>
          <span className="sep" />
          <button className="icon-btn" onClick={api.undo} disabled={!api.canUndo} title={`${t.undo} (Ctrl+Z)`}>{Icon.undo}</button>
          <button className="icon-btn" onClick={api.redo} disabled={!api.canRedo} title={`${t.redo} (Ctrl+Shift+Z)`}>{Icon.redo}</button>
        </div>
        <div className="topbar-mid">
          <button className="btn ghost tpl" onClick={shuffle} title="Space">{Icon.shuffle}<span>{t.shuffle}</span></button>
          <button className="btn ghost tpl" onClick={api.openTemplate} title={t.useTemplate}>{ar ? 'انسخ بوستر' : 'Copy a poster'}</button>
          <button className="btn ghost tpl" onClick={api.openGallery}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="3" width="7" height="9" rx="1" /><rect x="14" y="3" width="7" height="5" rx="1" /><rect x="14" y="12" width="7" height="9" rx="1" /><rect x="3" y="16" width="7" height="5" rx="1" /></svg>
            <span>{lang === 'ar' ? 'القوالب' : 'Templates'}</span>
          </button>
        </div>
        <div className="topbar-end">
          <button className="chip" onClick={api.newProject}>{t.newProject}</button>
          <button className="btn edit" data-tour="edit" onClick={editFree}>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z" /></svg>
            <span>{t.editFree}</span>
          </button>
          <LangToggle lang={lang} setLang={setLang} />
          <button className="btn primary" onClick={() => setExporting(true)}>{Icon.download}<span>{t.export}</span></button>
        </div>
      </header>

      <aside className="panel">
        <nav className="tabs">
          {(['images', 'text', 'design'] as Tab[]).map((k) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{t[k]}</button>
          ))}
          <i className="tab-ink" style={{ ['--i' as any]: ['images', 'text', 'design'].indexOf(tab) }} />
        </nav>
        <div className="panel-body" key={tab}>
          {tab === 'images' && <ImagesPanel t={t} assets={ordered} selected={selected} onSelect={setSelected} setAsset={setAsset} api={api} />}
          {tab === 'text' && <TextPanel t={t} content={content} assets={ordered} setContent={setContent} lang={lang} />}
          {tab === 'design' && <DesignPanel t={t} s={s} setSettings={setSettings} assets={ordered} fonts={FONTS} />}
        </div>
      </aside>

      <main className="stage" ref={stage}
        onDragOver={(e) => e.preventDefault()}
        onDrop={async (e) => { e.preventDefault(); const { blobs, failed } = await imagesFromTransfer(e.dataTransfer); if (failed.length && !blobs.length) toast(lang === 'ar' ? 'الموقع منع التحميل. كليك يمين ← نسخ الصورة ← Ctrl+V.' : 'The site blocked the download. Right-click → Copy image → Ctrl+V.'); api.addFiles(blobs); }}>
        <div className="stage-scroll" style={{ overflow: zoom > 1 ? 'auto' : 'hidden' }}>
          <div className="stage-inner" style={{ minWidth: layout.W * scale + 64, minHeight: layout.H * scale + 64 }}>
            <div className={`sheet${settled ? ' settled' : ''}`} style={{ width: layout.W * scale, height: layout.H * scale }}>
              <PosterView layout={layout} assets={state.assets} scale={scale} card={theme.card} interactive animate={settled}
                selected={selected} onSelect={setSelected} onSwap={swap}
                onCrop={(id, crop) => setAsset(id, { crop }, false)} onText={onText}
                renderToolbar={toolbar} cropping={cropping} setCropping={setCropping} />
            </div>
          </div>
        </div>
        <div className="stage-hint">{cropping ? t.cropTip : t.tipDrag}</div>
        <div className="zoom">
          <button onClick={() => setZoom((z) => Math.max(1, z / 1.25))}>−</button>
          <EditNum value={zoom * 100} unit="%" min={100} max={400} onChange={(v) => setZoom(v / 100)} />
          <button onClick={() => setZoom((z) => Math.min(4, z * 1.25))}>+</button>
        </div>
      </main>

      <section className="variants">
        <span className="variants-label">{t.layouts}</span>
        <div className="variants-row">
          {variants.map(({ v, L }) => {
            const k = variantKey(v);
            const sc = 112 / L.H;
            return (
              <button key={k} className={`variant${k === currentKey ? ' on' : ''}`} onClick={() => setSettings(v)} title={t[v.family!]}>
                <PosterView layout={L} assets={state.assets} scale={sc} card={theme.card} thumbs />
              </button>
            );
          })}
        </div>
      </section>

      {exporting && <ExportDialog t={t} layout={layout} assets={state.assets} settings={s} card={theme.card} name={content.title} onClose={() => setExporting(false)} />}
    </div>
  );
}
