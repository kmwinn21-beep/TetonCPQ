'use client';
import { InternalCostAnalysis, type MarginCostBook } from '@/components/margin/DealMarginView';

/**
 * Results for one quote, in two tabs: Summary (the numbers to tell the prospect) and Check the math (the pricing
 * check, four cases, investment detail, community model detail and the monthly cash flow). Formerly: KPI cards, charts, benefit breakdown, case
 * comparison, opex vs capex, per-community detail and the monthly table.
 *
 * For a saved version, every number shown is the one stored when it was saved.
 * The drill-down is rebuilt from the version's stored inputs; if the engine has
 * changed since and the rebuilt numbers differ, a banner says so.
 */
import { basePackageRows, computeCapex, conversionCreditOf, conversionNoteParts, sensorConversionCreditOf, sensorCreditDiffers, ecallDeviceNote, sensorRows, unitPriceText } from '@/lib/pricing/capex';
import { computeFinish, rangeText } from '@/lib/pricing/finish';
import { capexFor } from '@/lib/quote/outputs';
import { capexCashFlow, capexYear1Traces } from '@/lib/pricing/capexCashFlow';
import { derived, input } from '@/lib/model/trace';
import { year1Figures } from '@/lib/quote/year1';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { runModel, subscriptionTotals, type ModelResult, type RoiCase, type Trace } from '@/lib/model';
import { priceBook, purchaseSold, SKU, type Product } from '@/lib/pricing/catalog';
import { evaluateGuardrails, type GuardrailResult } from '@/lib/pricing/guardrails';
import type { QuoteDraft } from '@/lib/quote/draft';
import { monthLabel, toModelInputs } from '@/lib/quote/toModelInputs';
import type { StoredOutputs, VersionSummary } from '@/lib/data/quotes';
import { count, dateLabel, multiple, pct } from '@/lib/format';
import { useMoney } from '@/components/money';
import { US_MONEY, formatMoney } from '@/lib/money';
import { CumulativeChart, MonthlyBenefitCostChart, type MonthPoint } from './Charts';
import { TraceDrawer } from './TraceDrawer';
import { ImplementationGantt } from '@/components/implementation/ImplementationGantt';
import { pilotPlan } from '@/lib/quote/pilotGoLives';
import { pilotPolicy } from '@/lib/pricing/pilot';
import { isDefaultPlan } from '@/lib/quote/implementationPlan';
import { VersionCompare, type CompareTarget } from './VersionCompare';
import { PricingCheck, downloadPricingCheck } from './PricingCheck';
import { Fold, ResultsSummary, type Headline } from './ResultsSummary';
import { Collapse } from '@/components/form/fields';
import { SegGroup } from '@/components/form/SegGroup';
import { buildPricingCheck } from '@/lib/quote/pricingCheck';
import { buildPriceLines } from '@/lib/pricing/lines';
import { oneTimeTable } from '@/lib/quote/oneTimeTable';

const CASES: RoiCase[] = ['stretch', 'target', 'base', 'underperforming'];
const CASE_LABEL: Record<RoiCase, string> = { stretch: 'Stretch', target: 'Target', base: 'Base', underperforming: 'Underperforming' };
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);

export interface StoredVersion {
  versionNo: number;
  savedAt: string | null;
  note: string | null;
  engineVersion: string | null;
  savedBy?: string | null;
  outputs: StoredOutputs | null;
  guardrails: GuardrailResult | null;
}

interface Props {
  versionId: number | null;
  compare: CompareTarget | null;
  quoteId: number;
  draft: QuoteDraft;
  stored: StoredVersion | null;
  versions: VersionSummary[];
  draftVersionNo: number;
  products: Product[];
  /** The cost book for the internal deal margin (null: not set up). Left out: this person can't see margins. */
  margin?: MarginCostBook | null;
  /** The deal's market outside the US; usd is the leaders-only conversion (rate set in Settings → Markets). */
  market?: { code: string; name: string; currency: string; usd: { rate: number; at: string | null } | null } | null;
}

