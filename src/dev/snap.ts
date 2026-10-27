// Dev-only design QA helpers: render variants of the saved project to .snaps/.
import { kvGet, kvSet, blobGet } from '../lib/store';
import { buildLayout, rankTemplates } from '../lib/layout';
import { paint, type Source } from '../lib/render';
import { fontFaces, fontsById, themeById } from '../lib/styles';
import { clearMeasureCache } from '../lib/text';
import { DEFAULT_SETTINGS } from '../App';
import type { Asset, Content, Project, Settings } from '../types';

type V = Partial<Settings> & { content?: Partial<Content> };

async function snap(variants: V[], prefix = 'v', W = 1100) {
  const saved = await kvGet<{ project: Project; assets: Asset[] }>('current');
  if (!saved) return 'no project';
  const assets: Record<string, Asset> = {};
  const sources: Record<string, Source> = {};
  for (const m of saved.assets) {
    const b = await blobGet(m.id);
    if (!b) continue;
    assets[m.id] = { ...m, url: '', thumb: '' };
    sources[m.id] = await createImageBitmap(b.preview);
  }
  const ordered = saved.project.order.map((id) => assets[id]).filter(Boolean);
  const out: string[] = [];
  for (const [i, v] of variants.entries()) {
    const s = { ...DEFAULT_SETTINGS, ...saved.project.settings, ...v };
    const theme = themeById(s.theme), fonts = fontsById(s.fonts);
    await Promise.all(fontFaces(fonts).map((f) => document.fonts.load(f)));
    clearMeasureCache();
    const L = buildLayout({ assets: ordered, content: { ...saved.project.content, ...(v.content ?? {}) }, settings: s, theme, fonts });
    const c = document.createElement('canvas');
    paint(c, L, W / L.W, { sources, crops: {}, cardColor: theme.card });
    const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
    await fetch(`/__snap?name=${prefix}${i}`, { method: 'POST', body: blob });
    out.push(prefix + i);
  }
  return out;
}

async function sheet(names: string[], out: string, cols = 4, cw = 450) {
  const imgs = await Promise.all(names.map((n) => fetch(`/.snaps/${n}.png?t=${Date.now()}`).then((r) => r.blob()).then((b) => createImageBitmap(b))));
  const ch = Math.max(...imgs.map((i) => (i.height * cw) / i.width));
  const rows = Math.ceil(imgs.length / cols), g = 16;
  const c = document.createElement('canvas');
  c.width = cols * (cw + g) + g; c.height = rows * (ch + g) + g;
  const x = c.getContext('2d')!;
  x.fillStyle = '#888'; x.fillRect(0, 0, c.width, c.height);
  imgs.forEach((im, i) => x.drawImage(im, g + (i % cols) * (cw + g), g + Math.floor(i / cols) * (ch + g), cw, (im.height * cw) / im.width));
  const b = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/png'));
  await fetch(`/__snap?name=${out}`, { method: 'POST', body: b });
  return out;
}

async function grid(variants: V[], name: string, cols = 4, cw = 450) {
  const names = await snap(variants, `${name}_`, cw * 1.6);
  return Array.isArray(names) ? sheet(names, name, cols, cw) : names;
}

async function ranked(n = 8) {
  const saved = await kvGet<{ project: Project; assets: Asset[] }>('current');
  return rankTemplates(saved!.assets).slice(0, n).map((r) => r.i);
}

Object.assign(window, { __snap: snap, __sheet: sheet, __grid: grid, __ranked: ranked });
Object.assign(window, { __agpsd: () => import('ag-psd') });

