/**
 * The internal deal margin: what a deal costs Teton to deliver, against what it bills. The same calculation as the
 * pricing workbook's "Cost analysis" sheet: per community, the upfront cost (hardware, freight, installation labour,
 * survey, travel), the one-time fees received, recurring fees and running costs per month, time to recoup, revenue,
 * cost and margin over the pilot and term, what's lost if a community ends in the pilot, installation at Teton's
 * target rates, the month-by-month cash, and how much each input moves the time to recoup.
 *
 * The cost book covers Resident Monitoring delivery (compute units, sensors, installation). Communities with E-Call
 * only are left out of the cost (and said so).
 */
import { communitySchedule } from '@/lib/model/cashflow';
import { annualForCase } from '@/lib/model/annual';
import { buildPriceLines, type PriceLine } from '@/lib/pricing/lines';
import { computeCapex } from '@/lib/pricing/capex';
import { POLICY, type PriceBook } from '@/lib/pricing/catalog';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { monitors, scopeOf, type QuoteDraft } from '@/lib/quote/draft';
import { caSensorScope, communityEdges } from '@/lib/quote/roomTypes';
import type { CostKey } from './costBook';

export type Costs = Record<CostKey, number>;
export type MarginBasis = 'subscription' | 'purchase';

/** One community's deal figures (from the deal) and schedule (model months). */
export interface CommunityDeal {
  name: string;
  apts: number;
  beds: number;
  sensors: number;
  /** One-time fees received, after credits. */
  oneTime: number;
  /** Model month the one-time fees are billed. */
  oneTimeMonth: number;
  /** Recurring fees billed each month (model month → amount). */
  revenueByMonth: Record<number, number>;
  goLiveMonth: number;
  /** First month after the pilot (= goLiveMonth without a pilot). */
  firstPostPilotMonth: number;
  /** Last month of service (pilot + term). */
  endMonth: number;
  inPilot: boolean;
  /** Customer owns the hardware (equipment purchase): nothing to take back. */
  customerOwnsHardware: boolean;
}

export interface CommunityMargin {
  name: string;
  apts: number;
  beds: number;
  sensors: number;
  computeHw: number;
  sensorHw: number;
  freight: number;
  labour: number;
  survey: number;
  travel: number;
  upfront: number;
  upfrontPerBed: number;
  oneTime: number;
  netUpfront: number;
  recurringMonthly: number;
  runningMonthly: number;
  contribution: number;
  /** Months of service to recoup the net upfront (null: never, contribution ≤ 0). */
  recoup: number | null;
  recoupNoFees: number | null;
  monthsLive: number;
  revenue: number;
  cost: number;
  margin: number;
  marginPct: number;
  /** If it ends at the end of the pilot (null: not in a pilot). */
  exit: { sunk: number; removal: number; kept: number; reusable: number; net: number } | null;
  target: { labour: number; saving: number; recoup: number | null };
}

export interface DealMargin {
  basis: MarginBasis;
  communities: CommunityMargin[];
  /** Communities left out (E-Call only: the cost book doesn't cover E-Call delivery). */
  excluded: string[];
  total: CommunityMargin;
  /** Month after signing → cash out, cash in, running total. */
  cash: Array<{ month: number; out: number; in: number; cum: number }>;
  breakEvenMonth: number | null;
  lowest: { month: number; cash: number };
  termEndMonth: number;
  /** Each input 20% lower / higher → time to recoup (months), the rest unchanged. */
  sensitivity: Array<{ key: 'recurring' | 'labour' | 'computeUnit' | 'oneTime' | 'sensor' | 'support' | 'cloud'; label: string; low: number | null; high: number | null }>;
  hasPilot: boolean;
}

const div = (a: number, b: number) => (b > 0 ? a / b : null);
/** Months to recoup: none when the fees up front already cover it; never (null) when nothing comes in each month. */
const recoupOf = (net: number, contrib: number): number | null => (net <= 0 ? 0 : div(net, contrib));

