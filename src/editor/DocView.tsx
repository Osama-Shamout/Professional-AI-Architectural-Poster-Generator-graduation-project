import { memo } from 'react';
import type { Asset } from '../types';
import type { Layer, ShapeLayer } from './model';
import { clipStacks, filterCss, layerBox, svgUrl, textLines } from './model';
import { coverSrc } from '../lib/render';
import { stack } from '../lib/styles';
import { isRTL } from '../lib/text';
import { fadeCss, maskPath, type MaskShape } from '../lib/shapes';

/** CSS for a layer's own mask (shape clip + soft fade / painted alpha). */
function maskStyle(l: Layer, w: number, h: number): React.CSSProperties {
  if (!l.mask) return {};
  const s: React.CSSProperties = {};
  const p = maskPath(l.mask.shape, w, h, l.mask.radius, l.mask.points, l.mask.smooth);
  if (p) s.clipPath = `path('${p}')`;
  const imgs: string[] = [];
  if (l.mask.bitmap) imgs.push(`url(${l.mask.bitmap})`);
  if (l.mask.fade) imgs.push(fadeCss(l.mask.fade));
  if (imgs.length) {
    const v = imgs.join(', ');
    Object.assign(s, {
      maskImage: v, WebkitMaskImage: v, maskSize: '100% 100%', WebkitMaskSize: '100% 100%',
      maskRepeat: 'no-repeat', WebkitMaskRepeat: 'no-repeat',
      maskComposite: 'intersect', WebkitMaskComposite: 'source-in',
    } as React.CSSProperties);
  }
  return s;
}

/** Outline a base layer gives to the layers clipped onto it. */
function baseShape(l: Layer): { shape: MaskShape; radius?: number; points?: { x: number; y: number }[]; smooth?: boolean } {
  if (l.mask && l.mask.shape !== 'none') return { shape: l.mask.shape, radius: l.mask.radius, points: l.mask.points, smooth: l.mask.smooth };
  if (l.type === 'ellipse') return { shape: 'ellipse' };
  if ((l.type === 'rect' || l.type === 'image') && l.radius) return { shape: 'rounded', radius: l.radius };
  return { shape: 'none' };
}

function Content({ l, asset, w, h }: { l: Layer; asset?: Asset; w: number; h: number }) {
  if (l.type === 'image') {
    if (!asset) return <div style={{ position: 'absolute', inset: 0, background: 'repeating-linear-gradient(45deg,#e4e4e4 0 10px,#efefef 10px 20px)' }} />;
    const flip = l.flipX || l.flipY ? `scale(${l.flipX ? -1 : 1}, ${l.flipY ? -1 : 1})` : undefined;
    let img: React.CSSProperties;
    if (l.fit === 'cover') {
      const s0 = coverSrc(asset.w, asset.h, w, h, l.crop);
      const k = w / s0.sw;
      img = { position: 'absolute', left: -s0.sx * k, top: -s0.sy * k, width: asset.w * k, height: asset.h * k, maxWidth: 'none' };
    } else img = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: l.fit === 'contain' ? 'contain' : 'fill' };
    return (
      <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', borderRadius: l.radius }}>
        <div style={{ position: 'absolute', inset: 0, transform: flip, filter: filterCss(l.filters) }}>
          <img src={asset.url} alt="" draggable={false} style={img} />
        </div>
        {l.stroke?.width ? <div style={{ position: 'absolute', inset: 0, border: `${l.stroke.width}px solid ${l.stroke.color}`, borderRadius: l.radius }} /> : null}
      </div>
    );
  }
  if (l.type === 'text') {
    const lines = textLines(l);
    const rtl = isRTL(l.text);
    return (
      <div style={{
        position: 'absolute', inset: 0, color: l.color, font: `${l.italic ? 'italic ' : ''}${l.weight} ${l.size}px ${stack(l.family)}`,
        letterSpacing: rtl ? 0 : `${l.tracking}em`, textTransform: l.upper ? 'uppercase' : undefined, textAlign: l.align,
        direction: rtl ? 'rtl' : 'ltr', whiteSpace: 'pre',
      }}>
        {lines.map((ln, i) => <div key={i} style={{ height: l.size * l.lh, lineHeight: `${l.size * l.lh}px` }}>{ln.text || ' '}</div>)}
      </div>
    );
  }
  if (l.type === 'paint') return l.bitmap ? <img src={l.bitmap} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} /> : null;
  if (l.type === 'svg') return <img src={svgUrl(l)} alt="" draggable={false} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} />;
  const s = l as ShapeLayer;
  if (s.type === 'line') {
    return s.dashed
      ? <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', transform: 'translateY(-50%)', borderTop: `${s.strokeW || 2}px dashed ${s.stroke}` }} />
      : <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: s.strokeW || 2, transform: 'translateY(-50%)', background: s.stroke, borderRadius: 99 }} />;
  }
  return (
    <div style={{
      position: 'absolute', inset: 0, boxSizing: 'border-box',
      background: s.gradient ? `linear-gradient(${s.gradient[0]}, ${s.gradient[1]})` : s.fill === 'none' ? 'transparent' : s.fill,
      border: s.stroke !== 'none' && s.strokeW ? `${s.strokeW}px ${s.dashed ? 'dashed' : 'solid'} ${s.stroke}` : undefined,
      borderRadius: s.type === 'ellipse' ? '50%' : s.radius,
    }} />
  );
}

