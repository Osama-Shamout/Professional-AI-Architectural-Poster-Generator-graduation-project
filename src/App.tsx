import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Asset, Content, Kind, Project, Settings } from './types';
import { importFile } from './lib/images';
import { blobClear, blobGet, blobSet, kvGet, kvSet } from './lib/store';
import { sampleContent, sampleFiles } from './lib/sample';
import { STRINGS, type UILang } from './lib/i18n';
import { Landing, type HomeTab } from './components/Landing';
import type { Example } from './components/HomeParts';
import { Studio } from './components/Studio';
import { Editor } from './editor/Editor';
import { TemplateWizard } from './template/Wizard';
import type { Region } from './template/detect';
import { Gallery } from './presets/Gallery';
import { CommandPalette } from './components/CommandPalette';
import { LanguageGate, Tour } from './components/Tour';
import { Tooltips } from './components/Tooltips';
import { WebImport } from './components/WebImport';
import { useCommands } from './lib/commands';
import { PRESETS as ALL_PRESETS } from './presets';
import { buildPreset, type Preset } from './presets';
import { customFontNames, loadCustomFonts } from './lib/fonts';
import { IMAGE_ACCEPT, normalizeImage } from './lib/tiff';

export interface State { project: Project; assets: Record<string, Asset> }

const EMPTY_CONTENT: Content = {
  title: '', subtitle: '', concept: '', description: '', student: '', supervisor: '', university: '', course: '', year: String(new Date().getFullYear()), brief: '',
};

export const DEFAULT_SETTINGS: Settings = {
  paper: 'A1', landscape: false, theme: 'gallery', fonts: 'swiss', family: 'classic', seed: 1, template: -1,
  density: 1, captions: true, textScale: 1, drawingMode: 'auto',
};

const fresh = (): State => ({ project: { version: 1, content: { ...EMPTY_CONTENT }, settings: { ...DEFAULT_SETTINGS }, order: [] }, assets: {} });

type Meta = Omit<Asset, 'url' | 'thumb'>;

