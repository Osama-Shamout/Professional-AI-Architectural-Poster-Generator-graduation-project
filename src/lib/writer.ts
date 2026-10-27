// Poster copy writer. Works 100% offline (free) by composing architectural
// language from the student's short brief. Optionally upgrades to Gemini
// when the user pastes their own free API key.

import type { Asset, Content } from '../types';
import { isRTL } from './text';

type Lang = 'en' | 'ar';

const TYPES: [RegExp, string, string][] = [
  [/librar|مكتب/i, 'library', 'مكتبة'],
  [/museum|gallery|exhibit|متحف|معرض/i, 'museum', 'متحف'],
  [/school|kindergarten|education|campus|مدرس|روض|جامع(ة|ي)/i, 'school', 'مدرسة'],
  [/hous|resident|apartment|dwelling|home|villa|سكن|بيت|فيلا|شقق/i, 'housing', 'مجمع سكني'],
  [/hospital|clinic|health|medical|مستشف|عياد|صح/i, 'health centre', 'مركز صحي'],
  [/mosque|مسجد|جامع\b/i, 'mosque', 'مسجد'],
  [/cultur|art|theat|opera|cinema|ثقاف|فن|مسرح/i, 'cultural centre', 'مركز ثقافي'],
  [/office|workplace|cowork|headquarter|مكاتب|إدار/i, 'workplace', 'مبنى مكاتب'],
  [/hotel|resort|hospitality|فندق|منتجع/i, 'hotel', 'فندق'],
  [/pavilion|جناح/i, 'pavilion', 'جناح'],
  [/market|souq|souk|retail|mall|سوق|تجار/i, 'market', 'سوق'],
  [/station|terminal|transit|airport|محط|مطار/i, 'transit hub', 'محطة'],
  [/sport|stadium|gym|ملعب|رياض/i, 'sports centre', 'مركز رياضي'],
  [/research|lab|innovation|tech|بحث|مختبر|ابتكار/i, 'research centre', 'مركز أبحاث'],
  [/park|landscape|garden|حديق|منتزه/i, 'landscape', 'حديقة'],
];

const MATERIALS: [RegExp, string, string][] = [
  [/stone|limestone|حجر/i, 'local stone', 'الحجر المحلي'],
  [/concrete|خرسان|باطون/i, 'exposed concrete', 'الخرسانة الظاهرة'],
  [/timber|wood|خشب/i, 'warm timber', 'الخشب'],
  [/glass|glazing|زجاج/i, 'glass', 'الزجاج'],
  [/steel|metal|حديد|معدن/i, 'steel', 'الحديد'],
  [/brick|طوب|طين|earth|rammed/i, 'earth and brick', 'الطين والطوب'],
];

const THEMES: [RegExp, string, string, string, string][] = [
  // [match, noun, phrase, ar noun, ar phrase]
  [/light|daylight|shadow|ضوء|نور|ظل/i, 'Light', 'filtered daylight that changes through the day', 'الضوء', 'ضوء طبيعي يتغير على مدار اليوم'],
  [/courtyard|patio|فناء|حوش/i, 'Courtyard', 'a sequence of shaded courtyards', 'الفناء', 'سلسلة من الأفنية المظللة'],
  [/landscape|green|nature|garden|tree|طبيع|أخضر|شجر/i, 'Landscape', 'landscape that flows into the building', 'الطبيعة', 'طبيعة تتداخل مع المبنى'],
  [/communit|people|social|public|gather|مجتمع|ناس|عام/i, 'Community', 'generous public spaces for gathering', 'المجتمع', 'فضاءات عامة سخية للتجمع'],
  [/sustain|energy|passive|climate|eco|green|استدام|طاقة|مناخ/i, 'Climate', 'passive strategies tuned to the local climate', 'المناخ', 'استراتيجيات تصميم سلبية تناسب المناخ المحلي'],
  [/heritage|history|tradition|old|memory|تراث|تاريخ|ذاكرة|قديم/i, 'Memory', 'a dialogue between heritage and contemporary life', 'الذاكرة', 'حوار بين التراث والحياة المعاصرة'],
  [/water|river|sea|lake|ماء|بحر|نهر/i, 'Water', 'water as a cooling and calming presence', 'الماء', 'الماء كعنصر مُبرّد ومُهدّئ'],
  [/topograph|slope|hill|terrace|mountain|منحدر|جبل|تلة|مدرج/i, 'Terrain', 'terraces that follow the natural slope', 'التضاريس', 'مدرجات تتبع انحدار الأرض الطبيعي'],
  [/flex|modul|adapt|مرن|وحد/i, 'Module', 'a flexible modular system that can grow over time', 'الوحدة', 'نظام وحدات مرن قابل للنمو'],
];

