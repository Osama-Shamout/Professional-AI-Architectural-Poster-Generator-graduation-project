// Document-layout detector running in the browser: Docling "Heron" (IBM Research, Apache-2.0),
// an RT-DETRv2 model trained on DocLayNet. It finds pictures, titles, headings, text blocks and
// captions on a page; on posters this is far steadier than pixel heuristics.
// The model (~170 MB) is downloaded once and kept in the browser's Cache Storage.
import * as ort from 'onnxruntime-web';

ort.env.wasm.wasmPaths = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${ort.env.versions.web}/dist/`;
ort.env.wasm.numThreads = Math.min(4, (self.navigator as Navigator).hardwareConcurrency || 2);

/* eslint-disable @typescript-eslint/no-explicit-any */
const post = (m: any, t?: Transferable[]) => (self as unknown as Worker).postMessage(m, t ?? []);
let session: ort.InferenceSession | null = null;
let loading: Promise<ort.InferenceSession> | null = null;

async function download(url: string): Promise<Uint8Array> {
  const cache = await caches.open('atelier-models').catch(() => null);
  const hit = await cache?.match(url);
  if (hit) return new Uint8Array(await hit.arrayBuffer());
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`Model download failed (${res.status})`);
  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body.getReader();
  const parts: Uint8Array[] = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    if (total) post({ type: 'progress', p: got / total });
  }
  const bytes = new Uint8Array(got);
  let o = 0;
  for (const p of parts) { bytes.set(p, o); o += p.length; }
  await cache?.put(url, new Response(bytes)).catch(() => {});
  return bytes;
}

const load = (url: string) => (loading ??= download(url).then((b) => ort.InferenceSession.create(b, { executionProviders: ['wasm'] })).then((s) => (session = s)));

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === 'load') { await load(m.url); post({ type: 'ready' }); return; }
    if (m.type === 'detect') {
      const s = session ?? (await load(m.url));
      const S = 640, px = new Uint8Array(m.data);
      // RGBA 640×640 → planar RGB (the model normalises internally).
      const chw = new Uint8Array(3 * S * S);
      for (let i = 0; i < S * S; i++) { chw[i] = px[i * 4]; chw[S * S + i] = px[i * 4 + 1]; chw[2 * S * S + i] = px[i * 4 + 2]; }
      const out = await s.run({
        images: new ort.Tensor('uint8', chw, [1, 3, S, S]),
        // RT-DETR scales its normalised boxes by [width, height].
        orig_target_sizes: new ort.Tensor('int64', BigInt64Array.from([BigInt(m.w), BigInt(m.h)]), [1, 2]),
      });
      const labels = Array.from(out.labels.data as BigInt64Array, Number);
      const boxes = Array.from(out.boxes.data as Float32Array);
      const scores = Array.from(out.scores.data as Float32Array);
      post({ type: 'result', id: m.id, labels, boxes, scores });
    }
  } catch (err) {
    post({ type: 'error', id: m.id, message: (err as Error).message });
  }
};
