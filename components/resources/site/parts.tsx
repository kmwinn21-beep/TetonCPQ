'use client';

/** Small pieces the website room's sections share (SiteView, SiteMedia). */
import { ExpandIcon, popsUp } from './FilePop';
import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { useComments, BubbleIcon } from '@/components/proposal/Comments';
import type { Resource } from '@/lib/resources/model';
import { cardLook } from '../CardIcon';
import { fileKind, metaOf } from '../Viewers';

export const btnPri = 'min-h-[42px] px-4 rounded-[11px] bg-[#151517] text-white text-[14px] font-semibold inline-flex items-center gap-2 hover:bg-black transition-colors';
export const btnSec = 'min-h-[42px] px-4 rounded-[11px] border border-[#D5D9DE] bg-white text-[14px] font-semibold inline-flex items-center gap-2 hover:bg-[#F7F5F1] transition-colors';
/** A card that shows in place (a deck, video, PDF or image), not as a card to open. */
export const showsInline = (r: Resource) => r.kind === 'embed' || r.kind === 'video' || (r.kind === 'file' && (r.file?.mime === 'application/pdf' || !!r.file?.mime.startsWith('image/')));
export const paras = (t: string) => t.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean);

export function Grow({ value, onChange, label, className = '', placeholder }: { value: string; onChange: (v: string) => void; label: string; className?: string; placeholder?: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) (el.style.height = 'auto'), (el.style.height = `${el.scrollHeight + 2}px`);
  }, [value]);
  return <textarea ref={ref} aria-label={label} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} rows={3} className={`w-full resize-none rounded-[10px] border border-transparent bg-[#FBF8F3] px-3 py-2.5 text-[15px] leading-relaxed outline-none hover:border-[#E8E4DC] focus:border-[#3F8CEA] focus:bg-white transition-colors ${className}`} />;
}

export function CardTile({ r, onOpen, wide = false, foot = false, over = 0 }: { r: Resource; onOpen: (id: number) => void; wide?: boolean; /** Room below for a button laid over the tile (the calculator's walkthrough). */ foot?: boolean; /** Room (px) kept clear beside the title for buttons laid over the tile's top-right corner (the bookmark; the editor's star and ×). */ over?: number }) {
  const look = cardLook(r);
  // Links go straight to the page (a new tab), PDFs and images open in a pop-up: the tile says so.
  const host = r.kind === 'link' && r.url ? hostOf(r.url) : null;
  const sub = host ? `${host} · opens in a new tab` : [metaOf(r).label, fileKind(r)].filter((x, i, a) => x && a.indexOf(x) === i).join(' · ');
  const sign = host ? (
        <span className="flex-none self-center text-[16px] text-[#8A919C] group-hover:text-teton-ink group-hover:-translate-y-0.5 group-hover:translate-x-0.5 transition-transform" aria-hidden="true">↗</span>
      ) : popsUp(r) ? (
        <span className="flex-none self-center text-[#8A919C] group-hover:text-teton-ink group-hover:scale-110 transition-transform" aria-hidden="true"><ExpandIcon className="h-4 w-4" /></span>
      ) : (
        <span className="flex-none self-center text-[16px] text-[#8A919C] group-hover:text-teton-ink group-hover:translate-x-0.5 transition-transform" aria-hidden="true">→</span>
      );
  return (
    <button type="button" onClick={() => onOpen(r.id)} className={`group w-full h-full min-w-0 flex items-start gap-3.5 rounded-[16px] border border-[#EFEBE4] bg-[#FDFCFA] p-4 text-left hover:border-[#C9CDD3] hover:bg-white transition-colors ${wide ? 'sm:p-5' : ''} ${foot ? 'pb-14' : ''}`}>
      <span className="w-11 h-11 rounded-[12px] grid place-items-center flex-none overflow-hidden text-[17px]" style={{ background: look.bg, color: look.fg }} aria-hidden="true">
        {look.node}
      </span>
      <span className="min-w-0 flex-1">
        <b className="block text-[14.5px] leading-snug [overflow-wrap:anywhere]" style={over ? { paddingRight: over, minHeight: 32 } : undefined}>{r.title}</b>
        {r.description && <span className="mt-0.5 block text-[13px] leading-snug text-[#5A6270] line-clamp-2">{r.description}</span>}
        {/* The kind, with the expand / new-tab sign at the row's right end. */}
        <span className="mt-1.5 flex items-center gap-2 text-[12px] font-semibold text-[#8A919C]">
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{sub}</span>
          {sign}
        </span>
      </span>
    </button>
  );
}

