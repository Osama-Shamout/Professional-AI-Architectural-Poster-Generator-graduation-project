// Builds the searchable icon library from Tabler Icons (MIT): name, category, tags, SVG body.
import fs from 'node:fs';
const meta = JSON.parse(fs.readFileSync('node_modules/@tabler/icons/icons.json', 'utf8'));
const nodes = JSON.parse(fs.readFileSync('node_modules/@tabler/icons/tabler-nodes-outline.json', 'utf8'));
const SKIP = new Set(['Brand', 'Zodiac', 'Gender', 'Version control']);
const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
const out = [];
for (const [name, m] of Object.entries(meta)) {
  if (SKIP.has(m.category) || !nodes[name]) continue;
  const body = nodes[name].map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).filter(([k]) => k !== 'key').map(([k, v]) => `${k}="${esc(v)}"`).join(' ')}/>`).join('');
  out.push([name, m.category || 'Other', (m.tags || []).join(' '), body]);
}
fs.writeFileSync('src/elements/tabler.json', JSON.stringify(out));
console.log(`Wrote ${out.length} icons`);
