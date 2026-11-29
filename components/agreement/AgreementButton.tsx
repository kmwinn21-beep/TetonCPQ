'use client';

/**
 * Deal page header, beside "View proposal": the agreement's status at a glance (a pill; a dot on phones) and the
 * button that opens the workspace. Shown to people who can see the agreement (roles & permissions); ?agreement=1
 * opens it.
 */
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { DocMeta } from '@/lib/data/agreementDocs';
import { AgreementWorkspace } from './AgreementWorkspace';
import { docState, shortName } from './DocSwitcher';
import { signingPill, type Signing } from './Signing';

interface Glance {
  view: { status: string; turn: string; title: string | null; documents: DocMeta[]; rounds: Array<{ no: number; side: string; sent: boolean; changes: Array<{ decision: string | null }> }> };
  caps: { view: boolean; upload: boolean };
}

export function AgreementButton({ quoteId, dealName, signing, onClosed, refresh = 0 }: { quoteId: number; dealName: string; signing?: Signing | null; onClosed?: () => void; refresh?: number }) {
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
  }, [quoteId, refresh]);
  useEffect(() => {
    if (params.get('agreement') === '1' || params.get('sign') === '1') setOpen(true);
  }, [params]);
  if (!g) return null;
  // The most urgent state across the needed documents: Teton's turn > with the prospect > final > signed.
  const docs = g.view.documents.filter((d) => !d.skipped);
  const states = docs.map((d) => ({ d, s: docState(d, 'team') }));
  const started = docs.some((d) => d.started) || g.view.rounds.length > 0;
  const mine = states.filter((x) => x.s.tone === 'turn');
  const theirs = states.filter((x) => x.s.tone === 'other');
  const finals = states.filter((x) => x.s.tone === 'done').length;
  const signed = g.view.status === 'signed';
  const tone = signed || (docs.length > 0 && finals === docs.length)
    ? 'bg-[#E3F4E8] text-[#1F6B3A]'
    : mine.length
      ? 'bg-[#FDE3DD] text-[#B23A26]'
      : started
        ? 'bg-[#E8F1FD] text-[#1F5FB5]'
        : 'bg-[#F1EEE8] text-teton-ui-gray';
  const names = (xs: typeof states) => xs.map((x) => shortName(x.d)).join(' + ');
  const status = !started ? 'Not started' : signed ? 'Signed' : mine.length ? `Your turn · ${names(mine)}` : theirs.length ? `With the prospect · ${names(theirs)}` : finals === docs.length ? 'Final: ready to sign' : `${finals} of ${docs.length} final`;
  // While signing is underway (or once it's done electronically), its state leads.
  const sp = signingPill(signing ?? null);
  const shown = sp ?? { text: status, tone };
  const detail = started ? states.map((x) => `${x.d.name}: ${x.s.label}`).join(' · ') : 'No agreement rounds yet';
  return (
    <>
      <button type="button" className="btn-secondary whitespace-nowrap inline-flex items-center gap-2" onClick={() => setOpen(true)} title={`Agreement: ${shown.text} · ${detail}`} aria-label={`Agreement: ${shown.text}`}>
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
          <path d="M14 3v6h6M8 13h8M8 17h5" />
        </svg>
        <span>Agreement</span>
        <span className={`inline-flex items-center gap-1 rounded-full px-1.5 sm:px-2 py-0.5 text-[11px] font-semibold transition-colors duration-200 ${shown.tone}`}>
          {started && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-current" />}
          <span className={started ? 'hidden sm:inline' : ''}>{shown.text}</span>
        </span>
      </button>
      {open && (
        <AgreementWorkspace
          quoteId={quoteId}
          dealName={dealName}
          onClose={() => {
            setOpen(false);
            void load();
            onClosed?.();
            if (params.get('agreement') || params.get('sign')) router.replace(`/quotes/${quoteId}`, { scroll: false });
          }}
        />
      )}
    </>
  );
}
