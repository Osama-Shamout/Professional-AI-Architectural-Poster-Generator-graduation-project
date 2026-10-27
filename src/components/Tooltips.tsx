import { useEffect, useRef, useState } from 'react';
import type { UILang } from '../lib/i18n';

/**
 * Hover help for the whole site. Any element with `data-tip="Title|Explanation"` (or a plain
 * `title`) shows a card after ~0.8 s. Native titles are converted so they don't double up.
 */
const DESC: Record<string, [string, string]> = {
  move: ['Select, move, resize and rotate layers. Shift keeps proportions, Alt turns off snapping.', 'حدد وحرّك وكبّر ولفّ الطبقات. Shift بيثبت النسبة، Alt بيلغي المحاذاة.'],
  text: ['Click on the board to add a text box, then type.', 'اضغط على اللوح لتضيف صندوق نص واكتب.'],
  rectangle: ['Drag to draw a rectangle. Shift draws a square.', 'اسحب لترسم مستطيل. Shift لمربع.'],
  ellipse: ['Drag to draw an ellipse. Shift draws a circle.', 'اسحب لترسم شكل بيضاوي. Shift لدائرة.'],
  line: ['Drag to draw a line. Shift snaps to 45°.', 'اسحب لترسم خط. Shift كل 45°.'],
  brush: ['Paint freehand on its own layer. [ and ] change the size.', 'ارسم بحرية على طبقة خاصة. [ و ] لتغيير الحجم.'],
  eraser: ['Erase strokes, or hide parts of photos without deleting them (Alt brings them back).', 'امسح الرسم، أو اخفي أجزاء من الصور بدون ما تنحذف (Alt بيرجعها).'],
  hand: ['Drag to move around the board. Hold Space for the same thing.', 'اسحب لتتنقل باللوح. أو اضغط Space.'],
};

export function Tooltips({ lang }: { lang: UILang }) {
  const ar = lang === 'ar';
  const [tip, setTip] = useState<{ title: string; desc?: string; x: number; y: number; below: boolean } | null>(null);
  const timer = useRef<number>();
  const current = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const hide = () => { window.clearTimeout(timer.current); current.current = null; setTip(null); };
    const over = (e: MouseEvent) => {
      const el = (e.target as HTMLElement)?.closest?.('[data-tip], [title]') as HTMLElement | null;
      if (el === current.current) return;
      hide();
      if (!el) return;
      // Move native titles into data-tip so the browser's own tooltip doesn't appear too.
      if (el.hasAttribute('title')) { el.dataset.tip = el.dataset.tip ?? el.getAttribute('title') ?? ''; el.removeAttribute('title'); }
      const raw = el.dataset.tip ?? '';
      if (!raw.trim()) return;
      current.current = el;
      timer.current = window.setTimeout(() => {
        if (!document.body.contains(el)) return;
        const [title, ...rest] = raw.split('|');
        const key = (el.dataset.tool ?? '').toLowerCase();
        const desc = rest.join('|') || (DESC[key] ? DESC[key][ar ? 1 : 0] : undefined);
        const r = el.getBoundingClientRect();
        const below = r.top < 90;
        setTip({ title: title.trim(), desc, x: Math.min(window.innerWidth - 150, Math.max(150, r.left + r.width / 2)), y: below ? r.bottom + 8 : r.top - 8, below });
      }, 750);
    };
    window.addEventListener('mouseover', over);
    window.addEventListener('pointerdown', hide, true);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('keydown', hide);
    return () => { window.removeEventListener('mouseover', over); window.removeEventListener('pointerdown', hide, true); window.removeEventListener('scroll', hide, true); window.removeEventListener('keydown', hide); };
  }, [ar]);

  if (!tip) return null;
  return (
    <div className={`tip${tip.below ? ' below' : ''}`} style={{ left: tip.x, top: tip.y }} dir={ar ? 'rtl' : 'ltr'}>
      <b>{tip.title}</b>
      {tip.desc && <span>{tip.desc}</span>}
    </div>
  );
}