async function detectRefs(files = ['1.jpg', '2.webp', '3.jpg', '4.jpg', '5.jpg', '6.jpg', '7.jpg'], sensitivity = 1) {
  const { detect } = await import('../template/detect');
  const names: string[] = [];
  for (const [i, f] of files.entries()) {
    const bmp = await createImageBitmap(await (await fetch(`/.snaps/refs/${f}`)).blob());
    const t0 = performance.now();
    const regions = detect(bmp, { sensitivity });
    const ms = Math.round(performance.now() - t0);
    const W = 700, H = Math.round((bmp.height / bmp.width) * W);
    const c = document.createElement('canvas');
    c.width = W; c.height = H;
    const x = c.getContext('2d')!;
    x.drawImage(bmp, 0, 0, W, H);
    x.fillStyle = 'rgba(255,255,255,0.35)'; x.fillRect(0, 0, W, H);
    for (const r of regions) {
      const col = r.type === 'image' ? '#2f7bff' : r.type === 'text' ? '#ff7a00' : '#16a34a';
      x.strokeStyle = col; x.lineWidth = 3; x.fillStyle = col + '33';
      x.beginPath();
      if (r.poly) r.poly.forEach((p, k) => (k ? x.lineTo(p.x * W, p.y * H) : x.moveTo(p.x * W, p.y * H)));
      else if (r.shape === 'ellipse') x.ellipse((r.x + r.w / 2) * W, (r.y + r.h / 2) * H, (r.w / 2) * W, (r.h / 2) * H, 0, 0, 7);
      else x.rect(r.x * W, r.y * H, r.w * W, r.h * H);
      x.closePath(); x.fill(); x.stroke();
      if (r.type === 'text') { x.fillStyle = col; x.font = 'bold 11px Inter'; x.fillText(`${r.role ?? ''} ${r.lines}L`, r.x * W + 2, r.y * H + 11); }
    }
    x.fillStyle = '#000'; x.font = 'bold 16px Inter'; x.fillText(`${f} · ${regions.length} regions · ${ms}ms`, 8, H - 10);
    const b = await new Promise<Blob>((r) => c.toBlob((bb) => r(bb!), 'image/png'));
    await fetch(`/__snap?name=det${i}`, { method: 'POST', body: b });
    names.push(`det${i}`);
  }
  return sheet(names, 'detect', 4, 450);
}
Object.assign(window, { __detectRefs: detectRefs });

/** Build a template from a reference poster, filled with the saved project, and save original vs result. */
async function tplTest(file: string, name: string) {
  const B = await import('../template/build'), D = await import('../template/detect'), P = await import('../editor/paint');
  const bmp = await createImageBitmap(await (await fetch(`/.snaps/refs/${file}`)).blob());
  const regions = D.detect(bmp);
  const s = (await kvGet<{ project: Project; assets: Asset[] }>('current'))!;
  const own = s.assets.filter((a) => s.project.order.includes(a.id));
  const sources: Record<string, Source> = {};
  for (const a of own) { const b = await blobGet(a.id); if (b) sources[a.id] = await createImageBitmap(b.original); }
  const { doc } = await B.buildTemplate({
    poster: bmp, regions, fill: { assets: own, content: s.project.content },
    addImage: async (b, n) => {
      const id = Math.random().toString(36).slice(2);
      const bm = await createImageBitmap(b);
      sources[id] = bm;
      return { id, name: n, kind: 'render', w: bm.width, h: bm.height, url: '', thumb: '', white: 0, colors: [], caption: '' } as Asset;
    },
  });
  await document.fonts.ready;
  const c = document.createElement('canvas');
  P.paintDoc(c, doc, 0.9, sources);
  await fetch(`/__snap?name=${name}`, { method: 'POST', body: await new Promise<Blob>((r) => c.toBlob((b) => r(b!))) });
  const o = document.createElement('canvas');
  o.width = c.width; o.height = c.height;
  o.getContext('2d')!.drawImage(bmp, 0, 0, o.width, o.height);
  await fetch(`/__snap?name=${name}o`, { method: 'POST', body: await new Promise<Blob>((r) => o.toBlob((b) => r(b!))) });
  return [`${name}o`, name];
}
async function tplSheet(files: string[]) {
  const names: string[] = [];
  for (const [i, f] of files.entries()) names.push(...(await tplTest(f, `tp${i}`)));
  return sheet(names, 'tplcompare', 4, 470);
}
Object.assign(window, { __tplTest: tplTest, __tplSheet: tplSheet });

