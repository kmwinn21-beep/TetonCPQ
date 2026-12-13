'use client';

/**
 * The price book's readiness panel for a market outside the US: its status (Live or Reference only), the checks that
 * have to pass before deals can be priced in it, a fix for each one, and the Make Live switch.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Collapse } from '@/components/form/fields';
import type { MarketRow } from '@/lib/data/markets';
import type { PriceBookRow } from '@/lib/data/priceBook';
import type { Readiness, ReadinessCheck } from '@/lib/markets/readiness';

type State = Readiness & { status: 'live' | 'reference'; name: string };

export function MarketReadiness({ market, canEdit, canMarkets, stamp, onRows, onStatus, onNotHere, onCosts }: {
  market: MarketRow;
  /** Price book editors: can see the check and use the price fixes. */
  canEdit: boolean;
  /** Admins and RevOps: Make Live, Format…. */
  canMarkets: boolean;
  /** Changes when prices change: the check runs again. */
  stamp?: unknown;
  onRows: (rows: PriceBookRow[]) => void;
  onStatus: (status: 'live' | 'reference') => void;
  /** Show the items with no price in this market. */
  onNotHere: () => void;
  /** Open this market's cost book. */
  onCosts: () => void;
}) {
  const [state, setState] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [why, setWhy] = useState(false);
  const code = market.code;

  useEffect(() => {
    if (!canEdit) return;
    let on = true;
    setErr(null);
    fetch(`/api/markets/${code}`)
      .then((r) => r.json().then((j) => (r.ok ? j : Promise.reject(new Error(j.error ?? 'Could not load the check')))))
      .then((j: { readiness: State }) => on && setState(j.readiness))
      .catch((e: Error) => on && setErr(e.message));
    return () => {
      on = false;
    };
  }, [code, canEdit, stamp]);

  const post = async (path: string, body?: unknown) => {
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch(`/api/markets/${code}/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? 'Something went wrong');
      return j as { readiness: State; rows?: PriceBookRow[] };
    } catch (e) {
      setErr((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const live = (state?.status ?? market.status) === 'live';
  const setLive = async (to: boolean) => {
    if (!to && !confirm(`Make ${market.name} reference only? No new deals can be priced in it.`)) return;
    const j = await post('live', { live: to });
    if (j) (setState(j.readiness), onStatus(j.readiness.status));
  };
  const fixCapex = async () => {
    const j = await post('fix-capex');
    if (j) (setState(j.readiness), j.rows && onRows(j.rows));
  };

  const link = 'text-[12px] font-semibold text-[#2F78C8] hover:underline whitespace-nowrap disabled:opacity-50';
  const action = (c: ReadinessCheck) => {
    if (c.state === 'ok') return null;
    if (c.key === 'prices')
      return (
        <button type="button" className={link} onClick={onNotHere}>
          Fix ›
        </button>
      );
    if (c.key === 'capex')
      return (
        <button type="button" className={link} disabled={busy} onClick={() => confirm(`Mark equipment purchase as not sold in ${market.name}? Items that already have a price keep it.`) && fixCapex()} title="Mark the unpriced equipment purchase items not sold here">
          Fix ›
        </button>
      );
    if (c.key === 'costBook')
      return (
        <button type="button" className={link} onClick={onCosts}>
          Review ›
        </button>
      );
    if (c.key === 'roi')
      return canMarkets ? (
        <Link href={`/settings/markets?market=${market.code}`} className={link}>
          Set ›
        </Link>
      ) : null;
    return null;
  };

  return (
    <div className="mt-4 rounded-[14px] border border-[#E8E4DC] bg-white">
      <div className="flex flex-wrap items-center gap-2.5 px-4 py-3">
        <span className="grid h-6 w-8 place-items-center rounded-[6px] bg-teton-ink text-[11px] font-bold text-white">{code}</span>
        <b className="text-[15px]">{market.name}</b>
        <span className={`inline-flex h-[22px] items-center gap-1.5 rounded-full px-2 text-[11px] font-bold ${live ? 'bg-[#E3F4EA] text-[#23774A]' : 'bg-[#F1EEE8] text-[#5A6270]'}`}>
          <i className={`h-1.5 w-1.5 rounded-full ${live ? 'bg-[#2f9e62]' : 'bg-[#A9ADB4]'}`} />
          {live ? 'Live' : 'Reference only'}
        </span>
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {canMarkets && (
            <Link href="/settings/markets" className="inline-flex h-8 items-center rounded-[9px] border border-[#D5D9DE] bg-white px-3 text-[12.5px] font-semibold hover:bg-[#FBFAF7]">
              Format…
            </Link>
          )}
          {canMarkets &&
            (live ? (
              <button type="button" disabled={busy || !state} onClick={() => setLive(false)} className="h-8 rounded-[9px] border border-[#D5D9DE] bg-white px-3 text-[12.5px] font-semibold hover:bg-[#FBFAF7] disabled:opacity-50">
                Back to reference
              </button>
            ) : (
              <button type="button" disabled={busy || !state?.ready} onClick={() => setLive(true)} title={state && !state.ready ? 'Clear the checks marked ! first' : undefined} className="h-8 rounded-[9px] bg-teton-ink px-3 text-[12.5px] font-semibold text-white disabled:opacity-40">
                Make Live
              </button>
            ))}
        </span>
      </div>
      {err && <p className="mx-4 mb-3 rounded-lg bg-[#FDF0EE] px-3 py-2 text-[12px] text-[#B4442C]">{err}</p>}
      {canEdit && (
        <Collapse open={!!state}>
          <div className="border-t border-[#F1EEE7] px-4 pb-3 pt-2.5">
            <p className="mb-1.5 text-[10px] font-extrabold uppercase tracking-[1.5px] text-[#8A919C]">{live ? `What ${market.name} prices deals with` : `Before ${market.name} can price deals`}</p>
            {state?.checks.map((c) => (
              <div key={c.key} className="grid grid-cols-[20px_minmax(0,1fr)_auto] items-start gap-x-2.5 gap-y-0.5 border-t border-[#F4F1EB] py-2 first-of-type:border-t-0 sm:grid-cols-[20px_190px_minmax(0,1fr)_auto]">
                <span className={`mt-px grid h-[18px] w-[18px] place-items-center rounded-full text-[11px] font-bold ${c.state === 'ok' ? 'bg-[#E3F4EA] text-[#23774A]' : c.state === 'block' ? 'bg-[#FDECEA] text-[#B4232C]' : 'bg-[#FDF1DC] text-[#8A5A00]'}`} aria-label={c.state === 'ok' ? 'Done' : c.state === 'block' ? 'Blocks going Live' : 'To check'}>
                  {c.state === 'ok' ? '✓' : '!'}
                </span>
                <b className="text-[12.5px] font-semibold">{c.label}</b>
                <span className="col-start-2 text-[12.5px] text-[#6B7380] sm:col-start-3">{c.detail}</span>
                <span className="col-start-3 row-start-1 sm:col-start-4">{action(c)}</span>
              </div>
            ))}
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-[#6B7380]">
              <span>Going Live doesn’t touch existing deals: US deals stay in USD.</span>
              <button type="button" aria-expanded={why} onClick={() => setWhy((w) => !w)} className="font-semibold text-[#2F78C8] hover:underline">
                Why a gate?
              </button>
            </div>
            <Collapse open={why}>
              <p className="mt-2 rounded-[10px] bg-[#F7F5F0] px-3 py-2 text-[12px] leading-relaxed text-[#4E5562]">
                Once a market is Live, a rep can send a proposal from it. Missing prices would show up as zeros on a customer’s page. The check makes “ready” visible and blocks only on what would make a wrong proposal.
              </p>
            </Collapse>
          </div>
        </Collapse>
      )}
    </div>
  );
}
