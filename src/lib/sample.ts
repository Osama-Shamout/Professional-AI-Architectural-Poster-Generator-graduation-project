// Procedurally drawn demo project so anyone can try the studio instantly.

function canvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d')!;
  return { c, x };
}
const blob = (c: HTMLCanvasElement, type = 'image/png') => new Promise<Blob>((r) => c.toBlob((b) => r(b!), type, 0.92));

function rand(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

function plan(level: number) {
  const W = 1600, H = 1200;
  const { c, x } = canvas(W, H);
  const R = rand(7 + level);
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  const ox = 160, oy = 140, gw = 1280, gh = 900;
  // grid lines
  x.strokeStyle = '#d9d9d9'; x.lineWidth = 1.5; x.setLineDash([18, 10]);
  for (let i = 0; i <= 6; i++) { x.beginPath(); x.moveTo(ox + (gw / 6) * i, oy - 60); x.lineTo(ox + (gw / 6) * i, oy + gh + 60); x.stroke(); }
  for (let j = 0; j <= 4; j++) { x.beginPath(); x.moveTo(ox - 60, oy + (gh / 4) * j); x.lineTo(ox + gw + 60, oy + (gh / 4) * j); x.stroke(); }
  x.setLineDash([]);
  x.font = '600 26px Inter, sans-serif'; x.fillStyle = '#999'; x.textAlign = 'center';
  for (let i = 0; i <= 6; i++) { x.beginPath(); x.arc(ox + (gw / 6) * i, oy - 90, 22, 0, 7); x.strokeStyle = '#999'; x.stroke(); x.fillText(String(i + 1), ox + (gw / 6) * i, oy - 81); }
  // courtyard hatch
  const cx = ox + gw / 3, cy = oy + gh / 4, cw = gw / 3, ch = gh / 2;
  x.save(); x.beginPath(); x.rect(cx, cy, cw, ch); x.clip();
  x.strokeStyle = '#cfe3d0'; x.lineWidth = 2;
  for (let k = -ch; k < cw; k += 22) { x.beginPath(); x.moveTo(cx + k, cy); x.lineTo(cx + k + ch, cy + ch); x.stroke(); }
  x.restore();
  for (let t = 0; t < 6; t++) { x.beginPath(); x.arc(cx + 60 + R() * (cw - 120), cy + 60 + R() * (ch - 120), 26 + R() * 20, 0, 7); x.strokeStyle = '#7aa57d'; x.lineWidth = 2; x.stroke(); }
  // walls
  x.strokeStyle = '#111'; x.lineWidth = 16; x.lineCap = 'square';
  x.strokeRect(ox, oy, gw, gh);
  x.lineWidth = 6; x.strokeRect(cx, cy, cw, ch);
  x.lineWidth = 8;
  const walls = [[1, 0, 1, 1], [5, 0, 5, 1], [0, 3, 2, 3], [4, 3, 6, 3], [1, 3, 1, 4], [5, 3, 5, 4], [3, 3, 3, 4]];
  for (const [a, b, cc, d] of walls) { x.beginPath(); x.moveTo(ox + (gw / 6) * a, oy + (gh / 4) * b); x.lineTo(ox + (gw / 6) * cc, oy + (gh / 4) * d); x.stroke(); }
  // doors
  x.lineWidth = 2;
  for (let i = 0; i < 6; i++) {
    const dx = ox + (gw / 6) * (0.5 + i), dy = oy + (gh / 4) * 3;
    x.fillStyle = '#fff'; x.fillRect(dx - 40, dy - 6, 80, 12);
    x.beginPath(); x.moveTo(dx - 40, dy); x.arc(dx - 40, dy, 80, 0, -Math.PI / 2, true); x.stroke();
  }
  // columns
  x.fillStyle = '#111';
  for (let i = 0; i <= 6; i++) for (let j = 0; j <= 4; j++) x.fillRect(ox + (gw / 6) * i - 9, oy + (gh / 4) * j - 9, 18, 18);
  // labels
  x.font = '500 24px Inter, sans-serif'; x.fillStyle = '#333';
  const labels = level === 0 ? ['LOBBY', 'CAFÉ', 'EXHIBITION', 'READING', 'ARCHIVE', 'WORKSHOP'] : ['STUDY', 'STUDY', 'LOUNGE', 'MEDIA', 'OFFICES', 'TERRACE'];
  labels.forEach((l, i) => x.fillText(l, ox + (gw / 6) * (0.5 + i), oy + (gh / 4) * 3.55));
  x.fillText('COURTYARD', cx + cw / 2, cy + ch / 2);
  // north arrow
  x.beginPath(); x.moveTo(W - 100, 130); x.lineTo(W - 120, 190); x.lineTo(W - 100, 175); x.lineTo(W - 80, 190); x.closePath(); x.fill();
  x.font = '700 26px Inter'; x.fillText('N', W - 100, 118);
  return blob(c);
}

function section() {
  const W = 2200, H = 900;
  const { c, x } = canvas(W, H);
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  const g = 640;
  // ground poché
  x.fillStyle = '#e8e8e8'; x.fillRect(0, g, W, H - g);
  x.strokeStyle = '#111'; x.lineWidth = 6; x.beginPath(); x.moveTo(0, g); x.lineTo(W, g); x.stroke();
  // slabs
  const L = 250, R = 1950;
  x.fillStyle = '#111';
  [g, g - 170, g - 340, g - 470].forEach((y, i) => x.fillRect(L + (i === 3 ? 300 : 0), y - 14, R - L - (i === 3 ? 300 : 0), 28));
  x.fillRect(L, g - 470, 24, 470); x.fillRect(R - 24, g - 340, 24, 340);
  x.fillRect(L, g + 14, R - L, 60); // basement slab
  // void + light rays
  x.strokeStyle = '#f0b429'; x.lineWidth = 3; x.setLineDash([14, 10]);
  for (let i = 0; i < 4; i++) { x.beginPath(); x.moveTo(900 + i * 90, 60); x.lineTo(760 + i * 90, g - 20); x.stroke(); }
  x.setLineDash([]);
  // people
  x.fillStyle = '#555';
  for (const [px, py] of [[500, g], [1300, g], [1500, g - 170], [700, g - 340], [1700, g - 170]]) {
    x.beginPath(); x.arc(px, py - 70, 9, 0, 7); x.fill(); x.fillRect(px - 7, py - 60, 14, 60);
  }
  // trees
  x.strokeStyle = '#6b8f6e'; x.lineWidth = 3;
  for (const tx of [120, 2080]) { x.beginPath(); x.arc(tx, g - 160, 80, 0, 7); x.stroke(); x.beginPath(); x.moveTo(tx, g); x.lineTo(tx, g - 80); x.stroke(); }
  x.font = '500 26px Inter'; x.fillStyle = '#333';
  ['+0.00', '+4.20', '+8.40', '+11.6'].forEach((t, i) => x.fillText(t, R + 40, [g, g - 170, g - 340, g - 470][i] + 8));
  return blob(c);
}

function elevation() {
  const W = 2000, H = 1000;
  const { c, x } = canvas(W, H);
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  const g = 820, L = 200, R = 1800, top = 300;
  x.strokeStyle = '#111'; x.lineWidth = 3;
  x.strokeRect(L, top, R - L, g - top);
  // fins
  x.lineWidth = 2;
  for (let fx = L + 40; fx < R; fx += 40) { x.beginPath(); x.moveTo(fx, top + 20); x.lineTo(fx, g - 180); x.stroke(); }
  // glazing band
  x.fillStyle = '#eef3f7'; x.fillRect(L + 3, g - 170, R - L - 6, 167);
  x.strokeStyle = '#111';
  for (let fx = L; fx < R; fx += 200) x.strokeRect(fx, g - 170, 200, 170);
  // roof garden
  x.strokeStyle = '#6b8f6e';
  for (let tx = L + 120; tx < R; tx += 260) { x.beginPath(); x.arc(tx, top - 50, 50, 0, 7); x.stroke(); }
  x.strokeStyle = '#111'; x.lineWidth = 7; x.beginPath(); x.moveTo(60, g); x.lineTo(W - 60, g); x.stroke();
  x.fillStyle = '#666';
  for (const px of [420, 900, 1450]) { x.beginPath(); x.arc(px, g - 70, 9, 0, 7); x.fill(); x.fillRect(px - 7, g - 60, 14, 60); }
  return blob(c);
}

function site() {
  const W = 1500, H = 1500;
  const { c, x } = canvas(W, H);
  const R = rand(3);
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#ededed';
  for (let i = 0; i < 40; i++) {
    const bx = R() * W, by = R() * H, bw = 80 + R() * 160, bh = 80 + R() * 160;
    if (Math.abs(bx - 650) < 360 && Math.abs(by - 650) < 360) continue;
    x.fillRect(bx, by, bw, bh);
  }
  x.strokeStyle = '#bbb'; x.lineWidth = 50;
  x.beginPath(); x.moveTo(0, 300); x.bezierCurveTo(500, 260, 900, 420, W, 380); x.stroke();
  x.beginPath(); x.moveTo(1150, 0); x.lineTo(1100, H); x.stroke();
  x.fillStyle = '#111'; x.fillRect(480, 560, 460, 340);
  x.fillStyle = '#fff'; x.fillRect(630, 660, 160, 160);
  x.strokeStyle = '#7aa57d'; x.lineWidth = 3;
  for (let i = 0; i < 26; i++) { x.beginPath(); x.arc(380 + R() * 700, 980 + R() * 300, 18 + R() * 16, 0, 7); x.stroke(); }
  x.setLineDash([16, 12]); x.strokeStyle = '#ff5a36'; x.lineWidth = 4; x.strokeRect(400, 480, 640, 860); x.setLineDash([]);
  return blob(c);
}

function render(hue: number, variant: number) {
  const W = 2000, H = 1250;
  const { c, x } = canvas(W, H);
  const sky = x.createLinearGradient(0, 0, 0, H * 0.65);
  sky.addColorStop(0, `hsl(${hue}, 55%, ${variant ? 30 : 72}%)`);
  sky.addColorStop(1, `hsl(${hue + 25}, 60%, ${variant ? 62 : 90}%)`);
  x.fillStyle = sky; x.fillRect(0, 0, W, H);
  // ground
  const gr = x.createLinearGradient(0, H * 0.62, 0, H);
  gr.addColorStop(0, '#b9b2a6'); gr.addColorStop(1, '#6f6a62');
  x.fillStyle = gr; x.fillRect(0, H * 0.62, W, H);
  // massing in two-point perspective
  const base = H * 0.66, vx = W * 0.47;
  const face = (pts: number[][], fill: string) => { x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b))); x.closePath(); x.fillStyle = fill; x.fill(); };
  face([[vx, base - 520], [vx + 760, base - 360], [vx + 760, base + 40], [vx, base + 90]], variant ? '#d7c3a6' : '#e9e2d6');
  face([[vx, base - 520], [vx - 820, base - 330], [vx - 820, base + 40], [vx, base + 90]], variant ? '#8e7d68' : '#b3a998');
  // windows
  for (let i = 0; i < 9; i++) {
    const t0 = i / 9, t1 = (i + 0.6) / 9;
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    face([[lerp(vx, vx + 760, t0), lerp(base - 300, base - 230, t0)], [lerp(vx, vx + 760, t1), lerp(base - 300, base - 230, t1)], [lerp(vx, vx + 760, t1), lerp(base + 40, base + 20, t1)], [lerp(vx, vx + 760, t0), lerp(base + 40, base + 20, t0)]],
      variant ? `hsla(40, 90%, 70%, 0.95)` : 'rgba(40,60,80,0.75)');
  }
  // trees & people
  for (let i = 0; i < 7; i++) {
    const tx = 120 + i * 300, ty = base + 120 + (i % 2) * 60;
    x.fillStyle = `hsla(${110 + i * 6}, 30%, ${variant ? 22 : 38}%, 0.92)`;
    x.beginPath(); x.ellipse(tx, ty - 150, 90, 130, 0, 0, 7); x.fill();
    x.fillStyle = '#3d342a'; x.fillRect(tx - 6, ty - 40, 12, 60);
  }
  x.fillStyle = 'rgba(20,20,20,0.7)';
  for (const px of [700, 760, 1250, 1500]) { x.beginPath(); x.arc(px, base + 130, 10, 0, 7); x.fill(); x.fillRect(px - 8, base + 140, 16, 50); }
  return blob(c, 'image/jpeg');
}

