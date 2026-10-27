// Architectural drawing symbols, generated as clean vectors (currentColor).
// Plan symbols use 1 unit ≈ 1 cm so proportions match real furniture.
export interface ArchElement { id: string; name: string; ar: string; cat: string; tags: string; w: number; h: number; svg: string }

const out: ArchElement[] = [];
const sv = (w: number, h: number, body: string, sw = 2) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const add = (id: string, name: string, ar: string, cat: string, tags: string, w: number, h: number, body: string, sw?: number) =>
  out.push({ id: `arch-${id}`, name, ar, cat, tags, w, h, svg: sv(w, h, body, sw) });
const T = (x: number, y: number, s: string, size = 14, weight = 700, anchor = 'middle', fill = 'currentColor') =>
  `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="Inter, sans-serif" font-weight="${weight}" font-size="${size}" fill="${fill}" stroke="none">${s}</text>`;
const r = (n: number) => Math.round(n * 10) / 10;

/* ---------- doors ---------- */
for (const wdt of [70, 80, 90, 100]) {
  for (const hand of ['left', 'right'] as const) {
    const h = wdt + 10;
    const hinge = hand === 'left' ? 5 : wdt + 5;
    const leaf = hand === 'left' ? `M5 ${h - 5} V${h - 5 - wdt}` : `M${wdt + 5} ${h - 5} V${h - 5 - wdt}`;
    const arc = hand === 'left' ? `M5 ${h - 5 - wdt} A${wdt} ${wdt} 0 0 1 ${wdt + 5} ${h - 5}` : `M${wdt + 5} ${h - 5 - wdt} A${wdt} ${wdt} 0 0 0 5 ${h - 5}`;
    add(`door-${wdt}-${hand}`, `Door ${wdt} cm (${hand})`, `باب ${wdt} سم`, 'Doors & windows', `door swing plan opening ${hand} ${wdt}`, wdt + 10, h,
      `<path d="M0 ${h - 5} H5 M${wdt + 5} ${h - 5} H${wdt + 10}" stroke-width="4"/><path d="${leaf}" stroke-width="3"/><path d="${arc}" stroke-width="1" stroke-dasharray="4 3"/><circle cx="${hinge}" cy="${h - 5}" r="1.5" fill="currentColor"/>`);
  }
}
for (const wdt of [120, 140, 160]) {
  const h = wdt / 2 + 10, half = wdt / 2;
  add(`door-double-${wdt}`, `Double door ${wdt} cm`, `باب مزدوج ${wdt} سم`, 'Doors & windows', 'door double swing plan entrance', wdt + 10, h,
    `<path d="M0 ${h - 5} H5 M${wdt + 5} ${h - 5} H${wdt + 10}" stroke-width="4"/><path d="M5 ${h - 5} V${h - 5 - half} M${wdt + 5} ${h - 5} V${h - 5 - half}" stroke-width="3"/><path d="M5 ${h - 5 - half} A${half} ${half} 0 0 1 ${half + 5} ${h - 5} M${wdt + 5} ${h - 5 - half} A${half} ${half} 0 0 0 ${half + 5} ${h - 5}" stroke-width="1" stroke-dasharray="4 3"/>`);
}
add('door-sliding', 'Sliding door', 'باب سحاب', 'Doors & windows', 'door sliding plan', 170, 30, '<path d="M0 15 H10 M160 15 H170" stroke-width="4"/><path d="M10 11 H95 M75 19 H160" stroke-width="3"/><path d="M60 5 L80 5 M74 2 L80 5 L74 8" stroke-width="1.5"/>');
add('door-pocket', 'Pocket door', 'باب مخفي', 'Doors & windows', 'door pocket sliding plan', 180, 24, '<path d="M0 6 H180 M0 18 H180" stroke-width="2"/><path d="M40 12 H130" stroke-width="3"/><path d="M90 12 H130" stroke-width="1" stroke-dasharray="4 3"/>');
add('door-folding', 'Folding door', 'باب أكورديون', 'Doors & windows', 'door folding bifold plan', 170, 50, '<path d="M0 45 H5 M165 45 H170" stroke-width="4"/><path d="M5 45 L25 10 L45 45 L65 10 L85 45 L105 10 L125 45 L145 10 L165 45" stroke-width="2.5"/>');
add('door-revolving', 'Revolving door', 'باب دوار', 'Doors & windows', 'door revolving entrance plan', 120, 120, '<circle cx="60" cy="60" r="52" stroke-width="2"/><path d="M60 8 V112 M8 60 H112" stroke-width="3"/><path d="M0 60 H8 M112 60 H120" stroke-width="4"/>');
add('door-elev', 'Door (elevation)', 'باب (واجهة)', 'Doors & windows', 'door elevation front', 100, 220, '<rect x="5" y="5" width="90" height="210" stroke-width="3"/><rect x="18" y="18" width="64" height="80" stroke-width="1.5"/><rect x="18" y="112" width="64" height="88" stroke-width="1.5"/><circle cx="80" cy="110" r="3" fill="currentColor"/>');

/* ---------- windows ---------- */
for (const panes of [1, 2, 3]) for (const wdt of [80, 120, 180]) {
  const lines = Array.from({ length: panes - 1 }, (_, i) => `M${r(5 + ((i + 1) * wdt) / panes)} 4 V20`).join(' ');
  add(`window-${panes}-${wdt}`, `Window ${wdt} cm · ${panes} pane`, `نافذة ${wdt} سم`, 'Doors & windows', `window glazing plan ${panes} pane ${wdt}`, wdt + 10, 24,
    `<path d="M0 4 H${wdt + 10} M0 20 H${wdt + 10}" stroke-width="2.5"/><path d="M5 12 H${wdt + 5}" stroke-width="1.2"/>${lines ? `<path d="${lines}" stroke-width="1.5"/>` : ''}`);
}
for (const [cols, rows] of [[1, 1], [2, 1], [2, 2], [3, 2], [1, 3], [4, 3]]) {
  const W = 40 + cols * 40, H = 40 + rows * 50;
  let g = '';
  for (let i = 1; i < cols; i++) g += `M${r(10 + (i * (W - 20)) / cols)} 10 V${H - 10} `;
  for (let i = 1; i < rows; i++) g += `M10 ${r(10 + (i * (H - 20)) / rows)} H${W - 10} `;
  add(`window-elev-${cols}x${rows}`, `Window elevation ${cols}×${rows}`, `نافذة واجهة ${cols}×${rows}`, 'Doors & windows', 'window elevation facade glazing mullion', W, H,
    `<rect x="4" y="4" width="${W - 8}" height="${H - 8}" stroke-width="3"/><rect x="10" y="10" width="${W - 20}" height="${H - 20}" stroke-width="1.5"/>${g ? `<path d="${g}" stroke-width="1.5"/>` : ''}<path d="M${W * 0.25} ${H * 0.75} L${W * 0.45} ${H * 0.35}" stroke-width="1" opacity=".5"/>`);
}

