'use client';

/**
 * A panel that scrolls on its own, without a scrollbar: like the deal page, a dot per card at its right edge (the
 * current one long), a fade at the bottom while there's more below, and a chevron that steps down a card. Shown only
 * while the panel actually overflows (on phones it usually doesn't: it's part of the page). `innerClassName` styles
 * the scrolling element (its height limit, layout and gap); it carries `data-rail`, so cards can scroll themselves
 * into view inside it.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export function ScrollPanel({ className = '', innerClassName = '', fade = '#F7F4EE', label = 'Panel', children }: { className?: string; innerClassName?: string; fade?: string; label?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [st, setSt] = useState({ n: 0, cur: 0, bottom: true, overflow: false });
  const cards = () => Array.from(ref.current?.children ?? []).filter((c): c is HTMLElement => c instanceof HTMLElement && c.offsetHeight > 0);
  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const kids = cards();
    const overflow = el.scrollHeight > el.clientHeight + 4;
    const bottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 4;
    let cur = 0;
    kids.forEach((k, i) => {
      if (k.offsetTop - el.scrollTop < el.clientHeight * 0.3) cur = i;
    });
    if (bottom) cur = kids.length - 1;
    setSt((p) => (p.n === kids.length && p.cur === cur && p.bottom === bottom && p.overflow === overflow ? p : { n: kids.length, cur, bottom, overflow }));
  }, []);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.addEventListener('scroll', measure, { passive: true });
    const ro = new ResizeObserver(measure);
    const watch = () => {
      ro.disconnect();
      ro.observe(el);
      for (const k of Array.from(el.children)) ro.observe(k);
      measure();
    };
    const mo = new MutationObserver(watch);
    mo.observe(el, { childList: true });
    watch();
    return () => {
      el.removeEventListener('scroll', measure);
      ro.disconnect();
      mo.disconnect();
    };
  }, [measure]);
  const go = (i: number) => {
    const el = ref.current;
    const kids = cards();
    const k = kids[Math.max(0, Math.min(kids.length - 1, i))];
    if (!el || !k) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: i <= 0 ? 0 : k.offsetTop - 4, behavior: reduce ? 'auto' : 'smooth' });
  };
  return (
    <div className={`relative ${className}`}>
      <div ref={ref} data-rail className={`relative no-scrollbar ${innerClassName}`}>
        {children}
      </div>
      {st.overflow && st.n > 1 && (
        <div className="absolute -right-[14px] top-28 flex flex-col items-center gap-1.5" role="group" aria-label={`${label}: cards`}>
          {Array.from({ length: st.n }, (_, i) => (
            <button
              key={i}
              type="button"
              aria-label={`Go to card ${i + 1}`}
              aria-current={i === st.cur ? 'true' : undefined}
              onClick={() => go(i)}
              className={`w-1.5 rounded-full transition-[height,background-color] duration-200 motion-reduce:transition-none ${i === st.cur ? 'h-4 bg-teton-ink' : 'h-1.5 bg-[#D4CFC6] hover:bg-[#A8A196]'}`}
            />
          ))}
        </div>
      )}
      <div className={`pointer-events-none absolute inset-x-0 bottom-0 flex h-14 items-end justify-center pb-1.5 transition-opacity duration-200 motion-reduce:transition-none ${st.overflow && !st.bottom ? 'opacity-100' : 'opacity-0'}`} aria-hidden={!st.overflow || st.bottom}>
        <span className="absolute inset-0" style={{ background: `linear-gradient(to top, ${fade}, ${fade}00)` }} />
        <button
          type="button"
          aria-label="Scroll down a card"
          tabIndex={st.overflow && !st.bottom ? 0 : -1}
          onClick={() => go(st.cur + 1)}
          className={`relative grid h-[30px] w-[46px] place-items-center rounded-full border border-[#E4E4E7] bg-white/95 text-teton-ink shadow-[0_4px_12px_rgba(24,24,27,.12)] transition-colors duration-200 hover:border-teton-ink hover:bg-teton-ink hover:text-white ${st.overflow && !st.bottom ? 'pointer-events-auto' : ''}`}
        >
          <svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" aria-hidden="true">
            <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}
