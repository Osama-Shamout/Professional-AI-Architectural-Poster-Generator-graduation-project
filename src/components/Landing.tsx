import { useEffect, useRef, useState } from 'react';
import type { Asset, Content, Kind } from '../types';
import type { Strings, UILang } from '../lib/i18n';
import { LangToggle, Logo } from './ui';
import { imagesFromTransfer } from '../lib/webimport';
import { openLinkDialog } from './WebImport';
import { IMAGE_ACCEPT } from '../lib/tiff';
import { Gallery } from '../presets/Gallery';
import type { Preset } from '../presets';
import type { Palette } from '../presets/kit';
import { Examples, KindBoxes, filesFrom, loadSampleOnce, useSample, type Example, type Files } from './HomeParts';

export { filesFrom };

export type HomeTab = 'start' | 'templates' | 'examples' | 'copy' | 'tools';

interface Props {
  t: Strings; lang: UILang; setLang: (l: UILang) => void;
  tab: HomeTab; setTab: (t: HomeTab) => void;
  assets: Asset[]; all: Record<string, Asset>; content: Content;
  setContent: (c: Partial<Content>) => void;
  onFiles: (f: Files, kind?: Kind) => void;
  setKind: (id: string, k: Kind) => void;
  remove: (id: string) => void;
  onBuild: () => void;
  onSample: () => void;
  onTemplate: () => void;
  onPreset: (p: Preset, palette?: Palette) => void;
  onExample: (e: Example) => void;
  onPsd: (f: Files) => void;
  hasBoard: boolean;
  busy: boolean;
}

const TABS: { id: HomeTab; en: string; ar: string }[] = [
  { id: 'start', en: 'Start a board', ar: 'ابدأ لوحة' },
  { id: 'templates', en: 'Templates', ar: 'القوالب' },
  { id: 'examples', en: 'Examples', ar: 'أمثلة' },
  { id: 'copy', en: 'Copy a poster', ar: 'انسخ بوستر' },
  { id: 'tools', en: 'Tools', ar: 'الأدوات' },
];

