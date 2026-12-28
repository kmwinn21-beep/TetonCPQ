'use client';

/**
 * The Deal card's Agreement tile (right panel of the deal page, after Deal Room): the agreement's status at a glance
 * (a pill, coloured by whose turn it is, then signing) with a line per document, and the whole tile opens the
 * workspace. Shown to people who can see the agreement (roles & permissions); ?agreement=1 (or ?sign=1) opens it.
 */
import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import type { DocMeta } from '@/lib/data/agreementDocs';
import { AgreementWorkspace } from './AgreementWorkspace';
import { docState, shortName } from './DocSwitcher';
import { signingPill, type Signing } from './Signing';
import { DealTile, StatusBadge, TILE_TONES, type TileTone } from '@/components/quote/DealLinkButtons';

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
  const tone: TileTone = signed || (docs.length > 0 && finals === docs.length) ? 'green' : mine.length ? 'coral' : started ? 'blue' : 'grey';
  const names = (xs: typeof states) => xs.map((x) => shortName(x.d)).join(' + ');
  const status = !started ? 'Not started' : signed ? 'Signed' : mine.length ? `Teton Review · ${names(mine)}` : theirs.length ? `Prospect Review · ${names(theirs)}` : finals === docs.length ? 'Final: ready to sign' : `${finals} of ${docs.length} final`;
  // While signing is underway (or once it's done electronically), its state leads.
  const sp = signingPill(signing ?? null);
  const r = signing?.request;
  const spTone: TileTone | null = !sp || !r ? null : r.status === 'completed' ? 'green' : r.status === 'declined' || r.status === 'expired' ? 'coral' : 'violet';
  const docLine = states.map((x) => `${shortName(x.d)} ${x.s.label.replace(/^✓\s*/, '').toLowerCase()}`).join(' · ');
  const detail = sp && r
    ? r.status === 'completed' ? 'deal won' : r.status === 'sent' ? `sent ${new Date(`${r.sentAt.replace(' ', 'T')}Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : r.reason ?? ''
    : signed ? 'deal won' : started ? docLine : '';
  return (
    <>
      <DealTile
        headRight
        icon={
          <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z" />
            <path d="M14 3v6h6M8 13h8M8 17h5" />
          </svg>
        }
        label="Agreement"
        pill={sp?.text ?? status}
        tone={spTone ?? tone}
        dot={started}
        headerPill={!sp && (mine.length || theirs.length) ? <StatusBadge short={mine.length ? 'TR' : 'PR'} full={status.split(' · ')[0]} cls={TILE_TONES[tone].pill} /> : undefined}
        detail={detail}
        onOpen={() => setOpen(true)}
        title={`Agreement: ${sp?.text ?? status}${started ? ` · ${states.map((x) => `${x.d.name}: ${x.s.label}`).join(' · ')}` : ''}`}
      />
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