/** "teton.ai" from a link. */
export const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return null;
  }
};

/** A small panel under its button that fades in and back out (showing what it had while it leaves). */
export function Pop({ open, onClose, children, className = '', label }: { open: boolean; onClose: () => void; children: React.ReactNode; className?: string; label: string }) {
  const [shown, setShown] = useState(open);
  const last = useRef<React.ReactNode>(children);
  const ref = useRef<HTMLDivElement>(null);
  if (open) last.current = children;
  useEffect(() => {
    if (open) return setShown(true);
    const t = setTimeout(() => setShown(false), 150);
    return () => clearTimeout(t);
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const d = (e: PointerEvent) => !ref.current?.parentElement?.contains(e.target as Node) && onClose();
    window.addEventListener('keydown', k);
    window.addEventListener('pointerdown', d);
    return () => (window.removeEventListener('keydown', k), window.removeEventListener('pointerdown', d));
  }, [open, onClose]);
  if (!shown) return null;
  return (
    <div ref={ref} role="dialog" aria-label={label} className={`absolute z-30 rounded-[14px] bg-white text-teton-ink shadow-[0_14px_36px_rgba(0,0,0,.22)] border border-[#E8E4DC] p-3.5 ${open ? '[animation:bcImpIn_.16s_ease-out]' : '[animation:bcImpOut_.14s_ease-in_forwards]'} motion-reduce:[animation:none] ${className}`}>
      {open ? children : last.current}
    </div>
  );
}

/**
 * Reordering by a handle: press the handle and move over another item (marked `data-sort={group}` and
 * `data-key={key}`) to move there; works with a mouse, a finger or a pen. Arrow keys on the handle move by one.
 */
export function useSort(group: string, keys: string[], move: (from: string, to: string) => void) {
  const [dragging, setDragging] = useState<string | null>(null);
  const keysRef = useRef(keys);
  keysRef.current = keys;
  const handle = (key: string) => ({
    'data-handle': group,
    style: { touchAction: 'none' as const },
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(key);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (!dragging) return;
      const over = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>(`[data-sort="${group}"]`);
      const to = over?.dataset.key;
      if (to && to !== dragging) move(dragging, to);
    },
    onPointerUp: () => setDragging(null),
    onPointerCancel: () => setDragging(null),
    onKeyDown: (e: React.KeyboardEvent<HTMLElement>) => {
      const ks = keysRef.current;
      const i = ks.indexOf(key);
      const by = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : 0;
      if (!by || !ks[i + by]) return;
      e.preventDefault();
      move(key, ks[i + by]);
      const el = e.currentTarget;
      requestAnimationFrame(() => el.focus());
    },
  });
  return { dragging, handle };
}

/** `list` with the item at `from` moved to where `to` is. */
export function moveTo<T>(list: T[], from: number, to: number): T[] {
  if (from < 0 || to < 0 || from === to) return list;
  const next = [...list];
  const [x] = next.splice(from, 1);
  next.splice(to, 0, x);
  return next;
}

/** ☆ / ★: recommend a section or card (it joins the room's Recommendations), or take the star off. */
export function StarBtn({ on, onClick, what, className, n }: { on: boolean; onClick: () => void; what: string; className: string; n?: number | null }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} aria-label={on ? `Stop recommending ${what}` : `Recommend ${what}`} title={on ? 'Recommended: click to take it out of your picks' : 'Recommend: adds it to your picks'} className={`${className} transition-colors duration-200 motion-reduce:transition-none ${on ? '!text-[#8B5CF6] bg-[#F1EFFF]' : ''}`}>
      <span aria-hidden="true" className="text-[15px] leading-none">{on ? '★' : '☆'}</span>
      {on && n ? <span className="ml-0.5 text-[11px] font-bold">#{n}</span> : null}
    </button>
  );
}

// ---------------------------------------------------------------- the prospect's bookmarks

export type MarkKind = 's' | 'c';
/** The prospect's bookmarks (sections, and single cards in a section); none while editing. */
export interface SiteMarks {
  has: (kind: MarkKind, id: number) => boolean;
  toggle: (kind: MarkKind, id: number, sectionId: number) => void;
}
export const MarksContext = createContext<SiteMarks | null>(null);
export const useMarks = () => useContext(MarksContext);

