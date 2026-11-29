'use client';

/**
 * The deal page's "proposal requested" banner: like the agreement one, in blue so the two are never confused. It
 * stays until the proposal is shared (or someone marks it sent), can be snoozed for a day, and after two days says
 * how long they've been waiting. Review request opens everything they sent, with the floor plans to download.
 * Nothing in the request is written to the deal. Once done, a short green line (with Undo) stays for a few days.
 */
import { dismissBtn, useDismiss } from './useDismiss';
import { useCallback, useEffect, useState } from 'react';
import { Collapse } from '@/components/form/fields';
import { CARE, PRICING, PRODUCTS, type DealProposalRequest, type ProposalPayload } from '@/lib/data/proposalRequestModel';

export function useDealProposalRequest(quoteId: number) {
  const [data, setData] = useState<DealProposalRequest | null>(null);
  const load = useCallback(async () => {
    const r = await fetch(`/api/quotes/${quoteId}/proposal-request`, { cache: 'no-store' }).catch(() => null);
    if (r?.ok) setData((await r.json()) as DealProposalRequest);
  }, [quoteId]);
  useEffect(() => {
    void load();
    const f = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, [load]);
  const act = useCallback(
    async (action: 'sent' | 'undo' | 'snooze') => {
      const r = await fetch(`/api/quotes/${quoteId}/proposal-request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) });
      if (r.ok) setData((await r.json()) as DealProposalRequest);
      return r.ok;
    },
    [quoteId],
  );
  return { data, act, load };
}

const when = (at: string) => {
  const d = new Date(`${at.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-US', { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
};
const ago = (at: string) => {
  const mins = Math.max(0, Math.round((Date.now() - Date.parse(`${at.replace(' ', 'T')}Z`)) / 60000));
  if (mins < 2) return 'Just now';
  if (mins < 60) return `${mins} min ago`;
  const h = Math.round(mins / 60);
  return h < 24 ? `${h} hour${h === 1 ? '' : 's'} ago` : when(at);
};
const bedsText = (b: Record<string, number>) => CARE.filter((k) => b[k]).map((k) => `${k.toUpperCase()} ${b[k]}`).join(', ');
const totalBeds = (p: ProposalPayload) => p.communities.reduce((s, c) => s + CARE.reduce((t, k) => t + (c.beds[k] || 0), 0), 0);
const size = (n: number) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** The chips under the headline: products, communities and beds, floor plans, pricing. */
export function requestChips(p: ProposalPayload) {
  const plans = p.communities.reduce((s, c) => s + c.files.length, 0);
  const beds = totalBeds(p);
  return [
    ...p.products.map((k) => ({ k, cls: 'bg-[#E4EFFD] text-[#1F5FB5]', t: PRODUCTS[k] })),
    ...(p.communities.length ? [{ k: 'c', cls: 'bg-[#EEF0F2] text-[#3A3F47]', t: `${p.communities.length} ${p.communities.length === 1 ? 'community' : 'communities'}${beds ? ` · ${beds.toLocaleString()} beds` : ''}` }] : []),
    ...(plans ? [{ k: 'f', cls: 'bg-teton-pale-green text-[#256B41]', t: `✓ ${plans} floor plan${plans === 1 ? '' : 's'}` }] : []),
    ...(p.pricing ? [{ k: 'p', cls: 'bg-[#EEF0F2] text-[#3A3F47]', t: p.pricing === 'both' ? 'Compare both pricing' : PRICING[p.pricing] }] : []),
  ];
}

export function ProposalAlert({ pr, act, canEdit, quoteId }: { pr: DealProposalRequest | null; act: (a: 'sent' | 'undo' | 'snooze') => Promise<boolean>; canEdit: boolean; quoteId: number }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // The green "marked sent" line can be closed (for this send).
  const done = useDismiss(pr?.lastSent?.sentAt ? `proposal-sent:${pr.lastSent.sentAt}` : null);
  if (!pr) return null;
  const run = async (a: 'sent' | 'undo' | 'snooze') => {
    setBusy(true);
    await act(a);
    setBusy(false);
    setOpen(false);
  };
  const o = pr.open;
  const snoozed = !!o && !pr.late && !!pr.snoozedUntil && Date.parse(`${pr.snoozedUntil.replace(' ', 'T')}Z`) > Date.now();
  if (!o || snoozed) {
    const s = pr.lastSent;
    const recent = s?.sentAt && Date.now() - Date.parse(`${s.sentAt.replace(' ', 'T')}Z`) < 3 * 86_400_000;
    if (o || !s || !recent || done.hidden) return null;
    return (
      <div className={`mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-[#BFE3CC] bg-[#F5FBF7] px-4 py-2 text-[13px] text-[#256B41] ${done.leaving ? 'drawer-out' : 'drawer-in'}`} role="status">
        <span>
          ✓ Proposal sent for {s.who}’s request
          {s.sentAt ? ` · ${when(s.sentAt)}` : ''}
          {s.sentByName ? ` by ${s.sentByName}` : ''}
        </span>
        {canEdit && (
          <button type="button" className="ml-auto min-h-[32px] font-semibold text-[#1F5FB5] hover:underline disabled:opacity-50" disabled={busy} onClick={() => void run('undo')}>
            Undo
          </button>
        )}
        <button type="button" aria-label="Dismiss" title="Dismiss" className={`${canEdit ? '' : 'ml-auto '}${dismissBtn}`} onClick={done.dismiss}>
          ✕
        </button>
      </div>
    );
  }
  const p = o.payload;
  const late = pr.late;
  const forOne = p.communities.length === 1 ? ` for ${p.communities[0].name}` : '';
  const file = (id: number) => `/api/quotes/${quoteId}/resources/files/${id}?dl=1`;
  return (
    <div
      role="alert"
      className={`relative mb-4 overflow-hidden rounded-2xl border shadow-[0_10px_30px_rgba(31,95,181,.12)] drawer-in ${late ? 'border-[#9DBDEB] bg-gradient-to-r from-[#E3EEFC] to-[#F4F8FE]' : 'border-[#C9DBF5] bg-gradient-to-r from-[#F1F7FE] to-white'}`}
    >
      <span className={`absolute inset-y-0 left-0 w-[5px] ${late ? 'bg-[#16488C]' : 'bg-[#1F5FB5]'}`} aria-hidden="true" />
      <div className="flex flex-wrap sm:flex-nowrap items-start sm:items-center gap-3 sm:gap-4 pl-5 sm:pl-6 pr-4 sm:pr-5 py-4">
        <span className="relative w-10 h-10 sm:w-[46px] sm:h-[46px] flex-shrink-0 rounded-[13px] bg-[#1F5FB5] text-white text-[18px] sm:text-[20px] grid place-items-center shadow-[0_6px_14px_rgba(31,95,181,.35)]" aria-hidden="true">
          📄
          <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#E5484D] border-[2.5px] border-white animate-[agPulse_1.6s_ease-out_infinite] motion-reduce:animate-none" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-extrabold uppercase tracking-[1.8px] text-[#1F5FB5]">{late ? `Waiting on you · ${pr.waitingDays} days` : 'Proposal requested'}</p>
          <p className="mt-0.5 text-[16px] sm:text-[16.5px] font-bold leading-snug text-teton-ink">{late ? `${o.who} is still waiting for a proposal` : `${o.who} asked for a proposal${forOne}`}</p>
          <p className="mt-0.5 text-[12.5px] text-[#6B7380]">
            {late ? (
              <>
                Requested <b className="text-[#16488C]">{when(o.createdAt)}</b> from the deal room
              </>
            ) : (
              <>{ago(o.createdAt)} from the deal room</>
            )}
            {pr.others.length > 0 && ` · also asked: ${pr.others.join(', ')}`}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {requestChips(p).map((c) => (
              <span key={c.k} className={`rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${c.cls}`}>
                {c.t}
              </span>
            ))}
          </div>
        </div>
        <div className="flex w-full sm:w-auto flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2 flex-shrink-0">
          {canEdit && !late && (
            <button type="button" className="min-h-[36px] text-[12px] font-semibold text-[#6B7380] hover:text-teton-ink px-1 py-1 disabled:opacity-50" disabled={busy} onClick={() => void run('snooze')}>
              Snooze 1 day
            </button>
          )}
          <button type="button" aria-expanded={open} className="h-10 sm:h-[38px] px-3.5 rounded-[10px] border border-[#D5D9DE] bg-white text-[13px] font-semibold text-teton-ink hover:bg-teton-almost-white" onClick={() => setOpen(!open)}>
            {open ? 'Hide request ▴' : 'Review request ▾'}
          </button>
          {canEdit && (
            <button type="button" className={`order-first sm:order-none h-10 sm:h-[38px] px-3.5 rounded-[10px] text-[13px] font-semibold text-white disabled:opacity-50 ${late ? 'bg-[#1F5FB5] hover:bg-[#16488C]' : 'bg-teton-ink hover:opacity-90'}`} disabled={busy} onClick={() => void run('sent')}>
              ✓ Mark proposal sent
            </button>
          )}
        </div>
      </div>
      <Collapse open={open}>
        <div className="border-t border-[#D9E6F7] bg-white/70 px-5 sm:px-6 py-4">
          <table className="w-full text-[13px] text-[#3A3F47]">
            <tbody>
              <Row k="Products">
                {p.products.map((k) => PRODUCTS[k]).join(', ')}
                {p.nurseCall && <span className="text-teton-ui-gray"> (current: {p.nurseCall})</span>}
              </Row>
              {p.communities.length > 0 && (
                <Row k="Communities">
                  {p.communities.map((c, i) => (
                    <span key={`${c.name}${i}`} className="block py-0.5">
                      <b className="font-semibold text-teton-ink">{c.name}</b>
                      {c.place ? `, ${c.place}` : ''}
                      {bedsText(c.beds) ? ` · ${bedsText(c.beds)}` : ''}
                      {c.id == null ? <span className="ml-1.5 rounded-full bg-[#E4EFFD] px-2 py-px text-[11px] font-semibold text-[#1F5FB5]">New</span> : c.changed ? <span className="ml-1.5 rounded-full bg-[#E4EFFD] px-2 py-px text-[11px] font-semibold text-[#1F5FB5]">Changed</span> : null}
                      {c.files.length ? (
                        <span className="flex flex-wrap gap-1.5 mt-1">
                          {c.files.map((f) => (
                            <a key={f.id} href={file(f.id)} className="inline-flex items-center gap-1 min-h-[30px] rounded-lg border border-[#D5D9DE] bg-white px-2 text-[12px] font-semibold text-teton-ink hover:bg-teton-almost-white max-w-full">
                              ⤓ <span className="truncate">{f.name}</span> <span className="font-normal text-teton-ui-gray whitespace-nowrap">{size(f.size)}</span>
                            </a>
                          ))}
                        </span>
                      ) : (
                        <span className="text-teton-ui-gray"> · no floor plan</span>
                      )}
                    </span>
                  ))}
                </Row>
              )}
              {p.pricing && <Row k="Pricing structure">{PRICING[p.pricing]}</Row>}
              {p.copies.length > 0 && (
                <Row k="Copy sent to">
                  {p.copies.map((c) => (
                    <span key={c.email} className="block">
                      {[c.name, c.title].filter(Boolean).join(', ')}
                      {c.name || c.title ? ' · ' : ''}
                      {c.email} <span className="text-teton-ui-gray">(added to the link)</span>
                    </span>
                  ))}
                </Row>
              )}
              {p.note && (
                <Row k="Additional notes">
                  <span className="whitespace-pre-wrap">“{p.note}”</span>
                </Row>
              )}
            </tbody>
          </table>
          <p className="mt-3 text-[12px] text-teton-ui-gray">Nothing here was written to the deal: enter what you need in the inputs as usual.</p>
        </div>
      </Collapse>
    </div>
  );
}

function Row({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <tr className="border-t border-[#EEF1F5] first:border-t-0 align-top">
      <td className="w-[110px] sm:w-[150px] py-2.5 pr-3 text-[10.5px] font-bold uppercase tracking-[1px] text-teton-ui-gray">{k}</td>
      <td className="py-2 leading-relaxed min-w-0 break-words">{children}</td>
    </tr>
  );
}
