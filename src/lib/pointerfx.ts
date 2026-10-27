// Pointer-following hover effects, one delegated listener for the whole app:
//  [data-tilt] leans toward the cursor (cards, boards) and carries a moving glare;
//  [data-glow] gets --mx/--my so its CSS can draw a light that follows the cursor.
// Off for touch screens; with reduced motion the light still follows but nothing tilts.
const MAX = 7; // degrees

export function startPointerFx() {
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let tilted: HTMLElement | null = null;
  let frame = 0;
  let last: PointerEvent | null = null;

  const reset = (el: HTMLElement) => { el.style.removeProperty('--rx'); el.style.removeProperty('--ry'); el.classList.remove('tilting'); };

  const apply = () => {
    frame = 0;
    const e = last;
    if (!e) return;
    const t = e.target as Element | null;
    const glow = t?.closest?.('[data-glow]') as HTMLElement | null;
    if (glow) {
      const r = glow.getBoundingClientRect();
      glow.style.setProperty('--mx', `${e.clientX - r.left}px`);
      glow.style.setProperty('--my', `${e.clientY - r.top}px`);
    }
    const tilt = calm.matches ? null : t?.closest?.('[data-tilt]') as HTMLElement | null;
    if (tilted && tilted !== tilt) reset(tilted);
    tilted = tilt;
    if (!tilt) return;
    const r = tilt.getBoundingClientRect();
    const u = (e.clientX - r.left) / r.width, v = (e.clientY - r.top) / r.height;
    tilt.classList.add('tilting');
    tilt.style.setProperty('--rx', `${((0.5 - v) * MAX).toFixed(2)}deg`);
    tilt.style.setProperty('--ry', `${((u - 0.5) * MAX).toFixed(2)}deg`);
    tilt.style.setProperty('--gx', `${(u * 100).toFixed(1)}%`);
    tilt.style.setProperty('--gy', `${(v * 100).toFixed(1)}%`);
  };

  const move = (e: PointerEvent) => {
    if (!fine.matches || e.pointerType !== 'mouse') return;
    last = e;
    if (!frame) frame = requestAnimationFrame(apply);
  };
  const leave = () => { if (tilted) reset(tilted); tilted = null; };

  document.addEventListener('pointermove', move, { passive: true });
  document.documentElement.addEventListener('pointerleave', leave);
  window.addEventListener('blur', leave);
}
