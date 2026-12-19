import { useCallback, useEffect, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import { useAuth } from '../hooks/useAuth';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { usePromotions } from '../hooks/usePromotions';
import { PromotionSummary, PromotionDetails } from './PromotionDetails';
import { watchDashboardPromotions, type DashboardPromotion } from '../services/promotionService';

export function DashboardPromotions() {
  const { user } = useAuth();
  return user && <UserPromotions key={user.uid} user={user} />;
}

function UserPromotions({ user }: { user: User }) {
  const subscribe = useCallback((receive: (items: DashboardPromotion[]) => void, fail: () => void) =>
    watchDashboardPromotions(user, receive, fail), [user]);
  const { items, loading, error, retry } = usePromotions(subscribe);
  if (loading) return <span className="sr-only" role="status">Loading announcements</span>;
  if (error) return <p className="text-xs text-textSecondary">Announcements unavailable. <button className="underline" onClick={retry}>Retry</button></p>;
  return items.length ? <PromotionCarousel items={items} /> : null;
}

function PromotionCarousel({ items }: { items: DashboardPromotion[] }) {
  const [selected, setSelected] = useState('');
  const [detailId, setDetailId] = useState('');
  const [hover, setHover] = useState(false);
  const [focused, setFocused] = useState(false);
  const [touching, setTouching] = useState(false);
  const [paused, setPaused] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  const start = useRef(0);
  const swiped = useRef(false);
  const index = Math.max(0, items.findIndex(item => item.id === selected));
  const current = items[index];
  const detail = items.find(item => item.id === detailId);
  if (detailId && !detail) setDetailId('');
  const many = items.length > 1;
  const next = items[(index + 1) % items.length].id;
  const previous = items[(index + items.length - 1) % items.length].id;
  useEffect(() => {
    if (!many || paused || hover || focused || touching || detail) return;
    const timer = window.setTimeout(() => setSelected(next), 6000);
    return () => clearTimeout(timer);
  }, [next, many, paused, hover, focused, touching, detail]);
  return <div className="h-32">
    <section aria-label="Promotions and announcements" aria-roledescription={many ? 'carousel' : undefined}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
      onFocus={() => setFocused(true)} onBlur={e => setFocused(e.currentTarget.contains(e.relatedTarget))}
      className="fixed z-30 left-3 bottom-20 md:left-8 md:bottom-8 w-[min(23rem,calc(100vw-5.5rem))] rounded-card border border-goldAccent/40 bg-surface shadow-xl">
      <button className="block w-full touch-pan-y rounded-card p-3" aria-label={'View promotion: ' + current.title}
        onTouchStart={e => { start.current = e.touches[0].clientX; swiped.current = false; setTouching(true); }}
        onTouchCancel={() => setTouching(false)}
        onTouchEnd={e => {
          const dx = e.changedTouches[0].clientX - start.current;
          swiped.current = many && Math.abs(dx) > 40;
          if (swiped.current) setSelected(dx < 0 ? next : previous);
          setTouching(false);
        }}
        onClick={e => { if (!swiped.current || e.detail === 0) setDetailId(current.id); swiped.current = false; }}
        onPointerDown={e => { if (e.pointerType !== 'touch') swiped.current = false; }}>
        <span key={current.id} className="promo-slide block"><PromotionSummary promotion={current} /></span>
      </button>
      {many && <div className="flex items-center border-t border-borderCustom px-1 text-goldAccent">
        <button className="promo-control" aria-label="Previous promotion" onClick={() => setSelected(previous)}><ChevronLeft size={16} /></button>
        <div className="flex flex-1 overflow-x-auto">
          {items.map((item, i) => <button key={item.id} className="promo-dot" aria-label={'Show promotion ' + (i + 1)} aria-current={i === index || undefined} onClick={() => setSelected(item.id)}><span /></button>)}
        </div>
        <button className="promo-control" aria-label={paused ? 'Resume rotation' : 'Pause rotation'} onClick={() => setPaused(!paused)}>{paused ? <Play size={14} /> : <Pause size={14} />}</button>
        <button className="promo-control" aria-label="Next promotion" onClick={() => setSelected(next)}><ChevronRight size={16} /></button>
      </div>}
    </section>
    {detail && <PromotionDetails promotion={detail} onClose={() => setDetailId('')} />}
  </div>;
}
