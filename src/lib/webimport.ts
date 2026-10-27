// Getting images from the web: paste, drag from another tab, or a link.

const isImgUrl = (s: string) => /^https?:\/\/\S+$/i.test(s.trim());

async function blobFromUrl(url: string): Promise<Blob> {
  const r = await fetch(url, { mode: 'cors' });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const b = await r.blob();
  if (!b.type.startsWith('image/')) throw new Error('not-image');
  return b;
}

/** Fetch an image link. Pinterest pin pages are resolved through Pinterest's public oEmbed. */
export async function fetchImage(url: string): Promise<{ blob: Blob; name: string }> {
  const u = url.trim();
  const name = decodeURIComponent(u.split('?')[0].split('/').pop() || 'web-image').slice(0, 60) || 'web-image';
  try {
    return { blob: await blobFromUrl(u), name };
  } catch (e) {
    if (/pinterest\.|pin\.it/i.test(u)) {
      try {
        const o = await fetch(`https://www.pinterest.com/oembed.json?url=${encodeURIComponent(u)}`).then((r) => r.json());
        const img = (o.thumbnail_url as string | undefined)?.replace(/\/\d+x\//, '/originals/');
        if (img) return { blob: await blobFromUrl(img).catch(() => blobFromUrl(o.thumbnail_url)), name: 'pinterest' };
      } catch { /* fall through */ }
    }
    throw new Error('blocked');
  }
}

/** Everything usable in a drop or paste: files first, then image links / <img> from other tabs. */
export async function imagesFromTransfer(dt: DataTransfer | null): Promise<{ blobs: { blob: Blob; name: string }[]; failed: string[] }> {
  const blobs: { blob: Blob; name: string }[] = [];
  const failed: string[] = [];
  if (!dt) return { blobs, failed };
  for (const f of [...dt.files]) blobs.push({ blob: f, name: f.name || 'pasted-image.png' });
  if (blobs.length) return { blobs, failed };
  const urls = new Set<string>();
  const html = dt.getData('text/html');
  if (html) for (const m of html.matchAll(/<img[^>]+src=["']([^"']+)["']/gi)) if (isImgUrl(m[1])) urls.add(m[1]);
  for (const line of (dt.getData('text/uri-list') || '').split(/\r?\n/)) if (isImgUrl(line) && !line.startsWith('#')) urls.add(line.trim());
  const txt = dt.getData('text/plain');
  if (!urls.size && txt && isImgUrl(txt)) urls.add(txt.trim());
  for (const u of urls) {
    try { blobs.push(await fetchImage(u)); } catch { failed.push(u); }
  }
  return { blobs, failed };
}