/** Render every designer template with the saved project into contact sheets. */
async function presetSheets(from = 0, to = 50, cols = 5) {
  const { PRESETS, buildPreset } = await import('../presets');
  const P = await import('../editor/paint');
  const s = (await kvGet<{ project: Project; assets: Asset[] }>('current'))!;
  const own = s.project.order.map((id) => s.assets.find((a) => a.id === id)!).filter(Boolean);
  const sources: Record<string, Source> = {};
  for (const a of own) { const b = await blobGet(a.id); if (b) sources[a.id] = await createImageBitmap(b.preview); }
  await document.fonts.ready;
  const names: string[] = [];
  for (const [i, pr] of PRESETS.slice(from, to).entries()) {
    const doc = buildPreset(pr, own, s.project.content);
    const c = document.createElement('canvas');
    P.paintDoc(c, doc, 0.42, { ...sources, ...(await P.docSources(doc)) });
    const x = c.getContext('2d')!;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = 'rgba(0,0,0,.7)'; x.fillRect(0, c.height - 22, c.width, 22);
    x.fillStyle = '#fff'; x.font = 'bold 13px Inter'; x.fillText(`${from + i + 1}. ${pr.name}`, 6, c.height - 7);
    await fetch(`/__snap?name=pr${i}`, { method: 'POST', body: await new Promise<Blob>((r) => c.toBlob((b) => r(b!))) });
    names.push(`pr${i}`);
  }
  return sheet(names, `presets_${from}`, cols, 380);
}
Object.assign(window, { __presetSheets: presetSheets });

/** Score detection against the hand-measured ground truth (src/dev/gt.ts). ocr=true runs the full wizard pipeline. */
async function evalRefs(files?: string[], opts: { ocr?: boolean; draw?: boolean; reread?: boolean } = {}) {
  const { GT, score } = await import('./gt');
  const PL = await import('../template/pipeline');
  const O = await import('../template/ocr');
  const out: Record<string, unknown> = {};
  const names: string[] = [];
  for (const f of files ?? Object.keys(GT)) {
    const bmp = await createImageBitmap(await (await fetch(`/.snaps/refs/${f}`)).blob());
    const t0 = performance.now();
    let ocr = null;
    if (opts.ocr) {
      const cache = ((window as any).__ocrCache ??= {}) as Record<string, any>;
      cache[f] ??= await O.ocrText(bmp, () => {});
      ocr = cache[f];
    }
    const regions = await PL.analysePoster(bmp, ocr, { reread: opts.reread });
    const ms = Math.round(performance.now() - t0);
    const s = score(regions, GT[f]);
    out[f] = { total: s.total, ms, img: `${s.images.found}/${s.images.of} +${s.images.extra} iou ${s.images.iou.toFixed(2)} edge ${s.images.edge.toFixed(2)}%`, txt: `${s.texts.found}/${s.texts.of} +${s.texts.extra} iou ${s.texts.iou.toFixed(2)} edge ${s.texts.edge.toFixed(2)}%`, missedTxt: s.texts.missed.map((b) => b.map((v) => Math.round(v)).join(',')), missedImg: s.images.missed.map((b) => b.map((v) => Math.round(v)).join(',')) };
    if (opts.draw !== false) {
      const W = 800, H = Math.round((bmp.height / bmp.width) * W);
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const x = c.getContext('2d')!;
      x.drawImage(bmp, 0, 0, W, H);
      x.fillStyle = 'rgba(255,255,255,.45)'; x.fillRect(0, 0, W, H);
      x.setLineDash([5, 4]); x.strokeStyle = '#11aa33'; x.lineWidth = 2;
      for (const b of [...GT[f].images, ...GT[f].texts]) x.strokeRect((b[0] / 100) * W, (b[1] / 100) * H, ((b[2] - b[0]) / 100) * W, ((b[3] - b[1]) / 100) * H);
      x.setLineDash([]);
      for (const r of regions) {
        x.strokeStyle = r.type === 'text' ? '#ff7a00' : '#2f62ff'; x.lineWidth = 2;
        x.beginPath();
        if (r.poly) r.poly.forEach((p, k) => (k ? x.lineTo(p.x * W, p.y * H) : x.moveTo(p.x * W, p.y * H)));
        else x.rect(r.x * W, r.y * H, r.w * W, r.h * H);
        x.closePath(); x.stroke();
      }
      x.fillStyle = '#000'; x.font = 'bold 16px Inter'; x.fillText(`${f} · score ${s.total}`, 8, H - 10);
      const n = `ev_${f.replace(/\W/g, '')}`;
      await fetch(`/__snap?name=${n}`, { method: 'POST', body: await new Promise<Blob>((r) => c.toBlob((b) => r(b!))) });
      names.push(n);
    }
  }
  return out;
}
Object.assign(window, { __evalRefs: evalRefs });

