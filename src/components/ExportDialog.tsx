import { useState } from 'react';
import type { Asset, Layout, PaperId, Settings } from '../types';
import { PAPERS } from '../types';
import type { Strings } from '../lib/i18n';
import { DEFAULT_EXPORT, exportDoc, exportPoster, exportSize, type ExportOptions, type Format } from '../lib/exporter';
import type { Doc } from '../editor/model';
import { EditNum, Icon, Segmented } from './ui';

const safe = <T,>(f: () => T, fb: T) => { try { return f(); } catch { return fb; } };

export function ExportDialog({ t, layout, doc, assets, settings, card, name, onClose }: {
  t: Strings; layout: Layout | null; doc?: Doc; assets: Record<string, Asset>; settings: Settings; card: string; name: string; onClose: () => void;
}) {
  const ar = document.documentElement.lang === 'ar';
  const L = (en: string, a: string) => (ar ? a : en);
  // Remember the student's last choices.
  const saved = safe(() => JSON.parse(localStorage.getItem('atelier-export') ?? '{}'), {});
  const [fmt, setFmt] = useState<Format>(saved.fmt ?? 'pdf');
  const [dpi, setDpi] = useState<number>(saved.dpi ?? 200);
  const [paper, setPaper] = useState<PaperId>(settings.paper);
  const [o, setO] = useState<ExportOptions>({ ...DEFAULT_EXPORT, ...saved.o, file: '' });
  const [progress, setProgress] = useState<number | null>(null);
  const [err, setErr] = useState('');
  const sameRatio = (id: PaperId) => (id === 'IG') === (settings.paper === 'IG'); // A-sizes share one ratio
  const s2 = { ...settings, paper };
  const size = exportSize(s2, dpi);
  const extra = (o.bleed + (o.marks ? 10 : 0)) * 2;
  const mb = (size.px.w * size.px.h * (fmt === 'png' ? 1.2 : 0.35 * o.quality)) / 1e6;
  const set = (p: Partial<ExportOptions>) => setO((x) => ({ ...x, ...p }));

  const go = async () => {
    setErr(''); setProgress(0);
    safe(() => localStorage.setItem('atelier-export', JSON.stringify({ fmt, dpi, o: { ...o, file: '' } })), undefined);
    try {
      await new Promise((r) => setTimeout(r, 30));
      if (doc) await exportDoc(doc, assets, s2, fmt, dpi, name || 'board', setProgress, o);
      else await exportPoster(layout!, assets, s2, card, fmt, dpi, name || 'board', setProgress, o);
      setTimeout(onClose, 700);
    } catch (e: any) {
      setErr(String(e.message ?? e)); setProgress(null);
    }
  };

  return (
    <div className="modal-back" onPointerDown={(e) => e.target === e.currentTarget && progress === null && onClose()}>
      <div className="modal export">
        <header><h3>{t.exportTitle}</h3><button className="icon-btn" onClick={onClose}>{Icon.x}</button></header>
        <div className="modal-body">
          <span className="field-label">{t.format}</span>
          <Segmented value={fmt} onChange={setFmt} options={[{ value: 'pdf', label: 'PDF' }, { value: 'png', label: 'PNG' }, { value: 'jpg', label: 'JPG' }, { value: 'webp', label: 'WebP' }]} />
          <span className="field-label">{L('Paper size', 'حجم الورق')}</span>
          <Segmented value={paper} onChange={setPaper} options={PAPERS.filter((p) => sameRatio(p.id)).map((p) => ({ value: p.id, label: p.id === 'IG' ? '4:5' : p.label }))} />
          <span className="field-label">{t.quality}</span>
          <Segmented value={dpi} onChange={setDpi} options={[{ value: 100, label: `${t.screen} · 100` }, { value: 200, label: `${t.print} · 200` }, { value: 300, label: `${t.hq} · 300` }]} />

          <details className="exp-adv" open={saved.adv}>
            <summary>{L('Advanced print options', 'خيارات طباعة متقدمة')}</summary>
            <div className="exp-grid">
              <span>{L('Bleed', 'هامش القص (Bleed)')}</span>
              <Segmented value={o.bleed} onChange={(bleed) => set({ bleed })} options={[{ value: 0, label: L('None', 'بدون') }, { value: 3, label: '3 mm' }, { value: 5, label: '5 mm' }]} />
              <span>{L('Crop marks', 'علامات القص')}</span>
              <label className="toggle sm"><input type="checkbox" checked={o.marks} onChange={(e) => set({ marks: e.target.checked })} /><i /></label>
              {fmt !== 'png' && <>
                <span>{L('Compression quality', 'جودة الضغط')}</span>
                <span className="exp-q"><input type="range" className="slider" min={50} max={100} value={Math.round(o.quality * 100)} style={{ ['--p' as any]: `${((o.quality * 100 - 50) / 50) * 100}%` }} onChange={(e) => set({ quality: +e.target.value / 100 })} /><EditNum value={o.quality * 100} unit="%" min={50} max={100} onChange={(v) => set({ quality: v / 100 })} /></span>
              </>}
              {(fmt === 'png' || fmt === 'webp') && <>
                <span>{L('Transparent background', 'خلفية شفافة')}</span>
                <label className="toggle sm"><input type="checkbox" checked={o.transparent} onChange={(e) => set({ transparent: e.target.checked })} /><i /></label>
              </>}
              <span>{L('Black & white', 'أبيض وأسود')}</span>
              <label className="toggle sm"><input type="checkbox" checked={o.grayscale} onChange={(e) => set({ grayscale: e.target.checked })} /><i /></label>
              <span>{L('File name', 'اسم الملف')}</span>
              <input className="exp-name" value={o.file} placeholder={(name || 'board') + '-' + paper} onChange={(e) => set({ file: e.target.value })} dir="auto" />
            </div>
            <p className="hint small">{L('Bleed and crop marks are what print shops ask for: the artwork runs a few mm past the edge so trimming never leaves a white line.', 'هامش القص وعلامات القص بتطلبهم المطابع: الرسمة بتطلع كم مليمتر عن الحافة عشان ما يضل خط أبيض بعد القص.')}</p>
          </details>

          <div className="export-meta">
            <span>{paper === 'IG' ? '4:5' : paper} · {size.mm.w}×{size.mm.h} mm{extra ? ` (+${extra} mm ${L('with bleed/marks', 'مع الهوامش')})` : ''}</span>
            <span>{size.px.w.toLocaleString()} × {size.px.h.toLocaleString()} px · <EditNum value={dpi} min={36} max={600} unit=" DPI" onChange={setDpi} /></span>
            <span>≈ {mb < 1 ? '<1' : Math.round(mb)} MB</span>
          </div>
          {err && <small className="err">{err}</small>}
        </div>
        <footer>
          <button className={`btn primary wide${progress !== null ? ' loading' : ''}`} onClick={go} disabled={progress !== null}>
            {progress === null ? <>{Icon.download}<span>{t.download}</span></> : <span>{progress >= 1 ? `✓ ${t.ready}` : `${t.rendering} ${Math.round(progress * 100)}%`}</span>}
            {progress !== null && <i className="btn-progress" style={{ width: `${progress * 100}%` }} />}
          </button>
        </footer>
      </div>
    </div>
  );
}
