'use client';

/**
 * The deal margin report: two letter-size pages (front: summary; back: detail), made to be scanned. Internal only.
 * The PDF route prints this page with headless Chrome; it also prints from the browser.
 */
import { Fragment, useMemo, useState } from 'react';
import { SourceChip } from '@/components/catalog/CostBook';
import { COST_DEF, COST_KEYS, costValues, formatCost, type CostKey } from '@/lib/margin/costBook';
import { DEAL_INPUT, NO_WHAT_IF, changeCount, changeImpacts, cleanWhatIf, formatValue, whatIfMargins, type DealKey, type WhatIf } from '@/lib/margin/sensitivity';
import type { MarginBasis } from '@/lib/margin/dealMargin';
import { priceBook } from '@/lib/pricing/catalog';
import type { Product } from '@/lib/pricing/catalog';
import type { QuoteDraft } from '@/lib/quote/draft';
import { BASIS_LABEL, dateOf, useDealMargins, type MarginCostBook } from './DealMarginView';
import { BarRow, C, CashChart, CostStack, ExitWaterfall, Tornado, costParts, inputLine, mo, money, pct, readingOf, usd } from './MarginParts';

export function MarginReport({ draft, products, cost, basis, versionNo, by, whatIf = NO_WHAT_IF }: { draft: QuoteDraft; products: Product[]; cost: MarginCostBook; basis: MarginBasis; versionNo: number | null; by: string; /** From Sensitivity: printed as a third page. */ whatIf?: WhatIf }) {
  const book = useMemo(() => priceBook(products), [products]);
  const r = useDealMargins(draft, book, cost.inputs, basis);
  const kv = useMemo(() => costValues(cost.inputs), [cost.inputs]);
  const wi = useMemo(() => cleanWhatIf(whatIf, kv, draft), [whatIf, kv, draft]);
  const nWi = changeCount(wi);
  const wm = useMemo(() => (nWi ? whatIfMargins(draft, book, kv, basis, wi).all : null), [nWi, draft, book, kv, basis, wi]);
  const impacts = useMemo(() => (nWi && r?.all ? changeImpacts(draft, book, kv, basis, wi, r.all) : []), [nWi, r, draft, book, kv, basis, wi]);
  const pages = wm ? 3 : 2;
  const [today] = useState(() => new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }));
  const m = r?.all;
  if (!m) return <p className="p-10 text-[14px]">No margin to report: {r ? 'no community has resident monitoring.' : 'the cost book is missing inputs.'}</p>;
  const t = m.total;
  const n = m.communities.length;
  const name = draft.customerName || 'Deal';
  const k = cost.inputs;
  const parts = costParts(t);
  const reading = readingOf(m, k);
  const assumed = COST_KEYS.filter((x) => k[x].source === 'assumption');
  const pcts = m.communities.map((c) => c.marginPct);
  const recoupMax = Math.max(1, ...m.communities.map((c) => c.recoup ?? 0), t.recoup ?? 0);
  const sti = k.signToInstall.value ?? 0;
  const ver = `${versionNo ? `Proposal v${versionNo}` : 'Current draft'} · Cost book v${cost.versionNo}`;
  const exits = m.communities.map((c) => c.exit?.net).filter((x): x is number => x != null);
  const box = 'rounded-[10px] border border-[#ECE8DF] px-3 py-2.5 avoid-break';
  const h2 = 'text-[11.5px] font-bold';
  const ps = 'mt-0.5 mb-1.5 text-[9.5px] text-[#6B7380]';
  const Hdr = ({ meta }: { meta: React.ReactNode }) => (
    <div className="mb-4 flex items-start justify-between border-b-2 border-[#15181d] pb-2">
      <span className="flex items-center gap-2 text-[14px] font-extrabold">
        <i className="inline-block h-3.5 w-3.5 rounded-[4px] bg-[#15181d]" />
        Teton <span className="rounded-full bg-[#FFF4D6] px-2 py-0.5 text-[8.5px] font-bold tracking-[1px] text-[#8A5A00]">INTERNAL · NOT FOR CUSTOMERS</span>
      </span>
      <span className="text-right text-[9px] leading-snug text-[#6B7380]">{meta}</span>
    </div>
  );
  const Foot = ({ left, page }: { left: string; page: number }) => (
    <div className="absolute bottom-[0.45in] left-[0.5in] right-[0.5in] flex justify-between border-t border-[#ECE8DF] pt-1.5 text-[8.5px] text-[#8A919C]">
      <span>{left}</span>
      <span>
        {page} / {pages}
      </span>
    </div>
  );

  return (
    <div className="margin-report bg-[#e9e7e2] py-6 print:bg-white print:py-0" style={{ fontFamily: 'Inter, system-ui, sans-serif', color: C.ink }}>
      <style>{`@page { size: Letter; margin: 0; } @media print { .mr-page { margin: 0 !important; box-shadow: none !important; } }`}</style>
      {/* Front */}
      <div className="mr-page relative mx-auto mb-6 h-[11in] w-[8.5in] overflow-hidden bg-white px-[0.5in] pt-[0.45in] shadow-lg" style={{ breakAfter: 'page' }}>
        <Hdr
          meta={
            <>
              Deal margin report · {today}
              <br />
              {ver} ({dateOf(cost.publishedAt)}) · {by}
            </>
          }
        />
        <p className="text-[9.5px] font-bold uppercase tracking-[1.6px] text-[#8A919C]">Deal margin · {BASIS_LABEL[basis].toLowerCase()}</p>
        <h1 className="text-[24px] font-extrabold leading-tight">{name}</h1>
        <p className="mt-1 text-[12px] leading-relaxed text-[#4E5562]">
          Earns <b>{money(t.margin)} ({pct(t.marginPct)})</b> over {m.hasPilot ? 'the pilot and term' : 'the term'}. Teton puts in <b>{money(t.netUpfront)}</b> up front, recoups it in <b>{mo(t.recoup, ' months')}</b> of service
          {m.breakEvenMonth != null ? (
            <>
              {' '}
              and is cash-positive by <b>month {m.breakEvenMonth}</b>
            </>
          ) : (
            ' and isn’t cash-positive within the term'
          )}
          . {n} {n === 1 ? 'community' : 'communities'} · {t.apts.toLocaleString()} apartments · {t.beds.toLocaleString()} beds · {t.sensors.toLocaleString()} sensors.
        </p>
        <div className="mt-3 grid grid-cols-5 gap-2">
          <div className="rounded-[10px] bg-[#15181d] px-2.5 py-2 text-white">
            <p className="text-[9px] text-[#B8BEC6]">Margin</p>
            <b className="block text-[17px] font-extrabold text-[#7fe0a8]">{money(t.margin)}</b>
            <small className="text-[8.5px] text-[#B8BEC6]">
              {pct(t.marginPct)} of {money(t.revenue)} revenue
            </small>
          </div>
          {[
            ['Net upfront', money(t.netUpfront), `${money(t.upfront)} cost − ${money(t.oneTime)} fees`],
            ['Contribution / mo', money(t.contribution), `${money(t.recurringMonthly)} fees − ${money(t.runningMonthly)} to run`],
            ['Time to recoup', mo(t.recoup), `${mo(t.recoupNoFees, '')} no one-time fees · ${mo(t.target.recoup, '')} at target install`],
            ['Cash break-even', m.breakEvenMonth == null ? 'Not in term' : `Month ${m.breakEvenMonth}`, `Lowest cash ${money(m.lowest.cash)} (month ${m.lowest.month})`],
          ].map(([l, v, s]) => (
            <div key={l} className="rounded-[10px] border border-[#ECE8DF] px-2.5 py-2">
              <p className="text-[9px] text-[#6B7380]">{l}</p>
              <b className="block text-[17px] font-extrabold">{v}</b>
              <small className="text-[8.5px] leading-tight text-[#6B7380]">{s}</small>
            </div>
          ))}
        </div>
        <div className={`${box} mt-3`}>
          <h2 className={h2}>Cumulative cash, {n === 1 ? m.communities[0].name : `all ${n} communities`}</h2>
          <p className={ps}>
            Months after signing. Install completes {sti} {sti === 1 ? 'month' : 'months'} after signing; fees billed quarterly in advance.
          </p>
          <CashChart m={m} interactive={false} height={210} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className={box}>
            <h2 className={h2}>What it costs to deliver</h2>
            <p className={ps}>
              Upfront {money(t.upfront)} · {usd(t.upfrontPerBed)} per bed
            </p>
            <CostStack t={t} />
            <div className="mt-1 text-[10px] [&_div]:my-1 [&_div]:text-[10px]">
              {parts.map((p) => (
                <BarRow key={p.label} label={p.label} value={p.value} max={parts[0].value} color={p.color} text={`${money(p.value)} · ${Math.round((p.value / (t.upfront || 1)) * 100)}%`} />
              ))}
            </div>
          </div>
          <div className={box}>
            <h2 className={h2}>Revenue and cost over the term</h2>
            <p className={ps}>{m.hasPilot ? 'Pilot period plus the term' : 'Over the term'}</p>
            <div className="[&_div]:text-[10px]">
              <BarRow label="Revenue" value={t.revenue} max={t.revenue} color={C.s1} />
              <BarRow label="Cost" value={t.cost} max={t.revenue} color={C.s4} />
              <BarRow label="Margin" value={Math.max(0, t.margin)} max={t.revenue} color={t.margin >= 0 ? C.good : C.crit} text={money(t.margin)} bold />
            </div>
            <div className="mt-2 border-t border-[#ECE8DF] pt-1.5 text-[10px]">
              <div className="flex justify-between">
                <span>Upfront cost</span>
                <b>{money(t.upfront)}</b>
              </div>
              <div className="flex justify-between" style={{ color: C.good }}>
                <span>− One-time fees received</span>
                <b>{money(-t.oneTime)}</b>
              </div>
              <div className="flex justify-between">
                <b>Net upfront investment</b>
                <b>{money(t.netUpfront)}</b>
              </div>
            </div>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2.5">
          <div className="rounded-[10px] border-l-4 bg-[#F2FAF5] px-2.5 py-2 text-[9.5px]" style={{ borderColor: t.margin >= 0 ? C.good : C.crit }}>
            <b className="block text-[10.5px]">{t.margin >= 0 ? 'Margin' : 'Loses money'}</b>
            {pct(t.marginPct)} overall{n > 1 ? `; each community ${pct(Math.min(...pcts))}–${pct(Math.max(...pcts))}` : ''}.
          </div>
          <div className="rounded-[10px] border-l-4 bg-[#F3F8FE] px-2.5 py-2 text-[9.5px]" style={{ borderColor: C.s1 }}>
            <b className="block text-[10.5px]">{reading[1]?.title ?? 'Costs'}</b>
            {reading[1]?.text}
          </div>
          <div className="rounded-[10px] border-l-4 bg-[#FFF6E5] px-2.5 py-2 text-[9.5px]" style={{ borderColor: C.s4 }}>
            {t.exit ? (
              <>
                <b className="block text-[10.5px]">Pilot exit risk</b>
                {money(t.exit.net)} if {n > 1 ? 'every pilot community ends' : 'it ends'} in the pilot{exits.length > 1 ? ` (${money(Math.min(...exits))} to ${money(Math.max(...exits))} each)` : ''}.
              </>
            ) : (
              <>
                <b className="block text-[10.5px]">{reading[0]?.title}</b>
                {reading[0]?.text}
              </>
            )}
          </div>
        </div>
        <Foot left={`Estimate from Cost book v${cost.versionNo}: ${COST_KEYS.length - assumed.length} inputs measured, partner list or derived; ${assumed.length} assumptions (marked on the back page).`} page={1} />
      </div>

      {/* Back */}
      <div className={`mr-page relative mx-auto h-[11in] w-[8.5in] overflow-hidden bg-white px-[0.5in] pt-[0.45in] shadow-lg ${wm ? 'mb-6' : ''}`} style={wm ? { breakAfter: 'page' } : undefined}>
        <Hdr
          meta={
            <>
              {name} · deal margin detail
              <br />
              {ver}
            </>
          }
        />
        <p className="mb-1.5 text-[9.5px] font-bold uppercase tracking-[1.6px] text-[#8A919C]">By community</p>
        <table className="w-full border-collapse text-[9.5px] tabular-nums">
          <thead>
            <tr className="text-[8px] uppercase tracking-[1px] text-[#8A919C]">
              {['Community', 'Apts', 'Beds', 'Sensors', 'Upfront', 'Per bed', 'Net upfront', 'Contrib. / mo', 'Recoup', 'Margin', ...(t.exit ? ['Ends in pilot'] : [])].map((h, i) => (
                <th key={h} className={`border-b border-[#ECE8DF] px-1 py-1 font-bold ${i === 0 || h === 'Recoup' ? 'text-left' : 'text-right'}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {[...m.communities, t].map((c, i) => {
              const tot = i === m.communities.length;
              const cell = `px-1 ${n > 10 ? 'py-[1px] text-[8.5px]' : 'py-1'} text-right ${tot ? 'border-t border-[#15181d] font-bold' : 'border-b border-[#F1EEE7]'}`;
              return (
                <tr key={i}>
                  <td className={`${cell} !text-left`}>{tot ? "Total" : <b>{c.name}</b>}</td>
                  <td className={cell}>{c.apts.toLocaleString()}</td>
                  <td className={cell}>{c.beds.toLocaleString()}</td>
                  <td className={cell}>{c.sensors.toLocaleString()}</td>
                  <td className={cell}>{usd(c.upfront)}</td>
                  <td className={cell}>{usd(c.upfrontPerBed)}</td>
                  <td className={cell}>{usd(c.netUpfront)}</td>
                  <td className={cell}>{usd(c.contribution)}</td>
                  <td className={`${cell} !text-left whitespace-nowrap`}>
                    <span className="mr-1.5 inline-block h-2 rounded-r-full align-middle" style={{ width: `${((c.recoup ?? recoupMax) / recoupMax) * 60}px`, background: tot ? C.ink : C.s1 }} />
                    {mo(c.recoup)}
                  </td>
                  <td className={cell}>{pct(c.marginPct)}</td>
                  {t.exit && <td className={`${cell} text-[#B4232C]`}>{c.exit ? usd(c.exit.net) : '—'}</td>}
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className={`mt-4 grid gap-3 ${t.exit ? 'grid-cols-2' : 'grid-cols-1'} items-stretch`}>
          {t.exit && (
            <div className={box}>
              <h2 className={h2}>If {n > 1 ? 'communities end' : 'it ends'} in the pilot</h2>
              <p className={ps}>Ending at the end of the pilot</p>
              <ExitWaterfall exit={t.exit} />
              <p className={ps}>Fees kept + hardware back cover {pct((t.exit.kept + t.exit.reusable) / (t.exit.sunk + t.exit.removal || 1))} of the sunk cost and removal.</p>
            </div>
          )}
          {/* Beside the waterfall (or the whole row without it). */}
          <div className={box}>
            <h2 className={h2}>What moves time to recoup</h2>
            <p className={ps}>Each input ±20%, the rest unchanged; {t.recoup === 0 ? 'recouped at signing' : `base ${mo(t.recoup, ' months')}`}. Longest bars matter most.</p>
            <Tornado m={m} compact />
          </div>
        </div>
        <p className="mt-4 mb-1.5 flex flex-wrap items-center gap-1 text-[9.5px] font-bold uppercase tracking-[1.6px] text-[#8A919C]">
          Cost inputs · Cost book v{cost.versionNo} <span className="ml-2 inline-flex gap-1 normal-case tracking-normal">
            <SourceChip s="measured" />
            <SourceChip s="partner" />
            <SourceChip s="derived" />
            <SourceChip s="assumption" />
          </span>
        </p>
        <div className="grid grid-cols-2 gap-x-6 [&_span.rounded-full]:py-0 [&_span.rounded-full]:text-[8.5px]">
          {[0, 1].map((half) => (
            // One grid per column (label · source pill · value), so the pills line up all the way down.
            <div key={half} className="grid grid-cols-[minmax(0,1fr)_auto_auto] content-start text-[9.5px] [&>*]:flex [&>*]:items-center [&>*]:border-b [&>*]:border-[#F1EEE7] [&>*]:py-[5px]">
              {COST_KEYS.filter((_, i) => i % 2 === half).map((x) => (
                <Fragment key={x}>
                  <span className="min-w-0 pr-2 leading-snug text-[#4E5562]">{COST_DEF[x].label}</span>
                  <span className="pr-3">
                    <SourceChip s={k[x].source} />
                  </span>
                  <b className="justify-end whitespace-nowrap">{inputLine(k, x)}</b>
                </Fragment>
              ))}
            </div>
          ))}
        </div>
        <Foot left={`Deal quantities from the proposal (scope and fees); unit costs from Cost book v${cost.versionNo}. Teton internal · do not forward.`} page={2} />
      </div>
      {wm && (
        <div className="mr-page relative mx-auto h-[11in] w-[8.5in] overflow-hidden bg-white px-[0.5in] pt-[0.45in] shadow-lg">
          <Hdr meta={<>{name} · what-if<br />{ver}</>} />
          <p className="text-[9.5px] font-bold uppercase tracking-[1.6px] text-[#8A919C]">What-if · {nWi} {nWi === 1 ? 'change' : 'changes'}</p>
          <h1 className="mt-1 text-[20px] font-extrabold tracking-tight">If {nWi === 1 ? 'this changed' : 'these changed'}</h1>
          <p className="mt-0.5 text-[10.5px] text-[#6B7380]">Worked out in Sensitivity. Nothing was changed in the cost book or the deal; pages 1 and 2 show the deal as it stands.</p>
          <table className="mt-3 w-full border-collapse text-[10px] tabular-nums">
            <thead>
              <tr className="text-[8.5px] uppercase tracking-[1.2px] text-[#8A919C]">
                {['Input', 'From', 'As it stands', 'What-if', 'Time to recoup', 'Margin'].map((h, i) => (
                  <th key={h} className={`border-b border-[#ECE8DF] px-1 py-1 font-bold ${i < 2 ? 'text-left' : 'text-right'}`}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {impacts.map((x) => {
                const isCost = x.side === 'cost';
                const from = isCost ? formatCost(x.key as CostKey, kv[x.key as CostKey]) : formatValue(DEAL_INPUT[x.key as DealKey].kind, DEAL_INPUT[x.key as DealKey].get(draft));
                const to = isCost ? formatCost(x.key as CostKey, wi.cost[x.key as CostKey]!) : formatValue(DEAL_INPUT[x.key as DealKey].kind, wi.deal[x.key as DealKey]!);
                const c = 'border-b border-[#F1EEE7] px-1 py-1.5 text-right';
                return (
                  <tr key={`${x.side}${x.key}`}>
                    <td className={`${c} !text-left font-semibold`}>{x.label}</td>
                    <td className={`${c} !text-left text-[#6B7380]`}>{isCost ? `Cost book (${COST_DEF[x.key as CostKey].unit})` : `Deal (${DEAL_INPUT[x.key as DealKey].unit})`}</td>
                    <td className={c}>{from}</td>
                    <td className={`${c} font-bold`}>{to}</td>
                    {Math.abs(x.recoup ?? 0) < 0.05 && Math.abs(x.margin) < 1 ? (
                      <td colSpan={2} className={`${c} text-[#8A919C]`}>
                        no effect on this deal
                      </td>
                    ) : (
                      <>
                        <td className={c} style={{ color: (x.recoup ?? 0) <= 0 ? C.good : C.crit }}>{x.recoup == null ? '—' : `${x.recoup > 0 ? '+' : x.recoup < 0 ? '−' : ''}${(Math.round(Math.abs(x.recoup) * 10) / 10).toFixed(1)} mo`}</td>
                        <td className={c} style={{ color: x.margin >= 0 ? C.good : C.crit }}>{`${x.margin >= 0 ? '+' : '−'}${money(Math.abs(x.margin))}`}</td>
                      </>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-1 text-[8.5px] text-[#8A919C]">Each change on its own against the deal as it stands. Together they make the figures below.</p>
          <div className="mt-4 grid grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-3">
            <div className={box}>
              <h2 className={h2}>The figures, before and after</h2>
              <table className="mt-1.5 w-full border-collapse text-[10px] tabular-nums">
                <thead>
                  <tr className="text-[8.5px] uppercase tracking-[1.2px] text-[#8A919C]">
                    <th className="border-b border-[#ECE8DF] py-1 text-left font-bold" />
                    <th className="border-b border-[#ECE8DF] py-1 text-right font-bold">As it stands</th>
                    <th className="border-b border-[#ECE8DF] py-1 text-right font-bold">What-if</th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    [
                      ['Margin', money(t.margin), money(wm.total.margin)],
                      ['Margin, share of revenue', pct(t.marginPct), pct(wm.total.marginPct)],
                      ['Revenue', money(t.revenue), money(wm.total.revenue)],
                      ['Cost', money(t.cost), money(wm.total.cost)],
                      ['Net upfront investment', money(t.netUpfront), money(wm.total.netUpfront)],
                      ['Contribution per month', money(t.contribution), money(wm.total.contribution)],
                      ['Time to recoup', mo(t.recoup), mo(wm.total.recoup)],
                      ['Cash break-even', m.breakEvenMonth == null ? 'Not in term' : `Month ${m.breakEvenMonth}`, wm.breakEvenMonth == null ? 'Not in term' : `Month ${wm.breakEvenMonth}`],
                      ['Lowest cash', money(m.lowest.cash), money(wm.lowest.cash)],
                      ...(t.exit && wm.total.exit ? [['If pilots end', money(t.exit.net), money(wm.total.exit.net)]] : []),
                    ] as Array<[string, string, string]>
                  ).map(([l, a, b]) => (
                    <tr key={l}>
                      <td className="border-b border-[#F1EEE7] py-1.5 text-[#4E5562]">{l}</td>
                      <td className="border-b border-[#F1EEE7] py-1.5 text-right text-[#6B7380]">{a}</td>
                      <td className={`border-b border-[#F1EEE7] py-1.5 text-right ${a === b ? '' : 'font-bold'}`}>{b}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className={box}>
              <h2 className={h2}>Cumulative cash</h2>
              <p className={ps}>As it stands (dashed) against the what-if (solid). Months after signing.</p>
              <CashChart m={wm} ghost={m} interactive={false} height={250} />
            </div>
          </div>
          {n > 1 && (
            <table className="mt-4 w-full border-collapse text-[9.5px] tabular-nums">
              <thead>
                <tr className="text-[8.5px] uppercase tracking-[1.2px] text-[#8A919C]">
                  {['Community', 'Net upfront', 'Time to recoup', 'Margin', ...(t.exit ? ['Ends in pilot'] : [])].map((h, i) => (
                    <th key={h} className={`border-b border-[#ECE8DF] px-1 py-1 font-bold ${i ? 'text-right' : 'text-left'}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {[...m.communities.map((c, i) => [c, wm.communities[i]] as const), [t, wm.total] as const].map(([a, b], i) => {
                  const tot = i === n;
                  const c = `px-1 ${n > 10 ? 'py-[1px]' : 'py-1'} text-right ${tot ? 'border-t border-[#15181d] font-bold' : 'border-b border-[#F1EEE7]'}`;
                  const pair = (x: string, y: string) => (x === y ? y : <><s className="mr-1 text-[#A3A9B2]">{x}</s>{y}</>);
                  return (
                    <tr key={i}>
                      <td className={`${c} !text-left`}>{tot ? 'Total' : <b>{a.name}</b>}</td>
                      <td className={c}>{pair(usd(a.netUpfront), usd(b?.netUpfront ?? 0))}</td>
                      <td className={c}>{pair(mo(a.recoup), mo(b?.recoup ?? null))}</td>
                      <td className={c}>{pair(pct(a.marginPct), pct(b?.marginPct ?? 0))}</td>
                      {t.exit && <td className={`${c} text-[#B4232C]`}>{a.exit ? pair(usd(a.exit.net), usd(b?.exit?.net ?? 0)) : '—'}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <Foot left={`What-if worked out in Sensitivity; the cost book (v${cost.versionNo}) and the deal are unchanged. Teton internal · do not forward.`} page={3} />
        </div>
      )}
    </div>
  );
}