/* ---------- stairs ---------- */
for (const steps of [8, 10, 12, 16]) {
  const tread = 28, W = 110, H = steps * tread;
  const lines = Array.from({ length: steps - 1 }, (_, i) => `M5 ${(i + 1) * tread} H${W - 5}`).join(' ');
  add(`stair-${steps}`, `Straight stair · ${steps} steps`, `درج مستقيم ${steps} درجة`, 'Stairs & levels', `stair stairs steps straight plan ${steps}`, W, H,
    `<rect x="5" y="2" width="${W - 10}" height="${H - 4}" stroke-width="2.5"/><path d="${lines}" stroke-width="1.2"/><path d="M${W / 2} ${H - 14} V20 M${W / 2 - 8} 32 L${W / 2} 20 L${W / 2 + 8} 32" stroke-width="2"/><circle cx="${W / 2}" cy="${H - 14}" r="4" fill="currentColor"/>`);
}
{
  const s = 26;
  let a = '', b = '';
  for (let i = 1; i < 7; i++) a += `M5 ${i * s} H105 `;
  for (let i = 1; i < 7; i++) b += `M${105 + i * s} 190 V290 `;
  add('stair-l', 'L-shaped stair', 'درج على شكل L', 'Stairs & levels', 'stair stairs l shaped landing plan', 300, 300,
    `<path d="M5 2 H105 V190 H295 V290 H5 Z" stroke-width="2.5"/><path d="${a}${b}" stroke-width="1.2"/><path d="M5 190 H105 V290" stroke-width="1.2"/><path d="M55 20 V240 H270" stroke-width="2"/><path d="M258 232 L270 240 L258 248" stroke-width="2"/>`);
  let c = '';
  for (let i = 1; i < 8; i++) c += `M5 ${i * s} H95 M105 ${i * s} H195 `;
  add('stair-u', 'U-shaped stair', 'درج على شكل U', 'Stairs & levels', 'stair stairs u shaped dog-leg plan', 200, 300,
    `<rect x="5" y="2" width="190" height="296" stroke-width="2.5"/><path d="M100 2 V208" stroke-width="2"/><path d="${c}" stroke-width="1.2"/><path d="M5 208 H195" stroke-width="1.2"/><path d="M50 20 V250 Q100 280 150 250 V30 M142 42 L150 30 L158 42" stroke-width="2"/>`);
}
for (const n of [12, 16]) {
  let sp = '';
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2; sp += `M${r(100 + Math.cos(a) * 14)} ${r(100 + Math.sin(a) * 14)} L${r(100 + Math.cos(a) * 92)} ${r(100 + Math.sin(a) * 92)} `; }
  add(`stair-spiral-${n}`, `Spiral stair · ${n} steps`, 'درج حلزوني', 'Stairs & levels', 'stair spiral helical round plan', 200, 200,
    `<circle cx="100" cy="100" r="92" stroke-width="2.5"/><circle cx="100" cy="100" r="14" stroke-width="2"/><path d="${sp}" stroke-width="1.1"/><path d="M100 40 A60 60 0 1 1 40 100" stroke-width="2"/><path d="M34 88 L40 100 L50 90" stroke-width="2"/>`);
}
add('ramp', 'Ramp', 'منحدر', 'Stairs & levels', 'ramp accessible slope plan', 120, 300, '<rect x="5" y="5" width="110" height="290" stroke-width="2.5"/><path d="M60 270 V40 M50 54 L60 40 L70 54" stroke-width="2"/>' + T(60, 160, '1:12', 14, 600));
add('elevator', 'Elevator / lift', 'مصعد', 'Stairs & levels', 'elevator lift core plan', 200, 200, '<rect x="5" y="5" width="190" height="190" stroke-width="3"/><path d="M5 5 L195 195 M195 5 L5 195" stroke-width="1.2"/><path d="M60 195 H140" stroke-width="5"/>');

