// Converts the annotated real-poster samples (Pascal VOC XML) into clean,
// normalized layout templates used by the "Learned" layout family.
import fs from 'node:fs';
import path from 'node:path';

const dir = path.resolve(fs.existsSync('annotations') ? 'annotations' : '../Implementation/annotations');
const out = path.resolve('src/lib/templates.json');

const KIND = {
  '3d_shots': 'render', collage: 'render', skitch: 'sketch',
  plans: 'plan', site_plan: 'site', sections: 'section', elevations: 'elevation',
  concept: 'text', intro: 'text', texts: 'text', title: 'title', logo: 'logo',
};

const templates = [];
for (const f of fs.readdirSync(dir).filter((f) => f.endsWith('.xml'))) {
  const s = fs.readFileSync(path.join(dir, f), 'utf8');
  const W = +s.match(/<width>(\d+)/)[1];
  const H = +s.match(/<height>(\d+)/)[1];
  const ratio = W / H;
  if (ratio < 0.62 || ratio > 0.8) continue; // keep A-series portrait sheets
  const slots = [...s.matchAll(/<name>([^<]+)<\/name>[\s\S]*?<xmin>(\d+)<\/xmin>\s*<ymin>(\d+)<\/ymin>\s*<xmax>(\d+)<\/xmax>\s*<ymax>(\d+)/g)]
    .map((m) => ({
      k: KIND[m[1]] ?? 'render',
      x: Math.max(0, +m[2] / W), y: Math.max(0, +m[3] / H),
      w: Math.min(1, +m[4] / W) - Math.max(0, +m[2] / W),
      h: Math.min(1, +m[5] / H) - Math.max(0, +m[3] / H),
    }))
    .filter((o) => o.w > 0.02 && o.h > 0.01);
  let overlap = 0;
  for (let i = 0; i < slots.length; i++)
    for (let j = i + 1; j < slots.length; j++) {
      const a = slots[i], b = slots[j];
      const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
      const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
      overlap += ix * iy;
    }
  if (overlap > 0.06) continue;
  // Drop slots almost fully contained in others (annotation noise).
  const clean = slots.filter((a, i) => !slots.some((b, j) => {
    if (i === j || b.w * b.h < a.w * a.h) return false;
    const ix = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
    const iy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
    return ix * iy > 0.6 * a.w * a.h;
  }));
  regularize(clean);
  const r = (n) => Math.round(n * 1000) / 1000;
  templates.push({
    id: f.replace(/\.xml$/, '').slice(0, 12).replace(/\s+/g, '-'),
    slots: clean.map((o) => ({ k: o.k, x: r(o.x), y: r(o.y), w: r(o.w), h: r(o.h) })),
  });
}
function regularize(slots) {
  // 1. Normalise to the content bounding box (we add our own margins).
  const x0 = Math.min(...slots.map((o) => o.x)), y0 = Math.min(...slots.map((o) => o.y));
  const x1 = Math.max(...slots.map((o) => o.x + o.w)), y1 = Math.max(...slots.map((o) => o.y + o.h));
  for (const o of slots) {
    o.x = (o.x - x0) / (x1 - x0); o.w /= x1 - x0;
    o.y = (o.y - y0) / (y1 - y0); o.h /= y1 - y0;
  }
  // 2. Snap nearly-aligned edges onto shared grid lines.
  const snap = (get, set, tol) => {
    const edges = [];
    slots.forEach((o, i) => get(o).forEach((v, k) => edges.push({ v, i, k })));
    edges.sort((a, b) => a.v - b.v);
    let group = [];
    const flush = () => {
      if (!group.length) return;
      const mean = group.reduce((s, e) => s + e.v, 0) / group.length;
      const v = mean < 0.015 ? 0 : mean > 0.985 ? 1 : mean;
      group.forEach((e) => set(slots[e.i], e.k, v));
      group = [];
    };
    for (const e of edges) {
      if (group.length && e.v - group[group.length - 1].v > tol) flush();
      group.push(e);
    }
    flush();
  };
  const ex = (o) => [o.x, o.x + o.w], ey = (o) => [o.y, o.y + o.h];
  const sx = (o, k, v) => { if (k === 0) { o.w += o.x - v; o.x = v; } else o.w = v - o.x; };
  const sy = (o, k, v) => { if (k === 0) { o.h += o.y - v; o.y = v; } else o.h = v - o.y; };
  snap(ex, sx, 0.025);
  snap(ey, sy, 0.02);
  // 3. Grow slots into small empty gaps so the sheet reads as one grid.
  const overlapY = (a, b) => Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.005;
  const overlapX = (a, b) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.005;
  for (let pass = 0; pass < 2; pass++)
    for (const o of slots) {
      const others = slots.filter((p) => p !== o);
      const right = Math.min(1, ...others.filter((p) => overlapY(o, p) && p.x >= o.x + o.w - 0.005).map((p) => p.x));
      if (right - (o.x + o.w) < 0.09) o.w = right - o.x;
      const left = Math.max(0, ...others.filter((p) => overlapY(o, p) && p.x + p.w <= o.x + 0.005).map((p) => p.x + p.w));
      if (o.x - left < 0.09) { o.w += o.x - left; o.x = left; }
      const down = Math.min(1, ...others.filter((p) => overlapX(o, p) && p.y >= o.y + o.h - 0.005).map((p) => p.y));
      if (down - (o.y + o.h) < 0.06) o.h = down - o.y;
      const up = Math.max(0, ...others.filter((p) => overlapX(o, p) && p.y + p.h <= o.y + 0.005).map((p) => p.y + p.h));
      if (o.y - up < 0.06) { o.h += o.y - up; o.y = up; }
    }
}

fs.writeFileSync(out, JSON.stringify(templates));
console.log(`Wrote ${templates.length} templates → ${out}`);
