// Turns annotations/*.xml (Pascal VOC) into src/dev/xmlgt.json:
// per poster, normalised boxes of pictures and text. Used by __evalXml() for a
// pixel-level detection score over many real boards.
import fs from 'node:fs';
import path from 'node:path';

const dir = fs.existsSync('annotations') ? 'annotations' : '../Implementation/annotations';
const IMAGE = new Set(['3d_shots', 'collage', 'elevations', 'plans', 'sections', 'site_plan', 'skitch', 'logo']);
const TEXT = new Set(['title', 'texts', 'intro']);
const out = {};
for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.xml'))) {
  const x = fs.readFileSync(path.join(dir, f), 'utf8');
  const file = /<filename>([^<]+)/.exec(x)[1];
  const W = +/<width>(\d+)/.exec(x)[1], H = +/<height>(\d+)/.exec(x)[1];
  const t = { images: [], texts: [], ignore: [] };
  for (const o of x.matchAll(/<object>([\s\S]*?)<\/object>/g)) {
    const name = /<name>([^<]+)/.exec(o[1])[1];
    const n = (k) => +new RegExp(`<${k}>([0-9.]+)`).exec(o[1])[1];
    const b = [n('xmin') / W, n('ymin') / H, n('xmax') / W, n('ymax') / H].map((v) => Math.round(v * 10000) / 100);
    (IMAGE.has(name) ? t.images : TEXT.has(name) ? t.texts : t.ignore).push(b);
  }
  out[file] = t;
}
fs.writeFileSync('src/dev/xmlgt.json', JSON.stringify(out));
console.log(Object.keys(out).length, 'posters');