/* ---------- furniture (plan) ---------- */
const bed = (w: number, l: number, label: string, ar: string, stands: boolean) => {
  const pad = stands ? 50 : 0, W = w + pad * 2 + 4;
  const pillows = w > 120 ? `<rect x="${pad + 12}" y="14" width="${w / 2 - 20}" height="30" rx="8"/><rect x="${pad + w / 2 + 8}" y="14" width="${w / 2 - 20}" height="30" rx="8"/>` : `<rect x="${pad + 14}" y="14" width="${w - 28}" height="30" rx="8"/>`;
  const st = stands ? `<rect x="4" y="4" width="44" height="44" rx="3"/><rect x="${W - 48}" y="4" width="44" height="44" rx="3"/><circle cx="26" cy="26" r="10" stroke-width="1"/><circle cx="${W - 26}" cy="26" r="10" stroke-width="1"/>` : '';
  add(`bed-${label}${stands ? '-ns' : ''}`, `Bed ${label}${stands ? ' + nightstands' : ''}`, `سرير ${ar}`, 'Furniture', `bed bedroom sleep plan ${label}`, W, l + 6,
    `${st}<rect x="${pad + 2}" y="2" width="${w}" height="${l}" rx="4" stroke-width="2.5"/>${pillows}<path d="M${pad + 2} 62 H${pad + w + 2}" stroke-width="1.5"/><path d="M${pad + 2} 90 Q${pad + w / 2} 110 ${pad + w + 2} 80" stroke-width="1"/>`);
};
for (const [w, l, lab, ar] of [[90, 200, 'single', 'مفرد'], [140, 200, 'double', 'مزدوج'], [160, 200, 'queen', 'كوين'], [180, 205, 'king', 'كينج']] as [number, number, string, string][]) { bed(w, l, lab, ar, false); bed(w, l, lab, ar, true); }
for (const seats of [2, 3, 4]) {
  const W = seats * 70 + 40;
  const cush = Array.from({ length: seats }, (_, i) => `<rect x="${24 + i * 70}" y="26" width="64" height="58" rx="6" stroke-width="1.4"/>`).join('');
  add(`sofa-${seats}`, `Sofa ${seats}-seat`, `كنبة ${seats} مقاعد`, 'Furniture', `sofa couch living room seat plan ${seats}`, W, 92,
    `<rect x="2" y="2" width="${W - 4}" height="88" rx="10" stroke-width="2.5"/><path d="M2 24 H${W - 2}" stroke-width="1.5"/><rect x="2" y="2" width="20" height="88" rx="8" stroke-width="1.5"/><rect x="${W - 22}" y="2" width="20" height="88" rx="8" stroke-width="1.5"/>${cush}`);
}
add('sofa-l', 'L-shaped sofa', 'كنبة زاوية', 'Furniture', 'sofa corner sectional l living plan', 260, 200, '<path d="M2 2 H258 V92 H94 V198 H2 Z" stroke-width="2.5" stroke-linejoin="round"/><path d="M2 24 H258 M24 24 V198" stroke-width="1.5"/>');
for (const [id, W] of [['armchair', 86], ['armchair-round', 80]] as [string, number][]) {
  add(id, id === 'armchair' ? 'Armchair' : 'Round armchair', 'كرسي مريح', 'Furniture', 'armchair chair lounge plan', W, W,
    id === 'armchair' ? `<rect x="2" y="2" width="${W - 4}" height="${W - 4}" rx="10" stroke-width="2.5"/><rect x="18" y="22" width="${W - 36}" height="${W - 30}" rx="6" stroke-width="1.4"/>` : `<circle cx="${W / 2}" cy="${W / 2}" r="${W / 2 - 2}" stroke-width="2.5"/><path d="M10 ${W / 2} A${W / 2 - 10} ${W / 2 - 10} 0 0 1 ${W - 10} ${W / 2}" stroke-width="5"/>`);
}
const chair = (x: number, y: number, rot: number) => `<g transform="translate(${r(x)} ${r(y)}) rotate(${rot})"><rect x="-20" y="-18" width="40" height="36" rx="6" stroke-width="1.6"/><path d="M-18 -18 H18" stroke-width="4"/></g>`;
for (const seats of [4, 6, 8]) {
  const L = seats === 4 ? 140 : seats === 6 ? 180 : 230, D = 90, W = L + 40, H = D + 120;
  let c = '';
  const side = seats === 4 ? 2 : seats === 6 ? 2 : 3;
  for (let i = 0; i < side; i++) { const x = 20 + ((i + 0.5) * L) / side; c += chair(x, 30, 0) + chair(x, H - 30, 180); }
  if (seats === 6 || seats === 8) { /* heads */ }
  if (seats === 6) c = c + chair(8, H / 2, -90) + chair(W - 8, H / 2, 90);
  if (seats === 8) c = c + chair(8, H / 2, -90) + chair(W - 8, H / 2, 90);
  add(`dining-${seats}`, `Dining table · ${seats} seats`, `طاولة سفرة ${seats}`, 'Furniture', `dining table chairs seats plan ${seats}`, W + 16, H,
    `<g transform="translate(8 0)"><rect x="20" y="60" width="${L}" height="${D}" rx="4" stroke-width="2.5"/>${c}</g>`);
}
for (const seats of [2, 4, 6]) {
  const R = 30 + seats * 8, S = (R + 50) * 2;
  let c = '';
  for (let i = 0; i < seats; i++) { const a = (i / seats) * 360; const rad = (a * Math.PI) / 180; c += chair(S / 2 + Math.sin(rad) * (R + 26), S / 2 - Math.cos(rad) * (R + 26), a); }
  add(`round-table-${seats}`, `Round table · ${seats} seats`, `طاولة دائرية ${seats}`, 'Furniture', `table round cafe dining chairs plan ${seats}`, S, S, `<circle cx="${S / 2}" cy="${S / 2}" r="${R}" stroke-width="2.5"/>${c}`);
}
add('desk', 'Desk with chair', 'مكتب وكرسي', 'Furniture', 'desk office work study chair plan', 160, 140, '<rect x="2" y="2" width="156" height="70" rx="3" stroke-width="2.5"/><rect x="40" y="10" width="60" height="6" stroke-width="1"/>' + chair(80, 100, 180));
add('desk-l', 'L desk', 'مكتب زاوية', 'Furniture', 'desk office corner workstation plan', 180, 180, '<path d="M2 2 H178 V72 H72 V178 H2 Z" stroke-width="2.5"/>' + chair(120, 110, 200));
for (const seats of [6, 10]) {
  const L = seats === 6 ? 200 : 320, W = L + 60, H = 220;
  let c = '';
  const side = seats / 2;
  for (let i = 0; i < side; i++) { const x = 30 + ((i + 0.5) * L) / side; c += chair(x, 30, 0) + chair(x, H - 30, 180); }
  add(`meeting-${seats}`, `Meeting table · ${seats}`, `طاولة اجتماعات ${seats}`, 'Furniture', `meeting conference table office plan ${seats}`, W, H, `<rect x="30" y="60" width="${L}" height="100" rx="40" stroke-width="2.5"/>${c}`);
}
add('bookshelf', 'Bookshelf', 'مكتبة كتب', 'Furniture', 'bookshelf shelves library storage plan', 200, 40, '<rect x="2" y="2" width="196" height="36" stroke-width="2.5"/>' + Array.from({ length: 12 }, (_, i) => `<path d="M${10 + i * 15} 6 V34" stroke-width="1"/>`).join(''));
add('wardrobe', 'Wardrobe', 'خزانة', 'Furniture', 'wardrobe closet storage bedroom plan', 200, 64, '<rect x="2" y="2" width="196" height="60" stroke-width="2.5"/><path d="M100 2 V62 M20 32 H180" stroke-width="1.2"/><path d="M2 2 L100 62 M198 2 L100 62" stroke-width="0.8" opacity=".5"/>');
add('tv', 'TV unit', 'وحدة تلفزيون', 'Furniture', 'tv television media unit living plan', 200, 50, '<rect x="2" y="12" width="196" height="36" stroke-width="2.5"/><rect x="40" y="2" width="120" height="8" stroke-width="2"/>');
add('piano', 'Piano', 'بيانو', 'Furniture', 'piano music grand plan', 160, 200, '<path d="M2 2 H158 V120 C158 180 110 198 80 198 C40 198 2 170 2 120 Z" stroke-width="2.5"/><path d="M2 30 H158" stroke-width="1.5"/>' + Array.from({ length: 14 }, (_, i) => `<path d="M${8 + i * 11} 2 V18" stroke-width="1"/>`).join(''));
for (const [i, rr] of [[1, 24], [2, 36]] as [number, number][]) add(`plant-${i}`, `Potted plant ${i}`, 'نبتة', 'Furniture', 'plant pot indoor green plan', rr * 2 + 4, rr * 2 + 4, `<circle cx="${rr + 2}" cy="${rr + 2}" r="${rr}" stroke-width="2"/>` + Array.from({ length: 7 }, (_, k) => { const a = (k / 7) * Math.PI * 2; return `<path d="M${rr + 2} ${rr + 2} Q${r(rr + 2 + Math.cos(a + 0.5) * rr * 0.6)} ${r(rr + 2 + Math.sin(a + 0.5) * rr * 0.6)} ${r(rr + 2 + Math.cos(a) * rr * 0.9)} ${r(rr + 2 + Math.sin(a) * rr * 0.9)}" stroke-width="1.2"/>`; }).join(''));
add('bench', 'Bench', 'مقعد', 'Furniture', 'bench seat outdoor park plan', 180, 50, '<rect x="2" y="2" width="176" height="46" rx="4" stroke-width="2.5"/>' + Array.from({ length: 5 }, (_, i) => `<path d="M${30 + i * 30} 6 V44" stroke-width="1"/>`).join(''));