/** Gridded close-ups of a reference poster (1% lines, labelled every 5%) for measuring ground truth. */
async function gridTiles(file: string, prefix: string, tiles: [number, number, number, number][]) {
  const bmp = await createImageBitmap(await (await fetch(`/.snaps/refs/${file}`)).blob());
  const out: string[] = [];
  for (const [n, [x0, y0, x1, y1]] of tiles.entries()) {
    const sx = x0 * bmp.width, sy = y0 * bmp.height, sw = (x1 - x0) * bmp.width, sh = (y1 - y0) * bmp.height;
    const k = 1100 / Math.max(sw, sh);
    const c = document.createElement('canvas');
    c.width = Math.round(sw * k); c.height = Math.round(sh * k);
    const x = c.getContext('2d')!;
    x.drawImage(bmp, sx, sy, sw, sh, 0, 0, c.width, c.height);
    x.font = 'bold 13px Inter';
    for (let v = 0; v <= 100; v++) {
      const px = ((v / 100) * bmp.width - sx) * k;
      if (px >= 0 && px <= c.width) {
        x.strokeStyle = v % 5 === 0 ? 'rgba(255,0,0,.8)' : 'rgba(255,0,0,.2)'; x.lineWidth = v % 5 === 0 ? 1.2 : 0.6;
        x.beginPath(); x.moveTo(px, 0); x.lineTo(px, c.height); x.stroke();
        if (v % 5 === 0) { x.fillStyle = '#d00'; x.fillText(String(v), px + 2, 12); }
      }
      const py = ((v / 100) * bmp.height - sy) * k;
      if (py >= 0 && py <= c.height) {
        x.strokeStyle = v % 5 === 0 ? 'rgba(0,0,255,.8)' : 'rgba(0,0,255,.2)'; x.lineWidth = v % 5 === 0 ? 1.2 : 0.6;
        x.beginPath(); x.moveTo(0, py); x.lineTo(c.width, py); x.stroke();
        if (v % 5 === 0) { x.fillStyle = '#00d'; x.fillText(String(v), 2, py - 2); }
      }
    }
    await fetch(`/__snap?name=${prefix}${n}`, { method: 'POST', body: await new Promise<Blob>((r) => c.toBlob((b) => r(b!))) });
    out.push(`${prefix}${n}:${c.width}x${c.height}`);
  }
  return [bmp.width, bmp.height, out];
}
Object.assign(window, { __gridTiles: gridTiles });

/**
 * Pixel-level score over the 39 annotated real boards (src/dev/xmlgt.json, files in .snaps/refs/xml/).
 * Annotations are coarse (one box per plan group), so boxes are compared as masks, not one-to-one:
 * imgR = share of annotated picture area covered by found pictures, imgP = share of found picture area
 * inside annotated pictures, txtR = share of annotated text covered by found text, txtBad = share of
 * found text area lying inside pictures (a wrong cut), F = harmonic mean of imgR, imgP, txtR, 1-txtBad.
 */
