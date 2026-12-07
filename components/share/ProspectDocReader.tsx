'use client';

/**
 * A document from the deal room, read by the prospect: its pages as the shared version has them (its own wording and
 * layout over the version's figures), a rail of pages to jump between, Download PDF when the card allows it, and
 * Comment on the page in view when the card and the link allow comments. Phones read it full screen with a page
 * counter. Pages they stay on are recorded for the rep (target 'item', kind 'page').
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PriceLine } from '@/lib/pricing/lines';
import type { QuoteDraft } from '@/lib/quote/draft';
import type { StoredOutputs } from '@/lib/data/quotes';
import type { BcDoc } from '@/lib/proposal/layout';
import type { ProposalDefaults } from '@/lib/proposal/defaults';
import type { Resource } from '@/lib/resources/model';
import { DOC_TYPE_INFO } from '@/lib/proposal/docs';
import { ProposalTextProvider } from '@/components/proposal/EditableText';
import { DocumentInFormat } from '@/components/proposal/ProposalView';
import { ArticleIdContext } from '@/components/proposal/BusinessCase';
import { NoComments, useComments } from '@/components/proposal/Comments';

export interface DocReadCtx {
  figures: { draft: QuoteDraft; outputs: StoredOutputs; lines: PriceLine[] };
  defaults: ProposalDefaults | null;
  versionId: number;
  versionNo: number;
  savedAt: string | null;
  dealName: string;
}

const READER_ID = 'room-doc';
const PRINT_ID = 'room-doc-print';
const shortDay = (iso: string | null) => (iso ? new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : null);

export function DocPages({ doc, c, id }: { doc: BcDoc; c: DocReadCtx; id: string }) {
  return (
    <ArticleIdContext.Provider value={id}>
      <NoComments>
      <ProposalTextProvider versionId={c.versionId} initial={doc.edits} initialLayout={doc.layout} editable={false} defaults={c.defaults}>
        <DocumentInFormat draft={c.figures.draft} outputs={c.figures.outputs} lines={c.figures.lines} versionNo={c.versionNo} savedAt={c.savedAt} />
      </ProposalTextProvider>
      </NoComments>
    </ArticleIdContext.Provider>
  );
}

export function ProspectDocReader({ r, doc, c, canComment, phone, track, onClose }: { r: Resource; doc: BcDoc; c: DocReadCtx; canComment: boolean; phone: boolean; track: (e: Record<string, unknown>) => void; onClose: () => void }) {
  const comments = useComments();
  const body = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<Array<{ id: string; title: string }>>([]);
  const [current, setCurrent] = useState(0);
  const [printing, setPrinting] = useState(false);
  // The pages as rendered (a deal can leave some out), for the rail and the counter.
  useEffect(() => {
    const read = () => {
      const art = body.current?.querySelector(`article#${READER_ID}`);
      if (!art) return;
      const list = [...art.querySelectorAll<HTMLElement>('[data-bc-page][data-bc-title]')].map((el) => ({ id: el.dataset.bcPage!, title: el.dataset.bcTitle! }));
      setPages((prev) => (prev.map((p) => p.id).join() === list.map((p) => p.id).join() ? prev : list));
    };
    read();
    const t = window.setTimeout(read, 300);
    return () => window.clearTimeout(t);
  }, [doc]);
  // The page in view: the one covering most of the screen.
  useEffect(() => {
    const art = body.current?.querySelector(`article#${READER_ID}`);
    if (!art || !pages.length) return;
    const seen = new Map<Element, number>();
    const io = new IntersectionObserver(
      (es) => {
        for (const e of es) seen.set(e.target, e.intersectionRatio);
        let best = -1;
        let bestR = 0;
        pages.forEach((p, i) => {
          const el = art.querySelector(`[data-bc-page="${CSS.escape(p.id)}"]`);
          const ratio = el ? seen.get(el) ?? 0 : 0;
          if (ratio > bestR) (best = i), (bestR = ratio);
        });
        if (best >= 0) setCurrent(best);
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1], root: phone ? body.current : null },
    );
    pages.forEach((p) => {
      const el = art.querySelector(`[data-bc-page="${CSS.escape(p.id)}"]`);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, [pages, phone]);
  // A page they stay on (a few seconds) is recorded.
  const logged = useRef<string | null>(null);
  useEffect(() => {
    const p = pages[current];
    if (!p || logged.current === p.id) return;
    const t = window.setTimeout(() => {
      logged.current = p.id;
      track({ kind: 'page', detail: p.title });
    }, 4000);
    return () => window.clearTimeout(t);
  }, [current, pages, track]);
  const goTo = useCallback(
    (i: number) => {
      const el = body.current?.querySelector<HTMLElement>(`article#${READER_ID} [data-bc-page="${CSS.escape(pages[i]?.id ?? '')}"]`);
      if (!el) return;
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (phone && body.current) body.current.scrollTo({ top: el.offsetTop - 8, behavior: smooth ? 'smooth' : 'auto' });
      else window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 76, behavior: smooth ? 'smooth' : 'auto' });
    },
    [pages, phone],
  );
  // Download PDF: print just this document (a copy of its pages laid out for paper), then put things back.
  const download = () => {
    track({ kind: 'download' });
    setPrinting(true);
  };
  useEffect(() => {
    if (!printing) return;
    const html = document.documentElement;
    html.setAttribute('data-print-doc', '');
    const prevTitle = document.title;
    document.title = `${r.title} · ${c.dealName}`;
    const done = () => {
      html.removeAttribute('data-print-doc');
      document.title = prevTitle;
      setPrinting(false);
    };
    window.addEventListener('afterprint', done, { once: true });
    const t = window.setTimeout(() => window.print(), 250);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('afterprint', done);
    };
  }, [printing, r.title, c.dealName]);
  const comment = () => {
    const p = pages[current];
    comments.open({ target: { page: `${doc.id}:${p?.id ?? 'cover'}`.slice(0, 80), block: `res:${r.id}`, label: `${r.title}${p ? ` · ${p.title}` : ''}` } });
  };
  const info = DOC_TYPE_INFO[doc.type];
  const n = pages.length;
  const meta = [n ? `${n} ${n === 1 ? 'page' : 'pages'}` : null, c.dealName ? `prepared for ${c.dealName}` : null, shortDay(c.savedAt)].filter(Boolean).join(' · ');
  const btn = 'h-[38px] px-4 rounded-[10px] border border-[#D5D9DE] bg-white text-[13px] font-semibold inline-flex items-center gap-1.5 hover:bg-teton-almost-white';
  const printCopy = printing
    ? createPortal(
        <div data-print-doc-portal className="proposal-page">
          <div className="proposal-doc max-w-[8.5in] mx-auto">
            <DocPages doc={doc} c={c} id={PRINT_ID} />
          </div>
        </div>,
        document.body,
      )
    : null;

  if (phone)
    return createPortal(
      <div role="dialog" aria-label={r.title} className="fixed inset-0 z-50 flex flex-col bg-[#EFEBE4] [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]" data-prospect-doc>
        <div className="flex items-center gap-2 border-b border-[#E3DED4] bg-white px-3 py-2">
          <button type="button" onClick={onClose} aria-label="Back to the deal room" className="h-10 w-10 flex-none rounded-lg text-[18px] hover:bg-teton-almost-white">
            ←
          </button>
          <span className="min-w-0 flex-1">
            <b className="block truncate text-[14px]">{r.title}</b>
            <small className="block text-[11.5px] text-teton-ui-gray">{n ? `Page ${current + 1} of ${n}` : 'Loading…'}</small>
          </span>
          {canComment && (
            <button type="button" onClick={comment} aria-label="Comment on this page" className="h-10 w-10 flex-none rounded-lg text-[16px] hover:bg-teton-almost-white">
              💬
            </button>
          )}
          {r.allowDownload && (
            <button type="button" onClick={download} aria-label="Download PDF" className="h-10 w-10 flex-none rounded-lg text-[16px] hover:bg-teton-almost-white">
              ⤓
            </button>
          )}
        </div>
        <div ref={body} className="flex-1 overflow-y-auto overscroll-contain px-2 py-3">
          <div className="proposal-doc mx-auto max-w-[8.5in]">
            <DocPages doc={doc} c={c} id={READER_ID} />
          </div>
        </div>
        {n > 1 && (
          <div className="flex items-center justify-center gap-3 border-t border-[#E3DED4] bg-white py-2">
            <button type="button" disabled={current === 0} onClick={() => goTo(current - 1)} className="h-10 min-w-[44px] rounded-lg border border-[#D5D9DE] px-3 font-semibold disabled:opacity-40" aria-label="Previous page">
              ‹
            </button>
            <span className="min-w-[64px] text-center text-[13px] font-semibold tabular-nums">
              {current + 1} / {n}
            </span>
            <button type="button" disabled={current >= n - 1} onClick={() => goTo(current + 1)} className="h-10 min-w-[44px] rounded-lg border border-[#D5D9DE] px-3 font-semibold disabled:opacity-40" aria-label="Next page">
              ›
            </button>
          </div>
        )}
        {printCopy}
      </div>,
      document.body,
    );

  return (
    <div data-prospect-doc>
      <p className="text-[10.5px] font-extrabold uppercase tracking-[1.6px] text-[#8A919C]">{info.label} document</p>
      <h1 className="mt-1 text-[26px] font-extrabold leading-tight tracking-tight text-teton-ink">{r.title}</h1>
      {meta && <p className="mt-1 text-[13px] text-teton-ui-gray">{meta}</p>}
      {r.description && <p className="mt-2 text-[14px] leading-relaxed text-[#3A424E]">{r.description}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {r.allowDownload && (
          <button type="button" className={btn} onClick={download}>
            ⤓ Download PDF
          </button>
        )}
        {canComment && (
          <button type="button" className={btn} onClick={comment} title={pages[current] ? `Comment on “${pages[current].title}”` : 'Comment'}>
            💬 Comment
          </button>
        )}
      </div>
      <div className="mt-5 flex gap-5">
        {n > 1 && (
          <nav aria-label="Pages" className="hidden lg:block w-[132px] flex-none">
            <ol className="sticky top-[84px] max-h-[calc(100dvh-110px)] overflow-y-auto pr-1 space-y-2">
              {pages.map((p, i) => (
                <li key={p.id}>
                  <button type="button" onClick={() => goTo(i)} aria-current={i === current ? 'true' : undefined} className={`group w-full rounded-lg p-1.5 text-left transition-colors duration-150 motion-reduce:transition-none ${i === current ? 'bg-white shadow-[0_0_0_2px_#3F8CEA]' : 'hover:bg-white/70'}`}>
                    <span className="mx-auto mb-1 block aspect-[8.5/11] w-[64px] rounded-[3px] border border-[#E3DED4] bg-white p-1.5 shadow-sm" aria-hidden="true">
                      <span className="block h-1 w-3/4 rounded bg-[#D9D3C8]" />
                      <span className="mt-1 block h-[3px] w-full rounded bg-[#ECE8DF]" />
                      <span className="mt-0.5 block h-[3px] w-5/6 rounded bg-[#ECE8DF]" />
                      <span className="mt-0.5 block h-[3px] w-2/3 rounded bg-[#ECE8DF]" />
                      <span className="mt-1.5 block h-4 w-full rounded-sm" style={{ background: `${info.color}22` }} />
                    </span>
                    <span className="block text-center text-[11px] leading-tight text-[#3A424E]">
                      <b className="mr-1 text-[#8A919C]">{i + 1}</b>
                      {p.title}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        )}
        <div ref={body} className="proposal-doc min-w-0 flex-1">
          <DocPages doc={doc} c={c} id={READER_ID} />
        </div>
      </div>
      {printCopy}
    </div>
  );
}