/* ---------- bathroom & kitchen ---------- */
add('wc', 'Toilet', 'تواليت', 'Bathroom & kitchen', 'toilet wc water closet bathroom plan', 44, 72, '<rect x="2" y="2" width="40" height="18" rx="3" stroke-width="2.5"/><path d="M6 20 C6 70 38 70 38 20" stroke-width="2.5"/><ellipse cx="22" cy="40" rx="10" ry="16" stroke-width="1.2"/>');
add('wc-wall', 'Wall-hung toilet', 'تواليت معلق', 'Bathroom & kitchen', 'toilet wc wall hung bathroom plan', 40, 58, '<path d="M2 2 H38 M6 2 C6 62 34 62 34 2" stroke-width="2.5"/>');
add('sink', 'Washbasin', 'مغسلة', 'Bathroom & kitchen', 'sink washbasin lavatory bathroom plan', 60, 46, '<rect x="2" y="2" width="56" height="42" rx="6" stroke-width="2.5"/><ellipse cx="30" cy="25" rx="20" ry="13" stroke-width="1.5"/><circle cx="30" cy="9" r="2" fill="currentColor"/>');
add('sink-double', 'Double vanity', 'مغسلة مزدوجة', 'Bathroom & kitchen', 'sink double vanity bathroom plan', 140, 54, '<rect x="2" y="2" width="136" height="50" rx="4" stroke-width="2.5"/><ellipse cx="38" cy="28" rx="22" ry="14" stroke-width="1.5"/><ellipse cx="102" cy="28" rx="22" ry="14" stroke-width="1.5"/>');
add('bathtub', 'Bathtub', 'بانيو', 'Bathroom & kitchen', 'bathtub bath tub bathroom plan', 170, 76, '<rect x="2" y="2" width="166" height="72" rx="6" stroke-width="2.5"/><rect x="12" y="10" width="146" height="56" rx="26" stroke-width="1.5"/><circle cx="140" cy="38" r="3" fill="currentColor"/>');
add('bathtub-corner', 'Corner bathtub', 'بانيو زاوية', 'Bathroom & kitchen', 'bathtub corner bath bathroom plan', 140, 140, '<path d="M2 2 H138 V54 A84 84 0 0 1 54 138 H2 Z" stroke-width="2.5"/><path d="M14 14 H126 V54 A72 72 0 0 1 54 126 H14 Z" stroke-width="1.5"/>');
add('shower', 'Shower tray', 'دش', 'Bathroom & kitchen', 'shower bathroom plan', 90, 90, '<rect x="2" y="2" width="86" height="86" stroke-width="2.5"/><path d="M2 2 L88 88 M88 2 L2 88" stroke-width="1"/><circle cx="45" cy="45" r="4" stroke-width="1.5"/>');
add('shower-corner', 'Corner shower', 'دش زاوية', 'Bathroom & kitchen', 'shower corner quadrant bathroom plan', 90, 90, '<path d="M2 2 H88 V40 A48 48 0 0 1 40 88 H2 Z" stroke-width="2.5"/><circle cx="20" cy="20" r="4" stroke-width="1.5"/>');
add('urinal', 'Urinal', 'مبولة', 'Bathroom & kitchen', 'urinal bathroom wc plan', 40, 36, '<path d="M2 2 H38 M6 2 C6 40 34 40 34 2" stroke-width="2.5"/>');
add('kitchen-line', 'Kitchen counter', 'مطبخ', 'Bathroom & kitchen', 'kitchen counter sink hob stove plan', 300, 64, '<rect x="2" y="2" width="296" height="60" stroke-width="2.5"/><rect x="30" y="12" width="60" height="40" rx="4" stroke-width="1.5"/><circle cx="160" cy="20" r="9" stroke-width="1.5"/><circle cx="190" cy="20" r="9" stroke-width="1.5"/><circle cx="160" cy="44" r="9" stroke-width="1.5"/><circle cx="190" cy="44" r="9" stroke-width="1.5"/><rect x="236" y="6" width="58" height="52" stroke-width="1.5"/><path d="M236 6 L294 58" stroke-width="1"/>');
add('kitchen-l', 'L-kitchen', 'مطبخ L', 'Bathroom & kitchen', 'kitchen l shaped counter plan', 260, 220, '<path d="M2 2 H258 V64 H64 V218 H2 Z" stroke-width="2.5"/><rect x="90" y="12" width="60" height="40" rx="4" stroke-width="1.5"/><circle cx="196" cy="22" r="9" stroke-width="1.5"/><circle cx="226" cy="22" r="9" stroke-width="1.5"/><circle cx="196" cy="44" r="9" stroke-width="1.5"/><circle cx="226" cy="44" r="9" stroke-width="1.5"/>');
add('island', 'Kitchen island', 'جزيرة مطبخ', 'Bathroom & kitchen', 'kitchen island counter stools plan', 200, 140, '<rect x="2" y="2" width="196" height="90" rx="4" stroke-width="2.5"/>' + [40, 100, 160].map((x) => `<circle cx="${x}" cy="118" r="16" stroke-width="1.6"/>`).join(''));
add('fridge', 'Fridge', 'ثلاجة', 'Bathroom & kitchen', 'fridge refrigerator kitchen plan', 70, 70, '<rect x="2" y="2" width="66" height="66" stroke-width="2.5"/><path d="M2 2 L68 68 M68 2 L2 68" stroke-width="1"/>' + T(35, 40, 'REF', 11, 700));

