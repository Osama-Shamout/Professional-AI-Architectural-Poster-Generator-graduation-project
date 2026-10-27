import { useEffect, useState } from 'react';
import type { UILang } from '../lib/i18n';
import { fetchImage, imagesFromTransfer } from '../lib/webimport';

export const toast = (msg: string) => window.dispatchEvent(new CustomEvent('atelier-toast', { detail: msg }));
export const openLinkDialog = () => window.dispatchEvent(new Event('atelier-link'));

/** Paste (Ctrl+V) anywhere, "add from link" dialog, and small notifications. */
export function WebImport({ lang, onImages }: { lang: UILang; onImages: (f: { blob: Blob; name: string }[]) => void }) {
  const ar = lang === 'ar';
  const L = (en: string, a: string) => (ar ? a : en);
  const [msg, setMsg] = useState<string | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const blockedMsg = L('That site blocks direct downloads. Right-click the image → “Copy image”, then press Ctrl+V here.', 'هاد الموقع بيمنع التحميل المباشر. كليك يمين على الصورة ← "نسخ الصورة"، وبعدين Ctrl+V هون.');

  useEffect(() => {
    const paste = async (e: ClipboardEvent) => {
      const t = e.target as HTMLElement;
      if (t?.matches?.('input, textarea, [contenteditable]')) return;
      const { blobs, failed } = await imagesFromTransfer(e.clipboardData);
      if (blobs.length) { e.preventDefault(); onImages(blobs); setMsg(L(`Added ${blobs.length} image(s) ✓`, `انضافت ${blobs.length} صورة ✓`)); }
      else if (failed.length) setMsg(blockedMsg);
    };
    const t = (e: Event) => setMsg((e as CustomEvent).detail);
    const l = () => setLink('');
    window.addEventListener('paste', paste);
    window.addEventListener('atelier-toast', t);
    window.addEventListener('atelier-link', l);
    return () => { window.removeEventListener('paste', paste); window.removeEventListener('atelier-toast', t); window.removeEventListener('atelier-link', l); };
  }, [onImages, ar]);
  useEffect(() => { if (!msg) return; const h = setTimeout(() => setMsg(null), 5000); return () => clearTimeout(h); }, [msg]);

  const go = async () => {
    if (!link?.trim()) return;
    setBusy(true);
    try { const r = await fetchImage(link); onImages([r]); setLink(null); setMsg(L('Image added ✓', 'انضافت الصورة ✓')); }
    catch { setMsg(blockedMsg); }
    setBusy(false);
  };

  return (
    <>
      {msg && <div className="toast" onClick={() => setMsg(null)}>{msg}</div>}
      {link !== null && (
        <div className="modal-back" onPointerDown={(e) => e.target === e.currentTarget && setLink(null)}>
          <div className="modal">
            <header><h3>{L('Add an image from the web', 'أضف صورة من النت')}</h3><button className="icon-btn" onClick={() => setLink(null)}>✕</button></header>
            <div className="modal-body">
              <input className="link-input" autoFocus value={link} placeholder="https://…  (Pinterest, Google Images, ArchDaily…)" onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && go()} />
              <div className="web-tips">
                <b>{L('Easiest ways:', 'أسهل الطرق:')}</b>
                <span>① {L('Right-click any image → Copy image → press Ctrl+V on this site.', 'كليك يمين على أي صورة ← نسخ الصورة ← اضغط Ctrl+V بالموقع.')}</span>
                <span>② {L('Drag the image from another browser window onto the board.', 'اسحب الصورة من نافذة متصفح ثانية للوح.')}</span>
                <span>③ {L('Paste an image link (or a Pinterest pin link) above.', 'الصق رابط صورة (أو رابط Pinterest) فوق.')}</span>
              </div>
            </div>
            <footer><button className={`btn primary wide${busy ? ' loading' : ''}`} disabled={busy || !link.trim()} onClick={go}>{busy ? L('Fetching…', 'عم نجيبها…') : L('Add image', 'أضف الصورة')}</button></footer>
          </div>
        </div>
      )}
    </>
  );
}
