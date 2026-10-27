import { useCallback, useEffect, useLayoutEffect, useState } from 'react';
import type { UILang } from '../lib/i18n';

type Screen = 'landing' | 'studio' | 'editor';
interface Step { target: string; en: [string, string]; ar: [string, string] }

const STEPS: Record<Screen, Step[]> = {
  landing: [
    { target: '[data-tour="drop"]', en: ['Start here', 'Drop your plans, sections, elevations and renders — or click to choose them. They never leave your computer.'], ar: ['ابدأ من هون', 'اسحب المساقط والمقاطع والواجهات والريندرات هون أو اضغط لتختارهم. صورك ما بتطلع من جهازك.'] },
    { target: '[data-tour="links"]', en: ['Other ways to start', 'Try a sample project, copy the layout of any poster you like, or open a Photoshop PSD.'], ar: ['طرق ثانية للبدء', 'جرّب مشروع تجريبي، أو انسخ تصميم أي بوستر عاجبك، أو افتح ملف فوتوشوب PSD.'] },
    { target: '[data-tour="lang"]', en: ['Language', 'Switch between English and Arabic at any time.'], ar: ['اللغة', 'بتقدر تبدّل بين العربي والإنجليزي بأي وقت.'] },
  ],
  studio: [
    { target: '.sheet', en: ['Your board', 'This is generated automatically. Drag an image onto another to swap them, double-click a render to crop, click any text to edit it.'], ar: ['لوحك', 'هاد اللوح انعمل تلقائياً. اسحب صورة فوق صورة لتبدّلهم، دبل كليك على الريندر لتقصه، واضغط على أي نص لتعدّله.'] },
    { target: '.tabs', en: ['Images · Text · Design', 'Set each image type, write your text (or let the AI write it), and pick colours, fonts and paper size.'], ar: ['الصور · النصوص · التصميم', 'حدّد نوع كل صورة، اكتب نصوصك أو خلّي الذكاء الاصطناعي يكتبها، واختار الألوان والخطوط وحجم الورق.'] },
    { target: '.variants', en: ['Layouts', 'Click any variation to switch. Press Space (or Shuffle) for endless new ones.'], ar: ['التخطيطات', 'اضغط على أي شكل لتبدّل. اكبس Space أو "غيّر الترتيب" لأشكال جديدة بلا نهاية.'] },
    { target: '.btn.tpl', en: ['Designer templates', 'Ready-made boards inspired by real student posters, filled with your work.'], ar: ['قوالب مصممة', 'لوحات جاهزة مستوحاة من بوسترات طلاب حقيقية، وبتنعبى بشغلك.'] },
    { target: '[data-tour="edit"]', en: ['Edit freely', 'Open the Photoshop-style editor: layers, masks, brushes, rulers and 5,000 elements.'], ar: ['عدّل بحرية', 'افتح المحرر زي الفوتوشوب: طبقات، أقنعة، فرشاة، مسطرة و5000 عنصر.'] },
    { target: '.topbar .btn.primary', en: ['Export', 'Download a print-ready PDF or PNG up to 300 DPI.'], ar: ['التصدير', 'نزّل ملف PDF أو PNG جاهز للطباعة لحد 300 DPI.'] },
  ],
  editor: [
    { target: '.ed-tools', en: ['Tools', 'Move (V), Text (T), shapes, Brush (B), Eraser (E), Hand (H). Below: elements library, images, templates, PSD.'], ar: ['الأدوات', 'تحريك (V)، نص (T)، أشكال، فرشاة (B)، ممحاة (E)، يد (H). وتحت: مكتبة العناصر، الصور، القوالب، PSD.'] },
    { target: '.ed-canvas', en: ['Canvas', 'Drag to move, handles to resize and rotate. Ctrl+scroll zooms, Space+drag pans. Double-click text to type.'], ar: ['اللوح', 'اسحب لتحرّك، والمقابض للتكبير والتدوير. Ctrl+سكرول للتكبير، Space+سحب للتنقل. دبل كليك على النص لتكتب.'] },
    { target: '.ed-props', en: ['Properties', 'Everything about the selected layer: position, masks, filters, fonts, deform. Click any number to type it.'], ar: ['الخصائص', 'كل إشي عن الطبقة المحددة: المكان، الأقنعة، الفلاتر، الخطوط، التشويه. اضغط على أي رقم لتكتبه.'] },
    { target: '.ed-layers', en: ['Layers', 'Reorder by dragging, hide, lock, rename. Ctrl+G groups them.'], ar: ['الطبقات', 'رتّبها بالسحب، اخفيها، اقفلها، غيّر اسمها. Ctrl+G لتجميعها.'] },
    { target: '.view-toggles', en: ['Rulers, grid, snapping', 'Drag guides out of the rulers. Right-click the grid button for columns and margins.'], ar: ['المسطرة والشبكة والمحاذاة', 'اسحب خطوط الدليل من المسطرة. كليك يمين على زر الشبكة للأعمدة والهوامش.'] },
    { target: '.ed-tools', en: ['Search everything', 'Press Ctrl+F anywhere to find any tool, template, element or layer.'], ar: ['ابحث عن أي إشي', 'اكبس Ctrl+F بأي مكان لتلاقي أي أداة أو قالب أو رمز أو طبقة.'] },
  ],
};