function diagram() {
  const W = 1400, H = 1000;
  const { c, x } = canvas(W, H);
  x.fillStyle = '#fff'; x.fillRect(0, 0, W, H);
  x.lineWidth = 4; x.strokeStyle = '#111';
  const steps = ['MASS', 'CARVE', 'LIFT', 'OPEN'];
  steps.forEach((s, i) => {
    const cx = 180 + i * 330, cy = 480;
    x.save(); x.translate(cx, cy);
    x.fillStyle = i === 3 ? '#ff5a36' : '#e6e6e6';
    x.beginPath(); x.moveTo(0, -120); x.lineTo(120, -60); x.lineTo(0, 0); x.lineTo(-120, -60); x.closePath(); x.fill(); x.stroke();
    x.beginPath(); x.moveTo(-120, -60); x.lineTo(-120, 80); x.lineTo(0, 140); x.lineTo(0, 0); x.closePath(); x.fillStyle = '#cfcfcf'; x.fill(); x.stroke();
    x.beginPath(); x.moveTo(120, -60); x.lineTo(120, 80); x.lineTo(0, 140); x.lineTo(0, 0); x.closePath(); x.fillStyle = '#f5f5f5'; x.fill(); x.stroke();
    if (i >= 1) { x.fillStyle = '#fff'; x.beginPath(); x.moveTo(0, -80); x.lineTo(50, -55); x.lineTo(0, -30); x.lineTo(-50, -55); x.closePath(); x.fill(); x.stroke(); }
    x.restore();
    x.font = '700 30px Inter'; x.fillStyle = '#111'; x.textAlign = 'center'; x.fillText(`0${i + 1}  ${s}`, cx, cy + 230);
    if (i < 3) { x.beginPath(); x.moveTo(cx + 140, cy); x.lineTo(cx + 190, cy); x.stroke(); }
  });
  return blob(c);
}