/* ---------- trees & landscape ---------- */
const treePlan = (i: number) => {
  const S = 160, c = S / 2;
  const styles = [
    () => `<circle cx="${c}" cy="${c}" r="72" stroke-width="2.5"/>` + Array.from({ length: 14 }, (_, k) => { const a = (k / 14) * Math.PI * 2; return `<path d="M${c} ${c} L${r(c + Math.cos(a) * 66)} ${r(c + Math.sin(a) * 66)}" stroke-width="1"/>`; }).join(''),
    () => { let d = ''; for (let k = 0; k < 11; k++) { const a = (k / 11) * Math.PI * 2, a2 = ((k + 1) / 11) * Math.PI * 2; d += `${k ? '' : `M${r(c + Math.cos(a) * 66)} ${r(c + Math.sin(a) * 66)}`} Q${r(c + Math.cos((a + a2) / 2) * 84)} ${r(c + Math.sin((a + a2) / 2) * 84)} ${r(c + Math.cos(a2) * 66)} ${r(c + Math.sin(a2) * 66)} `; } return `<path d="${d}Z" stroke-width="2.2"/><circle cx="${c}" cy="${c}" r="5" fill="currentColor"/>`; },
    () => `<circle cx="${c}" cy="${c}" r="72" stroke-width="1.5" stroke-dasharray="3 5"/>` + Array.from({ length: 40 }, (_, k) => { const a = k * 2.4, rr = 8 + ((k * 37) % 60); return `<circle cx="${r(c + Math.cos(a) * rr)}" cy="${r(c + Math.sin(a) * rr)}" r="2" fill="currentColor" stroke="none"/>`; }).join(''),
    () => Array.from({ length: 9 }, (_, k) => { const a = (k / 9) * Math.PI * 2; return `<path d="M${c} ${c} Q${r(c + Math.cos(a + 0.4) * 40)} ${r(c + Math.sin(a + 0.4) * 40)} ${r(c + Math.cos(a) * 76)} ${r(c + Math.sin(a) * 76)}" stroke-width="2"/>`; }).join('') + `<circle cx="${c}" cy="${c}" r="6" fill="currentColor"/>`,
    () => `<circle cx="${c}" cy="${c}" r="72" fill="currentColor" fill-opacity=".14" stroke-width="2"/><circle cx="${c - 18}" cy="${c - 14}" r="30" stroke-width="1"/><circle cx="${c + 22}" cy="${c + 10}" r="34" stroke-width="1"/><circle cx="${c}" cy="${c}" r="4" fill="currentColor"/>`,
    () => `<circle cx="${c}" cy="${c}" r="72" stroke-width="2.5"/><circle cx="${c}" cy="${c}" r="54" stroke-width="1"/><circle cx="${c}" cy="${c}" r="34" stroke-width="1"/><circle cx="${c}" cy="${c}" r="5" fill="currentColor"/>`,
    () => { let d = ''; for (let k = 0; k < 24; k++) { const a = (k / 24) * Math.PI * 2, rr = k % 2 ? 54 : 74; d += `${k ? 'L' : 'M'}${r(c + Math.cos(a) * rr)} ${r(c + Math.sin(a) * rr)} `; } return `<path d="${d}Z" stroke-width="1.8"/><circle cx="${c}" cy="${c}" r="5" fill="currentColor"/>`; },
    () => `<path d="M${c} 8 C${c + 70} 20 ${S - 6} ${c} ${c + 20} ${S - 10} C${c - 40} ${S - 4} 6 ${c + 30} 20 ${c - 20} C30 30 ${c - 30} 6 ${c} 8 Z" stroke-width="2.2"/><circle cx="${c}" cy="${c}" r="4" fill="currentColor"/>`,
  ];
  return styles[i]();
};
const treeNames = ['radial', 'cloud', 'stipple', 'branching', 'shaded', 'rings', 'star', 'organic'];
for (let i = 0; i < 8; i++) add(`tree-plan-${i}`, `Tree plan · ${treeNames[i]}`, `شجرة مسقط ${i + 1}`, 'Trees & landscape', `tree plan top view landscape canopy ${treeNames[i]}`, 160, 160, treePlan(i));
for (const [i, rr] of [[1, 30], [2, 40], [3, 50]] as [number, number][]) add(`shrub-${i}`, `Shrub ${i}`, 'شجيرة', 'Trees & landscape', 'shrub bush hedge plan landscape', rr * 2 + 4, rr * 2 + 4, `<path d="${Array.from({ length: 9 }, (_, k) => { const a = (k / 9) * Math.PI * 2, a2 = ((k + 1) / 9) * Math.PI * 2; return `${k ? '' : `M${r(rr + 2 + Math.cos(a) * rr * 0.8)} ${r(rr + 2 + Math.sin(a) * rr * 0.8)}`} Q${r(rr + 2 + Math.cos((a + a2) / 2) * rr)} ${r(rr + 2 + Math.sin((a + a2) / 2) * rr)} ${r(rr + 2 + Math.cos(a2) * rr * 0.8)} ${r(rr + 2 + Math.sin(a2) * rr * 0.8)}`; }).join(' ')} Z" stroke-width="1.6"/>`);
add('palm-plan', 'Palm (plan)', 'نخلة (مسقط)', 'Trees & landscape', 'palm tree plan top view', 160, 160, Array.from({ length: 8 }, (_, k) => { const a = (k / 8) * Math.PI * 2; return `<path d="M80 80 Q${r(80 + Math.cos(a + 0.3) * 50)} ${r(80 + Math.sin(a + 0.3) * 50)} ${r(80 + Math.cos(a) * 76)} ${r(80 + Math.sin(a) * 76)} M${r(80 + Math.cos(a) * 30)} ${r(80 + Math.sin(a) * 30)} l${r(Math.cos(a + 1.2) * 10)} ${r(Math.sin(a + 1.2) * 10)} M${r(80 + Math.cos(a) * 50)} ${r(80 + Math.sin(a) * 50)} l${r(Math.cos(a + 1.2) * 10)} ${r(Math.sin(a + 1.2) * 10)}" stroke-width="1.6"/>`; }).join(''));
const treeElev: [string, string, string][] = [
  ['round', 'شجرة مستديرة', '<path d="M60 196 V120 M60 150 L42 128 M60 138 L80 116" stroke-width="3"/><circle cx="60" cy="72" r="58" stroke-width="2.2"/>'],
  ['conical', 'شجرة مخروطية', '<path d="M60 196 V160" stroke-width="3"/><path d="M60 6 L104 160 H16 Z" stroke-width="2.2"/><path d="M60 40 L40 110 M60 60 L82 130" stroke-width="1"/>'],
  ['columnar', 'شجرة عمودية', '<path d="M60 196 V170" stroke-width="3"/><ellipse cx="60" cy="90" rx="30" ry="82" stroke-width="2.2"/>'],
  ['spreading', 'شجرة عريضة', '<path d="M60 196 V110 M60 140 L28 100 M60 130 L96 96" stroke-width="3"/><path d="M8 90 C0 40 50 10 70 20 C110 0 130 60 112 90 C100 118 20 118 8 90 Z" stroke-width="2.2"/>'],
  ['olive', 'شجرة زيتون', '<path d="M58 196 C54 160 70 150 60 120 M60 140 L40 120" stroke-width="4"/><circle cx="40" cy="80" r="30" stroke-width="1.8"/><circle cx="78" cy="70" r="34" stroke-width="1.8"/><circle cx="58" cy="44" r="26" stroke-width="1.8"/>'],
  ['lines', 'شجرة خطية', '<path d="M60 196 V60" stroke-width="2.5"/>' + Array.from({ length: 7 }, (_, k) => `<path d="M60 ${170 - k * 20} L${k % 2 ? 100 - k * 4 : 20 + k * 4} ${140 - k * 20}" stroke-width="1.8"/>`).join('')],
];
for (const [id, ar, body] of treeElev) add(`tree-elev-${id}`, `Tree elevation · ${id}`, ar, 'Trees & landscape', `tree elevation side view landscape ${id}`, 120, 200, body);
add('palm-elev', 'Palm (elevation)', 'نخلة', 'Trees & landscape', 'palm tree elevation side', 140, 220, '<path d="M70 218 C66 160 74 100 70 60" stroke-width="5"/>' + [-150, -110, -70, -30, 10, 50].map((a) => { const rad = (a * Math.PI) / 180; return `<path d="M70 60 Q${r(70 + Math.cos(rad) * 40)} ${r(40 + Math.sin(rad) * 30)} ${r(70 + Math.cos(rad) * 68)} ${r(64 + Math.sin(rad) * 20 + 20)}" stroke-width="2"/>`; }).join(''));
add('grass', 'Grass', 'عشب', 'Trees & landscape', 'grass lawn ground landscape', 120, 40, Array.from({ length: 16 }, (_, k) => `<path d="M${6 + k * 7} 38 L${4 + k * 7 + (k % 3)} ${20 + (k % 4) * 3}" stroke-width="1.4"/>`).join(''));
add('rock', 'Rock', 'صخرة', 'Trees & landscape', 'rock stone boulder landscape', 100, 70, '<path d="M6 64 L18 26 L46 8 L78 18 L96 50 L86 66 Z" stroke-width="2.2"/><path d="M46 8 L52 40 L96 50 M52 40 L18 26" stroke-width="1"/>');
add('water', 'Water lines', 'ماء', 'Trees & landscape', 'water lake river pool waves', 160, 60, [12, 30, 48].map((y) => `<path d="M4 ${y} Q24 ${y - 8} 44 ${y} T84 ${y} T124 ${y} T156 ${y}" stroke-width="1.8"/>`).join(''));