/** One community's margin from its quantities, deal figures and the costs (the Cost analysis formulas). */
export function communityMargin(d: CommunityDeal, k: Costs): CommunityMargin {
  const computeHw = d.apts * k.computeUnit;
  const sensorHw = d.sensors * k.sensor;
  const freight = (d.apts + d.sensors) * k.freight;
  const extra = Math.max(0, d.sensors - d.apts);
  const labour = d.apts * k.installRoom + extra * k.installSensor;
  const has = d.apts > 0 ? 1 : 0;
  const survey = has * k.survey;
  const travel = has * k.travel;
  const upfront = computeHw + sensorHw + freight + labour + survey + travel;
  const months = Object.keys(d.revenueByMonth).map(Number).sort((a, b) => a - b);
  // Recurring fees at the full rate: the last month billed (after any introductory rate).
  const recurringMonthly = months.length ? d.revenueByMonth[months[months.length - 1]] ?? 0 : 0;
  const runningMonthly = d.beds * (k.cloud + k.support);
  const contribution = recurringMonthly - runningMonthly;
  const netUpfront = upfront - d.oneTime;
  const monthsLive = Math.max(0, d.endMonth - d.goLiveMonth + 1);
  const revenue = d.oneTime + months.reduce((s, m) => s + d.revenueByMonth[m], 0);
  const cost = upfront + runningMonthly * monthsLive + (computeHw + sensorHw) * k.hwReplaced;
  const margin = revenue - cost;
  const L = d.firstPostPilotMonth - d.goLiveMonth;
  const exit = d.inPilot && L > 0
    ? (() => {
        const sunk = upfront + runningMonthly * L;
        const removal = labour * k.removal;
        // One-time fees are owed by the end of the pilot (billed then at pilot sites), so they're kept either way.
        const kept = (d.oneTimeMonth <= d.firstPostPilotMonth ? d.oneTime : 0) + months.filter((m) => m < d.firstPostPilotMonth).reduce((s, m) => s + d.revenueByMonth[m], 0);
        const reusable = d.customerOwnsHardware ? 0 : (computeHw + sensorHw) * k.hwReusable;
        return { sunk, removal, kept, reusable, net: kept + reusable - sunk - removal };
      })()
    : null;
  const tLabour = d.apts * k.targetInstallRoom + extra * k.targetInstallSensor;
  const saving = labour - tLabour;
  return {
    name: d.name,
    apts: d.apts,
    beds: d.beds,
    sensors: d.sensors,
    computeHw,
    sensorHw,
    freight,
    labour,
    survey,
    travel,
    upfront,
    upfrontPerBed: d.beds ? upfront / d.beds : 0,
    oneTime: d.oneTime,
    netUpfront,
    recurringMonthly,
    runningMonthly,
    contribution,
    recoup: recoupOf(netUpfront, contribution),
    recoupNoFees: recoupOf(upfront, contribution),
    monthsLive,
    revenue,
    cost,
    margin,
    marginPct: revenue ? margin / revenue : 0,
    exit,
    target: { labour: tLabour, saving, recoup: recoupOf(netUpfront - saving, contribution) },
  };
}

/** Add up communities (ratios recomputed from the sums). */
export function sumMargins(cs: CommunityMargin[], name = 'Total'): CommunityMargin {
  const s = (f: (c: CommunityMargin) => number) => cs.reduce((t, c) => t + f(c), 0);
  const exits = cs.map((c) => c.exit).filter((x): x is NonNullable<CommunityMargin['exit']> => !!x);
  const t = {
    name,
    apts: s((c) => c.apts),
    beds: s((c) => c.beds),
    sensors: s((c) => c.sensors),
    computeHw: s((c) => c.computeHw),
    sensorHw: s((c) => c.sensorHw),
    freight: s((c) => c.freight),
    labour: s((c) => c.labour),
    survey: s((c) => c.survey),
    travel: s((c) => c.travel),
    upfront: s((c) => c.upfront),
    oneTime: s((c) => c.oneTime),
    netUpfront: s((c) => c.netUpfront),
    recurringMonthly: s((c) => c.recurringMonthly),
    runningMonthly: s((c) => c.runningMonthly),
    contribution: s((c) => c.contribution),
    monthsLive: Math.max(0, ...cs.map((c) => c.monthsLive)),
    revenue: s((c) => c.revenue),
    cost: s((c) => c.cost),
    margin: s((c) => c.margin),
  };
  const saving = s((c) => c.target.saving);
  return {
    ...t,
    upfrontPerBed: t.beds ? t.upfront / t.beds : 0,
    recoup: recoupOf(t.netUpfront, t.contribution),
    recoupNoFees: recoupOf(t.upfront, t.contribution),
    marginPct: t.revenue ? t.margin / t.revenue : 0,
    exit: exits.length ? { sunk: exits.reduce((a, x) => a + x.sunk, 0), removal: exits.reduce((a, x) => a + x.removal, 0), kept: exits.reduce((a, x) => a + x.kept, 0), reusable: exits.reduce((a, x) => a + x.reusable, 0), net: exits.reduce((a, x) => a + x.net, 0) } : null,
    target: { labour: s((c) => c.target.labour), saving, recoup: recoupOf(t.netUpfront - saving, t.contribution) },
  };
}

