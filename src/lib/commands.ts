// Registry for the Ctrl+F command palette. Each screen registers what it can do.
import { useEffect, useRef } from 'react';

export interface Cmd {
  id: string;
  title: string;
  group: string;
  keywords?: string;
  hint?: string;
  icon?: string; // data URL preview (elements, templates)
  run: () => void;
}
export type Source = (q: string) => Cmd[];

const sources = new Map<string, Source>();

/** Register a command source while a component is mounted. */
export function useCommands(key: string, source: Source) {
  const ref = useRef(source);
  ref.current = source;
  useEffect(() => {
    sources.set(key, (q) => ref.current(q));
    return () => { sources.delete(key); };
  }, [key]);
}

const norm = (s: string) => s.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي');

export function findCommands(q: string, limit = 60): Cmd[] {
  const words = norm(q).split(/\s+/).filter(Boolean);
  const all: Cmd[] = [];
  for (const s of sources.values()) all.push(...s(q));
  if (!words.length) return all.filter((c) => c.group !== 'Elements' && c.group !== 'العناصر').slice(0, limit);
  const scored: [number, Cmd][] = [];
  for (const c of all) {
    const t = norm(c.title), hay = `${t} ${norm(c.keywords ?? '')} ${norm(c.group)}`;
    let score = 0;
    for (const w of words) {
      if (t.startsWith(w)) score += 5;
      else if (t.includes(w)) score += 3;
      else if (hay.includes(w)) score += 1;
      else { score = -1; break; }
    }
    // Pre-filtered sources (elements) are always relevant.
    if (score > 0 || c.keywords === '*') scored.push([score, c]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map((s) => s[1]);
}