export const BookmarkIcon = ({ on, className = 'w-4 h-4' }: { on: boolean; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={2} strokeLinejoin="round" aria-hidden="true">
    <path d="M6 3h12v18l-6-4-6 4Z" />
  </svg>
);

/** A section's Save / Saved (the prospect). */
export function SaveSection({ id, title }: { id: number; title: string }) {
  const m = useMarks();
  if (!m) return null;
  const on = m.has('s', id);
  return (
    <button type="button" aria-pressed={on} onClick={() => m.toggle('s', id, id)} aria-label={on ? `Remove ${title} from your bookmarks` : `Bookmark ${title}`} title={on ? 'In your Bookmarks: click to remove it' : 'Bookmark this section: it shows on your Bookmarks tab'} className={`flex-none h-9 min-w-9 px-2.5 sm:px-3 inline-flex items-center justify-center gap-1.5 rounded-[10px] text-[13px] font-semibold transition-colors duration-200 motion-reduce:transition-none ${on ? 'bg-[#EEF4FD] text-[#1F5FB5]' : 'border border-[#E1DDD5] text-[#5A6270] hover:text-teton-ink hover:border-[#C9CDD3]'}`}>
      <BookmarkIcon on={on} className="w-[15px] h-[15px]" />
      {/* Phones: the icon only, so the title keeps the room. */}
      <span className="max-sm:sr-only">{on ? 'Saved' : 'Save'}</span>
    </button>
  );
}

/** One card's bookmark inside a section (the prospect). */
export function MarkBtn({ id, sectionId, what, className, dark = false }: { id: number; sectionId: number; what: string; className: string; dark?: boolean }) {
  const m = useMarks();
  if (!m) return null;
  const on = m.has('c', id);
  return (
    <button type="button" aria-pressed={on} onClick={(e) => (e.stopPropagation(), m.toggle('c', id, sectionId))} aria-label={on ? `Remove ${what} from your bookmarks` : `Bookmark ${what}`} title={on ? 'In your Bookmarks: click to remove it' : 'Bookmark this'} className={`${className} transition-colors duration-200 motion-reduce:transition-none ${on ? (dark ? '!text-[#9CC3F5]' : '!text-[#1F5FB5]') : ''}`}>
      <BookmarkIcon on={on} className="w-[15px] h-[15px]" />
    </button>
  );
}

/** 💬 at the right of a section's title row: that section's thread (the deal's comments). */
export function SectionComments({ id, title }: { id: number; title: string }) {
  const { enabled, threads, open } = useComments();
  if (!enabled) return null;
  const page = `sec:${id}`;
  const n = threads.filter((t) => t.page === page && !t.resolvedAt).length;
  return (
    <button type="button" onClick={() => open({ target: { page, block: null, label: title }, scope: true })} aria-haspopup="dialog" aria-label={`Comments on ${title}${n ? ` (${n} open)` : ''}`} title="Comment on this section" className="relative flex-none w-9 h-9 grid place-items-center rounded-[10px] border border-[#E1DDD5] text-[#5A6270] hover:border-[#C9CDD3] hover:text-teton-ink transition-colors">
      <BubbleIcon className="w-[17px] h-[17px]" />
      {n > 0 && <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-[#E5533D] text-white text-[10px] font-bold grid place-items-center">{n}</span>}
    </button>
  );
}

/** The calculator's tile on the room page (editing) while it has no walkthrough: straight to recording one. */
export function CalcTileVideo({ onGo }: { onGo: () => void }) {
  return (
    <button type="button" onClick={onGo} className="absolute bottom-3 left-[74px] inline-flex min-h-[32px] items-center gap-1.5 rounded-full border border-dashed border-[#2F7BEA] bg-[#EEF5FE] px-3 text-[12.5px] font-bold text-[#1F5FB5] transition-colors hover:bg-[#E2EEFD]">
      <svg viewBox="0 0 20 20" className="h-4 w-4 flex-none" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true">
        <rect x="2.5" y="5" width="10.5" height="10" rx="2" />
        <path d="M13 8.5l4.5-2.5v8L13 11.5z" />
      </svg>
      Add a walkthrough
    </button>
  );
}