export default function App() {
  const [state, setState] = useState<State>(fresh);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState<number | null>(null);
  const [templateFile, setTemplateFile] = useState<Blob | null>(null);
  const [templateExisting, setTemplateExisting] = useState<Region[] | undefined>(undefined);
  const [gallery, setGallery] = useState(false);
  // Home (tabs, sorted upload) or the board itself. Having images no longer forces the board open.
  const [view, setView] = useState<'home' | 'work'>('home');
  const [homeTab, setHomeTab] = useState<HomeTab>('start');
  const templateInput = useRef<HTMLInputElement>(null);
  const [lang, setLang] = useState<UILang>(() => (localStorage.getItem('atelier-lang') as UILang) || (navigator.language.startsWith('ar') ? 'ar' : 'en'));
  const past = useRef<State[]>([]);
  const current = useRef<State>(state);
  current.current = state;
  const pending = useRef<State | null>(null);
  const future = useRef<State[]>([]);
  const [, force] = useState(0);
  const t = STRINGS[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
    localStorage.setItem('atelier-lang', lang);
  }, [lang]);

  /* ---------- load from IndexedDB ---------- */
  useEffect(() => {
    (async () => {
      await loadCustomFonts().catch(() => {});
      try {
        const saved = await kvGet<{ project: Project; assets: Meta[] }>('current');
        if (saved?.project) {
          const assets: Record<string, Asset> = {};
          for (const m of saved.assets) {
            const b = await blobGet(m.id);
            if (!b) continue;
            assets[m.id] = { ...m, url: URL.createObjectURL(b.preview), thumb: URL.createObjectURL(b.thumb) };
          }
          const order = saved.project.order.filter((id) => assets[id]);
          setState({ project: { ...saved.project, order, settings: { ...DEFAULT_SETTINGS, ...saved.project.settings } }, assets });
          if (order.length || saved.project.doc) setView('work');
        }
      } catch (e) { console.warn('Could not restore project', e); }
      setLoaded(true);
    })();
  }, []);

  /* ---------- autosave ---------- */
  const [saved, setSaved] = useState<'saved' | 'saving' | 'error'>('saved');
  const saveNow = useCallback(() => {
    // Save every asset, including ones used only by the editor (PSD layers, template crops).
    const s0 = current.current;
    const assets: Meta[] = Object.values(s0.assets).map(({ url: _u, thumb: _t, ...m }) => m);
    return kvSet('current', { project: s0.project, assets, savedAt: Date.now() }).then(() => setSaved('saved'), () => setSaved('error'));
  }, []);
  useEffect(() => {
    if (!loaded) return;
    setSaved('saving');
    const h = setTimeout(saveNow, 400);
    return () => clearTimeout(h);
  }, [state, loaded, saveNow]);
  useEffect(() => {
    // Ask the browser to keep our storage even when the disk is nearly full.
    (navigator.storage as any)?.persist?.().catch?.(() => {});
    // Write immediately when the tab is hidden or closed (shutdown, sleep, closing the laptop).
    const flush = () => { if (document.visibilityState === 'hidden') saveNow(); };
    window.addEventListener('pagehide', saveNow);
    document.addEventListener('visibilitychange', flush);
    return () => { window.removeEventListener('pagehide', saveNow); document.removeEventListener('visibilitychange', flush); };
  }, [saveNow]);

  /* ---------- history ---------- */
  const commit = useCallback((fn: (s: State) => State, record = true) => {
    setState((s) => {
      const n = fn(s);
      if (record && n !== s) {
        past.current.push(s);
        if (past.current.length > 80) past.current.shift();
        future.current = [];
      }
      return n;
    });
    force((x) => x + 1);
  }, []);
  // Drags: one history entry per gesture, however many live updates it makes.
  const begin = useCallback(() => { if (!pending.current) pending.current = current.current; }, []);
  const end = useCallback(() => {
    const before = pending.current;
    pending.current = null;
    if (before && before !== current.current) {
      past.current.push(before);
      if (past.current.length > 80) past.current.shift();
      future.current = [];
      force((x) => x + 1);
    }
  }, []);
  const undo = useCallback(() => {
    const prev = past.current.pop();
    if (!prev) return;
    setState((s) => { future.current.push(s); return prev; });
    force((x) => x + 1);
  }, []);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    setState((s) => { past.current.push(s); return next; });
    force((x) => x + 1);
  }, []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [undo, redo]);

  /** Store an image exactly as given and register it (used by PSD import and templates). */
  const addRaw = useCallback(async (blob: Blob, name: string) => {
    const r = await importFile(blob, name, { raw: true });
    await blobSet(r.asset.id, { original: r.original, preview: r.preview, thumb: r.thumbBlob });
    return r.asset;
  }, []);

  const openPsd = useCallback(async (blob: Blob, name: string) => {
    if (current.current.project.doc && !confirm(STRINGS[lang].confirmReplaceDoc)) return;
    setBusy(0);
    try {
      const { importPsd } = await import('./editor/psd');
      const added: Asset[] = [];
      const { doc, warnings } = await importPsd(blob, async (b, n) => { const a = await addRaw(b, n); added.push(a); return a; }, customFontNames(), setBusy);
      const ratio = doc.W / doc.H;
      const landscape = ratio > 1;
      commit((s) => {
        const assets = { ...s.assets };
        added.forEach((x) => (assets[x.id] = x));
        return {
          ...s, assets,
          project: { ...s.project, doc, mode: 'edit', content: { ...s.project.content, title: s.project.content.title || name.replace(/.psd$/i, '') }, settings: { ...s.project.settings, landscape } },
        };
      });
      setView('work');
      if (warnings.length) console.info('PSD import notes:', warnings);
    } catch (e) {
      alert((lang === 'ar' ? 'ما قدرنا نفتح ملف PSD: ' : 'Could not open this PSD: ') + (e as Error).message);
    }
    setBusy(null);
  }, [addRaw, commit, lang]);

  /* ---------- importing ---------- */
  const addFiles = useCallback(async (files0: { blob: Blob; name: string }[], kind?: Kind): Promise<Asset[]> => {
    // TIFF exports become PNG first (browsers can't read TIFF).
    const files = await Promise.all(files0.map((f) => normalizeImage(f).catch((e) => { console.warn('TIFF decode failed', f.name, e); return f; })));
    const psd = files.find((f) => /.psd$/i.test(f.name) || f.blob.type === 'image/vnd.adobe.photoshop');
    if (psd) { await openPsd(psd.blob, psd.name); return []; }
    const imgs = files.filter((f) => f.blob.type.startsWith('image/'));
    if (!imgs.length) return [];
    setBusy(0);
    const added: Asset[] = [];
    for (let i = 0; i < imgs.length; i++) {
      try {
        const r = await importFile(imgs[i].blob, imgs[i].name);
        await blobSet(r.asset.id, { original: r.original, preview: r.preview, thumb: r.thumbBlob });
        // Put in a box on the home page: the student said what it is.
        if (kind) r.asset.kind = kind;
        added.push(r.asset);
      } catch (e) { console.warn('Skipped file', imgs[i].name, e); }
      setBusy((i + 1) / imgs.length);
    }
    commit((s) => {
      const assets = { ...s.assets };
      added.forEach((a) => (assets[a.id] = a));
      return { ...s, assets, project: { ...s.project, order: [...s.project.order, ...added.map((a) => a.id)] } };
    });
    setBusy(null);
    return added;
  }, [commit, openPsd]);

  /** Pick a poster image and open the template wizard. */
  const openTemplate = useCallback(() => templateInput.current?.click(), []);

  /** Re-open the wizard on the current template to add areas, keeping all edits. */
  const reopenTemplate = useCallback(async () => {
    const tpl = current.current.project.doc?.template;
    if (!tpl) return;
    const b = await blobGet(tpl.poster);
    if (!b) return;
    setTemplateExisting(tpl.regions);
    setTemplateFile(b.original);
  }, []);

  const createTemplate = useCallback(async (poster: ImageBitmap, regions: Region[], fill: boolean) => {
    const existing = templateExisting;
    setTemplateFile(null);
    setTemplateExisting(undefined);
    setBusy(0);
    try {
      const { buildTemplate } = await import('./template/build');
      const s0 = current.current;
      if (existing && s0.project.doc) {
        const oldIds = new Set(existing.map((r) => r.id));
        const all = regions.map(({ ...r }) => { delete (r as any).locked; return r; });
        const fresh = all.filter((r) => !oldIds.has(r.id));
        const { doc: built, assets } = await buildTemplate({ poster, regions: all, addImage: addRaw, onStep: setBusy });
        const newBg = built.layers.find((l) => l.slotOf === 'bg');
        const newLayers = built.layers.filter((l) => l.slotOf && fresh.some((r) => r.id === l.slotOf));
        commit((s) => {
          const all2 = { ...s.assets };
          assets.forEach((a) => (all2[a.id] = a));
          const doc = s.project.doc!;
          const layers = doc.layers.map((l) => (l.slotOf === 'bg' && newBg && l.type === 'image' && newBg.type === 'image' ? { ...l, asset: newBg.asset } : l));
          return { ...s, assets: all2, project: { ...s.project, doc: { ...doc, layers: [...layers, ...newLayers], template: { poster: doc.template!.poster, regions: all } } } };
        });
        setBusy(null);
        return;
      }
      const own = s0.project.order.map((id) => s0.assets[id]).filter(Boolean);
      const { doc, assets } = await buildTemplate({
        poster, regions, addImage: addRaw, onStep: setBusy,
        fill: fill && own.length ? { assets: own, content: s0.project.content } : undefined,
      });
      commit((s) => {
        const all = { ...s.assets };
        assets.forEach((a) => (all[a.id] = a));
        return { ...s, assets: all, project: { ...s.project, doc, mode: 'edit', settings: { ...s.project.settings, landscape: doc.W > doc.H } } };
      });
      setView('work');
    } catch (e) {
      alert((e as Error).message);
    }
    setBusy(null);
  }, [addRaw, commit, templateExisting]);

  const openGallery = useCallback(() => setGallery(true), []);
  const pickPreset = useCallback((p: Preset, palette?: import('./presets/kit').Palette, given?: { assets: Asset[]; content: Content }) => {
    const s0 = current.current;
    if (!given && s0.project.doc && !confirm(STRINGS[lang].confirmReplaceDoc)) return;
    const own = given?.assets ?? s0.project.order.map((id) => s0.assets[id]).filter(Boolean);
    const doc = buildPreset(p, own, given?.content ?? s0.project.content, 1000, 1414, palette);
    setGallery(false);
    commit((s) => ({ ...s, project: { ...s.project, doc, mode: 'edit', settings: { ...s.project.settings, landscape: false } } }));
    setView('work');
  }, [commit, lang]);

  const loadSample = useCallback(async (open = true) => {
    setBusy(0);
    const files = await sampleFiles();
    const c = await sampleContent();
    commit((s) => ({ ...s, project: { ...s.project, content: { ...s.project.content, ...c } } }), false);
    const added = await addFiles(files);
    if (open) setView('work');
    return { assets: added, content: { ...current.current.project.content, ...c } };
  }, [addFiles, commit]);

  const removeAsset = useCallback((id: string) => {
    commit((s) => {
      const assets = { ...s.assets };
      delete assets[id];
      return { ...s, assets, project: { ...s.project, order: s.project.order.filter((x) => x !== id) } };
    });
    // Blob stays for undo; it is cleaned when starting a new project.
  }, [commit]);

  const clearProject = useCallback(async () => {
    Object.values(current.current.assets).forEach((a) => { URL.revokeObjectURL(a.url); URL.revokeObjectURL(a.thumb); });
    await blobClear();
    past.current = []; future.current = [];
    setState(fresh());
    current.current = fresh();
  }, []);
  const newProject = useCallback(async () => {
    if (!confirm(t.confirmNew)) return;
    await clearProject();
    setHomeTab('start');
    setView('home');
  }, [clearProject, t]);

  /** An example board from the home page: the sample project, laid out like the example. */
  const openExample = useCallback(async (e: Example) => {
    const s0 = current.current;
    if (s0.project.order.length || s0.project.doc) { if (!confirm(t.confirmNew)) return; await clearProject(); }
    const got = await loadSample(false);
    if (e.preset) pickPreset(e.preset, undefined, got);
    else {
      commit((s) => ({ ...s, project: { ...s.project, mode: 'auto', settings: { ...s.project.settings, family: e.family!, theme: e.theme!, fonts: e.fonts!, seed: 1, template: -1 } } }), false);
      setView('work');
    }
  }, [clearProject, loadSample, pickPreset, commit, t]);

  const setKind = useCallback((id: string, kind: Kind) => commit((s) => ({ ...s, assets: { ...s.assets, [id]: { ...s.assets[id], kind } } })), [commit]);
  const setContent = useCallback((c: Partial<Content>) => commit((s) => ({ ...s, project: { ...s.project, content: { ...s.project.content, ...c } } }), false), [commit]);
  const goHome = useCallback(() => { setHomeTab('start'); setView('home'); }, []);

  const api = useMemo(() => ({ commit, begin, end, undo, redo, addFiles, addRaw, openPsd, openTemplate, reopenTemplate, openGallery, removeAsset, newProject, goHome, canUndo: past.current.length > 0, canRedo: future.current.length > 0 }),
    [commit, begin, end, undo, redo, addFiles, addRaw, openPsd, openTemplate, reopenTemplate, openGallery, removeAsset, newProject, goHome, past.current.length, future.current.length]);

  const ar = lang === 'ar';
  useCommands('app', () => [
    { id: 'lang', title: ar ? 'English · غيّر اللغة' : 'العربية · Switch language', group: ar ? 'عام' : 'General', keywords: 'language arabic english لغة', run: () => setLang(lang === 'ar' ? 'en' : 'ar') },
    { id: 'tour', title: ar ? 'اعرض الشرح من جديد' : 'Show the tutorial again', group: ar ? 'عام' : 'General', keywords: 'help tour guide tutorial شرح مساعدة', run: () => window.dispatchEvent(new Event('atelier-tour')) },
    { id: 'gallery', title: ar ? 'افتح القوالب' : 'Open the designer templates', group: ar ? 'عام' : 'General', keywords: 'templates gallery قوالب', run: openGallery },
    { id: 'tpl', title: ar ? 'حوّل بوستر لقالب' : 'Turn a poster into a template', group: ar ? 'عام' : 'General', keywords: 'poster template copy layout بوستر قالب', run: openTemplate },
    { id: 'sample', title: ar ? 'افتح المشروع التجريبي' : 'Load the sample project', group: ar ? 'عام' : 'General', keywords: 'sample demo example تجريبي', run: () => loadSample() },
    { id: 'new', title: ar ? 'مشروع جديد' : 'New project', group: ar ? 'عام' : 'General', keywords: 'new reset clear جديد', run: newProject },
    ...ALL_PRESETS.map((p) => ({ id: 'preset-' + p.id, title: (ar ? 'قالب: ' : 'Template: ') + p.name, group: ar ? 'القوالب' : 'Templates', keywords: `template ${p.cat} ${p.pal} ${p.type}`, run: () => pickPreset(p) })),
  ]);

  if (!loaded) return <div className="boot"><div className="boot-mark" /></div>;
  const hasBoard = state.project.order.length > 0 || (state.project.mode === 'edit' && !!state.project.doc);
  const hasAssets = view === 'work' && hasBoard;
  const ordered = state.project.order.map((id) => state.assets[id]).filter(Boolean);

  return (
    <>
      {hasAssets && state.project.mode === 'edit' && state.project.doc
        ? <Editor state={state} api={api} t={t} lang={lang} setLang={setLang}
            onExit={() => commit((s) => ({ ...s, project: { ...s.project, mode: 'auto' } }), false)} />
        : hasAssets
        ? <Studio state={state} api={api} t={t} lang={lang} setLang={setLang} />
        : <Landing t={t} lang={lang} setLang={setLang} tab={homeTab} setTab={setHomeTab} assets={ordered} all={state.assets} content={state.project.content}
            setContent={setContent} onFiles={addFiles} setKind={setKind} remove={removeAsset} onBuild={() => setView('work')} onSample={() => loadSample()}
            onTemplate={openTemplate} onPreset={pickPreset} onExample={openExample} onPsd={addFiles} hasBoard={hasBoard} busy={busy !== null} />}
      <input ref={templateInput} type="file" accept={IMAGE_ACCEPT} hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setTemplateFile(f); }} />
      <CommandPalette lang={lang} />
      <Tooltips lang={lang} />
      <WebImport lang={lang} onImages={async (f) => {
        const added = await addFiles(f);
        // In the free editor, new images also become layers.
        if (added.length) window.dispatchEvent(new CustomEvent('atelier-added', { detail: added }));
      }} />
      {hasAssets && (
        <div className={`savepill ${saved}`} data-tip={lang === 'ar' ? 'حفظ تلقائي|كل تعديل بينحفظ على جهازك فوراً، حتى لو انطفى الجهاز.' : 'Autosave|Every change is saved on this computer right away — even if it shuts down.'}>
          <i />{saved === 'saving' ? (lang === 'ar' ? 'عم نحفظ…' : 'Saving…') : saved === 'error' ? (lang === 'ar' ? 'ما انحفظ!' : 'Not saved!') : (lang === 'ar' ? 'محفوظ ✓' : 'Saved ✓')}
        </div>
      )}
      <LanguageGate setLang={setLang} />
      <Tour key={hasAssets ? (state.project.mode === 'edit' && state.project.doc ? 'editor' : 'studio') : 'landing'} lang={lang}
        screen={hasAssets ? (state.project.mode === 'edit' && state.project.doc ? 'editor' : 'studio') : 'landing'} />
      {gallery && (
        <Gallery lang={lang} assets={ordered} all={state.assets}
          content={state.project.content} onPick={pickPreset} onClose={() => setGallery(false)} />
      )}
      {templateFile && (
        <TemplateWizard lang={lang} file={templateFile} hasProject={state.project.order.length > 0} existing={templateExisting}
          onCancel={() => { setTemplateFile(null); setTemplateExisting(undefined); }} onCreate={createTemplate} />
      )}
      {busy !== null && (
        <div className="busy">
          <div className="busy-card">
            <div className="busy-bar"><i style={{ width: `${Math.round(busy * 100)}%` }} /></div>
            <span>{lang === 'ar' ? 'عم نحضّر صورك…' : 'Preparing your images…'}</span>
          </div>
        </div>
      )}
    </>
  );
}

export type Api = {
  commit: (fn: (s: State) => State, record?: boolean) => void;
  begin: () => void; end: () => void;
  undo: () => void; redo: () => void;
  addFiles: (f: { blob: Blob; name: string }[], kind?: Kind) => Promise<Asset[]>;
  addRaw: (blob: Blob, name: string) => Promise<Asset>;
  openPsd: (blob: Blob, name: string) => Promise<void>;
  openTemplate: () => void;
  openGallery: () => void;
  reopenTemplate: () => void;
  removeAsset: (id: string) => void;
  newProject: () => void;
  goHome: () => void;
  canUndo: boolean; canRedo: boolean;
};

