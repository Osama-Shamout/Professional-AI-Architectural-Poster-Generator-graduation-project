// Segment Anything (SlimSAM, Apache-2.0) running in the browser with transformers.js.
// The image is encoded once; every click / box then only runs the small mask decoder.
import { AutoProcessor, RawImage, SamModel } from '@huggingface/transformers';

const MODEL = 'Xenova/slimsam-77-uniform';
/* eslint-disable @typescript-eslint/no-explicit-any */
let model: any = null, processor: any = null, inputs: any = null, emb: any = null;
let W = 0, H = 0;

const post = (m: any, t?: Transferable[]) => (self as unknown as Worker).postMessage(m, t ?? []);

self.onmessage = async (e: MessageEvent) => {
  const m = e.data;
  try {
    if (m.type === 'image') {
      if (!model) {
        const progress_callback = (p: any) => { if (p.status === 'progress' && p.total) post({ type: 'progress', p: p.loaded / p.total, file: p.file }); };
        model = await SamModel.from_pretrained(MODEL, { dtype: 'q8', progress_callback } as any);
        processor = await AutoProcessor.from_pretrained(MODEL);
      }
      post({ type: 'encoding' });
      W = m.width; H = m.height;
      const img = new RawImage(new Uint8ClampedArray(m.data), W, H, 4).rgb();
      inputs = await processor(img);
      emb = await model.get_image_embeddings(inputs);
      post({ type: 'ready' });
    } else if (m.type === 'segment') {
      if (!emb) throw new Error('no image');
      const run: any = { ...emb };
      if (m.box) {
        const b = m.box;
        run.input_boxes = processor.reshape_input_points([[[b.x0 * W, b.y0 * H, b.x1 * W, b.y1 * H]]], inputs.original_sizes, inputs.reshaped_input_sizes, true);
      }
      if (m.points?.length) {
        run.input_points = processor.reshape_input_points([[m.points.map((p: any) => [p.x * W, p.y * H])]], inputs.original_sizes, inputs.reshaped_input_sizes);
        run.input_labels = (processor.image_processor ?? processor).add_input_labels([[m.points.map((p: any) => (p.neg ? 0 : 1))]], run.input_points);
      }
      const out = await model(run);
      const masks = await processor.post_process_masks(out.pred_masks, inputs.original_sizes, inputs.reshaped_input_sizes);
      const scores: Float32Array = out.iou_scores.data;
      const mt = masks[0];
      const [, n, mh, mw] = mt.dims;
      // SAM offers 3 nested guesses (part, object, whole); send them all, the page picks.
      const out3 = Array.from({ length: n }, (_, i) => ({ mask: (mt.data as Uint8Array).slice(i * mh * mw, (i + 1) * mh * mw), score: scores[i] }));
      post({ type: 'mask', id: m.id, masks: out3, w: mw, h: mh }, out3.map((o) => o.mask.buffer));
    }
  } catch (err) {
    post({ type: 'error', id: m.id, message: String((err as Error)?.message ?? err) });
  }
};
