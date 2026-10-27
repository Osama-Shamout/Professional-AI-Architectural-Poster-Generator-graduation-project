// One place that decides which writer runs: built-in, free in-browser AI, or Gemini.
import { useEffect, useState } from 'react';
import type { Asset, Content } from '../types';
import type { UILang } from '../lib/i18n';
import { writeOffline, writeWithGemini, type Draft } from '../lib/writer';
import { blobGet } from '../lib/store';
import { MODELS, isDownloaded, isReady, loadModel, rewriteLocal, webgpuSupported, writeLocal, type RewriteMode } from './local';

export type Engine = 'builtin' | 'local' | 'gemini';
const safe = <T,>(f: () => T, fb: T) => { try { return f(); } catch { return fb; } };

export function useAi() {
  const [engine, setEngineState] = useState<Engine>(() => (safe(() => localStorage.getItem('atelier-ai'), null) as Engine) || 'builtin');
  const [model, setModelState] = useState(() => safe(() => localStorage.getItem('atelier-ai-model'), null) || MODELS[0].id);
  const [key, setKeyState] = useState(() => safe(() => localStorage.getItem('atelier-gemini'), null) ?? '');
  const [gpu, setGpu] = useState<boolean | null>(null);
  const [cached, setCached] = useState(false);
  const [progress, setProgress] = useState<{ p: number; text: string } | null>(null);

  useEffect(() => { webgpuSupported().then(setGpu); }, []);
  useEffect(() => { isDownloaded(model).then(setCached); }, [model]);

  const setEngine = (e: Engine) => { setEngineState(e); safe(() => localStorage.setItem('atelier-ai', e), undefined); };
  const setModel = (m: string) => { setModelState(m); safe(() => localStorage.setItem('atelier-ai-model', m), undefined); };
  const setKey = (k: string) => { setKeyState(k); safe(() => localStorage.setItem('atelier-gemini', k), undefined); };

  /** Download + start the in-browser model (with progress). */
  const prepare = async () => {
    if (isReady(model)) return;
    setProgress({ p: 0, text: '' });
    try { await loadModel(model, (p, text) => setProgress({ p, text })); setCached(true); }
    finally { setProgress(null); }
  };

  const write = async (brief: string, assets: Asset[], content: Content, lang: 'en' | 'ar', seed: number): Promise<Draft> => {
    if (engine === 'local') { await prepare(); return writeLocal(model, brief, assets, content, lang); }
    if (engine === 'gemini' && key.trim()) {
      const hero = assets.find((a) => a.hero) ?? assets.find((a) => a.kind === 'render');
      const b = hero ? await blobGet(hero.id) : undefined;
      return writeWithGemini(key.trim(), brief, assets, content, b?.preview, lang);
    }
    await new Promise((r) => setTimeout(r, 400));
    return writeOffline(brief || content.description || 'architecture project', assets, seed, lang);
  };

  const rewrite = async (text: string, mode: RewriteMode, lang: 'en' | 'ar') => {
    await prepare();
    return rewriteLocal(model, text, mode, lang);
  };

  return { engine, setEngine, model, setModel, key, setKey, gpu, cached, progress, prepare, write, rewrite, ready: isReady(model) };
}
export type Ai = ReturnType<typeof useAi>;