function logo() {
  const { c, x } = canvas(600, 260);
  x.fillStyle = '#fff'; x.fillRect(0, 0, 600, 260);
  x.fillStyle = '#111'; x.fillRect(20, 40, 180, 180);
  x.fillStyle = '#fff'; x.font = '800 92px Inter'; x.textAlign = 'center'; x.fillText('AU', 110, 162);
  x.fillStyle = '#111'; x.textAlign = 'left'; x.font = '700 40px Inter'; x.fillText('ARCH', 230, 120); x.font = '400 30px Inter'; x.fillText('UNIVERSITY', 230, 165);
  return blob(c);
}

let filesJob: Promise<{ blob: Blob; name: string }[]> | null = null;
/** Drawn once per visit (it takes a few seconds); the home page examples and the sample project share it. */
export function sampleFiles() {
  filesJob ??= drawSample();
  return filesJob;
}

async function drawSample(): Promise<{ blob: Blob; name: string }[]> {
  await document.fonts.ready;
  return [
    { blob: await render(205, 0), name: 'render-exterior.jpg' },
    { blob: await render(25, 1), name: 'render-dusk.jpg' },
    { blob: await site(), name: 'site-plan.png' },
    { blob: await plan(0), name: 'ground-floor-plan.png' },
    { blob: await plan(1), name: 'first-floor-plan.png' },
    { blob: await section(), name: 'section-aa.png' },
    { blob: await elevation(), name: 'elevation-south.png' },
    { blob: await diagram(), name: 'concept-diagram.png' },
    { blob: await logo(), name: 'logo.png' },
  ];
}

/** Text for the sample project (also used by the example boards on the home page). */
export async function sampleContent(): Promise<Partial<import('../types').Content>> {
  const { writeOffline } = await import('./writer');
  const brief = 'A public library in Amman built from local stone, with shaded courtyards, daylight and terraces on the slope';
  const d = writeOffline(brief, [], 3);
  return { brief, student: 'Your Name', supervisor: 'Dr. Supervisor', university: 'Arab Open University', course: 'Architectural Design Studio V', title: d.title, subtitle: d.subtitle, concept: d.concept, description: d.description };
}