/**
 * The cash, month by month after signing (month 0). Install completes "signing to install" months after signing
 * (staggered communities later by their go-live); one-time fees are paid "payment terms" after they're billed;
 * recurring fees are billed quarterly in advance from the first service month; running costs each month of service.
 */
export function cashFlow(deals: CommunityDeal[], margins: CommunityMargin[], k: Costs) {
  const out = new Map<number, number>();
  const inn = new Map<number, number>();
  const add = (m: Map<number, number>, at: number, v: number) => v && m.set(at, (m.get(at) ?? 0) + v);
  const sti = Math.max(0, Math.round(k.signToInstall));
  const terms = Math.max(0, Math.round(k.paymentTerms));
  let last = 0;
  deals.forEach((d, i) => {
    const c = margins[i];
    const installAt = d.goLiveMonth - 1 + sti;
    add(out, installAt, c.upfront);
    for (let m = d.goLiveMonth; m <= d.endMonth; m++) add(out, m + sti, c.runningMonthly);
    add(inn, d.oneTimeMonth - 1 + terms, d.oneTime);
    const months = Object.keys(d.revenueByMonth).map(Number).sort((a, b) => a - b);
    if (months.length) {
      const first = months[0];
      for (const m of months) {
        const block = first + Math.floor((m - first) / 3) * 3;
        add(inn, block + sti + terms - 1, d.revenueByMonth[m]);
      }
    }
    last = Math.max(last, d.endMonth + sti, d.oneTimeMonth + terms);
  });
  const firstInstall = Math.min(...deals.map((d) => d.goLiveMonth - 1 + sti));
  const rows: DealMargin['cash'] = [];
  let cum = 0;
  for (let m = 0; m <= last + 2; m++) {
    const o = out.get(m) ?? 0;
    const i = inn.get(m) ?? 0;
    cum += i - o;
    rows.push({ month: m, out: o, in: i, cum });
  }
  const be = rows.find((r) => r.month >= firstInstall && r.cum >= 0 && rows.slice(r.month).every((x) => x.cum >= 0))?.month ?? null;
  const low = rows.reduce((a, r) => (r.cum < a.cash ? { month: r.month, cash: r.cum } : a), { month: 0, cash: 0 });
  return { cash: rows, breakEvenMonth: be, lowest: low, termEndMonth: Math.max(...deals.map((d) => d.endMonth + sti)) };
}

/** Time to recoup with one input moved by `f` (0.8 or 1.2), from the totals. */
function recoupWith(t: CommunityMargin, key: DealMargin['sensitivity'][number]['key'], f: number, k: Costs): number | null {
  let net = t.netUpfront;
  let contrib = t.contribution;
  if (key === 'recurring') contrib += t.recurringMonthly * (f - 1);
  if (key === 'labour') net += t.labour * (f - 1);
  if (key === 'computeUnit') net += t.computeHw * (f - 1);
  if (key === 'sensor') net += t.sensorHw * (f - 1);
  if (key === 'oneTime') net -= t.oneTime * (f - 1);
  if (key === 'support') contrib -= t.beds * k.support * (f - 1);
  if (key === 'cloud') contrib -= t.beds * k.cloud * (f - 1);
  return recoupOf(net, contrib);
}

const SENS: Array<[DealMargin['sensitivity'][number]['key'], string]> = [
  ['recurring', 'Recurring fees'],
  ['labour', 'Installation labour'],
  ['computeUnit', 'Compute unit cost'],
  ['oneTime', 'One-time fees'],
  ['sensor', 'Sensor cost'],
  ['support', 'Support'],
  ['cloud', 'Cloud'],
];

