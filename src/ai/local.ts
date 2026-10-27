// Free AI that runs inside the student's browser (WebGPU) — no server, no key, no cost.
// The model is downloaded once and cached by the browser.
import type { WebWorkerMLCEngine } from '@mlc-ai/web-llm';
import type { Asset, Content } from '../types';
import type { Draft } from '../lib/writer';

export interface ModelInfo { id: string; size: string; en: string; ar: string }
export const MODELS: ModelInfo[] = [
  { id: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC', size: '≈1 GB', en: 'Balanced (recommended)', ar: 'متوازن (مُوصى به)' },
  { id: 'Qwen2.5-3B-Instruct-q4f16_1-MLC', size: '≈2 GB', en: 'Best quality', ar: 'أفضل جودة' },
  { id: 'Qwen2.5-0.5B-Instruct-q4f16_1-MLC', size: '≈0.4 GB', en: 'Light (older laptops)', ar: 'خفيف (للأجهزة الضعيفة)' },
];

let engine: WebWorkerMLCEngine | null = null;
let loadedId = '';
let loading: Promise<WebWorkerMLCEngine> | null = null;

export async function webgpuSupported() {
  try {
    const gpu = (navigator as any).gpu;
    return !!gpu && !!(await gpu.requestAdapter());
  } catch { return false; }
}

export async function isDownloaded(id: string) {
  const { hasModelInCache } = await import('@mlc-ai/web-llm');
  try { return await hasModelInCache(id); } catch { return false; }
}

export const isReady = (id?: string) => !!engine && (!id || loadedId === id);

export async function loadModel(id: string, onProgress?: (p: number, text: string) => void) {
  if (engine && loadedId === id) return engine;
  if (loading) return loading;
  loading = (async () => {
    const { CreateWebWorkerMLCEngine } = await import('@mlc-ai/web-llm');
    if (engine) { await engine.unload(); engine = null; }
    const worker = new Worker(new URL('./llm.worker.ts', import.meta.url), { type: 'module' });
    engine = await CreateWebWorkerMLCEngine(worker, id, { initProgressCallback: (r) => onProgress?.(r.progress, r.text) });
    loadedId = id;
    return engine;
  })();
  try { return await loading; } finally { loading = null; }
}

/* ---------- architecture-specialised prompting ---------- */

const SYSTEM_EN = `You are an experienced architecture studio tutor who writes text for students' presentation boards.
Write like a good architecture jury would want to read: clear, specific, spatial.
Use precise architectural vocabulary where it fits: massing, threshold, circulation, programme, section, daylight, materiality, tectonics, context, urban fabric, courtyard, passive design, structure, enclosure, sequence, scale, landscape.
Rules: stay strictly on architecture, urbanism, interiors or landscape; never invent numbers, areas, costs or awards; no clichés like "state-of-the-art" or "iconic"; no bullet points; no markdown.`;

const SYSTEM_AR = `أنت مشرف استوديو عمارة خبير، تكتب نصوص لوحات العرض لطلاب العمارة بلغة عربية فصحى سليمة وواضحة.
استخدم المصطلحات المعمارية الدقيقة: الكتلة، العتبة، الحركة، البرنامج الوظيفي، المقطع، الإضاءة الطبيعية، المادية، النسيج العمراني، الفناء، التصميم المناخي السلبي، الإنشاء، التدرج، المقياس، تنسيق الموقع.
القواعد: التزم بموضوع العمارة والعمران والتصميم الداخلي وتنسيق المواقع فقط؛ لا تخترع أرقاماً أو مساحات أو تكاليف؛ تجنّب العبارات المستهلكة؛ بدون نقاط أو تنسيق ماركداون.`;

const EXAMPLE_IN = 'A community library in a hot dry city, built in rammed earth around a shaded courtyard, stepping down a slope';
const EXAMPLE_OUT = JSON.stringify({
  titles: ['The Shaded Ground', 'Earth & Shade', 'Terraced Commons'],
  subtitle: 'Community Library — Hillside Site',
  concept: 'A library conceived as a sequence of shaded terraces, where thick earth walls and a central courtyard turn reading into a cool, collective ritual.',
  description: 'The building follows the slope in three terraces, each opening onto a shaded courtyard that draws air through the reading rooms. Rammed-earth walls give thermal mass and a warm, tactile interior.\n\nCirculation runs along the courtyard edge, so every route offers a view of the planted void and filtered daylight. Public spaces sit at the street level; quieter study areas step down towards the landscape.',
});

const SCHEMA = JSON.stringify({
  type: 'object',
  properties: {
    titles: { type: 'array', items: { type: 'string' } },
    subtitle: { type: 'string' },
    concept: { type: 'string' },
    description: { type: 'string' },
  },
  required: ['titles', 'subtitle', 'concept', 'description'],
});

export async function writeLocal(modelId: string, brief: string, assets: Asset[], content: Content, lang: 'en' | 'ar'): Promise<Draft> {
  const e = await loadModel(modelId);
  const kinds = [...new Set(assets.map((a) => a.kind))].join(', ');
  const user = lang === 'ar'
    ? `وصف المشروع من الطالب: «${brief || content.description || 'مشروع معماري'}»\nالرسومات على اللوح: ${kinds}.\nاكتب JSON فيه: titles (3 عناوين قصيرة 2-4 كلمات)، subtitle (نوع المشروع — الموقع)، concept (جملة أو جملتين)، description (فقرتين قصيرتين، حتى 120 كلمة). اكتب كل القيم بالعربية.`
    : `Student brief: "${brief || content.description || 'an architecture project'}"\nDrawings on the board: ${kinds}.\nReturn JSON with: titles (3 short titles, 2-4 words), subtitle (building type — location), concept (one or two sentences), description (two short paragraphs, max 120 words).`;
  const r = await e.chat.completions.create({
    messages: [
      { role: 'system', content: lang === 'ar' ? SYSTEM_AR : SYSTEM_EN },
      { role: 'user', content: `Student brief: "${EXAMPLE_IN}"\nDrawings on the board: render, plan, section.\nReturn JSON with titles, subtitle, concept, description.` },
      { role: 'assistant', content: EXAMPLE_OUT },
      { role: 'user', content: user },
    ],
    temperature: 0.8,
    max_tokens: 700,
    response_format: { type: 'json_object', schema: SCHEMA },
  });
  const d = JSON.parse(r.choices[0]?.message?.content ?? '{}');
  return { titles: d.titles ?? [], title: d.titles?.[0] ?? content.title, subtitle: d.subtitle ?? '', concept: d.concept ?? '', description: d.description ?? '' };
}

export type RewriteMode = 'improve' | 'academic' | 'shorter' | 'longer' | 'to-ar' | 'to-en';

export async function rewriteLocal(modelId: string, text: string, mode: RewriteMode, lang: 'en' | 'ar') {
  const e = await loadModel(modelId);
  const task: Record<RewriteMode, string> = {
    improve: 'Improve this architecture board text: clearer, more specific, better flow. Keep the meaning and the language.',
    academic: 'Rewrite this as a concise academic architecture statement suitable for a university jury. Keep the language.',
    shorter: 'Make this architecture text about half as long, keeping the key ideas. Keep the language.',
    longer: 'Expand this architecture text with more spatial and material detail (no invented numbers). Keep the language.',
    'to-ar': 'Translate this architecture text into clear Modern Standard Arabic with correct architectural terminology.',
    'to-en': 'Translate this architecture text into clear English with correct architectural terminology.',
  };
  const r = await e.chat.completions.create({
    messages: [
      { role: 'system', content: (lang === 'ar' ? SYSTEM_AR : SYSTEM_EN) + '\nReturn only the rewritten text, nothing else.' },
      { role: 'user', content: `${task[mode]}\n\n${text}` },
    ],
    temperature: 0.6,
    max_tokens: 600,
  });
  return (r.choices[0]?.message?.content ?? text).trim().replace(/^["«]|["»]$/g, '');
}
