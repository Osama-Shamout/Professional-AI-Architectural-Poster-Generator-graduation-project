// Searchable element library: hand-built architectural symbols + Tabler icons (MIT).
import { ARCH_ELEMENTS } from './arch';

export interface LibItem { id: string; name: string; ar?: string; cat: string; tags: string; svg: string; w: number; h: number; arch: boolean }

let cache: LibItem[] | null = null;

const tablerSvg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

export async function loadLibrary(): Promise<LibItem[]> {
  if (cache) return cache;
  const arch: LibItem[] = ARCH_ELEMENTS.map((e) => ({ ...e, arch: true }));
  const { default: tabler } = await import('./tabler.json');
  const icons: LibItem[] = (tabler as [string, string, string, string][]).map(([name, cat, tags, body]) => ({
    id: `tb-${name}`, name: name.replace(/-/g, ' '), cat, tags, svg: tablerSvg(body), w: 80, h: 80, arch: false,
  }));
  cache = [...arch, ...icons];
  return cache;
}

/** Arabic → English search terms, so students can search in either language. */
const AR: Record<string, string> = {
  شجرة: 'tree', شجر: 'tree', اشجار: 'tree', نخلة: 'palm', عشب: 'grass', زرع: 'plant', نبتة: 'plant', ورد: 'flower', زهرة: 'flower', حديقة: 'garden park',
  باب: 'door', ابواب: 'door', بوابة: 'gate door', نافذة: 'window', شباك: 'window', درج: 'stair', سلم: 'stair', مصعد: 'elevator', منحدر: 'ramp',
  سرير: 'bed', كنبة: 'sofa', كنب: 'sofa', كرسي: 'chair', طاولة: 'table', طاوله: 'table', مكتب: 'desk', خزانة: 'wardrobe', مطبخ: 'kitchen', ثلاجة: 'fridge',
  حمام: 'bathroom toilet', تواليت: 'toilet', مغسلة: 'sink', بانيو: 'bathtub', دش: 'shower',
  شخص: 'person', ناس: 'people', اشخاص: 'people', طفل: 'child', سيارة: 'car', سياره: 'car', باص: 'bus', دراجة: 'bicycle bike', موقف: 'parking',
  سهم: 'arrow', اسهم: 'arrow', شمال: 'north', بوصلة: 'compass', مقياس: 'scale', مقطع: 'section', واجهة: 'elevation', منسوب: 'level', محور: 'grid axis', تفصيلة: 'detail',
  شمس: 'sun', رياح: 'wind', هواء: 'wind air', مطر: 'rain', ماء: 'water', بحر: 'sea water', ضجيج: 'noise', تهوية: 'ventilation', مناخ: 'climate weather',
  مبنى: 'building', بناية: 'building', بيت: 'house home', منزل: 'house home', مسجد: 'mosque', مدرسة: 'school', مستشفى: 'hospital', متحف: 'museum', برج: 'tower', جسر: 'bridge',
  خريطة: 'map', موقع: 'location map pin', طريق: 'road', شارع: 'road street', مدينة: 'city building',
  حلزون: 'spiral', دائرة: 'circle', مربع: 'square', مثلث: 'triangle', نجمة: 'star', قلب: 'heart', خط: 'line',
  طوب: 'brick', خرسانة: 'concrete', خشب: 'wood', حجر: 'stone', زجاج: 'glass', حديد: 'steel', تهشير: 'hatch',
  رقم: 'number', ارقام: 'number', حرف: 'letter', طاقة: 'energy', كهرباء: 'electric', ضوء: 'light', مصباح: 'lamp light',
};

const norm = (s: string) => s.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ة').trim();

export function searchLibrary(items: LibItem[], q: string, cat = 'all', limit = 240) {
  const words = norm(q).split(/\s+/).filter(Boolean);
  const terms = words.flatMap((w) => {
    const hit = Object.entries(AR).find(([k]) => norm(k) === w || w.startsWith(norm(k)));
    return hit ? hit[1].split(' ') : [w];
  });
  const pool = cat === 'all' ? items : cat === 'arch' ? items.filter((i) => i.arch) : items.filter((i) => i.cat === cat);
  if (!terms.length) return pool.slice(0, limit);
  const scored: [number, LibItem][] = [];
  for (const it of pool) {
    const name = it.name.toLowerCase(), hay = `${name} ${it.tags} ${it.cat.toLowerCase()} ${it.ar ?? ''}`;
    let score = 0;
    for (const t of terms) {
      if (name === t) score += 10;
      else if (name.startsWith(t)) score += 6;
      else if (name.includes(t)) score += 4;
      else if (hay.includes(t)) score += 2;
      else { score = -1; break; }
    }
    if (score > 0) scored.push([score + (it.arch ? 3 : 0), it]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map((s) => s[1]);
}

export const ARCH_CATS = ['Doors & windows', 'Stairs & levels', 'Furniture', 'Bathroom & kitchen', 'Trees & landscape', 'People & vehicles', 'Annotation', 'Environment & diagrams', 'Materials'];
export const ICON_CATS = ['Buildings', 'Nature', 'Vehicles', 'Map', 'Arrows', 'Shapes', 'Weather', 'Symbols', 'Food', 'Sport', 'Health', 'Devices', 'Design', 'Electrical', 'Charts', 'Numbers', 'Letters'];
export const CAT_AR: Record<string, string> = {
  'Doors & windows': 'أبواب ونوافذ', 'Stairs & levels': 'أدراج ومناسيب', Furniture: 'أثاث', 'Bathroom & kitchen': 'حمام ومطبخ', 'Trees & landscape': 'أشجار وتنسيق',
  'People & vehicles': 'ناس وسيارات', Annotation: 'رموز الرسم', 'Environment & diagrams': 'بيئة ودياجرام', Materials: 'مواد',
  Buildings: 'مباني', Nature: 'طبيعة', Vehicles: 'مركبات', Map: 'خرائط', Arrows: 'أسهم', Shapes: 'أشكال', Weather: 'طقس', Symbols: 'رموز', Food: 'أكل', Sport: 'رياضة',
  Health: 'صحة', Devices: 'أجهزة', Design: 'تصميم', Electrical: 'كهرباء', Charts: 'رسوم بيانية', Numbers: 'أرقام', Letters: 'حروف',
};
