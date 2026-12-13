'use client';

/**
 * Internal Cost Analysis (results page pop-up): the products on the proposal and the deal margin. What the deal costs Teton to deliver, against what it brings in: the
 * five deciding numbers, the cash curve, the cost to deliver, revenue vs cost, the pilot exit, target install rates,
 * what moves time to recoup, a by-community table and the cost inputs with their sources. Never shown to customers.
 */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { Collapse } from '@/components/form/fields';
import { SourceChip } from '@/components/catalog/CostBook';
import { COST_DEF, COST_KEYS, costValues, missingCosts, type CostInputs } from '@/lib/margin/costBook';
import { dealFigures, marginBases, marginOf, type DealMargin, type MarginBasis } from '@/lib/margin/dealMargin';
import type { QuoteDraft } from '@/lib/quote/draft';
import type { PriceBook } from '@/lib/pricing/catalog';
import { proposalProducts, type ProductRow } from '@/lib/margin/products';
import { NO_WHAT_IF, changeCount, cleanWhatIf, whatIfToQuery, type WhatIf } from '@/lib/margin/sensitivity';
import { Sensitivity } from './Sensitivity';
import { BarRow, C, CashChart, CostStack, ExitWaterfall, Tornado, costParts, inputLine, mo, pct, readingOf } from './MarginParts';
import { useMarginMoney } from './MarginParts';
import { useMoney, type Money } from '@/components/money';

export interface MarginCostBook {
  versionNo: number;
  publishedAt: string;
  inputs: CostInputs;
  /** A market outside the US: its own cost book, in its currency. */
  market?: { name: string; currency: string } | null;
}

export const BASIS_LABEL: Record<MarginBasis, string> = { subscription: 'Subscription', purchase: 'Equipment purchase' };

/** The deal's margin, all communities and each one on its own. */
export function useDealMargins(draft: QuoteDraft, book: PriceBook, inputs: CostInputs | null, basis: MarginBasis) {
  return useMemo(() => {
    if (!inputs || missingCosts(inputs).length) return null;
    const k = costValues(inputs);
    const { deals, excluded } = dealFigures(draft, book, basis);
    const all = marginOf(deals, k, basis, excluded);
    if (!all) return { all: null, each: [] as DealMargin[], excluded };
    return { all, each: deals.map((d) => marginOf([d], k, basis)!), excluded };
  }, [draft, book, inputs, basis]);
}

export const dateOf = (iso: string) => {
  const d = new Date(/Z|[+-]\d\d:?\d\d$/.test(iso) ? iso : iso.replace(' ', 'T') + 'Z');
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
};

const moSub = (n: number | null) => (n === 0 ? 'at signing' : mo(n, ''));
const card = 'rounded-[14px] border border-[#ECE8DF] bg-white px-4 py-3.5';
const h3 = 'text-[14px] font-bold';
const ps = 'mt-0.5 mb-2.5 text-[12px] text-[#6B7380]';
const Box = ({ tone, children }: { tone: 'ok' | 'warn'; children: React.ReactNode }) => (
  <div className={`mt-2.5 flex items-start gap-2 rounded-[10px] border px-3 py-2 text-[12.5px] ${tone === 'ok' ? 'border-[#CBEBD7] bg-[#F2FAF5]' : 'border-[#F5D9A8] bg-[#FFF6E5]'}`}>{children}</div>
);

