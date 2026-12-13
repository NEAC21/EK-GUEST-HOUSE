'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useApp } from './AppProvider';
// Gallery of glass-framed photos. Tap one to open it large; arrow keys and Esc work.
export default function PhotoGrid({ photos, alt }) {
  const { t } = useApp();
  const [open, setOpen] = useState(-1), closeBtn = useRef(null), opener = useRef(null);
  const n = photos.length;
  const close = useCallback(() => { setOpen(-1); opener.current?.focus(); }, []);
  const go = useCallback((d) => setOpen((i) => (i < 0 ? i : (i + d + n) % n)), [n]);
  useEffect(() => {
    if (open < 0) return;
    const onKey = (e) => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowRight') go(1); else if (e.key === 'ArrowLeft') go(-1); };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = 'hidden';
    closeBtn.current?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
  }, [open >= 0, close, go]);
  if (!n) return null;
  return (
    <>
      <div className={'photogrid n' + Math.min(n, 5)}>
        {photos.map((u, i) => (
          <button key={u} type="button" className="pg-item" onClick={(e) => { opener.current = e.currentTarget; setOpen(i); }} aria-label={`${alt} ${i + 1}`}>
            <img src={u} alt="" loading="lazy" decoding="async" />
          </button>
        ))}
      </div>
      {open >= 0 && (
        <div className="lightbox" role="dialog" aria-modal="true" aria-label={alt} onClick={close}>
          <img src={photos[open]} alt={`${alt} ${open + 1}`} onClick={(e) => e.stopPropagation()} />
          <button ref={closeBtn} type="button" className="lb-btn lb-close" onClick={(e) => { e.stopPropagation(); close(); }} aria-label={t('lb_close')}>×</button>
          {n > 1 && <>
            <button type="button" className="lb-btn lb-prev" onClick={(e) => { e.stopPropagation(); go(-1); }} aria-label={t('lb_prev')}>‹</button>
            <button type="button" className="lb-btn lb-next" onClick={(e) => { e.stopPropagation(); go(1); }} aria-label={t('lb_next')}>›</button>
            <span className="lb-count" aria-hidden="true">{open + 1} / {n}</span>
          </>}
        </div>
      )}
    </>
  );
}