export const LayerView = memo(function LayerView({ l, asset, at }: { l: Layer; asset?: Asset; at?: { x: number; y: number; rot: number } }) {
  const b = layerBox(l);
  const x = at ? at.x : b.x, y = at ? at.y : b.y, rot = at ? at.rot : l.rot;
  return (
    <div style={{
      position: 'absolute', left: x, top: y, width: b.w, height: b.h,
      transform: rot ? `rotate(${rot}deg)` : undefined,
      opacity: l.opacity, mixBlendMode: l.blend as any, display: l.visible ? undefined : 'none',
      filter: l.shadow ? `drop-shadow(${l.shadow.x}px ${l.shadow.y}px ${l.shadow.blur / 2}px ${l.shadow.color})` : undefined,
    }} data-layer={l.id}>
      <div style={{ position: 'absolute', inset: 0, ...maskStyle(l, b.w, b.h) }}>
        <Content l={l} asset={asset} w={b.w} h={b.h} />
      </div>
    </div>
  );
});

/** All layers of a document, including Photoshop-style clipping masks. */
export function DocLayers({ layers: all, assets, hide }: { layers: Layer[]; assets: Record<string, Asset>; hide?: string | null }) {
  const layers = hide ? all.map((l) => (l.id === hide ? { ...l, visible: false } : l)) : all;
  const a = (l: Layer) => (l.type === 'image' ? assets[l.asset] : undefined);
  return (
    <>
      {clipStacks(layers).map(({ base, clipped }) => {
        if (!clipped.length) return <LayerView key={base.id} l={base} asset={a(base)} />;
        const b = layerBox(base);
        const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
        const shape = baseShape(base);
        const p = maskPath(shape.shape, b.w, b.h, shape.radius, shape.points, shape.smooth);
        const rad = (-base.rot * Math.PI) / 180;
        return [
          <LayerView key={base.id} l={base} asset={a(base)} />,
          <div key={`clip-${base.id}`} style={{
            position: 'absolute', left: b.x, top: b.y, width: b.w, height: b.h, overflow: 'hidden',
            transform: base.rot ? `rotate(${base.rot}deg)` : undefined, display: base.visible ? undefined : 'none',
            clipPath: p ? `path('${p}')` : undefined,
            ...(base.mask?.fade ? { maskImage: maskStyle({ ...base, mask: { shape: 'none', fade: base.mask.fade } }, b.w, b.h).maskImage, WebkitMaskImage: maskStyle({ ...base, mask: { shape: 'none', fade: base.mask.fade } }, b.w, b.h).maskImage } : {}),
          }}>
            {clipped.map((c) => {
              // Position the clipped layer in the base's rotated frame.
              const cb = layerBox(c);
              const dx = cb.x + cb.w / 2 - cx, dy = cb.y + cb.h / 2 - cy;
              const lx = dx * Math.cos(rad) - dy * Math.sin(rad) + b.w / 2;
              const ly = dx * Math.sin(rad) + dy * Math.cos(rad) + b.h / 2;
              return <LayerView key={c.id} l={c} asset={a(c)} at={{ x: lx - cb.w / 2, y: ly - cb.h / 2, rot: c.rot - base.rot }} />;
            })}
          </div>,
        ];
      })}
    </>
  );
}
