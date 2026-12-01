'use client';

/**
 * The deal margin report: two letter-size pages (front: summary; back: detail), made to be scanned. Internal only.
 * The PDF route prints this page with headless Chrome; it also prints from the browser.
 */
import { useMemo, useState } from 'react';
import { SourceChip } from '@/components/catalog/CostBook';
import { COST_DEF, COST_KEYS, formatCost } from '@/lib/margin/costBook';
import type { MarginBasis } from '@/lib/margin/dealMargin';
import { priceBook } from '@/lib/pricing/catalog';
import type { Product } from '@/lib/pricing/catalog';
import type { QuoteDraft } from '@/lib/quote/draft';
import { BASIS_LABEL, dateOf, useDealMargins, type MarginCostBook } from './DealMarginView';
import { BarRow, C, CashChart, CostStack, ExitWaterfall, Tornado, costParts, inputLine, mo, money, pct, readingOf, usd } from './MarginParts';

export function MarginReport({ draft, products, cost, basis, versionNo, by }: { draft: QuoteDraft; products: Product[]; cost: MarginCostBook; basis: MarginBasis; versionNo: number | null; by: string }) {
  const book = useMemo(() => priceBook(products), [products]);
  const r = useDealMargins(draft, book, cost.inputs, basis);
  const [today] = useState(() => new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }));
  const m = r?.all;
  if (!m) return <p className="p-10 text-[14px]">No margin to report: {r ? 'no community has resident monitoring.' : 'the cost book is missing inputs.'}</p>;
  const t = m.total;
  const n = m.communities.length;
  const name = draft.customerName || 'Deal';
  const k = cost.inputs;
  const parts = costParts(t);
  const reading = readingOf(m, k);
  const pcts = m.communities.map((c) => c.marginPct);
  const assumed = COST_KEYS.filter((x) => k[x].source === 'assumption');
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
      <span>{page} / 2</span>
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
        <Foot left={`Estimate from Cost book v${cost.versionNo}: ${COST_KEYS.length - assumed.length} inputs measured, partner list or derived; ${assumed.length} assumptions (back page).`} page={1} />
      </div>

      {/* Back */}
      <div className="mr-page relative mx-auto h-[11in] w-[8.5in] overflow-hidden bg-white px-[0.5in] pt-[0.45in] shadow-lg">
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
        <div className={`mt-4 grid gap-3 ${t.exit ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {t.exit && (
            <div className={box}>
              <h2 className={h2}>If {n > 1 ? 'communities end' : 'it ends'} in the pilot</h2>
              <p className={ps}>Ending at the end of the pilot</p>
              <ExitWaterfall exit={t.exit} />
              <p className={ps}>Fees kept + hardware back cover {pct((t.exit.kept + t.exit.reusable) / (t.exit.sunk + t.exit.removal || 1))} of the sunk cost and removal.</p>
            </div>
          )}
          <div className={box}>
            <h2 className={h2}>At Teton’s target install rates</h2>
            <p className={ps}>
              {inputLine(k, 'targetInstallRoom')}, {inputLine(k, 'targetInstallSensor')} vs partner list {inputLine(k, 'installRoom')}, {inputLine(k, 'installSensor')}
            </p>
            <div className="[&_div]:text-[10px]">
              <BarRow label="Partner list" value={t.labour} max={Math.max(t.labour, t.target.labour)} color={C.s1} />
              <BarRow label="Target" value={t.target.labour} max={Math.max(t.labour, t.target.labour)} color={C.good} />
            </div>
            <p className="mt-2 text-[10px]">
              <b className="text-[14px]">{mo(t.target.recoup)}</b> to recoup{' '}
              {t.recoup != null && t.target.recoup != null && t.recoup - t.target.recoup > 0 && (
                <span className="font-bold" style={{ color: C.good }}>
                  (−{mo(t.recoup - t.target.recoup, '')})
                </span>
              )}
              <br />
              <span className="text-[#6B7380]">Saves {money(t.target.saving)} of installation.</span>
            </p>
          </div>
        </div>
        {/* Its own row, full width: the bars need the room. */}
        <div className={`${box} mt-3`}>
          <h2 className={h2}>What moves time to recoup</h2>
          <p className={ps}>Each input ±20%, the rest unchanged; {t.recoup === 0 ? 'recouped at signing' : `base ${mo(t.recoup, ' months')}`}. Longest bars matter most.</p>
          <Tornado m={m} compact />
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
          {COST_KEYS.map((x) => (
            <div key={x} className="flex items-center justify-between gap-2 border-b border-[#F1EEE7] py-[2px] text-[9px]">
              <span className="min-w-0 truncate text-[#4E5562]">
                {COST_DEF[x].label} <SourceChip s={k[x].source} />
              </span>
              <b className="whitespace-nowrap">{inputLine(k, x)}</b>
            </div>
          ))}
        </div>
        {assumed.length > 0 && (
          <div className="mt-3 rounded-[10px] border border-[#F5D9A8] bg-[#FFFBF1] px-3 py-2">
            <h2 className="text-[10.5px] font-bold">
              Before quoting final: firm up the {assumed.length} {assumed.length === 1 ? 'assumption' : 'assumptions'}
            </h2>
            <p className="mt-0.5 text-[9.5px] text-[#6B7380]">
              {assumed.map((x) => `${COST_DEF[x].label} (${formatCost(x, k[x].value)})`).join(', ')}. {reading[2]?.tone === 'warn' ? reading[2].text : ''}
            </p>
          </div>
        )}
        <Foot left={`Deal quantities from the proposal (scope and fees); unit costs from Cost book v${cost.versionNo}. Teton internal · do not forward.`} page={2} />
      </div>
    </div>
  );
}