/* ---------- people & vehicles ---------- */
const person = (stance: number, arm: number, h = 180, bag = false) => {
  const w = 60, cx = 30, head = h * 0.065;
  return `<g fill="currentColor" stroke="none"><circle cx="${cx}" cy="${head + 2}" r="${r(head)}"/><path d="M${cx - 11} ${head * 2 + 6} H${cx + 11} L${cx + 12 + arm} ${h * 0.5} H${cx + 7} L${cx + 7 + stance} ${h - 2} H${cx + 2 + stance} L${cx} ${h * 0.58} L${cx - 2 - stance} ${h - 2} H${cx - 7 - stance} L${cx - 7} ${h * 0.5} H${cx - 12 - arm} Z"/>${bag ? `<rect x="${cx + 10}" y="${h * 0.42}" width="12" height="16" rx="2"/>` : ''}</g>`.replace(/NaN/g, '0') + `<!-- ${w} -->`;
};
const poses: [string, string, number, number, number, boolean][] = [
  ['standing', 'واقف', 0, 0, 180, false], ['walking', 'ماشي', 9, 4, 178, false], ['striding', 'يمشي بسرعة', 14, 7, 176, false],
  ['with bag', 'مع حقيبة', 4, 2, 180, true], ['tall', 'طويل', 2, 1, 192, false], ['child', 'طفل', 3, 2, 120, false],
];
for (const [name, ar, st, arm, h, bag] of poses) add(`person-${name.replace(' ', '-')}`, `Person · ${name}`, `شخص ${ar}`, 'People & vehicles', `person people human figure scale entourage elevation ${name}`, 60, h, person(st, arm, h, bag));
add('person-sitting', 'Person · sitting', 'شخص جالس', 'People & vehicles', 'person sitting chair people entourage', 80, 130, '<g fill="currentColor" stroke="none"><circle cx="30" cy="12" r="11"/><path d="M20 26 H40 L44 74 H70 L72 128 H64 L60 86 H24 Z"/></g>');
add('people-group', 'Group of people', 'مجموعة ناس', 'People & vehicles', 'people group crowd entourage elevation', 150, 180, `<g transform="translate(0 0)">${person(2, 1, 180)}</g><g transform="translate(46 14) scale(.92)">${person(8, 4, 180)}</g><g transform="translate(92 40) scale(.78)">${person(0, 0, 180, true)}</g>`);
add('people-couple', 'Couple', 'شخصين', 'People & vehicles', 'people couple two persons entourage', 110, 180, `${person(3, 1, 180)}<g transform="translate(46 8) scale(.95)">${person(6, 3, 180)}</g>`);
add('wheelchair', 'Wheelchair user', 'كرسي متحرك', 'People & vehicles', 'wheelchair accessible disabled person', 100, 130, '<g fill="currentColor" stroke="none"><circle cx="40" cy="12" r="11"/><path d="M30 26 H50 L52 70 H76 L80 96 H70 L66 80 H36 Z"/></g><circle cx="44" cy="100" r="26" stroke-width="3"/><circle cx="84" cy="118" r="8" stroke-width="3"/>');
add('cyclist', 'Cyclist', 'دراج', 'People & vehicles', 'bicycle bike cyclist person', 150, 150, '<circle cx="30" cy="118" r="28" stroke-width="3"/><circle cx="120" cy="118" r="28" stroke-width="3"/><path d="M30 118 L60 70 H100 L120 118 M60 70 L75 118 L100 70 M56 60 H70" stroke-width="3"/><g fill="currentColor" stroke="none"><circle cx="82" cy="14" r="10"/><path d="M74 26 H90 L96 64 H86 L80 44 L66 66 L60 60 Z"/></g>');
for (const [i, top] of [[0, true], [1, true], [2, false]] as [number, boolean][]) {
  if (top) {
    const L = i ? 470 : 420, W = i ? 190 : 180;
    add(`car-plan-${i}`, i ? 'Car plan · large' : 'Car plan', 'سيارة (مسقط)', 'People & vehicles', 'car vehicle parking plan top view', W, L,
      `<rect x="4" y="4" width="${W - 8}" height="${L - 8}" rx="${W / 3}" stroke-width="2.5"/><path d="M18 ${L * 0.28} Q${W / 2} ${L * 0.22} ${W - 18} ${L * 0.28} L${W - 26} ${L * 0.42} H26 Z" stroke-width="2"/><path d="M26 ${L * 0.7} H${W - 26} L${W - 18} ${L * 0.82} Q${W / 2} ${L * 0.86} 18 ${L * 0.82} Z" stroke-width="2"/><path d="M26 ${L * 0.42} V${L * 0.7} M${W - 26} ${L * 0.42} V${L * 0.7}" stroke-width="1.2"/>`);
  } else add('car-elev', 'Car elevation', 'سيارة (واجهة)', 'People & vehicles', 'car vehicle side elevation', 440, 150, '<path d="M10 110 V80 Q14 66 40 62 L110 56 L160 18 H300 L360 58 L410 66 Q432 72 432 96 V110 Z" stroke-width="3"/><path d="M168 26 H232 V58 H124 Z M240 26 H296 L340 58 H240 Z" stroke-width="2"/><circle cx="100" cy="112" r="28" stroke-width="3"/><circle cx="350" cy="112" r="28" stroke-width="3"/>');
}
add('bus', 'Bus (elevation)', 'باص', 'People & vehicles', 'bus public transport vehicle elevation', 520, 170, '<rect x="6" y="6" width="508" height="130" rx="14" stroke-width="3"/>' + Array.from({ length: 6 }, (_, k) => `<rect x="${30 + k * 76}" y="22" width="62" height="50" rx="4" stroke-width="2"/>`).join('') + '<circle cx="100" cy="140" r="24" stroke-width="3"/><circle cx="420" cy="140" r="24" stroke-width="3"/>');
add('bike-plan', 'Bicycle (plan)', 'دراجة (مسقط)', 'People & vehicles', 'bicycle bike parking plan', 60, 180, '<path d="M30 6 V174 M10 40 H50" stroke-width="3"/><rect x="24" y="80" width="12" height="20" rx="3" stroke-width="2"/>');
add('person-plan', 'Person (plan)', 'شخص (مسقط)', 'People & vehicles', 'person people plan top view', 60, 40, '<ellipse cx="30" cy="20" rx="28" ry="14" stroke-width="2"/><circle cx="30" cy="20" r="9" fill="currentColor"/>');

