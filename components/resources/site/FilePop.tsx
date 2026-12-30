'use client';

/**
 * A deal room's file pop-up: a PDF or an image opened over the room (the prospect stays on the page). PDFs page and
 * zoom; images zoom on a click. Download where the card allows it, ← → between the files it was opened with, and it
 * closes with ✕, Esc or a click outside, fading out with the last file still showing.
 */
import { useEffect, useRef, useState } from 'react';
import { PdfPages } from '@/components/resources/PdfPages';
import { fileKind, sizeOf, type ViewCtx } from '@/components/resources/Viewers';
import type { Resource } from '@/lib/resources/model';

/** Cards that open in the pop-up: PDFs and images. */
export const popsUp = (r: Resource | undefined | null): boolean => !!r && r.kind === 'file' && !!r.file && (r.file.mime === 'application/pdf' || r.file.mime.startsWith('image/'));

export const ExpandIcon = ({ className = 'h-3.5 w-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5 9 7M2.5 13.5 7 9" />
  </svg>
);
export const DownloadIcon = ({ className = 'h-3.5 w-3.5' }: { className?: string }) => (
  <svg viewBox="0 0 16 16" className={className} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M8 2.5v8M4.5 7 8 10.5 11.5 7M2.5 13.5h11" />
  </svg>
);

const btn = 'grid h-10 w-10 place-items-center rounded-[10px] text-[16px] text-[#2E3440] hover:bg-[#F1EEE8] disabled:opacity-30';

export function FilePop({ open, ctx, onClose, onDownload }: { open: { items: Resource[]; i: number } | null; ctx: ViewCtx; onClose: () => void; onDownload?: (r: Resource) => void }) {
  // Keep showing the last file while it fades out.
  const [shown, setShown] = useState(open);
  const [leaving, setLeaving] = useState(false);
  const [i, setI] = useState(open?.i ?? 0);
  const [big, setBig] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) {
      setShown(open);
      setI(open.i);
      setLeaving(false);
      return;
    }
    if (!shown) return;
    setLeaving(true);
    const t = setTimeout(() => (setShown(null), setLeaving(false)), 180);
    return () => clearTimeout(t);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const items = shown?.items ?? [];
  const r = items[i];
  const go = (by: number) => {
    if (!items[i + by]) return;
    setI(i + by);
    setBig(false);
  };
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', key);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', key);
    };
  });
  if (!shown || !r) return null;
  const pdf = r.file?.mime === 'application/pdf';
  const sub = [fileKind(r), r.file && sizeOf(r.file.size), items.length > 1 && `${i + 1} of ${items.length}`].filter(Boolean).join(' · ');
  return (
    <div
      className={`fixed inset-0 z-[120] grid place-items-center bg-[#151517]/70 p-2 sm:p-6 ${leaving ? 'pop-fade-out' : '[animation:fadeIn_.2s_ease-out]'} motion-reduce:[animation:none]`}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-label={r.title} className={`flex h-full max-h-[calc(100dvh-16px)] w-full max-w-[1100px] flex-col overflow-hidden rounded-[18px] bg-[#FBF8F3] shadow-2xl sm:max-h-[calc(100dvh-48px)] ${leaving ? '' : '[animation:fadeScale_.22s_ease-out]'} motion-reduce:[animation:none]`}>
        <div className="flex items-center gap-1 border-b border-[#ECE8DF] bg-white px-2 py-1.5 sm:px-3">
          <div className="min-w-0 flex-1 pl-2">
            <p className="truncate text-[14.5px] font-bold text-teton-ink">{r.title}</p>
            {sub && <p className="truncate text-[12px] text-[#8A919C]">{sub}</p>}
          </div>
          {r.allowDownload && (
            <a href={ctx.fileUrl(r, { dl: true })} onClick={() => onDownload?.(r)} className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#D5D9DE] bg-white px-3.5 text-[13px] font-semibold text-teton-ink hover:bg-[#F7F5F1]">
              <DownloadIcon /> <span className="max-sm:sr-only">Download</span>
            </a>
          )}
          <button ref={closeRef} type="button" aria-label="Close" onClick={onClose} className={btn}>
            ✕
          </button>
        </div>
        <div className="relative min-h-0 flex-1 p-2 sm:p-4">
          {pdf ? (
            <div className="absolute inset-2 sm:inset-4">
              <PdfPages key={r.id} url={ctx.fileUrl(r)} label={r.title} height="100%" />
            </div>
          ) : (
            <div className={`absolute inset-2 sm:inset-4 overflow-auto overscroll-contain rounded-2xl bg-[#EDEAE4] ${big ? '' : 'grid place-items-center'}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img key={r.id} src={ctx.fileUrl(r)} alt={r.description || r.title} onClick={() => setBig((b) => !b)} className={`${big ? 'max-w-none cursor-zoom-out' : 'max-h-full max-w-full cursor-zoom-in object-contain'} mx-auto block rounded-md bg-white`} />
            </div>
          )}
          {items.length > 1 && (
            <>
              <button type="button" aria-label="Previous file" disabled={i === 0} onClick={() => go(-1)} className="absolute left-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white text-[18px] shadow-[0_4px_14px_rgba(0,0,0,.18)] transition-opacity disabled:pointer-events-none disabled:opacity-0 sm:left-5">
                ←
              </button>
              <button type="button" aria-label="Next file" disabled={i === items.length - 1} onClick={() => go(1)} className="absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white text-[18px] shadow-[0_4px_14px_rgba(0,0,0,.18)] transition-opacity disabled:pointer-events-none disabled:opacity-0 sm:right-5">
                →
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