/** The Internal Cost Analysis pop-up (results page, next to Download workbook): the deal's products and its margin. */
export function InternalCostAnalysis({ open, onClose, draft, book, cost, quoteId, versionId }: { open: boolean; onClose: () => void; draft: QuoteDraft; book: PriceBook; cost: MarginCostBook | null; quoteId: number; versionId: number | null }) {
  // Stays mounted while it slides away.
  const [shown, setShown] = useState(open);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    if (open) {
      setShown(true);
      setLeaving(false);
      return;
    }
    if (!shown) return;
    setLeaving(true);
    const t = setTimeout(() => (setShown(false), setLeaving(false)), 200);
    return () => clearTimeout(t);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', key);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', key);
      document.body.style.overflow = overflow;
      prev?.focus?.();
    };
  }, [open, onClose]);

  const bases = marginBases(draft);
  const [basis, setBasis] = useState<MarginBasis>(bases[0]);
  const [scope, setScope] = useState<'all' | number>('all');
  // Sensitivity: a what-if on costs and deal terms, kept while switching back to the analysis (never saved).
  const [mode, setMode] = useState<'analysis' | 'sens'>('analysis');
  const [whatIf, setWhatIf] = useState<WhatIf>(NO_WHAT_IF);
  const [printWhatIf, setPrintWhatIf] = useState(true);
  const r = useDealMargins(draft, book, shown ? cost?.inputs ?? null : null, basis);
  const products = useMemo(() => (shown ? proposalProducts(draft, book, basis) : []), [shown, draft, book, basis]);
  if (!shown) return null;
  const missing = cost ? missingCosts(cost.inputs) : COST_KEYS.slice();
  const all = r?.all ?? null;
  const m = all && scope !== 'all' ? r!.each[scope] ?? all : all;
  const t = m?.total;
  const n = all?.communities.length ?? 0;
  const kNow = cost && !missingCosts(cost.inputs).length ? costValues(cost.inputs) : null;
  const wClean = kNow ? cleanWhatIf(whatIf, kNow, draft) : NO_WHAT_IF;
  const nWhatIf = changeCount(wClean);
  const pdfHref = `/api/quotes/${quoteId}/margin-pdf?basis=${basis}${versionId ? `&v=${versionId}` : ''}${printWhatIf && nWhatIf ? `&${whatIfToQuery(wClean)}` : ''}`;
  const assumptions = cost ? COST_KEYS.filter((k) => cost.inputs[k].source === 'assumption').length : 0;
  const pill = (on: boolean) => `relative z-[1] h-8 px-3 rounded-[8px] text-[12.5px] font-semibold whitespace-nowrap transition-colors duration-200 ${on ? 'text-teton-ink' : 'text-teton-ui-gray'}`;
  const ready = !!(cost && !missing.length && all && m);

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center md:items-center md:p-6" role="dialog" aria-modal="true" aria-labelledby="ica-title">
      <div className={`absolute inset-0 bg-[#15181d]/45 backdrop-blur-[2px] ${leaving ? 'ica-fade-out' : 'ica-fade-in'}`} onClick={onClose} />
      <div className={`relative flex max-h-[94vh] w-full flex-col overflow-hidden rounded-t-[18px] bg-[#FBF8F3] shadow-[0_24px_60px_rgba(0,0,0,.25)] md:max-h-[calc(100vh-48px)] md:max-w-[1180px] md:rounded-[18px] ${leaving ? 'ica-out' : 'ica-in'}`}>
        <div className="flex flex-wrap items-start gap-3 border-b border-[#ECE8DF] bg-white px-4 pb-3 pt-3.5 md:flex-nowrap md:px-5 md:pt-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="ica-title" className="text-[19px] font-bold">
                Internal Cost Analysis
              </h2>
              <span className="badge-yellow">never shown to the customer</span>
            </div>
            {t && (
              <p className="mt-1 text-[12.5px] text-[#6B7380]">
                {draft.customerName || 'This deal'} · {scope === 'all' ? `${n} ${n === 1 ? 'community' : 'communities'}` : all!.communities[scope]?.name} · {t.apts.toLocaleString()} apartments · {t.beds.toLocaleString()} beds · {t.sensors.toLocaleString()} sensors · {BASIS_LABEL[basis].toLowerCase()}
                {all!.excluded.length ? ` · E-Call only, left out: ${all!.excluded.join(', ')}` : ''}
              </p>
            )}
          </div>
          <div className="order-3 flex w-full flex-wrap items-center gap-2 md:order-none md:w-auto md:flex-nowrap">
            {ready && (
              <SegGroup className="relative inline-flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="View">
                <button type="button" role="radio" aria-checked={mode === 'analysis'} onClick={() => setMode('analysis')} className={pill(mode === 'analysis')}>
                  Analysis
                </button>
                <button type="button" role="radio" aria-checked={mode === 'sens'} onClick={() => setMode('sens')} className={`${pill(mode === 'sens')} inline-flex items-center gap-1.5`}>
                  Sensitivity
                  {nWhatIf > 0 && <span className="h-[7px] w-[7px] rounded-full bg-[#F2A93B]" aria-label={`${nWhatIf} changed`} />}
                </button>
              </SegGroup>
            )}
            {ready && n > 1 && (
              <SegGroup className="relative inline-flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="Communities">
                <button type="button" role="radio" aria-checked={scope === 'all'} onClick={() => setScope('all')} className={pill(scope === 'all')}>
                  All {n}
                </button>
                <button type="button" role="radio" aria-checked={scope !== 'all'} onClick={() => setScope(scope === 'all' ? 0 : scope)} className={pill(scope !== 'all')}>
                  By community
                </button>
              </SegGroup>
            )}
            {ready && scope !== 'all' && (
              <select value={scope} onChange={(e) => setScope(Number(e.target.value))} className="h-9 max-w-[180px] rounded-[10px] border border-[#D5D9DE] bg-white px-2 text-[12.5px] font-semibold" aria-label="Community">
                {all!.communities.map((c, i) => (
                  <option key={i} value={i}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
            {bases.length > 1 && (
              <SegGroup className="relative inline-flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="Basis">
                {bases.map((b) => (
                  <button key={b} type="button" role="radio" aria-checked={basis === b} onClick={() => (setBasis(b), setScope('all'), setWhatIf(NO_WHAT_IF))} className={pill(basis === b)}>
                    {BASIS_LABEL[b]}
                  </button>
                ))}
              </SegGroup>
            )}
            {ready && (
              <PdfButton href={pdfHref} />
            )}
          </div>
          <button ref={closeRef} type="button" aria-label="Close" onClick={onClose} className="grid h-[34px] w-[34px] flex-none place-items-center rounded-[10px] border border-[#E4E0D6] bg-white text-[#6B7380] hover:bg-[#FBFAF7]">
            ✕
          </button>
        </div>
        <div className="overflow-y-auto px-4 pb-6 pt-4 md:px-5">
          {mode === 'analysis' && <Products rows={products} basis={basis} />}
          {!cost || missing.length ? (
            <div className="rounded-[12px] border border-[#F5D9A8] bg-[#FFF6E5] px-4 py-3 text-[13px] text-[#7A4B00]">
              <b>{cost ? `The cost book is missing ${missing.length} ${missing.length === 1 ? 'input' : 'inputs'}.` : 'The cost book isn’t set up yet.'}</b> The margin needs all {COST_KEYS.length} costs to deliver
              {cost ? ` (${missing.map((k) => COST_DEF[k].label).slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''})` : ''}.{' '}
              <Link href="/catalog?area=costs" className="font-semibold text-[#2F78C8] underline-offset-2 hover:underline">
                Open the cost book in the price book →
              </Link>
            </div>
          ) : !all || !m ? (
            <p className="text-[13px] text-teton-dark-gray">No community has resident monitoring, so there’s no margin to show{r?.excluded.length ? ` (E-Call only: ${r.excluded.join(', ')})` : ''}.</p>
          ) : (
            mode === 'sens' ? (
              <Sensitivity draft={draft} book={book} cost={cost} basis={basis} base={{ all, each: r!.each }} scope={scope} whatIf={whatIf} setWhatIf={setWhatIf} print={printWhatIf} setPrint={setPrintWhatIf} />
            ) : (
              <Body m={m} all={all} scope={scope} setScope={setScope} cost={cost} assumptions={assumptions} />
            )
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * The PDF report button. The report takes a while to print, so the button fetches it itself and shows a spinner
 * until the file is handed to the browser to save. If fetching fails, it falls back to opening the link.
 */
function PdfButton({ href }: { href: string }) {
  const [busy, setBusy] = useState(false);
  const download = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(href);
      if (!res.ok) throw new Error(`PDF ${res.status}`);
      const blob = await res.blob();
      const cd = res.headers.get('content-disposition') ?? '';
      const name = decodeURIComponent(/filename\*=UTF-8''([^;]+)/i.exec(cd)?.[1] ?? '') || /filename="([^"]+)"/i.exec(cd)?.[1] || 'Teton deal margin (internal).pdf';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch {
      window.location.href = href;
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      onClick={() => void download()}
      aria-busy={busy}
      title={busy ? 'Preparing the PDF…' : 'Download the PDF report'}
      className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[10px] border border-[#D5D9DE] bg-white px-3 text-[12.5px] font-semibold transition-colors duration-200 hover:bg-teton-almost-white ${busy ? 'cursor-progress' : ''}`}
    >
      {busy ? (
        <svg className="h-3.5 w-3.5 animate-spin motion-reduce:[animation-duration:1.6s]" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".2" strokeWidth="3" />
          <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      ) : (
        <span aria-hidden="true">⤓</span>
      )}
      PDF report
    </button>
  );
}

const BILLING: Record<ProductRow['billing'], [string, string]> = { monthly: ['Monthly', 'bg-[#E9F0FC] text-[#2F78C8]'], one_time: ['One-time', 'bg-[#F1EEE8] text-[#4E5562]'], renewal: ['Renewal', 'bg-[#EFEAFC] text-[#6E5BD0]'] };
/** "$12" or "$12–$15" in the deal's money. */
const unitPriceOf = (m: Money) => (u: number[]) => (u.length ? (u.length > 1 ? `${m(u[0], { cents: 'auto' })}–${m(u[u.length - 1], { cents: 'auto' })}` : m(u[0], { cents: 'auto' })) : '—');

/** Products on this proposal, with their SKUs (names are the price book's display names). */
function Products({ rows, basis }: { rows: ProductRow[]; basis: MarginBasis }) {
  const { money, whole } = useMarginMoney();
  const unitPrice = unitPriceOf(useMoney());
  const total = rows.reduce((s, r) => s + r.total, 0);
  const th = 'border-b border-[#ECE8DF] px-2 py-1.5 text-[10px] font-bold uppercase tracking-[1.2px] text-[#8A919C]';
  const td = 'whitespace-nowrap border-b border-[#F1EEE7] px-2 py-2 align-top';
  return (
    <div className={`${card} mb-3`}>
      <div className="mb-2 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className={h3}>Products on this proposal</h3>
          <p className="mt-0.5 text-[12px] text-[#6B7380]">
            {rows.length} {rows.length === 1 ? 'product' : 'products'} · what the margin below is worked out from. Names are the price book’s display names.
          </p>
        </div>
        <span className="whitespace-nowrap text-[18px] font-extrabold tabular-nums">
          {whole(total)} <small className="text-[11.5px] font-medium text-[#6B7380]">{basis === 'purchase' ? 'over the ownership period' : 'over the pilot and term'}</small>
        </span>
      </div>
      {rows.length ? (
        <div className="-mx-4 overflow-x-auto px-4">
          <table className="w-full min-w-[760px] border-collapse text-[12.5px] tabular-nums">
            <thead>
              <tr>
                <th className={`${th} text-left`}>Product</th>
                <th className={`${th} text-left`}>SKU</th>
                <th className={`${th} text-left`}>Item code</th>
                <th className={`${th} text-left`}>Billing</th>
                <th className={`${th} text-right`}>Communities</th>
                <th className={`${th} text-right`}>Qty</th>
                <th className={`${th} text-right`}>Unit price</th>
                <th className={`${th} text-right`}>{basis === 'purchase' ? 'Total' : 'Total over term'}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={`${r.sku}|${r.billing}`}>
                  <td className={td}>
                    <b>{r.name}</b>
                  </td>
                  <td className={td}>
                    <code className="rounded-md bg-[#F4F2EE] px-1.5 py-0.5 font-mono text-[11.5px] font-semibold text-[#3A3F47]">{r.sku}</code>
                  </td>
                  <td className={`${td} text-[#8A919C]`}>{r.itemCode ?? '—'}</td>
                  <td className={td}>
                    <span className={`inline-block rounded-full px-2 py-px text-[10.5px] font-bold ${BILLING[r.billing][1]}`}>{BILLING[r.billing][0]}</span>
                  </td>
                  <td className={`${td} text-right`}>{r.communities}</td>
                  <td className={`${td} text-right`}>{r.qty.toLocaleString()}</td>
                  <td className={`${td} text-right`}>
                    {unitPrice(r.units)}
                    {r.billing === 'monthly' && r.units.length > 0 && <span className="text-[#8A919C]"> / mo</span>}
                    {r.units.length > 1 && <div className="text-[10.5px] text-[#8A919C]">{basis === 'purchase' ? 'varies by community' : 'pilot and term rates'}</div>}
                  </td>
                  <td className={`${td} text-right`}>
                    <b>{whole(r.total)}</b>
                  </td>
                </tr>
              ))}
              <tr className="font-bold">
                <td colSpan={7} className="border-t border-[#15181d] px-2 py-2">
                  Total
                </td>
                <td className="border-t border-[#15181d] px-2 py-2 text-right">{whole(total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-[12.5px] text-[#6B7380]">No products priced yet.</p>
      )}
    </div>
  );
}

function Body({ m, all, scope, setScope, cost, assumptions }: { m: DealMargin; all: DealMargin; scope: 'all' | number; setScope: (s: 'all' | number) => void; cost: MarginCostBook; assumptions: number }) {
  const { money, whole } = useMarginMoney();
  const mf = useMoney().fmt;
  const t = m.total;
  const n = all.communities.length;
  const parts = costParts(t);
  const reading = readingOf(m, cost.inputs, { money, whole });
  const pcts = all.communities.map((c) => c.marginPct);
  const minC = all.communities[pcts.indexOf(Math.min(...pcts))];
  const maxC = all.communities[pcts.indexOf(Math.max(...pcts))];
  const recoupMax = Math.max(1, ...all.communities.map((c) => c.recoup ?? 0), all.total.recoup ?? 0);
  const k = cost.inputs;
  const allLabel = n === 1 ? all.communities[0].name : `All ${n} communities`;
  const sti = k.signToInstall.value ?? 0;

  return (
    <div>
      <p className="inline-flex flex-wrap items-center gap-1.5 rounded-full bg-[#F4F2EE] px-2.5 py-1 text-[11.5px] text-[#6B7380]">
        {cost.market ? `From the ${cost.market.name} cost book, in ${cost.market.currency}. ` : ''}Costs from <b className="text-teton-ink">Cost book v{cost.versionNo}</b> · effective {dateOf(cost.publishedAt)} · {assumptions} {assumptions === 1 ? 'assumption' : 'assumptions'}
        <Link href="/catalog?area=costs" className="font-semibold text-[#2F78C8]">
          Open in price book →
        </Link>
      </p>

      {/* The five numbers that decide a deal */}
      <div className="mt-3.5 grid grid-cols-2 gap-2.5 lg:grid-cols-5">
        <div className="col-span-2 rounded-[14px] bg-[#15181d] px-4 py-3 text-white lg:col-span-1">
          <p className="text-[11.5px] text-[#B8BEC6]">Margin over {m.hasPilot ? 'the pilot and term' : 'the term'}</p>
          <b className="mt-1 block text-[24px] font-extrabold tracking-tight text-[#7fe0a8]">{money(t.margin)}</b>
          <small className="block text-[11.5px] text-[#B8BEC6]">
            <i className="not-italic font-bold text-white">{pct(t.marginPct)}</i> of {money(t.revenue)} revenue · cost {money(t.cost)}
          </small>
        </div>
        <Kpi label="Net upfront investment" value={money(t.netUpfront)} sub={<>{money(t.upfront)} to deliver − <i className="not-italic font-bold text-teton-ink">{money(t.oneTime)}</i> one-time fees</>} />
        <Kpi label="Contribution per month" value={money(t.contribution)} sub={<>{money(t.recurringMonthly)} fees − <i className="not-italic font-bold text-teton-ink">{money(t.runningMonthly)}</i> cloud &amp; support</>} />
        <Kpi label="Time to recoup" value={mo(t.recoup)} sub={<>{moSub(t.recoupNoFees)} with no one-time fees · <i className="not-italic font-bold text-teton-ink">{moSub(t.target.recoup)}</i> at target install rates</>} />
        <Kpi label="Cash break-even" value={m.breakEvenMonth == null ? 'Not in term' : `Month ${m.breakEvenMonth}`} sub={<>after signing · lowest cash <i className="not-italic font-bold text-teton-ink">{money(m.lowest.cash)}</i> (month {m.lowest.month})</>} />
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className={card}>
          <h3 className={h3}>Cumulative cash, {scope === 'all' ? allLabel.toLowerCase().replace(/^all/, 'all') : all.communities[scope as number]?.name}</h3>
          <p className={ps}>
            Months after signing. Install completes {sti} {sti === 1 ? 'month' : 'months'} after signing; recurring fees are billed quarterly in advance.
          </p>
          <CashChart m={m} />
        </div>
        <div className={card}>
          <h3 className={h3}>What it costs to deliver</h3>
          <p className={ps}>
            Upfront cost {money(t.upfront)} · {whole(t.upfrontPerBed)} per bed
          </p>
          <CostStack t={t} />
          <div className="mt-2">
            {parts.map((p) => (
              <BarRow
                key={p.label}
                label={
                  <span className="whitespace-nowrap">
                    <i className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm align-[-1px]" style={{ background: p.color }} />
                    {p.label}
                  </span>
                }
                value={p.value}
                max={parts[0].value}
                color={p.color}
                text={
                  <>
                    {money(p.value)} <span className="font-normal text-[#8A919C]">{Math.round((p.value / (t.upfront || 1)) * 100)}%</span>
                  </>
                }
              />
            ))}
          </div>
          <div className="mt-2 border-t border-[#ECE8DF] pt-2 text-[12.5px]">
            <Line l="Upfront cost" v={money(t.upfront)} />
            <Line l="− One-time fees received" v={money(-t.oneTime)} good />
            <Line l={<b>Net upfront investment</b>} v={<b>{money(t.netUpfront)}</b>} />
          </div>
        </div>
      </div>

      <div className={`mt-3 grid gap-3 ${t.exit ? 'lg:grid-cols-3' : 'lg:grid-cols-2'}`}>
        <div className={card}>
          <h3 className={h3}>Revenue and cost over the term</h3>
          <p className={ps}>{m.hasPilot ? 'Pilot period plus the term' : 'Over the term'}</p>
          <BarRow label="Revenue" value={t.revenue} max={t.revenue} color={C.s1} />
          <BarRow label="Cost" value={t.cost} max={t.revenue} color={C.s4} />
          <BarRow label="Margin" value={Math.max(0, t.margin)} max={t.revenue} color={t.margin >= 0 ? C.good : C.crit} text={money(t.margin)} bold />
          <Box tone={t.margin >= 0 ? 'ok' : 'warn'}>
            {t.margin >= 0 ? '✓' : '⚠'}{' '}
            <span>
              <b>{pct(t.marginPct)} margin.</b>
              {scope === 'all' && n > 1 ? ` Each community lands between ${pct(minC.marginPct)} (${minC.name}) and ${pct(maxC.marginPct)} (${maxC.name}).` : ''}
            </span>
          </Box>
        </div>
        {t.exit && (
          <div className={card}>
            <h3 className={h3}>If {scope === 'all' && n > 1 ? 'communities end' : 'it ends'} in the pilot</h3>
            <p className={ps}>{scope === 'all' && n > 1 ? 'Every pilot community ending at the end of the pilot period' : 'Ending at the end of the pilot period'}</p>
            <ExitWaterfall exit={t.exit} />
            <Box tone="warn">
              ⚠{' '}
              <span>
                <b>{money(t.exit.net)}</b> if {scope === 'all' && n > 1 ? 'all pilot communities end' : 'it ends'}. Fees kept and reusable hardware cover {pct((t.exit.kept + t.exit.reusable) / (t.exit.sunk + t.exit.removal || 1))} of the sunk cost and removal.
              </span>
            </Box>
          </div>
        )}
        <div className={card}>
          <h3 className={h3}>At Teton’s target install rates</h3>
          <p className={ps}>
            {inputLine(k, 'targetInstallRoom', mf)} and {inputLine(k, 'targetInstallSensor', mf)}, against the partner list ({inputLine(k, 'installRoom', mf)} and {inputLine(k, 'installSensor', mf)})
          </p>
          <BarRow label="Partner list" value={t.labour} max={Math.max(t.labour, t.target.labour)} color={C.s1} />
          <BarRow label="Target rates" value={t.target.labour} max={Math.max(t.labour, t.target.labour)} color={C.good} />
          <div className="my-1.5 grid grid-cols-[minmax(84px,auto)_minmax(0,1fr)_72px] items-center gap-2.5 text-[12.5px]">
            <span>Time to recoup</span>
            <span>
              {mo(t.recoup, '')} → <b>{mo(t.target.recoup, ' months')}</b>
            </span>
            <span className="text-right font-semibold" style={{ color: C.good }}>
              {t.recoup != null && t.target.recoup != null && t.recoup - t.target.recoup > 0 ? `−${mo(t.recoup - t.target.recoup)}` : '—'}
            </span>
          </div>
          <Box tone="ok">
            ↗ <span>Saves <b>{money(t.target.saving)}</b> of installation.</span>
          </Box>
        </div>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className={card}>
          <h3 className={h3}>What moves time to recoup</h3>
          <p className={ps}>Each cost or price 20% lower / higher, the rest unchanged. {t.recoup === 0 ? 'Recouped at signing.' : `Base: ${mo(t.recoup, ' months')}.`} Longest bars matter most.</p>
          <Tornado m={m} />
        </div>
        <div className={card}>
          <h3 className={h3}>Reading it</h3>
          <p className={ps}>What matters most for this deal</p>
          {reading.map((x, i) => (
            <Box key={i} tone={x.tone}>
              <b>{i + 1}</b>
              <span>
                <b>{x.title}</b> {x.text}
              </span>
            </Box>
          ))}
        </div>
      </div>

      {n > 1 && (
        <div className={`${card} mt-3`}>
          <h3 className={h3}>By community</h3>
          <p className={ps}>Bars: time to recoup (months of service), on one scale. Click a row to see that community on its own.</p>
          <div className="-mx-4 overflow-x-auto px-4">
            <table className="w-full min-w-[860px] border-collapse text-[12.5px] tabular-nums">
              <thead>
                <tr className="text-[10px] uppercase tracking-[1.2px] text-[#8A919C]">
                  {['Community', 'Apts', 'Beds', 'Sensors', 'Upfront cost', 'Per bed', 'Net upfront', 'Contribution / mo', 'Time to recoup', 'Margin', ...(all.total.exit ? ['If it ends in pilot'] : [])].map((h, i) => (
                    <th key={h} className={`border-b border-[#ECE8DF] px-2 py-1.5 font-bold ${i === 0 || h === 'Time to recoup' ? 'text-left' : 'text-right'}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...all.communities.map((c, i) => ({ c, i })), { c: all.total, i: -1 }].map(({ c, i }) => (
                  <tr key={i} onClick={() => i >= 0 && setScope(i)} className={`${i < 0 ? 'font-bold [&>td]:border-t [&>td]:border-t-[#15181d]' : 'cursor-pointer hover:bg-[#FBFAF7]'} ${scope === i ? 'bg-[#F3F8FE]' : ''}`}>
                    <td className="border-b border-[#F1EEE7] px-2 py-2 text-left">{i < 0 ? 'Total' : <b>{c.name}</b>}</td>
                    <td className="border-b border-[#F1EEE7] px-2 text-right">{c.apts.toLocaleString()}</td>
                    <td className="border-b border-[#F1EEE7] px-2 text-right">{c.beds.toLocaleString()}</td>
                    <td className="border-b border-[#F1EEE7] px-2 text-right">{c.sensors.toLocaleString()}</td>
                    <td className="border-b border-[#F1EEE7] px-2 text-right">{whole(c.upfront)}</td>
                    <td className="border-b border-[#F1EEE7] px-2 text-right">{whole(c.upfrontPerBed)}</td>
                    <td className="border-b border-[#F1EEE7] px-2 text-right">{whole(c.netUpfront)}</td>
                    <td className="border-b border-[#F1EEE7] px-2 text-right">{whole(c.contribution)}</td>
                    <td className="border-b border-[#F1EEE7] px-2 text-left whitespace-nowrap">
                      <span className="mr-2 inline-block h-2.5 rounded-r-full align-middle" style={{ width: `${((c.recoup ?? recoupMax) / recoupMax) * 90}px`, background: i < 0 ? C.ink : C.s1 }} />
                      {mo(c.recoup)}
                    </td>
                    <td className="border-b border-[#F1EEE7] px-2 text-right">{pct(c.marginPct)}</td>
                    {all.total.exit && <td className="border-b border-[#F1EEE7] px-2 text-right text-[#B4232C]">{c.exit ? whole(c.exit.net) : '—'}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <Inputs inputs={k} />
    </div>
  );
}

function Inputs({ inputs }: { inputs: CostInputs }) {
  const mf = useMoney().fmt;
  const [open, setOpen] = useState(true);
  const assumed = COST_KEYS.filter((k) => inputs[k].source === 'assumption').length;
  return (
    <div className={`${card} mt-3`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-2 text-left">
        <span className={`inline-block text-teton-ui-gray transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}>▸</span>
        <span className={h3}>Inputs and where they come from</span>
      </button>
      <Collapse open={open}>
        <p className={`${ps} mt-2 flex flex-wrap items-center gap-1`}>
          <SourceChip s="measured" /> <SourceChip s="partner" /> <SourceChip s="derived" /> <SourceChip s="assumption" /> · {assumed} of {COST_KEYS.length} inputs are assumptions. They’re the ones to firm up before the price is final.
        </p>
        <div className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
          {COST_KEYS.map((k) => (
            <div key={k} className="flex items-center justify-between gap-2 border-b border-[#F1EEE7] py-1.5 text-[12.5px]" title={inputs[k].basis || undefined}>
              <span className="min-w-0 text-[#6B7380]">
                {COST_DEF[k].label} <SourceChip s={inputs[k].source} />
              </span>
              <b className="whitespace-nowrap font-semibold">{inputLine(inputs, k, mf)}</b>
            </div>
          ))}
        </div>
      </Collapse>
    </div>
  );
}

function Kpi({ label, value, sub }: { label: string; value: React.ReactNode; sub: React.ReactNode }) {
  return (
    <div className="rounded-[14px] border border-[#ECE8DF] bg-white px-4 py-3">
      <p className="text-[11.5px] text-[#6B7380]">{label}</p>
      <b className="mt-1 block text-[22px] font-extrabold tracking-tight">{value}</b>
      <small className="block text-[11.5px] text-[#6B7380]">{sub}</small>
    </div>
  );
}

const Line = ({ l, v, good }: { l: React.ReactNode; v: React.ReactNode; good?: boolean }) => (
  <div className="flex justify-between py-0.5" style={good ? { color: C.good } : undefined}>
    <span>{l}</span>
    <span className="tabular-nums font-semibold">{v}</span>
  </div>
);