const EN_TITLE = [
  (t: string, n: string, p: string) => `The ${n} ${cap(t)}`,
  (_t: string, n: string, p: string) => `Threshold of ${n}`,
  (_t: string, n: string, p: string) => (p ? `${p} ${n}` : `Layers of ${n}`),
  (t: string, n: string) => `${n} & ${cap(t.split(' ')[0])}`,
  (_t: string, n: string, p: string) => `Between ${n}${p ? ` and ${p}` : ''}`,
  (_t: string, n: string) => `Field of ${n}`,
];
const AR_TITLE = [
  (t: string, n: string) => `${t} ${n}`,
  (_t: string, n: string) => `عتبة ${n}`,
  (_t: string, n: string, p: string) => (p ? `${n} ${p}` : `طبقات ${n}`),
  (_t: string, n: string) => `بين ${n} والمدينة`,
];

function cap(s: string) {
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

function place(brief: string) {
  const m = brief.match(/\b(?:in|at)\s+([A-Z][\w'-]+(?:\s+[A-Z][\w'-]+)?)/) ?? brief.match(/(?:في|ب)\s*([؀-ۿ]{3,}(?:\s[؀-ۿ]{3,})?)/);
  return m?.[1] ?? '';
}

function pickAll<T extends unknown[]>(list: T[], text: string) {
  return list.filter((x) => (x[0] as RegExp).test(text));
}

export interface Draft { title: string; subtitle: string; concept: string; description: string; titles: string[] }

export function writeOffline(brief: string, assets: Asset[], seed: number, lang?: Lang): Draft {
  const L: Lang = lang ?? (isRTL(brief) ? 'ar' : 'en');
  const r = (n: number) => (seed * 9301 + n * 49297) % 233280 / 233280;
  const type = TYPES.find((t) => t[0].test(brief));
  const mats = pickAll(MATERIALS, brief);
  let themes = pickAll(THEMES, brief);
  if (themes.length < 2) {
    const fallback = [THEMES[0], THEMES[3], THEMES[2], THEMES[4]].filter((t) => !themes.includes(t));
    themes = [...themes, ...fallback].slice(0, 3);
  }
  const loc = place(brief);
  const hasSections = assets.some((a) => a.kind === 'section');
  const hasSite = assets.some((a) => a.kind === 'site');
  const rot = <T,>(arr: T[], k: number) => arr.map((_, i) => arr[(i + Math.floor(r(k) * arr.length)) % arr.length]);
  const th = rot(themes, 1);

  if (L === 'ar') {
    const tName = type?.[2] ?? 'مشروع';
    const titles = AR_TITLE.map((f) => f(tName, th[0][3], loc));
    const title = titles[Math.floor(r(2) * titles.length)];
    const m = mats.map((x) => x[2]);
    return {
      titles,
      title,
      subtitle: [tName, loc].filter(Boolean).join(' — '),
      concept: `${tName} يُفهم كمكان يجمع ${th[0][4]} و${th[1][4]}، ليصبح جزءاً من حياة المدينة اليومية.`,
      description:
        `ينطلق التصميم من قراءة دقيقة للموقع${loc ? ` في ${loc}` : ''}، حيث تتشكل الكتلة استجابةً للشمس والرياح وحركة الناس. ` +
        `${m.length ? `يعتمد المشروع على ${m.join(' و')} كلغة مادية صادقة تتقدم بعمر جميل. ` : ''}` +
        `\n\nتتوزع الفراغات حول ${th[1][4]}، مع مسارات واضحة تربط الداخل بالخارج${hasSections ? '، وتكشف المقاطع عن علاقة متدرجة بين المستويات' : ''}. ` +
        `${th[2] ? `ويحقق المبنى ${th[2][4]}.` : ''}`,
    };
  }

  const tName = type?.[1] ?? 'project';
  const nouns = th.map((t) => t[1]);
  const titles = EN_TITLE.map((f, i) => f(tName, nouns[i % nouns.length], mats[0]?.[1].split(' ').pop()?.replace(/^\w/, (c) => c.toUpperCase()) ?? ''));
  const title = titles[Math.floor(r(2) * titles.length)];
  const m = mats.map((x) => x[1]);
  const openers = [
    `The ${tName} is imagined as`,
    `Conceived as`,
    `This ${tName} becomes`,
  ];
  const metaphors = ['an inhabited landscape', 'a quiet urban room', 'a framework for everyday life', 'a sequence of thresholds', 'a porous civic ground'];
  const op = openers[Math.floor(r(3) * openers.length)];
  const met = metaphors[Math.floor(r(4) * metaphors.length)];
  return {
    titles,
    title,
    subtitle: [cap(tName), loc].filter(Boolean).join(' — '),
    concept: `${op} ${met}, shaped by ${th[0][2]} and ${th[1][2]}.`,
    description:
      `The design begins with a careful reading of the site${loc ? ` in ${loc}` : ''}${hasSite ? ', its edges, routes and views' : ''}. ` +
      `The massing responds to sun, wind and the movement of people, opening where the city meets the building and closing where privacy and shade are needed.\n\n` +
      `Programme is organised around ${th[1][2]}, with clear circulation linking inside and outside` +
      `${hasSections ? '; the sections reveal a gradual layering of levels and light' : ''}. ` +
      `${m.length ? `A restrained palette of ${m.join(', ')} gives the project an honest, durable character. ` : ''}` +
      `${th[2] ? `Throughout, ${th[2][2]} ensure the building performs as well as it looks.` : ''}`,
  };
}

