// Hand-measured ground truth for layout copy (percent of poster width/height: x0, y0, x1, y1).
// Used by __evalRefs() to score detection objectively instead of by eye.
type B = [number, number, number, number];
export interface Truth { images: B[]; texts: B[]; /** Areas where anything goes (legends, labels inside drawings). */ ignore?: B[] }

export const GT: Record<string, Truth> = {
  // "Back to the Future" interior board.
  '9.jpg': {
    images: [
      [45.5, 4.0, 54.8, 8.9], [45.3, 10.2, 55, 15.3], [45.2, 16.4, 55, 21.0], // sketches
      [57.3, 3.2, 99.2, 20.5], // mood board
      [2.3, 22.7, 26.9, 35.2], [30.5, 22.7, 53.5, 35.0], [64.7, 21.9, 97.5, 38.1], // existing, zoning, ground floor
      [57.2, 22.6, 62.1, 25.4], [57.2, 25.9, 62.1, 28.6], [57.2, 29.1, 62.1, 31.8], [57.2, 32.3, 62.1, 35.0],
      [57.2, 35.5, 62.1, 38.3], [57.2, 38.7, 62.1, 41.5], [57.2, 41.9, 62.1, 44.7], [57.2, 45.1, 62.1, 47.9], // swatches
      [2.6, 37.2, 25.9, 48.3], [30.4, 36.8, 52.8, 48.0], [64.7, 39.7, 97.7, 55.8], // tile plan, ceiling, mezzanine
      [1.6, 49.3, 11.1, 54.8], [12.4, 49.3, 22.0, 54.8], [23.2, 49.3, 32.1, 54.8], [33.3, 49.3, 42.4, 54.8], [43.8, 49.3, 52.6, 54.8], [53.8, 49.3, 62.5, 54.5], // materials
      [1.0, 57.7, 62.7, 80.0], // 3D shot
      [64.8, 57.8, 97.7, 64.7], [64.8, 65.2, 97.7, 71.6], [64.8, 72.0, 97.7, 79.9], // elevations
      [0.9, 80.7, 97.7, 99.0], // bottom render
    ],
    texts: [
      [3.5, 1.2, 49, 4.4], [86.8, 0.5, 95.9, 2.1], [62.9, 2.3, 77.0, 2.9],
      [3.2, 4.7, 41.9, 9.9], [3.3, 10.9, 42.9, 18.7],
      [2.5, 21.0, 18.9, 21.8], [30.2, 21.0, 38.2, 21.8], [64.6, 20.7, 81.6, 21.3],
      [2.4, 36.0, 13.3, 36.7], [30.2, 35.7, 38.6, 36.4], [64.6, 38.7, 76.6, 39.3],
      [1.5, 56.7, 12.2, 57.3], [64.9, 56.6, 77.6, 57.2],
    ],
  },
  // "Continuum" roadside café: hero render, plan, four elevations, render column, maps.
  '6.jpg': {
    images: [
      [0, 0, 100, 30.5], // hero render behind the title
      [1.8, 32.2, 40.4, 60.4], // plan
      [42.7, 32.6, 71.0, 38.4], [42.7, 39.9, 70.8, 46.8], [43, 48.0, 70.9, 53.6], [42.5, 54.6, 70.5, 61.5], // elevations + section
      [76.4, 30.5, 100, 40.2], [76.4, 41.8, 100, 51.5], [76.4, 53.1, 100, 62.8], [76.4, 64.2, 100, 74.0], [76.4, 75.9, 100, 85.7], [76.4, 87.1, 100, 97.6], // renders
      [25.7, 63.6, 38.8, 71.8], [40, 63.6, 52.6, 71.7], [53.9, 63.6, 72.2, 76.4], // maps
      [2, 84.5, 66, 100], // bottom render
    ],
    texts: [
      [3.5, 2.8, 45.8, 6.1], [3.5, 7.4, 46.3, 8.4], [47.7, 3.0, 95, 6.1],
      [19, 31.8, 26, 32.5], [61.5, 31.8, 71.4, 32.5], [61.2, 38.8, 71.4, 39.4], [61.2, 47.3, 71.4, 47.9], [61.7, 53.1, 71.4, 53.7],
      [2.6, 58.6, 12.9, 59.25], [2.5, 61.5, 23.2, 76.0],
      [25.7, 62.5, 36, 63.1], [40, 62.5, 49.8, 63.1], [53.9, 62.5, 68.3, 63.1],
      [25.8, 72.5, 36.3, 73.1], [40, 72.4, 48.4, 73.0],
      [11.4, 78.6, 61.8, 82.5], [82.6, 98.5, 95.8, 99.4],
    ],
    ignore: [[25.7, 73.6, 39, 76.3], [40, 73.6, 52.6, 76.3], [71.5, 53, 75.5, 62]],
  },
};

interface R { x: number; y: number; w: number; h: number; type: string }
const iou = (a: B, b: B) => {
  const ix = Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])), iy = Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
  const i = ix * iy;
  return i / ((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i);
};

/** Greedy one-to-one matching at IoU ≥ 0.5. Returns recall, precision, mean IoU and mean edge error (in % of the poster). */
export function score(regions: R[], t: Truth) {
  const toB = (r: R): B => [r.x * 100, r.y * 100, (r.x + r.w) * 100, (r.y + r.h) * 100];
  const part = (gt: B[], pred: B[]) => {
    const pairs: [number, number, number][] = [];
    gt.forEach((g, i) => pred.forEach((p, j) => { const v = iou(g, p); if (v >= 0.5) pairs.push([v, i, j]); }));
    pairs.sort((a, b) => b[0] - a[0]);
    const ug = new Set<number>(), up = new Set<number>();
    let sIou = 0, sEdge = 0;
    for (const [v, i, j] of pairs) {
      if (ug.has(i) || up.has(j)) continue;
      ug.add(i); up.add(j); sIou += v;
      sEdge += [0, 1, 2, 3].reduce((s, k) => s + Math.abs(gt[i][k] - pred[j][k]), 0) / 4;
    }
    const n = ug.size;
    return { found: n, of: gt.length, extra: pred.length - n, recall: n / gt.length, precision: pred.length ? n / pred.length : 0, iou: n ? sIou / n : 0, edge: n ? sEdge / n : 0, missed: gt.filter((_, i) => !ug.has(i)) };
  };
  // Predictions inside "anything goes" areas are neither hits nor misses.
  const inIgnore = (p: B) => (t.ignore ?? []).some((g) => {
    const ix = Math.max(0, Math.min(p[2], g[2]) - Math.max(p[0], g[0])), iy = Math.max(0, Math.min(p[3], g[3]) - Math.max(p[1], g[1]));
    return ix * iy > (p[2] - p[0]) * (p[3] - p[1]) * 0.7;
  });
  const imgs = regions.filter((r) => r.type !== 'text').map(toB).filter((b) => !inIgnore(b)), txts = regions.filter((r) => r.type === 'text').map(toB).filter((b) => !inIgnore(b));
  const im = part(t.images, imgs), tx = part(t.texts, txts);
  // One number to track: F1 of images and texts, weighted toward boundary quality.
  const f1 = (p: { recall: number; precision: number }) => (p.recall + p.precision ? (2 * p.recall * p.precision) / (p.recall + p.precision) : 0);
  return { images: im, texts: tx, total: Math.round((0.6 * f1(im) * im.iou + 0.4 * f1(tx) * tx.iou) * 1000) / 10 };
}