async function evalXml(opts: { ocr?: boolean; files?: string[]; draw?: boolean; rectify?: boolean; layout?: boolean } = {}) {
  const GTX = (await import('./xmlgt.json')).default as Record<string, { images: number[][]; texts: number[][]; ignore: number[][] }>;
  const PL = await import('../template/pipeline');
  const O = await import('../template/ocr');
  const rows: Record<string, unknown> = {};
  const acc = { imgR: 0, imgP: 0, txtR: 0, txtBad: 0, F: 0, n: 0, ms: 0 };
  for (const f of opts.files ?? Object.keys(GTX)) {
    const t = GTX[f];
    const photo = await createImageBitmap(await (await fetch(`/.snaps/refs/xml/${f}`)).blob());
    const t0 = performance.now();
    // Photos of printed boards are straightened first (as in the wizard); boxes are mapped back for scoring.
    const R = await import('../template/rectify');
    const quad = opts.rectify === false ? null : R.findBoard(photo);
    const bmp = quad ? await R.rectify(photo, quad) : photo;
    let ocr = null;
    if (opts.ocr) {
      // OCR is slow (~30 s a board): keep results in IndexedDB so reloads don't lose them.
      // Boards with dark areas also get the light-on-dark reading (newer cache entries).
      const key = `${O.darkShare(bmp) > 0.1 ? 'ocr4' : 'ocr'}:${quad ? 'r:' : ''}${f}`;
      ocr = (await kvGet<any>(key)) ?? null;
      if (!ocr) { ocr = await O.ocrText(bmp, () => {}); await kvSet(key, ocr); }
    }
    const rkey = `reread:${quad ? 'r:' : ''}${f}`;
    const rereadCache = (await kvGet<Record<string, any>>(rkey)) ?? {};
    // Layout-model boxes (~7 s a board) are cached too; the model file is read from .snaps/models.
    let layout = null;
    if (opts.layout) {
      const lkey = `layout:${quad ? 'r:' : ''}${f}`;
      layout = (await kvGet<any>(lkey)) ?? null;
      const LM = await import('../template/layoutModel');
      const lo = { url: '/.snaps/models/heron/model.onnx', minScore: 0.25 };
      if (!layout) { layout = await LM.detectLayout(bmp, lo); await kvSet(lkey, layout); }
      // Older cache entries hold the page pass only: add the tile pass (cached on its own).
      if (LM.needsTiles(layout)) {
        const tkey = `tiles:${quad ? 'r:' : ''}${f}`;
        let tiles = await kvGet<any>(tkey);
        if (!tiles) { tiles = await LM.detectTiles(bmp, lo); await kvSet(tkey, tiles); }
        layout = LM.mergeTiles(layout, tiles);
      }
    }
    const regions0 = await PL.analysePoster(bmp, ocr ? ocr.map((r: any) => ({ ...r })) : null, { rereadCache, layout });
    if (opts.ocr) await kvSet(rkey, rereadCache);
    const regions = regions0.map((r) => {
      if (!quad) return r;
      const c = [R.boardToPhoto(quad, r.x, r.y), R.boardToPhoto(quad, r.x + r.w, r.y), R.boardToPhoto(quad, r.x + r.w, r.y + r.h), R.boardToPhoto(quad, r.x, r.y + r.h)];
      const x0 = Math.min(...c.map((p) => p.x)), y0 = Math.min(...c.map((p) => p.y));
      return { ...r, x: x0, y: y0, w: Math.max(...c.map((p) => p.x)) - x0, h: Math.max(...c.map((p) => p.y)) - y0 };
    });
    const ms = performance.now() - t0;
    const G = 240, GH = Math.round((photo.height / photo.width) * G);
    const mask = (bs: number[][]) => {
      const m = new Uint8Array(G * GH);
      for (const b of bs) for (let y = Math.floor((b[1] / 100) * GH); y < Math.ceil((b[3] / 100) * GH); y++) for (let x = Math.floor((b[0] / 100) * G); x < Math.ceil((b[2] / 100) * G); x++) if (x >= 0 && y >= 0 && x < G && y < GH) m[y * G + x] = 1;
      return m;
    };
    const toB = (r: { x: number; y: number; w: number; h: number }) => [r.x * 100, r.y * 100, (r.x + r.w) * 100, (r.y + r.h) * 100];
    const gi = mask(t.images), gt = mask(t.texts), gIgn = mask(t.ignore);
    const pi = mask(regions.filter((r) => r.type !== 'text').map(toB)), pt = mask(regions.filter((r) => r.type === 'text').map(toB));
    let giN = 0, giHit = 0, piN = 0, piHit = 0, gtN = 0, gtHit = 0, ptN = 0, ptBad = 0;
    for (let i = 0; i < G * GH; i++) {
      if (gi[i]) { giN++; if (pi[i]) giHit++; }
      if (pi[i] && !gIgn[i]) { piN++; if (gi[i]) piHit++; }
      if (gt[i]) { gtN++; if (pt[i]) gtHit++; }
      if (pt[i]) { ptN++; if (gi[i] && !gt[i]) ptBad++; }
    }
    const imgR = giN ? giHit / giN : 1, imgP = piN ? piHit / piN : 0, txtR = gtN ? gtHit / gtN : 1, txtBad = ptN ? ptBad / ptN : 0;
    const F = 4 / (1 / Math.max(imgR, 0.01) + 1 / Math.max(imgP, 0.01) + 1 / Math.max(txtR, 0.01) + 1 / Math.max(1 - txtBad, 0.01));
    rows[f] = { F: +F.toFixed(3), imgR: +imgR.toFixed(2), imgP: +imgP.toFixed(2), txtR: +txtR.toFixed(2), txtBad: +txtBad.toFixed(2), n: regions.length, ms: Math.round(ms) };
    acc.imgR += imgR; acc.imgP += imgP; acc.txtR += txtR; acc.txtBad += txtBad; acc.F += F; acc.ms += ms; acc.n++;
    if (opts.draw) {
      const W = 700, H = Math.round((photo.height / photo.width) * W);
      const c = document.createElement('canvas');
      c.width = W; c.height = H;
      const x = c.getContext('2d')!;
      x.drawImage(photo, 0, 0, W, H);
      x.fillStyle = 'rgba(255,255,255,.45)'; x.fillRect(0, 0, W, H);
      x.setLineDash([5, 4]); x.lineWidth = 2;
      x.strokeStyle = '#11aa33'; for (const b of t.images) x.strokeRect((b[0] / 100) * W, (b[1] / 100) * H, ((b[2] - b[0]) / 100) * W, ((b[3] - b[1]) / 100) * H);
      x.strokeStyle = '#aa11aa'; for (const b of t.texts) x.strokeRect((b[0] / 100) * W, (b[1] / 100) * H, ((b[2] - b[0]) / 100) * W, ((b[3] - b[1]) / 100) * H);
      x.setLineDash([]);
      for (const r of regions) { x.strokeStyle = r.type === 'text' ? '#ff7a00' : '#2f62ff'; x.strokeRect(r.x * W, r.y * H, r.w * W, r.h * H); }
      x.fillStyle = '#000'; x.font = 'bold 16px Inter'; x.fillText(`${f.slice(0, 10)} · F ${F.toFixed(3)}`, 8, H - 10);
      await fetch(`/__snap?name=xv_${f.replace(/\W/g, '').slice(0, 14)}`, { method: 'POST', body: await new Promise<Blob>((r) => c.toBlob((b) => r(b!))) });
    }
  }
  const n = acc.n || 1;
  return { mean: { F: +(acc.F / n).toFixed(3), imgR: +(acc.imgR / n).toFixed(3), imgP: +(acc.imgP / n).toFixed(3), txtR: +(acc.txtR / n).toFixed(3), txtBad: +(acc.txtBad / n).toFixed(3), ms: Math.round(acc.ms / n) }, rows };
}
Object.assign(window, { __evalXml: evalXml });