/* ------------- optional Gemini (user's own free key) ------------- */

async function pickModel(key: string) {
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`);
  if (!r.ok) throw new Error(r.status === 400 || r.status === 403 ? 'Invalid API key' : `Gemini error ${r.status}`);
  const j = await r.json();
  const names: string[] = (j.models ?? [])
    .filter((m: any) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m: any) => m.name as string);
  return names.find((n) => /flash/.test(n) && !/lite|thinking|exp|preview|tts|image/.test(n)) ?? names.find((n) => /flash/.test(n)) ?? names[0];
}

export async function writeWithGemini(key: string, brief: string, assets: Asset[], content: Content, hero?: Blob, lang: Lang = 'en'): Promise<Draft> {
  const model = await pickModel(key);
  const kinds = assets.map((a) => a.kind).join(', ');
  const prompt = `You write text for an architecture student's presentation board.
Language: ${lang === 'ar' ? 'Arabic' : 'English'}.
Student brief: """${brief || content.description || 'no brief'}"""
Drawings on the board: ${kinds}.
Return ONLY JSON: {"titles": [3 short evocative project titles, 2-4 words], "subtitle": "building type — location", "concept": "one or two sentence concept statement", "description": "two short paragraphs about site response, spatial organisation, materials and experience; no bullet points; max 120 words"}.
Be specific to the brief and the image; avoid clichés and invented numbers.`;
  const parts: any[] = [{ text: prompt }];
  if (hero) {
    const b64 = await new Promise<string>((res) => {
      const fr = new FileReader();
      fr.onload = () => res(String(fr.result).split(',')[1]);
      fr.readAsDataURL(hero);
    });
    parts.push({ inline_data: { mime_type: hero.type || 'image/jpeg', data: b64 } });
  }
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/${model}:generateContent?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contents: [{ parts }], generationConfig: { responseMimeType: 'application/json', temperature: 0.9 } }),
  });
  if (!r.ok) throw new Error(`Gemini error ${r.status}`);
  const j = await r.json();
  const text: string = j.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('') ?? '';
  const d = JSON.parse(text.replace(/^```json|```$/g, '').trim());
  return { titles: d.titles ?? [], title: d.titles?.[0] ?? content.title, subtitle: d.subtitle ?? '', concept: d.concept ?? '', description: d.description ?? '' };
}