export function Landing(p: Props) {
  const { lang, setLang, tab, setTab, busy } = p;
  const ar = lang === 'ar';
  const [over, setOver] = useState(false);
  const sample = useSample(tab === 'examples');
  const go = (k: HomeTab) => { setTab(k); window.scrollTo({ top: 0 }); };
  // Draw the example boards' sample project while the student is still reading the home page.
  useEffect(() => {
    const h = setTimeout(() => { loadSampleOnce(); }, 2500);
    return () => clearTimeout(h);
  }, []);
  return (
    <div className={`landing${over ? ' over' : ''}`}
      onDragOver={(e) => { e.preventDefault(); if (tab === 'start') setOver(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setOver(false); }}
      onDrop={async (e) => { e.preventDefault(); setOver(false); if (tab !== 'start') setTab('start'); const { blobs } = await imagesFromTransfer(e.dataTransfer); p.onFiles(blobs); }}>
      <header className="land-top">
        <button className="logo-btn" onClick={() => go('start')} aria-label="Atelier"><Logo /></button>
        <nav className="home-tabs" role="tablist" aria-label={ar ? 'أقسام الموقع' : 'Sections'}
          onPointerLeave={(e) => e.currentTarget.classList.remove('hovering')}>
          {TABS.map((x) => (
            <button key={x.id} role="tab"
              onPointerEnter={(e) => {
                // The hover pill slides to this tab (motion.css .home-tabs::before).
                const b = e.currentTarget, nav = b.parentElement!;
                nav.style.setProperty('--hx', `${b.offsetLeft}px`);
                nav.style.setProperty('--hw', `${b.offsetWidth}px`);
                nav.classList.add('hovering');
              }} aria-selected={tab === x.id} className={tab === x.id ? 'on' : ''} onClick={() => go(x.id)}>{ar ? x.ar : x.en}</button>
          ))}
        </nav>
        <div className="land-end">
          <span data-tour="lang"><LangToggle lang={lang} setLang={setLang} /></span>
          {p.hasBoard && <button className="btn primary" onClick={p.onBuild}>{ar ? 'ارجع للوحتي' : 'Back to my board'}</button>}
        </div>
      </header>

      {tab === 'start' && <Start {...p} />}

      {tab === 'templates' && (
        <main className="home-page wide">
          <Gallery lang={lang} assets={p.assets} all={p.all} content={p.content} onPick={p.onPreset} embedded />
        </main>
      )}

      {tab === 'examples' && (
        <main className="home-page wide">
          <div className="page-head">
            <h2>{ar ? 'شوف كيف بتطلع اللوحة' : 'See what a finished board looks like'}</h2>
            <p>{ar ? 'كل هدول مبنيين من نفس المشروع التجريبي (مكتبة في عمّان). افتح أي واحد وغيّر كل إشي فيه، أو حط صورك مكان صوره.' : 'All of these are built from the same sample project, a library in Amman. Open any of them and change everything, or swap in your own images.'}</p>
          </div>
          <Examples lang={lang} sample={sample?.assets ?? null} content={sample?.content ?? p.content} onOpen={p.onExample} />
        </main>
      )}

      {tab === 'copy' && <CopyPoster ar={ar} onTemplate={p.onTemplate} busy={busy} />}

      {tab === 'tools' && <Tools {...p} />}

      {over && <div className="drop-overlay"><span>{ar ? 'افلتهم، وبنرتبهم بالصناديق الصح' : 'Drop them — we sort them into the right boxes'}</span></div>}
    </div>
  );
}

/** Start: sorted upload boxes, project name, build. A real sequence, so the steps are numbered. */
function Start(p: Props) {
  const { t, lang, busy, assets, content } = p;
  const ar = lang === 'ar';
  const input = useRef<HTMLInputElement>(null);
  const n = assets.length;
  return (
    <main className="land-main">
      <section className="land-copy">
        <p className="tagline">{t.tagline}</p>
        <h1>{t.heroTitle.split('\n').map((l, i) => <span key={i} style={{ animationDelay: `${i * 120}ms` }}>{l}</span>)}</h1>
        <p className="land-sub">{t.heroSub}</p>

        <ol className="steps">
          <li className="step">
            <div className="step-head">
              <h3>{ar ? 'حط رسوماتك كل نوع بصندوقه' : 'Put each drawing in its box'}</h3>
              <button className="link-btn" onClick={() => input.current?.click()} disabled={busy}>{ar ? 'أو ارفعهم كلهم مرة وحدة' : 'or add them all at once'}</button>
            </div>
            <p className="step-note">{ar ? 'مش متأكد من النوع؟ ارفعهم كلهم وبنرتبهم إحنا. لو واحدة بالصندوق الغلط، اسحبها للصح.' : 'Not sure which is which? Add them all and we sort them. If one lands in the wrong box, drag it to the right one.'}</p>
            <KindBoxes t={t} lang={lang} assets={assets} onFiles={p.onFiles} setKind={p.setKind} remove={p.remove} />
            <input ref={input} type="file" accept={IMAGE_ACCEPT} multiple hidden onChange={(e) => { p.onFiles(filesFrom(e.target.files)); e.target.value = ''; }} />
          </li>
          <li className="step">
            <h3>{ar ? 'سمّي مشروعك' : 'Name your project'} <small>{ar ? '(اختياري)' : '(optional)'}</small></h3>
            <div className="step-fields">
              <label className="field"><span className="field-label">{t.title}</span><input value={content.title} placeholder={ar ? 'مكتبة على المنحدر' : 'Library on the slope'} onChange={(e) => p.setContent({ title: e.target.value })} /></label>
              <label className="field"><span className="field-label">{t.student}</span><input value={content.student} onChange={(e) => p.setContent({ student: e.target.value })} /></label>
              <label className="field"><span className="field-label">{t.university}</span><input value={content.university} onChange={(e) => p.setContent({ university: e.target.value })} /></label>
            </div>
          </li>
          <li className="step">
            <div className="step-go">
              <button className="btn primary big" onClick={p.onBuild} disabled={!n || busy}>
                {n ? (ar ? `اعمل اللوحة من ${n} صور` : `Build my board from ${n} image${n > 1 ? 's' : ''}`) : (ar ? 'اعمل اللوحة' : 'Build my board')}
              </button>
              <span className="step-or">
                {ar ? 'أو ' : 'or '}
                <button className="link-btn" onClick={p.onSample} disabled={busy}>{t.sample}</button>
              </span>
            </div>
          </li>
        </ol>
      </section>
      <section className="land-art" aria-hidden>
        <BoardDemo ar={ar} />
      </section>
    </main>
  );
}

function CopyPoster({ ar, onTemplate, busy }: { ar: boolean; onTemplate: () => void; busy: boolean }) {
  const steps: [string, string][] = ar
    ? [['ارفع بوستر عاجبك', 'صورة البوستر، حتى لو مصوّر بالموبايل وهو معلّق. بنعدّل الميلان والإضاءة.'],
       ['بنلاقي الصور والنصوص', 'نموذج ذكاء اصطناعي بيحدد كل صورة وكل فقرة. بتقدر تصلّح أي مربع بإيدك.'],
       ['بنعبّيه بشغلك', 'كل مربع صورة بيصير مكان لرسمة من رسوماتك، وكل نص بتقدر تغيّره.']]
    : [['Upload a poster you like', 'Any image of it, even a phone photo of a printed board on a wall. We straighten it and even out the light.'],
       ['We find every picture and text', 'An AI layout model marks each picture and paragraph. Fix any box by hand.'],
       ['It fills with your work', 'Each picture box becomes a slot for one of your drawings, and every text is yours to change.']];
  return (
    <main className="home-page">
      <div className="page-head">
        <h2>{ar ? 'انسخ تصميم أي بوستر' : 'Copy the layout of any poster'}</h2>
        <p>{ar ? 'شفت لوحة عاجبتك على Pinterest أو بالمعرض؟ حوّلها لقالب بثلاث خطوات.' : 'Saw a board you love on Pinterest or at a jury? Turn it into your template in three steps.'}</p>
      </div>
      <ol className="copy-steps">
        {steps.map(([h, d], i) => (
          <li key={h} data-glow style={{ ['--k' as any]: i }}>
            <CopyArt i={i} />
            <b>{h}</b><span>{d}</span>
          </li>
        ))}
      </ol>
      <div className="copy-go">
        <button className="btn primary big" onClick={onTemplate} disabled={busy}>{ar ? 'اختار صورة البوستر' : 'Choose the poster image'}</button>
        <small>{ar ? 'أول مرة بس: نموذج الذكاء الاصطناعي بينزل مرة وحدة (~170MB) وبيضل محفوظ بجهازك.' : 'First time only: the AI model downloads once (~170 MB) and stays on your computer.'}</small>
      </div>
    </main>
  );
}

/** Small drawings of the three copy steps: a poster, its boxes found, boxes filled. */
function CopyArt({ i }: { i: number }) {
  const boxes = [[14, 30, 72, 34], [14, 70, 34, 26], [52, 70, 34, 26]];
  return (
    <svg className="copy-art" viewBox="0 0 100 110" aria-hidden>
      <rect x="4" y="4" width="92" height="102" rx="3" className="ca-paper" />
      <rect x="14" y="13" width="48" height="7" rx="2" className="ca-title" />
      {boxes.map(([x, y, w, h], j) => (
        <rect key={j} x={x} y={y} width={w} height={h} rx="1.5"
          className={i === 0 ? 'ca-photo' : i === 1 ? 'ca-found' : `ca-fill f${j}`} style={{ animationDelay: `${j * 140}ms` }} />
      ))}
      {i === 0 && <path d="M14 58l18-14 14 10 12-8 28 16" className="ca-hills" />}
    </svg>
  );
}

function Tools(p: Props) {
  const { t, lang, busy } = p;
  const ar = lang === 'ar';
  const psd = useRef<HTMLInputElement>(null);
  return (
    <main className="home-page">
      <section className="land-tools">
        <div className="page-head">
          <h2>{t.toolsTitle}</h2>
          <p>{ar ? 'كلهم داخل المحرر الحر. افتح أي لوحة واضغط "عدّل بحرية".' : 'All of them live in the free editor. Open any board and press “Edit freely”.'}</p>
        </div>
        <ul>{t.tools.map(([h, d], i) => <li key={h} data-glow style={{ ['--k' as any]: i }}><i className={`tool-ic ic-${i}`} /><b>{h}</b><span>{d}</span></li>)}</ul>
      </section>
      <div className="tools-more">
        <button className="btn ghost tpl" onClick={() => psd.current?.click()} disabled={busy}>{t.openPsd}</button>
        <button className="btn ghost tpl" onClick={openLinkDialog} disabled={busy}>{t.fromWeb}</button>
        <input ref={psd} type="file" accept=".psd" hidden onChange={(e) => { p.onPsd(filesFrom(e.target.files)); e.target.value = ''; }} />
      </div>
    </main>
  );
}

/**
 * The hero: an A-size board assembling itself the way a student would build it —
 * title, render with a new sky, the plan drawn, then each room coloured with the paint bucket.
 */
function BoardDemo({ ar }: { ar: boolean }) {
  const rooms: [number, number, number, number, string][] = [
    [62, 318, 118, 92, 'var(--m-apricot)'],
    [180, 318, 96, 92, 'var(--m-mint)'],
    [62, 410, 76, 70, 'var(--m-lilac)'],
    [138, 410, 138, 70, 'var(--m-sun)'],
  ];
  return (
    <div className="demo">
      <svg className="demo-board" viewBox="0 0 420 594" role="img">
        <defs>
          <linearGradient id="dsky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#5b6cff" /><stop offset=".55" stopColor="#c7a6ff" /><stop offset="1" stopColor="#ffc7a0" />
          </linearGradient>
          {rooms.map(([x, y, w, h], i) => <clipPath key={i} id={`room${i}`}><rect x={x} y={y} width={w} height={h} /></clipPath>)}
          <clipPath id="hero"><rect x="32" y="96" width="356" height="170" /></clipPath>
        </defs>
        <rect className="d-paper" width="420" height="594" />
        <g className="d-title">
          <text x="32" y="58">Riverside</text>
          <text x="32" y="80" className="d-title2">Library &amp; Reading Garden</text>
          <rect x="300" y="44" width="88" height="6" rx="3" className="d-meta" />
          <rect x="320" y="58" width="68" height="6" rx="3" className="d-meta" />
        </g>
        <g clipPath="url(#hero)">
          <rect className="d-sky" x="32" y="96" width="356" height="170" fill="url(#dsky)" />
          <path className="d-building" d="M32 266V210l70-26 0-22h86v22l110 0v-34h58v52l32 0v64z" />
          <path className="d-glass" d="M120 238h60v28h-60zM206 222h80v44h-80zM306 200h36v66h-36z" />
          <path className="d-ground" d="M32 258h356v8H32z" />
        </g>
        <g className="d-plan">
          {rooms.map(([x, y, w, h, c], i) => (
            <circle key={i} className={`d-fill f${i}`} clipPath={`url(#room${i})`} cx={x + w / 2} cy={y + h / 2} r={Math.hypot(w, h) / 2 + 2} fill={c} />
          ))}
          <path className="d-walls" pathLength={1} d="M62 318h214v162H62zM180 318v58M180 392v18M62 410h52M128 410h148M138 410v70" />
          <path className="d-door" d="M114 410a14 14 0 0 1 14-14" />
        </g>
        <g className="d-side">
          <rect x="300" y="318" width="88" height="5" rx="2.5" />
          <rect x="300" y="332" width="80" height="4" rx="2" />
          <rect x="300" y="342" width="84" height="4" rx="2" />
          <rect x="300" y="352" width="70" height="4" rx="2" />
          <rect x="300" y="362" width="78" height="4" rx="2" />
          <g className="d-north" transform="translate(344 440)"><circle r="18" /><path d="M0-14 6 8 0 3-6 8z" /></g>
        </g>
        <g className="d-section">
          <path pathLength={1} d="M32 560h356M50 560v-38h90v-16h70v16h120v38" />
          <rect x="32" y="512" width="40" height="4" className="d-scale" />
          <rect x="72" y="512" width="40" height="4" className="d-scale alt" />
        </g>
      </svg>
      <svg className="demo-cursor" viewBox="0 0 24 24" width="26" height="26"><path d="m5 11 6-6 8 8-6 6a2 2 0 0 1-2.8 0L5 13.8a2 2 0 0 1 0-2.8z" fill="#fff" stroke="var(--ink)" strokeWidth="1.6" strokeLinejoin="round" /><path d="M20 16s1.5 2 1.5 3a1.5 1.5 0 0 1-3 0c0-1 1.5-3 1.5-3z" fill="var(--accent)" /></svg>
      <div className="demo-chip c1">{ar ? 'A1 بدقة 300 DPI' : 'A1 at 300 DPI'}</div>
      <div className="demo-chip c2"><i />{ar ? 'الغرف تلوّنت' : 'Rooms coloured'}</div>
    </div>
  );
}