/** Put it together from the communities' deal figures. */
export function marginOf(deals: CommunityDeal[], k: Costs, basis: MarginBasis, excluded: string[] = []): DealMargin | null {
  if (!deals.length) return null;
  const communities = deals.map((d) => communityMargin(d, k));
  const total = sumMargins(communities);
  const cf = cashFlow(deals, communities, k);
  const sensitivity = SENS.map(([key, label]) => {
    const a = recoupWith(total, key, 0.8, k);
    const b = recoupWith(total, key, 1.2, k);
    const [low, high] = a != null && b != null && a > b ? [b, a] : [a, b];
    return { key, label, low, high };
  }).sort((x, y) => (y.high ?? 99) - (y.low ?? 0) - ((x.high ?? 99) - (x.low ?? 0)));
  return { basis, communities, excluded, total, ...cf, sensitivity, hasPilot: deals.some((d) => d.inPilot && d.firstPostPilotMonth > d.goLiveMonth) };
}

/** The communities' deal figures from a quote draft (subscription: its price lines; purchase: the equipment pricing). */
/** `termMonths`: the service term after the pilot (subscription), the standard term unless a what-if changes it. */
export function dealFigures(draft: QuoteDraft, book: PriceBook, basis: MarginBasis, termMonths: number = POLICY.serviceTermMonths): { deals: CommunityDeal[]; excluded: string[] } {
  const inputs = toModelInputs(draft);
  const annual = annualForCase(inputs, inputs.roiCase);
  const ecallOn = draft.commercial.ecall !== 'none';
  const lines: PriceLine[] = basis === 'subscription' ? buildPriceLines(draft, inputs, book, termMonths) : [];
  const capex = basis === 'purchase' ? computeCapex(draft) : null;
  const deals: CommunityDeal[] = [];
  const excluded: string[] = [];
  draft.communities.forEach((dc, i) => {
    const c = inputs.communities[i];
    const name = dc.name || c?.name || `Community ${i + 1}`;
    if (!monitors(dc)) {
      excluded.push(name);
      return;
    }
    const s = communitySchedule(inputs, c, annual.communities[i].annualRoi);
    const sc = scopeOf(dc, ecallOn);
    const apts = communityEdges(dc);
    const sensors = sc.monitored + Math.max(0, Number(dc.additionalSensors) || 0) + caSensorScope(dc).total;
    const revenueByMonth: Record<number, number> = {};
    let oneTime = 0;
    let endMonth: number;
    if (capex) {
      const cc = capex.communities[i];
      oneTime = (cc?.equipment ?? 0) + (cc?.softwareUpfront ?? 0);
      const monthly = cc?.softwareMonthly ?? 0;
      endMonth = s.firstPostPilotMonth + capex.ownershipMonths - 1;
      if (monthly) for (let m = s.firstPostPilotMonth; m <= endMonth; m++) revenueByMonth[m] = monthly;
    } else {
      endMonth = s.firstPostPilotMonth + termMonths - 1;
      for (const l of lines.filter((x) => x.communityPosition === i)) {
        if (l.billing === 'one_time') oneTime += l.qty * l.unitNet;
        else for (let m = l.startMonth; m < l.startMonth + (l.termMonths ?? 0); m++) revenueByMonth[m] = (revenueByMonth[m] ?? 0) + l.qty * l.unitNet;
      }
      const lastRev = Math.max(0, ...Object.keys(revenueByMonth).map(Number));
      endMonth = Math.max(endMonth, lastRev);
    }
    for (const m of Object.keys(revenueByMonth)) if (Math.abs(revenueByMonth[Number(m)]) < 1e-9) delete revenueByMonth[Number(m)];
    // Nothing scoped yet (no beds or sensors): nothing to deliver.
    if (sc.priced <= 0 && sensors <= 0) return;
    deals.push({
      name,
      apts,
      beds: sc.priced,
      sensors,
      oneTime,
      oneTimeMonth: s.oneTimeMonth,
      revenueByMonth,
      goLiveMonth: s.goLiveMonth,
      firstPostPilotMonth: s.firstPostPilotMonth,
      endMonth,
      inPilot: s.inPilot,
      customerOwnsHardware: basis === 'purchase',
    });
  });
  return { deals, excluded };
}

/** The bases a deal can show: what it's quoted as (both when it offers both). */
export const marginBases = (draft: Pick<QuoteDraft, 'presentation'>): MarginBasis[] => (draft.presentation === 'capex' ? ['purchase'] : draft.presentation === 'both' ? ['subscription', 'purchase'] : ['subscription']);

export function dealMargin(draft: QuoteDraft, book: PriceBook, k: Costs, basis: MarginBasis): DealMargin | null {
  const { deals, excluded } = dealFigures(draft, book, basis);
  return marginOf(deals, k, basis, excluded);
}
