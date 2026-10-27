// Tiny IndexedDB wrapper: everything stays on the student's machine.

const DB = 'atelier';
let dbp: Promise<IDBDatabase> | null = null;

function db() {
  if (!dbp)
    dbp = new Promise((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => {
        r.result.createObjectStore('kv');
        r.result.createObjectStore('blobs');
      };
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  return dbp;
}

async function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) {
  const d = await db();
  return new Promise<T>((res, rej) => {
    const t = d.transaction(store, mode);
    const r = fn(t.objectStore(store));
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export const kvGet = <T>(k: string) => tx<T | undefined>('kv', 'readonly', (s) => s.get(k));
export const kvSet = (k: string, v: unknown) => tx('kv', 'readwrite', (s) => s.put(v, k));
export const blobGet = (k: string) => tx<{ original: Blob; preview: Blob; thumb: Blob } | undefined>('blobs', 'readonly', (s) => s.get(k));
export const blobSet = (k: string, v: { original: Blob; preview: Blob; thumb: Blob }) => tx('blobs', 'readwrite', (s) => s.put(v, k));
export const blobDel = (k: string) => tx('blobs', 'readwrite', (s) => s.delete(k));
export const blobClear = () => tx('blobs', 'readwrite', (s) => s.clear());