/* ---------- drawing annotations ---------- */
const north = [
  '<circle cx="50" cy="56" r="40" stroke-width="2.5"/><path d="M50 22 L64 82 L50 72 L36 82 Z" fill="currentColor" stroke="none"/>' + T(50, 14, 'N', 18, 800),
  '<path d="M50 20 L70 96 L50 82 L30 96 Z" fill="currentColor" stroke="none"/>' + T(50, 14, 'N', 20, 800),
  '<circle cx="50" cy="56" r="40" stroke-width="2"/><path d="M50 16 L58 56 L50 50 L42 56 Z" fill="currentColor" stroke="none"/><path d="M50 96 L58 56 L50 62 L42 56 Z" stroke-width="1.6"/>' + T(50, 11, 'N', 13, 800),
  '<path d="M50 6 V100 M50 6 L36 30 M50 6 L64 30" stroke-width="3"/>' + T(68, 76, 'N', 22, 800),
  '<circle cx="50" cy="56" r="40" stroke-width="2.5"/><path d="M50 16 L50 96 M10 56 L90 56" stroke-width="1"/><path d="M50 16 L62 56 H38 Z" fill="currentColor" stroke="none"/>' + T(50, 12, 'N', 13, 800),
  '<path d="M50 14 L78 92 L50 70 L22 92 Z" stroke-width="2.5"/><path d="M50 14 L50 70 L22 92 Z" fill="currentColor" stroke="none"/>',
  '<circle cx="50" cy="56" r="34" fill="currentColor" stroke="none"/><path d="M50 30 L60 70 L50 64 L40 70 Z" fill="#fff" stroke="none"/>' + T(50, 14, 'N', 16, 800),
  '<circle cx="50" cy="56" r="42" stroke-width="1.5" stroke-dasharray="3 4"/><circle cx="50" cy="56" r="30" stroke-width="2.5"/><path d="M50 18 L58 56 H42 Z" fill="currentColor" stroke="none"/>' + T(50, 12, 'N', 12, 800),
];
north.forEach((b, i) => add(`north-${i}`, `North arrow ${i + 1}`, `سهم الشمال ${i + 1}`, 'Annotation', 'north arrow orientation compass', 100, 104, b));
for (const [max, ticks] of [[10, [0, 2, 5, 10]], [20, [0, 5, 10, 20]], [50, [0, 10, 25, 50]], [100, [0, 25, 50, 100]]] as [number, number[]][]) {
  const W = 280, x0 = 14, len = 240;
  let blocks = '';
  for (let k = 0; k < ticks.length - 1; k++) { const a = x0 + (ticks[k] / max) * len, b = x0 + (ticks[k + 1] / max) * len; if (k % 2 === 0) blocks += `<rect x="${r(a)}" y="8" width="${r(b - a)}" height="10" fill="currentColor" stroke="none"/>`; }
  add(`scale-${max}`, `Scale bar 0–${max} m`, `مقياس رسم ${max} م`, 'Annotation', `scale bar graphic metres ${max}`, W, 44,
    `<rect x="${x0}" y="8" width="${len}" height="10" stroke-width="2"/>${blocks}${ticks.map((t) => T(x0 + (t / max) * len, 36, String(t), 11, 500)).join('')}${T(W - 4, 36, 'm', 11, 500, 'end')}`);
}
for (const ratio of ['1:50', '1:100', '1:200', '1:500', '1:1000']) add(`scale-text-${ratio}`, `Scale ${ratio}`, `مقياس ${ratio}`, 'Annotation', `scale ratio drawing ${ratio}`, 140, 40, T(70, 28, `SCALE ${ratio}`, 18, 700));
for (const L of 'ABCDEFGH') {
  add(`section-${L}`, `Section marker ${L}`, `إشارة مقطع ${L}`, 'Annotation', `section marker cut ${L}`, 80, 90, `<circle cx="40" cy="52" r="28" stroke-width="3"/><path d="M12 52 A28 28 0 0 1 68 52 Z" fill="currentColor" stroke="none"/><path d="M40 4 L54 22 H26 Z" fill="currentColor" stroke="none"/>${T(40, 72, L, 18, 800)}`);
  add(`section-b-${L}`, `Section marker ${L} (outline)`, `إشارة مقطع ${L}`, 'Annotation', `section marker cut outline ${L}`, 80, 80, `<circle cx="40" cy="40" r="30" stroke-width="3"/><path d="M10 40 H70" stroke-width="2"/>${T(40, 32, L, 16, 800)}${T(40, 60, 'S-01', 10, 600)}`);
}
for (const L of 'ABCD') add(`section-line-${L}`, `Section line ${L}-${L}`, `خط مقطع ${L}`, 'Annotation', `section line cut ${L}`, 320, 60, `<path d="M34 30 H286" stroke-width="2.5" stroke-dasharray="20 6 4 6"/><circle cx="18" cy="30" r="15" stroke-width="2.5"/><circle cx="302" cy="30" r="15" stroke-width="2.5"/>${T(18, 35, L, 14, 800)}${T(302, 35, L, 14, 800)}<path d="M18 8 L10 2 M18 8 L26 2 M302 52 L294 58 M302 52 L310 58" stroke-width="2"/>`);
for (const [dir, rot] of [['north', 0], ['east', 90], ['south', 180], ['west', 270]] as [string, number][]) add(`elev-marker-${dir}`, `Elevation marker · ${dir}`, 'إشارة واجهة', 'Annotation', `elevation marker view ${dir}`, 90, 90, `<g transform="rotate(${rot} 45 45)"><path d="M45 4 L70 30 H20 Z" fill="currentColor" stroke="none"/></g><circle cx="45" cy="45" r="24" stroke-width="3"/>${T(45, 51, dir[0].toUpperCase(), 16, 800)}`);
for (const lv of ['±0.00', '+0.45', '+3.00', '+6.00', '+9.00', '-1.50', '-3.00']) add(`level-${lv}`, `Level ${lv}`, `منسوب ${lv}`, 'Annotation', `level marker height elevation ${lv}`, 130, 40, `<path d="M4 34 H126" stroke-width="2"/><path d="M14 34 L24 18 L4 18 Z" fill="currentColor" stroke="none"/>${T(32, 28, lv, 15, 600, 'start')}`);
add('spot-height', 'Spot height', 'نقطة منسوب', 'Annotation', 'spot height level point site', 100, 40, '<path d="M8 20 L20 8 L32 20 L20 32 Z" stroke-width="2"/><path d="M20 8 V32 M8 20 H32" stroke-width="1"/>' + T(40, 26, '+812.5', 14, 600, 'start'));
for (let n = 1; n <= 12; n++) add(`grid-${n}`, `Grid bubble ${n}`, `محور ${n}`, 'Annotation', `grid line axis bubble column ${n}`, 50, 110, `<circle cx="25" cy="25" r="21" stroke-width="2.5"/><path d="M25 46 V108" stroke-width="2" stroke-dasharray="12 4 3 4"/>${T(25, 32, String(n), 18, 700)}`);
for (const L of 'ABCDEFGH') add(`grid-${L}`, `Grid bubble ${L}`, `محور ${L}`, 'Annotation', `grid line axis bubble row ${L}`, 110, 50, `<circle cx="25" cy="25" r="21" stroke-width="2.5"/><path d="M46 25 H108" stroke-width="2" stroke-dasharray="12 4 3 4"/>${T(25, 32, L, 18, 700)}`);
for (let n = 1; n <= 6; n++) add(`detail-${n}`, `Detail callout D${n}`, `تفصيلة ${n}`, 'Annotation', `detail callout bubble reference ${n}`, 130, 90, `<circle cx="36" cy="56" r="30" stroke-width="2.5" stroke-dasharray="7 5"/><path d="M62 40 L108 12 H128" stroke-width="2"/>${T(126, 28, `D${n}`, 14, 800, 'end')}`);
for (let n = 1; n <= 9; n++) add(`number-${n}`, `Number ${String(n).padStart(2, '0')}`, `رقم ${n}`, 'Annotation', `number badge label key ${n}`, 60, 60, `<circle cx="30" cy="30" r="27" fill="currentColor" stroke="none"/>${T(30, 38, String(n).padStart(2, '0'), 22, 800, 'middle', '#fff')}`);
add('dimension', 'Dimension line', 'خط أبعاد', 'Annotation', 'dimension line measure length', 300, 50, '<path d="M10 30 H290 M10 14 V46 M290 14 V46 M2 38 L18 22 M282 38 L298 22" stroke-width="2"/>' + T(150, 22, '6000', 14, 600));
add('break-line', 'Break line', 'خط قطع', 'Annotation', 'break line cut symbol', 300, 50, '<path d="M4 25 H130 L140 6 L160 44 L170 25 H296" stroke-width="2.5"/>');
add('centerline', 'Centre line', 'خط محور', 'Annotation', 'center centre line axis', 300, 30, '<path d="M4 15 H296" stroke-width="1.6" stroke-dasharray="24 6 4 6"/>' + T(296, 11, '℄', 14, 600, 'end'));
add('revision-cloud', 'Revision cloud', 'سحابة تعديل', 'Annotation', 'revision cloud markup', 220, 140, '<path d="' + Array.from({ length: 14 }, (_, k) => { const a = (k / 14) * Math.PI * 2, a2 = ((k + 1) / 14) * Math.PI * 2; const p = (t: number) => [r(110 + Math.cos(t) * 96), r(70 + Math.sin(t) * 56)]; const [x1, y1] = p(a), [x2, y2] = p(a2); return `${k ? '' : `M${x1} ${y1}`} A14 14 0 0 1 ${x2} ${y2}`; }).join(' ') + '" stroke-width="2.2"/>');