export function EnginePicker({ ai, lang }: { ai: Ai; lang: UILang }) {
  const ar = lang === 'ar';
  const L = (en: string, a: string) => (ar ? a : en);
  const m = MODELS.find((x) => x.id === ai.model) ?? MODELS[0];
  return (
    <div className="ai-engine">
      <span className="field-label">{L('Writer', 'الكاتب')}</span>
      <div className="ai-opts">
        <button className={ai.engine === 'builtin' ? 'on' : ''} onClick={() => ai.setEngine('builtin')}>
          <b>{L('Built-in', 'مدمج')}</b><small>{L('Instant · offline', 'فوري · بدون نت')}</small>
        </button>
        <button className={ai.engine === 'local' ? 'on' : ''} disabled={ai.gpu === false} onClick={() => ai.setEngine('local')}>
          <b>{L('Free AI', 'ذكاء مجاني')} ✨</b><small>{ai.gpu === false ? L('Needs Chrome/Edge', 'بده Chrome أو Edge') : L('Runs on your device', 'بشتغل على جهازك')}</small>
        </button>
        <button className={ai.engine === 'gemini' ? 'on' : ''} onClick={() => ai.setEngine('gemini')}>
          <b>Gemini</b><small>{L('Your own key', 'بمفتاحك')}</small>
        </button>
      </div>
      {ai.engine === 'local' && (
        <div className="ai-local">
          <select value={ai.model} onChange={(e) => ai.setModel(e.target.value)}>
            {MODELS.map((x) => <option key={x.id} value={x.id}>{ar ? x.ar : x.en} · {x.size}</option>)}
          </select>
          {ai.progress ? (
            <div className="ai-progress">
              <div className="busy-bar"><i style={{ width: `${Math.round(ai.progress.p * 100)}%` }} /></div>
              <small>{L('Downloading the AI model once…', 'عم ننزّل نموذج الذكاء مرة وحدة…')} {Math.round(ai.progress.p * 100)}%</small>
            </div>
          ) : ai.ready ? (
            <small className="ai-ok">● {L('Ready — works offline from now on', 'جاهز — بشتغل بدون نت من هلأ')}</small>
          ) : (
            <>
              <small className="field-hint">{ai.cached
                ? L('Downloaded. It starts in a few seconds the first time you write.', 'منزّل. بيشتغل خلال ثواني أول ما تكتب.')
                : L(`Free and private: the model (${m.size}) downloads once and then runs on your computer. Nothing is sent to any server. Specialised prompts for architecture.`, `مجاني وخاص: النموذج (${m.size}) بينزل مرة وحدة وبعدين بشتغل على جهازك. ما في إشي بينبعت لأي سيرفر. ومضبوط خصيصاً للعمارة.`)}</small>
              <button className="chip xs" onClick={() => ai.prepare().catch((e) => alert(e.message))}>{ai.cached ? L('Start AI now', 'شغّل الذكاء هلأ') : L(`Download (${m.size})`, `نزّل (${m.size})`)}</button>
            </>
          )}
        </div>
      )}
      {ai.engine === 'gemini' && (
        <label className="field">
          <input type="password" value={ai.key} placeholder="AIza…" onChange={(e) => ai.setKey(e.target.value)} />
          <small className="field-hint">{L('Free key from aistudio.google.com. Gemini also looks at your main render.', 'مفتاح مجاني من aistudio.google.com. Gemini كمان بشوف الريندر الرئيسي.')}</small>
        </label>
      )}
    </div>
  );
}

/** ✨ menu next to a text field: improve, academic, shorter, longer, translate. */
export function RewriteMenu({ ai, lang, text, onResult }: { ai: Ai; lang: UILang; text: string; onResult: (t: string) => void }) {
  const ar = lang === 'ar';
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const modes: [RewriteMode, string, string][] = [
    ['improve', 'Improve', 'حسّن'], ['academic', 'Academic tone', 'لغة أكاديمية'], ['shorter', 'Shorter', 'أقصر'],
    ['longer', 'More detail', 'تفاصيل أكثر'], ['to-ar', 'Translate to Arabic', 'ترجم للعربي'], ['to-en', 'Translate to English', 'ترجم للإنجليزي'],
  ];
  if (!text.trim()) return null;
  return (
    <span className="rw">
      <button className={`rw-btn${busy ? ' loading' : ''}`} title={ar ? 'أدوات الذكاء الاصطناعي' : 'AI tools'} onClick={() => setOpen(!open)} disabled={busy}>✨{busy ? '…' : ''}</button>
      {open && (
        <span className="rw-menu" onPointerDown={(e) => e.stopPropagation()}>
          {ai.gpu === false && <small>{ar ? 'بده Chrome أو Edge مع WebGPU' : 'Needs Chrome/Edge with WebGPU'}</small>}
          {modes.map(([m, en, a]) => (
            <button key={m} disabled={ai.gpu === false} onClick={async () => {
              setOpen(false); setBusy(true);
              try { onResult(await ai.rewrite(text, m, /[؀-ۿ]/.test(text) ? 'ar' : 'en')); } catch (e: any) { alert(e.message ?? String(e)); }
              setBusy(false);
            }}>{ar ? a : en}</button>
          ))}
        </span>
      )}
    </span>
  );
}
