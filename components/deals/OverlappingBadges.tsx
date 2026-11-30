'use client';

/**
 * A stack of circular badges, each overlapping the one before, that spreads into full-text pills: on hover (mouse),
 * or on tap (touch), folding back after 5 seconds. Width, padding and overlap animate together, so the stack opens in
 * place (the same element in both states). Opened, it floats over the next cells on a white backing instead of
 * pushing the row apart. Ported from Parlay's OverlappingBadges (Support column on the meetings table).
 */
import { useEffect, useRef, useState } from 'react';

export interface BadgeItem {
  key: string;
  short: string;
  label: string;
  cls: string;
}

const EXPAND_MS = 5000;
const D = 26; // circle size
const OVERLAP = 5;

export function OverlappingBadges({ items, max = 4, label, empty = '—' }: { items: BadgeItem[]; max?: number; /** For screen readers, e.g. "Shared". */ label?: string; empty?: string }) {
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touch = useRef(false);
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  if (!items.length) return <span className="text-[#B4B9C0]">{empty}</span>;
  const shown = open ? items : items.slice(0, max);
  const extra = items.length - shown.length;
  const n = Math.min(items.length, max) + (items.length > max ? 1 : 0);
  // The collapsed stack's width holds the cell; the stack itself can grow past it.
  const width = n * D - (n - 1) * OVERLAP;
  const toggle = (e: React.MouseEvent | React.KeyboardEvent) => {
    e.stopPropagation();
    if (timer.current) clearTimeout(timer.current);
    if (open) return setOpen(false);
    setOpen(true);
    timer.current = setTimeout(() => setOpen(false), EXPAND_MS);
  };
  return (
    <span className="relative inline-block h-7 align-middle" style={{ width }}>
      <span
        role="button"
        tabIndex={0}
        aria-expanded={open}
        aria-label={`${label ? `${label}: ` : ''}${items.map((i) => i.label).join(', ')}`}
        title={open ? undefined : items.map((i) => i.label).join(' · ')}
        onPointerDown={(e) => (touch.current = e.pointerType !== 'mouse')}
        onMouseEnter={() => !touch.current && setOpen(true)}
        onMouseLeave={() => !touch.current && (timer.current && clearTimeout(timer.current), setOpen(false))}
        onClick={(e) => (touch.current ? toggle(e) : e.stopPropagation())}
        onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), toggle(e))}
        className={`absolute left-0 top-1/2 -translate-y-1/2 inline-flex items-center rounded-full p-[1px] cursor-pointer whitespace-nowrap transition-[background-color,box-shadow] duration-300 motion-reduce:transition-none ${open ? 'z-20 bg-white shadow-[0_4px_14px_rgba(20,24,30,.14)]' : 'z-[1]'}`}
      >
        {shown.map((it, i) => (
          <span
            key={it.key}
            style={{ zIndex: shown.length - i }}
            className={`relative inline-flex items-center justify-center h-[26px] rounded-full text-[9.5px] font-bold overflow-hidden ring-2 ring-white transition-[max-width,padding,margin] duration-300 ease-out motion-reduce:transition-none ${
              open ? `max-w-[10rem] px-2.5 ${i > 0 ? 'ml-1' : ''}` : `min-w-[26px] max-w-[26px] px-0 ${i > 0 ? '-ml-[5px]' : ''}`
            } ${it.cls}`}
          >
            {open ? it.label : it.short}
          </span>
        ))}
        {extra > 0 && <span className="relative -ml-[5px] inline-flex items-center justify-center w-[26px] h-[26px] rounded-full text-[9.5px] font-bold ring-2 ring-white bg-[#EFEDE8] text-[#6B6458]">+{extra}</span>}
      </span>
    </span>
  );
}
