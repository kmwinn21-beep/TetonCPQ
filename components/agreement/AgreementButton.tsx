'use client';

/**
 * Deal page header, beside "View proposal": the agreement's status at a glance (a pill; a dot on phones) and the
 * button that opens the workspace. Shown to people who can see the agreement (roles & permissions); ?agreement=1
 * opens it.
 */
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AgreementWorkspace } from './AgreementWorkspace';

interface Glance {
  view: { status: string; turn: string; title: string | null; rounds: Array<{ no: number; side: string; sent: boolean; changes: Array<{ decision: string | null }> }> };
  caps: { view: boolean; upload: boolean };
}

export function AgreementButton({ quoteId, dealName }: { quoteId: number; dealName: string }) {
  const [g, setG] = useState<Glance | null | false>(null);
  const [open, setOpen] = useState(false);
  const params = useSearchParams();
  const router = useRouter();
  const load = () =>
    fetch(`/api/quotes/${quoteId}/agreement-doc`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : false))
      .then((j) => setG(j as Glance | false))
      .catch(() => setG(false));
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteId]);
  useEffect(() => {
    if (params.get('agreement') === '1') setOpen(true);
  }, [params]);
  if (!g) return null;
  const last = g.view.rounds[g.view.rounds.length - 1];
  const toDecide = last && last.side === 'prospect' && last.sent ? last.changes.filter((c) => !c.decision).length : 0;
  const started = g.view.rounds.length > 0;
  const tone =
    g.view.status === 'signed' || g.view.status === 'final'
      ? 'bg-[#E3F4E8] text-[#1F6B3A]'
      : g.view.status === 'with_teton'
        ? 'bg-[#FDE3DD] text-[#B23A26]'
        : started
          ? 'bg-[#E8F1FD] text-[#1F5FB5]'
          : 'bg-[#F1EEE8] text-teton-ui-gray';
  const status = started ? g.view.turn : 'Not started';
  // The round detail the panel used to show, now in the tooltip.
  const detail = started ? `${g.view.title ? `${g.view.title} · ` : ''}Round ${last.no} · ${last.side === 'teton' ? 'Teton' : 'prospect'}${toDecide ? ` · ${toDecide} change${toDecide === 1 ? '' : 's'} to decide` : ''}` : 'No agreement rounds yet';
  return (
    <>
      <button type="button" className="btn-secondary whitespace-nowrap inline-flex items-center gap-2" onClick={() => setOpen(true)} title={`Agreement: ${status} · ${detail}`} aria-label={`Agreement: ${status}`}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
          <path d="M14 3v6h6M8 13h8M8 17h5" />
        </svg>
        <span>Agreement</span>
        <span className={`inline-flex items-center gap-1 rounded-full px-1.5 sm:px-2 py-0.5 text-[11px] font-semibold ${tone}`}>
          {started && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />}
          <span className={started ? 'hidden sm:inline' : ''}>{status}</span>
        </span>
      </button>
      {open && (
        <AgreementWorkspace
          quoteId={quoteId}
          dealName={dealName}
          onClose={() => {
            setOpen(false);
            void load();
            if (params.get('agreement')) router.replace(`/quotes/${quoteId}`, { scroll: false });
          }}
        />
      )}
    </>
  );
}