export function ResultsView({ versionId, compare, quoteId, draft, stored, versions, draftVersionNo, products, margin, market }: Props) {
  const money = useMoney();
  const router = useRouter();
  const book = useMemo(() => priceBook(products), [products]);
  const [open, setOpen] = useState<Trace | null>(null);
  // Summary first, always; Compare versions opens from the header (or straight away when a comparison is picked).
  const [tab, setTab] = useState<'summary' | 'math'>('summary');
  const [compareOpen, setCompareOpen] = useState(false);
  const [costOpen, setCostOpen] = useState(false);
  const closeCost = useCallback(() => setCostOpen(false), []);
  useEffect(() => {
    // A comparison picked from the list (or a shared link with one) opens the panel.
    if (new URLSearchParams(window.location.search).has('compare')) setCompareOpen(true);
  }, []);

  const model = useMemo(() => {
    const inputs = toModelInputs(draft);
    const live = runModel(inputs);
    const capexLive = computeCapex(draft);
    return { inputs, live, capexLive, opex4: subscriptionTotals(inputs, capexLive.ownershipMonths) };
  }, [draft]);
  const { inputs, live, capexLive, opex4 } = model;

  // What to display: the stored numbers for a saved version, live numbers for the draft.
  const out: Omit<ModelResult, 'traces'> = stored?.outputs ?? live;
  const capex = stored?.outputs ? capexFor(stored.outputs, draft) : capexLive;
  const finish = computeFinish(draft);
  const guardrails = stored?.guardrails ?? evaluateGuardrails(draft, book[SKU.platform]?.list, { ble: book[SKU.ecallBle]?.list ?? 10, inovonics: book[SKU.ecallInovonics]?.list ?? 15 }, money, pilotPolicy(book, money.fmt.code));
  const traces = live.traces;
  const drift =
    stored?.outputs &&
    (Math.abs(stored.outputs.kpis.totalInvestment12 - live.kpis.totalInvestment12) > 0.005 ||
      Math.abs(stored.outputs.kpis.netBenefit12 - live.kpis.netBenefit12) > 0.005 ||
      Math.abs(stored.outputs.kpis.runRateAnnualNetBenefit - live.kpis.runRateAnnualNetBenefit) > 0.005);

  const k = out.kpis;
  const cf = out.cashFlow;
  const sel = out.annual[out.roiCase];
  const caseName = CASE_LABEL[out.roiCase];
  const w = k.kpiWindowMonths;
  const start = inputs.schedule.startDate;
  // When the proposal shows the equipment purchase, Year 1, payback and the cash flow follow it (as the proposal does).
  const ccf = draft.presentation !== 'opex' ? capexCashFlow(cf, capex) : null;
  const y1 = year1Figures(draft, { ...out, capex });
  const capexAnnualCost = capex.ownershipMonths > 0 ? capex.ownershipTotal / (capex.ownershipMonths / 12) : 0;
  const capexTraces: Record<string, Trace> = ccf
    ? {
        ...capexYear1Traces(ccf, `Gross benefit, months 1–12 (${caseName} case)`),
        'capex.kpi.runRate': derived('capex.kpi.runRate', 'Stabilized Annual Net Benefit', sel.totals.annualRoi - capexAnnualCost, 'usd', 'Annual gross benefit − annual cost of Teton', [
          input('capex.rr.gross', `Annual gross benefit (${caseName} case)`, sel.totals.annualRoi, 'usd'),
          derived('capex.rr.cost', 'Annual cost of Teton', capexAnnualCost, 'usd', `${capex.ownershipMonths / 12}-year cost of ownership ÷ ${capex.ownershipMonths / 12}`, [input('capex.rr.own', capex.pilotFees ? 'Cost of ownership (equipment + software + renewals + pilot fees)' : 'Cost of ownership (equipment + software + renewals)', capex.ownershipTotal, 'usd')]),
        ]),
      }
    : {};
  const show = (id: string) => {
    const t = traces[id] ?? capexTraces[id];
    if (t) setOpen(t);
  };
  // Implementation plan for pilot sites, from the version's own inputs and go-live months.
  const pilots = pilotPlan(draft, start, cf.communities.map((c) => c.goLiveMonth));
  const [today] = useState(() => new Date().toLocaleDateString('en-CA'));

  const points: MonthPoint[] = cf.months.map((m, i) => ({
    month: m,
    label: monthLabel(start, m),
    gross: cf.grossBenefit[i],
    cost: ccf ? ccf.totalCost[i] : cf.totalCost[i],
    cumulativeDiscounted: ccf ? ccf.cumulativeDiscountedNet[i] : cf.cumulativeDiscountedNet[i],
  }));

  // Pricing check: the version's price lines and figures, rebuilt as inputs → formula → result.
  const priceLines = useMemo(() => buildPriceLines(draft, inputs, book, undefined, money), [draft, inputs, book, money]);
  const oneTime = useMemo(() => oneTimeTable(draft, priceLines), [draft, priceLines]);
  const pcheck = useMemo(
    () =>
      buildPricingCheck({
        draft,
        inputs,
        out,
        capex,
        capexLive: stored?.outputs ? capexLive : undefined,
        lines: priceLines,
        book,
        capexSummary: draft.presentation !== 'opex',
        money: (n, c) => money(n, { cents: c }),
        market: money.fmt.code,
        count,
      }),
    [draft, inputs, out, capex, capexLive, stored, book, priceLines, money],
  );


  // Summary tab: the four headline numbers, each with a line on how to say it, and the secondary returns under them.
  const nComm = inputs.communities.length;
  const payback = ccf ? ccf.discountedPaybackMonth : k.discountedPaybackMonth;
  const stabilized = ccf ? sel.totals.annualRoi - capexAnnualCost : k.runRateAnnualNetBenefit;
  const stabilizedReturn = ccf
    ? capexAnnualCost > 0 ? sel.totals.annualRoi / capexAnnualCost : 0
    : sel.totals.annualRoi - k.runRateAnnualNetBenefit > 0 ? sel.totals.annualRoi / (sel.totals.annualRoi - k.runRateAnnualNetBenefit) : 0;
  // Leaders only: "≈ $184,950 at 1 USD = 10.9 NOK (Dec 1)". Nothing for reps, prospects or US deals.
  const usdHint = (v: number) => {
    if (!market?.usd) return undefined;
    const d = market.usd.at ? new Date(market.usd.at.replace(' ', 'T') + (/Z|[+-]\d\d:?\d\d$/.test(market.usd.at) ? '' : 'Z')) : null;
    const when = d && !Number.isNaN(d.getTime()) ? ` (${d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })})` : '';
    return `≈ ${formatMoney(US_MONEY, v / market.usd.rate)} at 1 USD = ${market.usd.rate} ${market.currency}${when}. Leaders only.`;
  };
  const headlines: Headline[] = [
    {
      id: ccf ? 'capex.kpi.investment' : 'kpi.totalInvestment12',
      label: 'Year 1 investment',
      value: money(ccf ? ccf.investment12 : k.totalInvestment12),
      usd: usdHint(ccf ? ccf.investment12 : k.totalInvestment12),
      say: ccf ? `Equipment, paid at install (software & services, ${money(ccf.running12)} in year 1, is counted in the net benefit)` : `${money(sum(cf.install.slice(0, w)))} one-time${priceLines.some((l) => l.billing === 'one_time' && l.unitNet < 0) ? ' after pilot credits' : ''} + ${money(sum(cf.recurringFees.slice(0, w)))} in monthly fees`,
    },
    { id: ccf ? 'capex.kpi.net' : 'kpi.netBenefit12', label: 'Year 1 net benefit', value: money(ccf ? ccf.net12 : k.netBenefit12), say: 'What they keep after paying Teton in the first 12 months', negative: (ccf ? ccf.net12 : k.netBenefit12) < 0 },
    { id: ccf ? 'capex.kpi.payback' : 'kpi.discountedPaybackMonth', label: 'Discounted payback', value: payback ? `Month ${payback}` : `Beyond month ${k.horizonMonths}`, say: payback ? `Pays for itself in month ${payback} after the contract starts` : `Doesn’t pay back within ${k.horizonMonths} months` },
    { id: ccf ? 'capex.kpi.runRate' : 'kpi.runRateAnnualNetBenefit', label: 'Stabilized annual net benefit', value: money(stabilized), say: nComm === 1 ? 'Every year once the community is live and ramped' : `Every year once all ${nComm} communities are live and ramped`, negative: stabilized < 0 },
  ];
  const secondary = [
    { label: `Gross return per ${money.one} (Year 1)`, value: multiple(ccf ? ccf.grossReturn12 : k.grossReturnPerDollar12) },
    { label: `Stabilized return per ${money.one}`, value: multiple(stabilizedReturn, 1) },
    { label: 'Net benefit per occupied unit', value: `${money(y1.perOccupiedUnitMonth)} / mo` },
    { label: `Net benefit per unit (all ${count(inputs.cfo.portfolioUnits)})`, value: `${money(y1.perUnitMonth)} / mo` },
  ];

  const breakdown: Array<[string, string, string]> = [
    ['annual.residentsRealigned', 'Residents realigned', count(sel.totals.residentsRealigned)],
    ['annual.costlyFallsPrevented', 'Costly falls prevented', count(sel.totals.costlyFallsPrevented)],
    ['annual.fallCostAvoidance', 'Fall cost avoidance', money(sel.totals.fallCostAvoidance)],
    ['annual.revenueFromLosIncrease', 'Revenue from LOS increase', money(sel.totals.revenueFromLosIncrease)],
    ['annual.nightShiftSavings', 'Night shift savings', money(sel.totals.nightShiftSavings)],
    ['annual.moveInImpact', 'Move-in impact', money(sel.totals.moveInImpact)],
    ['annual.recapturedCareRevenue', 'Recaptured care revenue', money(sel.totals.recapturedCareRevenue)],
    ['annual.techReplacement', 'Tech replacement', money(sel.totals.techReplacement)],
    ['annual.totalRevenuePerMonth', 'Total revenue / month', money(sel.totals.totalRevenuePerMonth)],
    ['annual.annualRoi', 'Annual ROI', money(sel.totals.annualRoi)],
  ];

  const comparison: Array<{ id: string; label: string; fmt: (rc: RoiCase) => string }> = [
    { id: 'annual.annualRoi', label: 'Annual ROI', fmt: (rc) => money(out.annual[rc].totals.annualRoi, { compact: true }) },
    { id: 'annual.returnOnCost', label: 'Return on cost', fmt: (rc) => multiple(out.annual[rc].totals.returnOnCost, 1) },
    { id: 'annual.breakevenMonths', label: 'Breakeven', fmt: (rc) => `${out.annual[rc].totals.breakevenMonths.toFixed(1)} months` },
    { id: 'annual.netRevpor', label: 'Net RevPOR (annual)', fmt: (rc) => money(out.annual[rc].totals.netRevpor) },
    { id: 'annual.annualNetNoiImpact', label: 'Annual net NOI impact', fmt: (rc) => money(out.annual[rc].totals.annualNetNoiImpact, { compact: true }) },
    { id: 'annual.valuationImpact', label: `Asset value added (${pct(inputs.valuation.capRate, 1)} cap)`, fmt: (rc) => money(out.annual[rc].totals.valuationImpact, { compact: true }) },
  ];

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <header className="space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Link href={`/quotes/${quoteId}`} className="text-xs text-teton-ui-gray hover:underline">← Inputs</Link>
            <h1 className="text-2xl font-semibold mt-1">{draft.customerName}</h1>
            <p className="text-sm text-teton-ui-gray mt-0.5">
              {stored ? (
                <>Version {stored.versionNo} · saved {dateLabel(stored.savedAt)}{stored.savedBy ? ` by ${stored.savedBy}` : ''}{stored.note ? ` · “${stored.note}”` : ''} · frozen</>
              ) : (
                <>Current draft (v{draftVersionNo}, not saved as a version)</>
              )}
              {guardrails.rung ? ` · ladder rung ${guardrails.rung}` : ''}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn-secondary" aria-expanded={compareOpen} aria-controls="compare-panel" onClick={() => setCompareOpen((o) => !o)}>Compare versions</button>
            <button type="button" className="btn-secondary" onClick={() => downloadPricingCheck(pcheck, draft.customerName, stored ? `Version ${stored.versionNo}` : `Current draft (v${draftVersionNo})`)}>Download workbook</button>
            {margin !== undefined && (
              <button type="button" className="btn-secondary inline-flex items-center gap-1.5 !border-[#F0D9A6] !bg-[#FFF9EC] !text-[#7A4B00] hover:!bg-[#FFF1D2]" aria-haspopup="dialog" onClick={() => setCostOpen(true)}>
                <span aria-hidden="true">🔒</span> Internal Cost Analysis
              </button>
            )}
            {versionId ? (
              <Link href={`/proposal/${versionId}`} className="btn-primary">View proposal (v{stored?.versionNo})</Link>
            ) : versions.length ? (
              <Link href={`/proposal/${versions[0].id}`} className="btn-primary" title="Proposals are made from saved versions">View proposal (v{versions[0].versionNo})</Link>
            ) : (
              <span className="text-xs text-teton-ui-gray max-w-[12rem]">Save a version to create a proposal.</span>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-[12.5px]">
          <label htmlFor="version" className="sr-only">Showing</label>
          <select
            id="version"
            className="input-field w-auto max-w-[16rem] py-1.5 text-sm"
            value={stored ? String(versions.find((v) => v.versionNo === stored.versionNo)?.id ?? '') : 'draft'}
            onChange={(e) => router.push(e.target.value === 'draft' ? `/quotes/${quoteId}/results` : `/quotes/${quoteId}/results?v=${e.target.value}`)}
          >
            <option value="draft">Current draft</option>
            {versions.map((v) => (
              <option key={v.id} value={v.id}>
                v{v.versionNo} · {dateLabel(v.savedAt)}{v.changeNote ? ` · ${v.changeNote}` : ''}
              </option>
            ))}
          </select>
          <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ECE8DF] bg-white px-2.5 text-[#3A3F47]">Case <b className="text-teton-ink font-semibold">{caseName}</b></span>
          <span className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#ECE8DF] bg-white px-2.5 text-[#3A3F47]">Proposal shows <b className="text-teton-ink font-semibold">{draft.presentation === 'both' ? 'Both' : draft.presentation === 'capex' ? 'Equipment purchase' : 'Subscription'}</b></span>
          {(() => {
            const failed = pcheck.checks.filter((c) => !c.ok && !c.warn).length;
            const differs = pcheck.inputs.filter((r) => r.differs).length;
            return (
              <>
                <span className={`inline-flex h-8 items-center rounded-lg px-2.5 font-semibold ${failed ? 'bg-teton-red/30 text-[#9B1C1C]' : 'bg-[#E8F4EC] text-[#2E7D52]'}`}>{failed ? `${failed} ${failed === 1 ? 'check fails' : 'checks fail'}` : '✓ Checks pass'}</span>
                {differs > 0 && <span className="inline-flex h-8 items-center rounded-lg bg-teton-pale-yellow px-2.5 font-semibold text-[#8A5A00]">{differs} {differs === 1 ? 'price differs' : 'prices differ'} from the price book</span>}
                {guardrails.findings.length > 0 && <span className="inline-flex h-8 items-center rounded-lg bg-[#F1EEE8] px-2.5 text-teton-ui-gray">{guardrails.findings.length} pricing {guardrails.findings.length === 1 ? 'note' : 'notes'}</span>}
              </>
            );
          })()}
        </div>
        <Collapse open={compareOpen} id="compare-panel">
          <div className="pt-1">
      <VersionCompare
        currentLabel={stored ? `v${stored.versionNo}` : 'current draft'}
        current={{ inputs: draft, outputs: { ...out, capex } }}
        compare={compare}
        options={versions.filter((v) => v.id !== versionId)}
        onPick={(id) => router.push(`/quotes/${quoteId}/results?${versionId ? `v=${versionId}&` : ''}compare=${id}`)}
      />
          </div>
        </Collapse>
        <SegGroup label="View" className="inline-flex rounded-[10px] bg-[#ECEAE5] p-[3px]" thumbClass="bg-white shadow-sm">
          {(['summary', 'math'] as const).map((t) => (
            <button key={t} type="button" role="radio" aria-checked={tab === t} onClick={() => setTab(t)} className={`relative px-3.5 py-1.5 rounded-lg text-[13.5px] whitespace-nowrap transition-colors duration-200 ${tab === t ? 'text-teton-ink font-semibold' : 'text-[#3A3F47]'}`}>
              {t === 'summary' ? 'Summary' : 'Check the math'}
            </button>
          ))}
        </SegGroup>
      </header>

      {drift && (
        <div className="rounded-lg bg-teton-pale-yellow px-4 py-3 text-sm" role="status">
          This version was saved with engine {stored?.engineVersion ?? 'unknown'}; the model is now {live.engineVersion} and gives different numbers for these inputs.
          The figures on this page are the saved ones. Drill-downs show today’s calculation.
        </div>
      )}

      {tab === 'summary' ? (
        <div key="summary" className="drawer-in">
          <ResultsSummary
            purchase={purchaseSold(book)}
            draft={draft}
            lines={priceLines}
            inPilot={cf.communities.map((c) => c.inPilot)}
            pilotMonths={inputs.schedule.pilotLengthMonths}
            capex={capex}
            opexTotal={opex4.total}
            headlines={headlines}
            secondary={secondary}
            communities={inputs.communities.map((c, i) => ({ name: c.name, goLive: monthLabel(start, cf.communities[i].goLiveMonth), annualBenefit: sel.communities[i].annualRoi }))}
            caseName={caseName}
            show={show}
            folds={
              <>
                <Fold id="fold-value" title="Where the value comes from" sub={`${caseName} case · annual, every community live`}>
<div>
          <p className="text-sm text-teton-ui-gray mb-3">Steady state, every community live. Click a line for its formula.</p>
          <table className="w-full text-sm">
            <tbody>
              {breakdown.map(([id, label, value]) => (
                <tr key={id} className={`border-t border-teton-off-white ${id === 'annual.annualRoi' ? 'font-semibold' : ''}`}>
                  <td className="py-2">
                    <button type="button" className="hover:underline text-left" onClick={() => show(id)}>{label}</button>
                  </td>
                  <td className="py-2 text-right tabular-nums">{value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
                </Fold>
                <Fold id="fold-charts" title="Charts" sub="Benefit vs cost by month · cumulative discounted net benefit">
      <div className="grid gap-6 lg:grid-cols-2">
        <div>
          <h2 className="text-base font-semibold mb-1">Benefit vs cost by month</h2>
          <p className="text-sm text-teton-ui-gray mb-3">Months 1–{k.horizonMonths} from {dateLabel(start)}.</p>
          <MonthlyBenefitCostChart data={points} />
        </div>
        <div>
          <h2 className="text-base font-semibold mb-1">Cumulative discounted net benefit</h2>
          <CumulativeChart data={points} paybackMonth={ccf ? ccf.discountedPaybackMonth : k.discountedPaybackMonth} />
        </div>
      </div>
                </Fold>
                {pilots.length > 0 && (
                  <Fold id="fold-impl" title="Implementation" sub={`${pilots.reduce((n, g) => n + g.names.length, 0)} pilot ${pilots.reduce((n, g) => n + g.names.length, 0) === 1 ? 'community' : 'communities'} · ${pilots[0].schedule.weeksToGoLive} weeks to go-live`}>
<div>
          <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
            <div>
              <p className="text-sm text-teton-ui-gray">
                Pilot sites · {pilots.reduce((n, g) => n + g.names.length, 0)} {pilots.reduce((n, g) => n + g.names.length, 0) === 1 ? 'community' : 'communities'} · {pilots.length}{' '}
                go-live {pilots.length === 1 ? 'date' : 'dates'} · {pilots[0].schedule.weeksToGoLive} weeks from contract start to go-live
              </p>
            </div>
            <span className="badge-gray">{isDefaultPlan(draft.implementationPlan) ? 'Standard stage lengths' : 'Custom stage lengths'}</span>
          </div>
          <div className="overflow-x-auto">
            <div className="min-w-[720px]">
              <ImplementationGantt groups={pilots} today={today} />
            </div>
          </div>
        </div>
                  </Fold>
                )}
              </>
            }
          />
        </div>
      ) : (
        <div key="math" className="space-y-4 drawer-in">
      <PricingCheck defaultOpen check={pcheck} oneTime={oneTime} dealName={draft.customerName} showing={stored ? `Version ${stored.versionNo}` : `Current draft (v${draftVersionNo})`} market={market ?? null} />
          <Fold id="fold-cases" title="All four cases" sub="Every case side by side">
<div className="overflow-x-auto">
          <p className="text-sm text-teton-ui-gray mb-3">Every unit at post-pilot price plus full install, as in the workbook’s breakeven table.</p>
          <table className="w-full text-sm min-w-[520px]">
            <thead>
              <tr className="text-xs text-teton-dark-gray">
                <th className="text-left font-medium py-1.5" />
                {CASES.map((rc) => (
                  <th key={rc} className={`text-right font-medium py-1.5 px-2 ${rc === out.roiCase ? 'bg-teton-pale-purple rounded-t' : ''}`}>{CASE_LABEL[rc]}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {comparison.map((row) => (
                <tr key={row.id} className="border-t border-teton-off-white">
                  <td className="py-2">
                    <button type="button" className="hover:underline text-left" onClick={() => show(row.id)} title={`Formula for the ${caseName} case`}>{row.label}</button>
                  </td>
                  {CASES.map((rc) => (
                    <td key={rc} className={`py-2 px-2 text-right tabular-nums ${rc === out.roiCase ? 'bg-teton-pale-purple font-semibold' : ''}`}>
                      {row.fmt(rc)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
          </Fold>
          <Fold id="fold-invest" title="Subscription or equipment purchase, line by line" sub={`Proposal shows: ${draft.presentation === 'both' ? 'both' : draft.presentation === 'capex' ? 'equipment purchase' : 'subscription'}`}>
      <div>
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3">
          <span className="badge-gray">Proposal shows: {draft.presentation === 'both' ? 'both' : draft.presentation === 'capex' ? 'equipment purchase (capex)' : 'subscription (opex)'}</span>
        </div>
        <div className="grid gap-6 md:grid-cols-2">
          <table className="w-full text-sm">
            <caption className="text-left text-xs font-medium text-teton-dark-gray pb-2">Subscription (opex) over {opex4.months / 12} years · no title transfer</caption>
            <tbody className="tabular-nums">
              <tr className="border-t border-teton-off-white"><td className="py-2">Installation</td><td className="py-2 text-right">{money(opex4.install)}</td></tr>
              <tr className="border-t border-teton-off-white"><td className="py-2">Pilot fees</td><td className="py-2 text-right">{money(opex4.pilotFees)}</td></tr>
              <tr className="border-t border-teton-off-white"><td className="py-2">Subscription, {opex4.months} months after each pilot</td><td className="py-2 text-right">{money(opex4.subscription)}</td></tr>
              <tr className="border-t border-teton-off-white font-semibold"><td className="py-2">Total over {opex4.months / 12} years</td><td className="py-2 text-right">{money(opex4.total)}</td></tr>
            </tbody>
          </table>
          <table className="w-full text-sm">
            <caption className="text-left text-xs font-medium text-teton-dark-gray pb-2">Equipment purchase (capex) · title passes at install</caption>
            <tbody className="tabular-nums">
              {basePackageRows(capex).map((r) => (
                <tr key={r.key} className="border-t border-teton-off-white">
                  <td className="py-2">{r.label}s <span className="text-teton-ui-gray">· {count(r.beds)} beds × {unitPriceText(r, (n) => money(n))}{r.credit ? '*' : ''}</span></td>
                  <td className="py-2 text-right">{money(r.total)}</td>
                </tr>
              ))}
              {(sensorRows(capex).length ? sensorRows(capex) : [{ key: 'none', list: capex.pricing.sensorPrice, credit: 0, perUnit: capex.pricing.sensorPrice, units: 0, total: 0 }]).map((r) => (
                <tr key={r.key} className="border-t border-teton-off-white"><td className="py-2">Additional sensors <span className="text-teton-ui-gray">· {count(r.units)} × {unitPriceText(r, (n) => money(n))}{r.credit ? '*' : ''}</span></td><td className="py-2 text-right">{money(r.total)}</td></tr>
              ))}
              {(capex.items ?? []).filter((x) => x.billing !== 'monthly').map((x) => (
                <tr key={x.sku} className="border-t border-teton-off-white"><td className="py-2">{x.name} <span className="text-teton-ui-gray">· {count(x.qty)} × {money(x.perUnit)}{x.billing === 'years' ? `, again every ${x.everyYears ?? 1} years` : ''}</span></td><td className="py-2 text-right">{money(x.total)}</td></tr>
              ))}
              {(capex.ecallDevices ?? 0) > 0 && (
                <tr className="border-t border-teton-off-white"><td className="py-2">E-Call devices <span className="text-teton-ui-gray">· {ecallDeviceNote(capex, draft.commercial.ecall, money)}</span></td><td className="py-2 text-right">{money(capex.ecallDeviceCost ?? 0)}</td></tr>
              )}
              <tr className="border-t border-teton-off-white font-semibold">
                <td className="py-2"><button type="button" className="hover:underline text-left" onClick={() => setOpen(capexLive.trace)}>One-time equipment cost</button></td>
                <td className="py-2 text-right">{money(capex.equipment)}</td>
              </tr>
              <tr className="border-t border-teton-off-white"><td className="py-2">Software &amp; services <span className="text-teton-ui-gray">· {capex.softwareBilling === 'upfront' ? 'paid upfront' : `${money(capex.softwareMonthly)}/mo × ${capex.ownershipMonths}`}</span></td><td className="py-2 text-right">{money(capex.software)}</td></tr>
              {capex.renewals > 0 && <tr className="border-t border-teton-off-white"><td className="py-2">E-Call renewals within {capex.ownershipMonths / 12} years</td><td className="py-2 text-right">{money(capex.renewals)}</td></tr>}
              {(capex.items ?? []).filter((x) => x.billing === 'monthly').map((x) => (
                <tr key={x.sku} className="border-t border-teton-off-white"><td className="py-2">{x.name} <span className="text-teton-ui-gray">· {money(x.total)}/mo × {capex.ownershipMonths}</span></td><td className="py-2 text-right">{money(x.total * capex.ownershipMonths)}</td></tr>
              ))}
              {(capex.itemsRenewals ?? 0) > 0 && <tr className="border-t border-teton-off-white"><td className="py-2">Item renewals within {capex.ownershipMonths / 12} years</td><td className="py-2 text-right">{money(capex.itemsRenewals ?? 0)}</td></tr>}
              {(capex.pilotFees ?? 0) > 0 && <tr className="border-t border-teton-off-white"><td className="py-2">Pilot fees <span className="text-teton-ui-gray">· pilot communities, before the purchase</span></td><td className="py-2 text-right">{money(capex.pilotFees ?? 0)}</td></tr>}
              <tr className="border-t border-teton-off-white font-semibold"><td className="py-2">{capex.ownershipMonths / 12}-year cost of ownership</td><td className="py-2 text-right">{money(capex.ownershipTotal)}</td></tr>
            </tbody>
          </table>
          {(conversionCreditOf(capex) > 0 || sensorConversionCreditOf(capex) > 0) && (
            <p className="text-xs text-teton-ui-gray mt-1">
              {sensorCreditDiffers(capex)
                ? `*A ${money(conversionCreditOf(capex))} conversion credit has been applied to the per bed Base Package${conversionNoteParts(capex, (n) => money(n)).sensors} (pilot communities).`
                : `*A ${money(conversionCreditOf(capex))} conversion credit has been applied to the per bed Base Package and per additional sensor (pilot communities).`}
            </p>
          )}
        </div>
        {finish.concealed && (
          <p className="text-sm mt-3 rounded-lg bg-teton-almost-white px-3 py-2">
            <span className="font-medium">Concealed installation (optional):</span> {count(finish.rooms)} rooms × {rangeText(finish.netLow, finish.netHigh, money)} after the {money(finish.credit)} standard credit ={' '}
            <span className="font-semibold tabular-nums">{rangeText(finish.totalLow, finish.totalHigh, money)}</span>, pending the site survey. Not included in either total above.
          </p>
        )}
        <p className="text-xs text-teton-ui-gray mt-3">
          About {Math.round(capex.equipmentShare * 100)}% of the equipment-purchase cost is equipment (capital). Over {capex.ownershipMonths / 12} years, the equipment purchase costs {money(Math.abs(opex4.total - capex.ownershipTotal))} {capex.ownershipTotal <= opex4.total ? 'less' : 'more'} than the subscription. The ROI figures use the subscription pricing.
        </p>
      </div>
          </Fold>
          <Fold id="fold-comm" title="Community model detail" sub="Occupied units, ROI start, fees and benefit in the first months">
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[860px]">
          <thead className="text-xs text-teton-dark-gray text-left">
            <tr>
              <th className="font-medium py-1.5">Community</th>
              <th className="font-medium py-1.5 text-right">Units</th>
              <th className="font-medium py-1.5 text-right">Occupied</th>
              <th className="font-medium py-1.5">Go-live</th>
              <th className="font-medium py-1.5 text-right">ROI from</th>
              <th className="font-medium py-1.5 text-right">Annual ROI ({caseName})</th>
              <th className="font-medium py-1.5 text-right">Install</th>
              <th className="font-medium py-1.5 text-right">Fees, mo 1–{w}</th>
              <th className="font-medium py-1.5 text-right">Benefit, mo 1–{w}</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {inputs.communities.map((c, i) => {
              const cc = cf.communities[i];
              return (
                <tr key={i} className="border-t border-teton-off-white">
                  <td className="py-2">{c.name}{cc.inPilot && <span className="badge-green ml-2">pilot</span>}</td>
                  <td className="py-2 text-right">{count(c.units)}</td>
                  <td className="py-2 text-right">{count(sel.drivers[i].totalFalls / (inputs.client.fallsPerResidentYear || 1))}</td>
                  <td className="py-2">{monthLabel(start, cc.goLiveMonth)} (m{cc.goLiveMonth})</td>
                  <td className="py-2 text-right">month {cc.roiStartMonth}</td>
                  <td className="py-2 text-right">{money(sel.communities[i].annualRoi)}</td>
                  <td className="py-2 text-right">{money(cc.installCost)}</td>
                  <td className="py-2 text-right">{money(sum(cc.fees.slice(0, w)))}</td>
                  <td className="py-2 text-right">{money(sum(cc.gross.slice(0, w)))}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
          </Fold>
          <Fold id="fold-cash" title="Monthly cash flow" sub={`Months 1–${k.horizonMonths}`}>
      <div>
        <p className="text-sm text-teton-ui-gray mb-3">The table behind the charts. Scroll sideways for later months.</p>
        <div className="overflow-x-auto">
          <table className="text-xs tabular-nums border-separate border-spacing-0">
            <thead>
              <tr className="text-teton-dark-gray">
                <th className="sticky left-0 bg-white text-left font-medium py-1.5 pr-4 min-w-[190px]">Month</th>
                {cf.months.map((m) => (
                  <th key={m} className="font-medium py-1.5 px-2 text-right whitespace-nowrap">{m}<span className="block font-normal text-teton-ui-gray">{monthLabel(start, m)}</span></th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(
                (ccf
                  ? [
                      ['Equipment (at install)', ccf.equipment],
                      [capex.itemsMonthly ? 'Software & services + monthly items' : 'Software & services', ccf.software],
                      ...(ccf.renewals.some((v) => v) ? [[capex.itemsRenewals ? 'Renewals' : 'E-Call renewals', ccf.renewals] as const] : []),
                      ['Total Teton cost', ccf.totalCost],
                      [`Gross benefit (${caseName})`, cf.grossBenefit],
                      ['Net benefit', ccf.netBenefit],
                      ['Cumulative net', ccf.cumulativeNet],
                      ['Cumulative discounted net', ccf.cumulativeDiscountedNet],
                    ]
                  : [
                      ['Subscription fees', cf.recurringFees],
                      ['One-time install', cf.install],
                      ...(inputs.schedule.includeReimbursement ? [['Reimbursement', cf.reimbursement] as const] : []),
                      ['Total Teton cost', cf.totalCost],
                      [`Gross benefit (${caseName})`, cf.grossBenefit],
                      ['Net benefit', cf.netBenefit],
                      ['Cumulative net', cf.cumulativeNet],
                      ['Cumulative discounted net', cf.cumulativeDiscountedNet],
                    ]) as Array<readonly [string, number[]]>
              ).map(([label, row]) => (
                <tr key={label} className={label.startsWith('Total') || label === 'Net benefit' ? 'font-semibold' : ''}>
                  <th scope="row" className={`sticky left-0 bg-white text-left py-1.5 pr-4 border-t border-teton-off-white ${label.startsWith('Total') || label === 'Net benefit' ? 'font-semibold' : 'font-normal'}`}>{label}</th>
                  {row.map((v, i) => (
                    <td key={i} className="py-1.5 px-2 text-right whitespace-nowrap border-t border-teton-off-white">{money(v)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
          </Fold>
        </div>
      )}

<TraceDrawer trace={open} onClose={() => setOpen(null)} />
      {margin !== undefined && <InternalCostAnalysis open={costOpen} onClose={closeCost} draft={draft} book={book} cost={margin} quoteId={quoteId} versionId={versionId} />}
    </div>
  );
}
