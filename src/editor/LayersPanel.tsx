import { useState } from 'react';
import type { UILang } from '../lib/i18n';
import type { Doc, Layer } from './model';

type PatchFn = (ids: string[], p: Partial<Layer> | ((l: Layer) => Partial<Layer>), key?: string) => void;

const Eye = ({ on }: { on: boolean }) => on
  ? <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>
  : <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6" /></svg>;
const Lock = ({ on }: { on: boolean }) => on
  ? <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
  : <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="2"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 7.5-2" /></svg>;
const Folder = ({ plus, minus }: { plus?: boolean; minus?: boolean }) => (
  <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
    {plus && <path d="M12 10v6M9 13h6" />}{minus && <path d="M9 13h6" />}
  </svg>
);

export function LayerIcon({ l }: { l: Layer }) {
  if (l.type === 'text') return <b className="li-t">T</b>;
  if (l.type === 'image') return <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="3" y="4" width="18" height="16" rx="2" /><path d="m3 16 5-5 4 4 3-3 6 6" /></svg>;
  if (l.type === 'paint') return <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"><path d="M18 3l3 3-9 9-4 1 1-4zM7 17c-2 0-3 1.5-3 4 2.5 0 4-1 4-3" /></svg>;
  if (l.type === 'svg') return <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M12 3l3 6h-6zM12 9v12" /></svg>;
  if (l.type === 'ellipse') return <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="8" /></svg>;
  if (l.type === 'line') return <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M4 20 20 4" /></svg>;
  return <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8"><rect x="4" y="5" width="16" height="14" rx="1" /></svg>;
}

export function Layers({ doc, sel, setSel, patch, act, lang, group, ungroup }: {
  doc: Doc; sel: string[]; setSel: (s: string[]) => void; patch: PatchFn; act: (fn: (d: Doc) => Doc, key?: string) => void;
  lang: UILang; group: () => void; ungroup: () => void;
}) {
  const [renaming, setRenaming] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [open, setOpen] = useState(() => { try { return localStorage.getItem('atelier-layers-open') !== '0'; } catch { return true; } });
  const ar = lang === 'ar';
  const list = [...doc.layers].reverse();

  const move = (id: string, target: string) => act((d) => {
    const ls = d.layers.filter((l) => l.id !== id);
    const item = d.layers.find((l) => l.id === id)!;
    const tgt = d.layers.find((l) => l.id === target)!;
    const ti = ls.findIndex((l) => l.id === target);
    // The list is shown top-first, so "above" in the panel is later in the array.
    // Dropping onto a group member joins that group.
    ls.splice(ti + 1, 0, { ...item, groupId: tgt.groupId });
    return { ...d, layers: ls };
  });
  const setGroup = (gid: string, p: { name?: string; collapsed?: boolean }) =>
    act((d) => ({ ...d, groups: { ...(d.groups ?? {}), [gid]: { ...(d.groups?.[gid] ?? { name: 'Group' }), ...p } } }));
  const anyGrouped = doc.layers.some((l) => sel.includes(l.id) && l.groupId);

  const rows: JSX.Element[] = [];
  let lastGroup: string | undefined;
  for (const l of list) {
    if (l.groupId && l.groupId !== lastGroup) {
      const gid = l.groupId;
      const members = doc.layers.filter((x) => x.groupId === gid);
      const g = doc.groups?.[gid] ?? { name: 'Group' };
      const allSel = members.every((m) => sel.includes(m.id));
      const visible = members.some((m) => m.visible), locked = members.every((m) => m.locked);
      const key = `g-${gid}`;
      rows.push(
        <li key={key} className={`grp${allSel ? ' on' : ''}`} onClick={() => setSel(members.map((m) => m.id))} onDoubleClick={() => setRenaming(key)}>
          <button className="caret" onClick={(e) => { e.stopPropagation(); setGroup(gid, { collapsed: !g.collapsed }); }}>{g.collapsed ? '▸' : '▾'}</button>
          <span className="li-icon"><Folder /></span>
          {renaming === key
            ? <input autoFocus defaultValue={g.name} onBlur={(e) => { setGroup(gid, { name: e.target.value || g.name }); setRenaming(null); }} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
            : <span className="li-name">{g.name} <i className="hint small">· {members.length}</i></span>}
          <button className={locked ? 'on' : ''} onClick={(e) => { e.stopPropagation(); patch(members.map((m) => m.id), { locked: !locked }); }} title="Lock"><Lock on={locked} /></button>
          <button className={!visible ? 'on' : ''} onClick={(e) => { e.stopPropagation(); patch(members.map((m) => m.id), { visible: !visible }); }} title="Visibility"><Eye on={visible} /></button>
        </li>,
      );
    }
    lastGroup = l.groupId;
    if (l.groupId && doc.groups?.[l.groupId]?.collapsed) continue;
    rows.push(
      <li key={l.id} className={`${sel.includes(l.id) ? 'on' : ''}${over === l.id ? ' over' : ''}${!l.visible ? ' hidden' : ''}${l.groupId ? ' child' : ''}`}
        draggable={renaming !== l.id}
        onDragStart={(e) => { setDragId(l.id); e.dataTransfer.effectAllowed = 'move'; }}
        onDragOver={(e) => { if (dragId) { e.preventDefault(); setOver(l.id); } }}
        onDragLeave={() => setOver(null)}
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); if (dragId && dragId !== l.id) move(dragId, l.id); setDragId(null); setOver(null); }}
        onClick={(e) => setSel(e.shiftKey ? (sel.includes(l.id) ? sel.filter((i) => i !== l.id) : [...sel, l.id]) : [l.id])}
        onDoubleClick={() => setRenaming(l.id)}>
        {l.clip && <span className="clip-arrow" title="Clipping mask">↳</span>}
        <span className="li-icon"><LayerIcon l={l} /></span>
        {renaming === l.id
          ? <input autoFocus defaultValue={l.name} onBlur={(e) => { patch([l.id], { name: e.target.value || l.name }); setRenaming(null); }} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
          : <span className="li-name">{l.type === 'text' && l.name === 'Text' ? l.text.slice(0, 28) : l.name}</span>}
        <button className={l.locked ? 'on' : ''} onClick={(e) => { e.stopPropagation(); patch([l.id], { locked: !l.locked }); }} title="Lock"><Lock on={l.locked} /></button>
        <button onClick={(e) => { e.stopPropagation(); patch([l.id], { visible: !l.visible }); }} title="Visibility"><Eye on={l.visible} /></button>
      </li>,
    );
  }

  return (
    <section className={`ed-layers${open ? '' : ' closed'}`}>
      <div className="ed-sec-h">
        <button className="ed-sec-t" onClick={() => { setOpen(!open); try { localStorage.setItem('atelier-layers-open', open ? '0' : '1'); } catch { /* */ } }}>
          <i>{open ? '▾' : '▸'}</i><span className="ed-title">{ar ? 'الطبقات' : 'Layers'}</span>
        </button>
        <div className="mini">
          <button onClick={group} disabled={sel.length < 2} title={ar ? 'تجميع (Ctrl+G)' : 'Group (Ctrl+G)'}><Folder plus /></button>
          <button onClick={ungroup} disabled={!anyGrouped} title={ar ? 'فك التجميع (Ctrl+Shift+G)' : 'Ungroup (Ctrl+Shift+G)'}><Folder minus /></button>
          <span className="hint small layer-count">{doc.layers.length}</span>
        </div>
      </div>
      {open && <ul>{rows}</ul>}
    </section>
  );
}
