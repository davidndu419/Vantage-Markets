import { useEffect, useId, useRef, useState } from 'react';
import { Megaphone, X } from 'lucide-react';
import { safeDestination, type PromotionContent } from '../services/promotionService';

export function PromotionSummary({ promotion }: { promotion: PromotionContent }) {
  return <span className="flex min-w-0 items-center gap-3">
    {promotion.image ? <img src={promotion.image} alt="" className="h-12 w-12 shrink-0 rounded-btn object-cover" /> :
      <Megaphone className="hidden sm:block shrink-0 text-goldAccent" size={24} />}
    <span className="min-w-0 break-words text-left">
      <strong className="line-clamp-1 text-sm text-textPrimary">{promotion.title}</strong>
      <span className="line-clamp-2 text-xs leading-4 text-textSecondary">{promotion.summary}</span>
    </span>
  </span>;
}

export function PromotionDetails({ promotion, onClose }: { promotion: PromotionContent; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [closing, setClosing] = useState(false);
  const callback = useRef(onClose);
  useEffect(() => { callback.current = onClose; }, [onClose]);
  useEffect(() => {
    const dialog = ref.current!;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialog.showModal();
    return () => { dialog.close(); document.body.style.overflow = overflow; };
  }, []);
  useEffect(() => {
    if (!closing) return;
    const timer = window.setTimeout(() => callback.current(), 150);
    return () => clearTimeout(timer);
  }, [closing]);
  const destination = safeDestination(promotion.ctaUrl);
  return <dialog ref={ref} aria-labelledby={titleId} data-closing={closing}
    onCancel={event => { event.preventDefault(); setClosing(true); }}
    onClick={event => { if (event.target === event.currentTarget) setClosing(true); }}
    className="promo-dialog m-auto max-h-[85dvh] w-[min(32rem,92vw)] rounded-card bg-surface text-textPrimary shadow-2xl">
    <article className="p-5 sm:p-7">
      <header className="flex items-start justify-between gap-3">
        <h2 id={titleId} className="break-words min-w-0 text-xl font-bold">{promotion.title}</h2>
        <button autoFocus aria-label="Close promotion" onClick={() => setClosing(true)} className="grid size-10 shrink-0 place-items-center rounded-btn text-goldAccent hover:bg-bgMain"><X size={20} /></button>
      </header>
      {promotion.image && <img alt="" src={promotion.image} className="mt-4 w-full max-h-64 rounded-btn object-contain" />}
      <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-relaxed text-textSecondary">{promotion.description}</p>
      {destination && promotion.ctaLabel && <a className="mt-6 inline-block rounded-btn bg-goldAccent px-4 py-3 text-sm font-semibold text-bgMain" href={destination} target="_blank" rel="noopener noreferrer">{promotion.ctaLabel}</a>}
    </article>
  </dialog>;
}