/* ---------- environment & diagrams ---------- */
add('sun', 'Sun', 'شمس', 'Environment & diagrams', 'sun solar light daylight', 100, 100, '<circle cx="50" cy="50" r="20" fill="currentColor" stroke="none"/>' + Array.from({ length: 12 }, (_, k) => { const a = (k / 12) * Math.PI * 2; return `<path d="M${r(50 + Math.cos(a) * 28)} ${r(50 + Math.sin(a) * 28)} L${r(50 + Math.cos(a) * 44)} ${r(50 + Math.sin(a) * 44)}" stroke-width="3"/>`; }).join(''));
add('sun-path', 'Sun path', 'مسار الشمس', 'Environment & diagrams', 'sun path solar orientation summer winter', 220, 130, '<path d="M10 120 A100 100 0 0 1 210 120" stroke-width="2" stroke-dasharray="6 5"/><path d="M40 120 A70 70 0 0 1 180 120" stroke-width="1.6" stroke-dasharray="3 5"/><path d="M4 120 H216" stroke-width="2"/><circle cx="110" cy="22" r="12" fill="currentColor" stroke="none"/>' + T(20, 112, 'E', 12, 700) + T(200, 112, 'W', 12, 700));
add('wind', 'Wind', 'رياح', 'Environment & diagrams', 'wind air breeze ventilation climate', 160, 80, '<path d="M6 24 H110 C134 24 134 -2 114 6" stroke-width="3"/><path d="M6 44 H136 C160 44 160 72 138 66" stroke-width="3"/><path d="M6 62 H80" stroke-width="3"/>');
add('ventilation', 'Cross ventilation', 'تهوية متقاطعة', 'Environment & diagrams', 'ventilation cross air flow section', 240, 100, '<path d="M10 70 C60 70 70 30 120 30 C170 30 180 70 230 70" stroke-width="2.5" stroke-dasharray="8 6"/><path d="M218 60 L232 70 L218 80" stroke-width="2.5"/>');
add('rain', 'Rain', 'مطر', 'Environment & diagrams', 'rain water rainwater harvesting climate', 120, 100, '<path d="M20 50 C4 50 4 22 26 24 C30 6 62 4 70 22 C92 14 110 34 96 50 Z" stroke-width="2.5"/>' + [26, 50, 74].map((x) => `<path d="M${x} 62 L${x - 8} 86" stroke-width="2.5"/>`).join(''));
add('noise', 'Noise', 'ضجيج', 'Environment & diagrams', 'noise sound acoustic', 120, 80, '<path d="M10 30 H30 L54 10 V70 L30 50 H10 Z" stroke-width="2.5"/><path d="M70 26 Q82 40 70 54 M84 16 Q104 40 84 64" stroke-width="2.5"/>');
add('view', 'View cone', 'زاوية رؤية', 'Environment & diagrams', 'view sight line eye vista', 200, 120, '<circle cx="20" cy="60" r="8" fill="currentColor" stroke="none"/><path d="M28 56 L196 6 M28 64 L196 114" stroke-width="2" stroke-dasharray="6 5"/><path d="M196 6 A140 140 0 0 1 196 114" stroke-width="1.5"/>');
add('circulation', 'Circulation path', 'مسار حركة', 'Environment & diagrams', 'circulation path movement route flow', 260, 80, '<path d="M8 60 C60 60 70 20 130 20 C190 20 200 60 240 60" stroke-width="3" stroke-dasharray="2 9"/><path d="M228 50 L244 60 L228 70" stroke-width="3"/>');
add('entrance', 'Entrance arrow', 'مدخل', 'Environment & diagrams', 'entrance entry access arrow', 100, 120, '<path d="M50 6 V96 M26 72 L50 96 L74 72" stroke-width="5"/>' + T(50, 116, 'ENTRY', 13, 800));
add('zone', 'Zone bubble', 'منطقة', 'Environment & diagrams', 'zone bubble diagram programme function', 180, 120, '<ellipse cx="90" cy="60" rx="86" ry="56" fill="currentColor" fill-opacity=".12" stroke-width="2"/>' + T(90, 66, 'ZONE', 18, 700));
add('spiral', 'Spiral', 'حلزون', 'Environment & diagrams', 'spiral swirl helix coil', 160, 160, '<path d="' + Array.from({ length: 120 }, (_, k) => { const a = k * 0.16, rr = 4 + k * 0.62; return `${k ? 'L' : 'M'}${r(80 + Math.cos(a) * rr)} ${r(80 + Math.sin(a) * rr)}`; }).join(' ') + '" stroke-width="2.5"/>');

/* ---------- material hatches ---------- */
const hatch = (id: string, name: string, ar: string, body: string) => add(`hatch-${id}`, `Hatch · ${name}`, `تهشير ${ar}`, 'Materials', `hatch material pattern ${name}`, 100, 100, `<rect x="2" y="2" width="96" height="96" stroke-width="2"/><clipPath id="c-${id}"><rect x="2" y="2" width="96" height="96"/></clipPath><g clip-path="url(#c-${id})">${body}</g>`, 1.2);
hatch('brick', 'brick', 'طوب', Array.from({ length: 8 }, (_, k) => `<path d="M0 ${k * 13 + 13} H100"/>` + Array.from({ length: 5 }, (_, j) => `<path d="M${j * 25 + (k % 2 ? 12 : 0)} ${k * 13} V${k * 13 + 13}"/>`).join('')).join(''));
hatch('concrete', 'concrete', 'خرسانة', Array.from({ length: 34 }, (_, k) => { const x = (k * 37) % 96 + 2, y = (k * 53) % 96 + 2; return k % 3 ? `<circle cx="${x}" cy="${y}" r="1.4" fill="currentColor" stroke="none"/>` : `<path d="M${x} ${y} l5 -3 l2 6 z"/>`; }).join(''));
hatch('wood', 'wood', 'خشب', Array.from({ length: 7 }, (_, k) => `<path d="M0 ${k * 15 + 6} C30 ${k * 15} 60 ${k * 15 + 12} 100 ${k * 15 + 6}"/>`).join(''));
hatch('stone', 'stone', 'حجر', '<path d="M2 30 H40 L46 2 M40 30 L36 60 H2 M36 60 L70 64 L78 30 L46 2 M78 30 H98 M70 64 L64 98 M70 64 L98 70"/>');
hatch('insulation', 'insulation', 'عازل', '<path d="' + Array.from({ length: 10 }, (_, k) => `M${k * 10} 90 Q${k * 10 + 5} 10 ${k * 10 + 10} 90`).join(' ') + '"/>');
hatch('earth', 'earth', 'تربة', Array.from({ length: 10 }, (_, k) => `<path d="M${k * 12 - 10} 100 L${k * 12 + 20} 0" />`).join('') + Array.from({ length: 6 }, (_, k) => `<path d="M${k * 18} ${k * 14 + 10} h6"/>`).join(''));
hatch('glass', 'glass', 'زجاج', '<path d="M20 80 L40 20 M50 80 L70 20 M34 80 L46 44"/>');
hatch('gravel', 'gravel', 'حصى', Array.from({ length: 22 }, (_, k) => `<ellipse cx="${(k * 41) % 90 + 6}" cy="${(k * 29) % 90 + 6}" rx="${3 + (k % 3)}" ry="${2 + (k % 2)}"/>`).join(''));
hatch('steel', 'steel', 'حديد', Array.from({ length: 12 }, (_, k) => `<path d="M${k * 14 - 50} 100 L${k * 14 + 50} 0"/>`).join(''));

export const ARCH_ELEMENTS = out;
