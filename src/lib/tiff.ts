// Browsers (except Safari) can't decode TIFF, which is what many students export
// from Photoshop/AutoCAD/Lumion. Decode it with UTIF.js (MIT, by Photopea) and hand
// the rest of the app a PNG.

export const isTiff = (blob: Blob, name = '') => /^image\/tiff?$/i.test(blob.type) || /\.tiff?$/i.test(name);

export async function tiffToPng(blob: Blob): Promise<Blob> {
  const UTIF = (await import('utif')).default as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  const buf = await blob.arrayBuffer();
  const ifds = UTIF.decode(buf);
  if (!ifds.length) throw new Error('empty TIFF');
  // Files often carry a small preview page too: take the biggest one.
  for (const p of ifds) UTIF.decodeImage(buf, p, ifds);
  const page = ifds.filter((p: any) => p.width && p.height).sort((a: any, b: any) => b.width * b.height - a.width * a.height)[0]; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (!page) throw new Error('no image in TIFF');
  const rgba: Uint8Array = UTIF.toRGBA8(page);
  const c = document.createElement('canvas');
  c.width = page.width; c.height = page.height;
  c.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(rgba.buffer, rgba.byteOffset, rgba.length), page.width, page.height), 0, 0);
  return new Promise((r, rej) => c.toBlob((b) => (b ? r(b) : rej(new Error('encode failed'))), 'image/png'));
}

/** Turn a TIFF into a PNG; anything else passes through untouched. */
export async function normalizeImage<T extends { blob: Blob; name: string }>(f: T): Promise<T> {
  if (!isTiff(f.blob, f.name)) return f;
  return { ...f, blob: await tiffToPng(f.blob), name: f.name.replace(/\.tiff?$/i, '') + '.png' };
}

/** File-picker accept list that includes TIFF explicitly (Windows hides .tif under image/* sometimes). */
export const IMAGE_ACCEPT = 'image/*,.tif,.tiff';