const OFF = 'atelier-tour-off';
const done = (s: Screen) => `atelier-tour-${s}`;
const safe = <T,>(fn: () => T, fb: T) => { try { return fn(); } catch { return fb; } };

/** First visit: choose the interface language. */
export function LanguageGate({ setLang }: { setLang: (l: UILang) => void }) {
  const [show, setShow] = useState(() => !safe(() => localStorage.getItem('atelier-lang-chosen'), null));
  if (!show) return null;
  const pick = (l: UILang) => { setLang(l); safe(() => localStorage.setItem('atelier-lang-chosen', '1'), undefined); setShow(false); };
  return (
    <div className="gate">
      <div className="gate-card">
        <div className="gate-mark" />
        <h1>Welcome · أهلاً وسهلاً</h1>
        <p>Choose your language · اختار لغتك</p>
        <div className="gate-btns">
          <button onClick={() => pick('en')}><b>English</b><span>Continue in English</span></button>
          <button onClick={() => pick('ar')} dir="rtl"><b>العربية</b><span>كمّل بالعربي</span></button>
        </div>
      </div>
    </div>
  );
}

/** Guided tour with a spotlight on each area; Skip turns tours off everywhere. */
export function Tour({ screen, lang }: { screen: Screen; lang: UILang }) {
  const ar = lang === 'ar';
  const [i, setI] = useState<number | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const steps = STEPS[screen];

  useEffect(() => {
    const ready = () => !safe(() => localStorage.getItem(OFF), null) && !safe(() => localStorage.getItem(done(screen)), null) && !!safe(() => localStorage.getItem('atelier-lang-chosen'), null);
    // Wait until the screen has settled (and the language was chosen on a first visit), then start once.
    let started = false;
    const poll = setInterval(() => { if (!started && ready()) { started = true; clearInterval(poll); setI(0); } }, 700);
    const replay = () => { safe(() => { localStorage.removeItem(OFF); localStorage.removeItem(done(screen)); }, undefined); started = true; setI(0); };
    window.addEventListener('atelier-tour', replay);
    return () => { clearInterval(poll); window.removeEventListener('atelier-tour', replay); };
  }, [screen]);

  const measure = useCallback(() => {
    if (i === null) return;
    const el = document.querySelector(steps[i]?.target) as HTMLElement | null;
    setRect(el ? el.getBoundingClientRect() : null);
  }, [i, steps]);
  useLayoutEffect(() => {
    measure();
    window.addEventListener('resize', measure);
    const h = setInterval(measure, 500);
    return () => { window.removeEventListener('resize', measure); clearInterval(h); };
  }, [measure]);

  if (i === null || !steps[i]) return null;
  const finish = () => { safe(() => localStorage.setItem(done(screen), '1'), undefined); setI(null); };
  const skip = () => { safe(() => localStorage.setItem(OFF, '1'), undefined); setI(null); };
  const [title, body] = ar ? steps[i].ar : steps[i].en;
  const pad = 8;
  const r = rect ?? new DOMRect(window.innerWidth / 2 - 1, window.innerHeight / 2 - 1, 2, 2);
  // Bubble beside the target, kept on screen.
  const bw = 320;
  let bx = r.right + 16, by = r.top;
  if (bx + bw > window.innerWidth - 12) bx = r.left - bw - 16;
  if (bx < 12) { bx = Math.min(window.innerWidth - bw - 12, Math.max(12, r.left)); by = r.bottom + 14; }
  if (by + 200 > window.innerHeight) by = Math.max(12, r.top - 210);
  by = Math.max(12, Math.min(window.innerHeight - 220, by));
  return (
    <div className="tour" dir={ar ? 'rtl' : 'ltr'}>
      <div className="tour-spot" style={{ left: r.left - pad, top: r.top - pad, width: r.width + pad * 2, height: r.height + pad * 2 }} />
      <div className="tour-bubble" style={{ left: bx, top: by, width: bw }} key={i}>
        <span className="tour-count">{i + 1} / {steps.length}</span>
        <h3>{title}</h3>
        <p>{body}</p>
        <div className="tour-btns">
          <button className="link-btn small" onClick={skip}>{ar ? 'تخطّي الشرح' : 'Skip tutorial'}</button>
          <span />
          {i > 0 && <button className="chip" onClick={() => setI(i - 1)}>{ar ? 'السابق' : 'Back'}</button>}
          <button className="btn primary" onClick={() => (i + 1 < steps.length ? setI(i + 1) : finish())}>{i + 1 < steps.length ? (ar ? 'التالي' : 'Next') : (ar ? 'تمام' : 'Done')}</button>
        </div>
      </div>
    </div>
  );
}
