/**
 * Insights → Pricing and Pilots: the figures, worked out from one fact row per deal (lib/data/insights.ts loads them).
 * Pure, so the rules are easy to test.
 *
 * - Contract value is the total contract value over the term (what the deal header shows: pilot, one-time and the
 *   recurring fees over the term, or the ownership period for an equipment purchase), with its annual recurring
 *   value (ARR) beside it.
 * - Won: the deal was signed (its Won date). Lost: archived with a reason that counts as lost. Win rate is
 *   won / (won + lost) over the period.
 * - Pilot type comes from the deal's pilot rate against its subscription rate.
 */
import { DAY, ms, stat, type Stat } from '@/lib/usage/report';

export const PERIODS = [
  { key: '30d', label: '30 days', days: 30 },
  { key: 'quarter', label: 'Quarter', days: 91 },
  { key: 'year', label: 'Year', days: 365 },
  { key: 'all', label: 'All time', days: null },
] as const;
export type PeriodKey = (typeof PERIODS)[number]['key'];
export const periodOf = (v: unknown): PeriodKey => PERIODS.find((p) => p.key === v)?.key ?? 'year';

export type DealType = 'opex' | 'capex';
export const typeOf = (v: unknown): DealType | null => (v === 'opex' || v === 'capex' ? v : null);

export type PilotType = 'free' | 'paid' | 'full' | 'none';
export const PILOT_TYPES: Array<{ key: PilotType; label: string; color: string }> = [
  { key: 'free', label: 'Free', color: '#257de0' },
  { key: 'paid', label: 'Pilot price', color: '#f47230' },
  { key: 'full', label: 'Full price', color: '#00b894' },
  { key: 'none', label: 'No pilot', color: '#B9B2A6' },
];
export const OPEX_COLOR = '#257de0';
export const CAPEX_COLOR = '#f47230';

/** The pilot's type: none without one, free at no charge, full at (or above) the subscription rate, else a pilot price. */
export function pilotTypeOf(pilot: { rate: number } | null, fullRate: number): PilotType {
  if (!pilot) return 'none';
  if (!(pilot.rate > 0)) return 'free';
  return fullRate > 0 && pilot.rate >= fullRate ? 'full' : 'paid';
}

export const BANDS = [
  { key: 'b0', label: 'Under 5%', min: -Infinity, max: 0.05 },
  { key: 'b5', label: '5–15%', min: 0.05, max: 0.15 },
  { key: 'b15', label: '15–25%', min: 0.15, max: 0.25 },
  { key: 'b25', label: '25%+', min: 0.25, max: Infinity },
] as const;
export const bandOf = (discount: number) => BANDS.find((b) => discount >= b.min && discount < b.max)!.key;

/** One product on one deal: its full (after-pilot) price against list. */
export interface ProductFact {
  sku: string;
  /** The deal's display name for it (price book). */
  name: string;
  /** Per bed per month, per unit, once per bed… */
  unit: string;
  price: number;
  list: number;
}

export interface DealFact {
  dealId: number;
  quoteId: number | null;
  name: string;
  owner: string | null;
  ownerId: number | null;
  type: DealType;
  createdAt: string;
  /** When it was signed (Won), or null. */
  wonAt: string | null;
  /** When it was archived as lost, or null. */
  lostAt: string | null;
  /** Still being worked (not signed, not archived). */
  open: boolean;
  /** Total contract value over the term (pilot, one-time and recurring). */
  tcv: number;
  /** Recurring per year once live. */
  arr: number;
  /** One-time fees (installation, equipment). */
  oneTime: number;
  beds: number;
  /** Subscription rate per bed per month (opex); null when the deal has none. */
  rate: number | null;
  /** That rate's list price. */
  rateList: number | null;
  /** Off list across the deal's full-price lines, weighted by value (0.12 = 12% off). Null: nothing priced. */
  discount: number | null;
  pilot: { type: PilotType; rate: number; beds: number; months: number; givenUp: number } | null;
  products: ProductFact[];
  /** Installation: waived (all credited or free), credited (part), full, or null (no installation on the deal). */
  install: 'waived' | 'credited' | 'full' | null;
  /** When a saved version needed pricing approval. */
  approvals: string[];
  /** When versions were saved. */
  saves: string[];
}

export interface Window {
  from: number | null;
  to: number;
}
export const inWindow = (at: string | null, w: Window) => {
  const t = ms(at);
  return t != null && (w.from == null || t >= w.from) && t <= w.to;
};
export function windowOf(period: PeriodKey, now: number): { now: Window; prev: Window | null } {
  const days = PERIODS.find((p) => p.key === period)!.days;
  if (days == null) return { now: { from: null, to: now }, prev: null };
  const from = now - days * DAY;
  return { now: { from, to: now }, prev: { from: from - days * DAY, to: from - 1 } };
}

const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const daysTo = (a: string | null, b: string | null) => {
  const x = ms(a);
  const y = ms(b);
  return x == null || y == null ? null : Math.max(0, (y - x) / DAY);
};
const rate = (won: number, lost: number) => (won + lost ? won / (won + lost) : null);

/** The last n calendar quarters, oldest first, ending with the one `now` is in. */
export function quartersTo(now: number, n = 4): Array<{ key: string; label: string; from: number; to: number }> {
  const d = new Date(now);
  let y = d.getUTCFullYear();
  let q = Math.floor(d.getUTCMonth() / 3);
  const out = [];
  for (let i = 0; i < n; i++) {
    out.unshift({ key: `${y}-Q${q + 1}`, label: `Q${q + 1} ’${String(y).slice(2)}`, from: Date.UTC(y, q * 3, 1), to: Date.UTC(y, q * 3 + 3, 1) - 1 });
    q--;
    if (q < 0) {
      q = 3;
      y--;
    }
  }
  return out;
}

export interface TypeSummary {
  signed: number;
  quoted: number;
  /** Total contract value over the term. */
  tcv: Stat;
  arr: Stat;
  oneTime: number | null;
  winRate: number | null;
  daysToSign: number | null;
  beds: number | null;
  /** First-year value per bed. */
  perBed: number | null;
  prevTcv: number | null;
}

export interface PricingReport {
  period: PeriodKey;
  types: Record<DealType, TypeSummary>;
  rate: { avg: number | null; list: number | null; n: number };
  approval: { needed: number; of: number };
  quarters: Array<{ key: string; label: string; opex: Stat; capex: Stat }>;
  /** Signed subscription rates, with the floor and list. */
  rates: { values: number[]; floor: number | null; list: number | null; median: number | null };
  scatter: Array<{ dealId: number; quoteId: number | null; name: string; beds: number; discount: number; outcome: 'won' | 'lost' | 'open' }>;
  bands: Array<{ key: string; label: string; won: number; lost: number; winRate: number | null }>;
  products: Array<{ sku: string; name: string; unit: string; deals: number; avg: number; list: number; off: number; belowFloor: number; min: number; max: number }>;
  install: { waived: number; credited: number; full: number };
  signed: number;
  closed: number;
}

export interface PilotReport {
  signed: number;
  withPilot: number;
  medianMonths: number | null;
  medianBeds: number | null;
  free: { n: number; share: number | null; prevShare: number | null };
  paidRate: { avg: number | null; pctOfFull: number | null; n: number };
  givenUp: { total: number; free: number };
  byType: Array<{ key: PilotType; label: string; color: string; won: number; lost: number; winRate: number | null; days: number | null; signedDays: number[]; beds: number | null; rate: number | null; tcv: number | null }>;
  mix: Array<{ key: string; label: string; counts: Record<PilotType, number>; total: number }>;
  size: { shareOfAccount: number[]; medianShare: number | null; standard: number; longer: number; longerDays: number | null; bigShareDays: number | null };
}

export interface InsightsFilters {
  period: PeriodKey;
  type: DealType | null;
  /** Owner id; null: everyone. */
  owner: number | null;
}

const won = (d: DealFact, w: Window) => inWindow(d.wonAt, w);
const lost = (d: DealFact, w: Window) => inWindow(d.lostAt, w);

export const FLOOR_PCT = 0.5;

export function pricingReport(all: DealFact[], f: InsightsFilters, now: number): PricingReport {
  const { now: w, prev } = windowOf(f.period, now);
  const byOwner = all.filter((d) => f.owner == null || d.ownerId === f.owner);
  const deals = byOwner.filter((d) => !f.type || d.type === f.type);
  const signed = deals.filter((d) => won(d, w));
  const lostNow = deals.filter((d) => lost(d, w));
  // Quoted: worked in the period (signed, lost, or open and created by its end).
  const quoted = (xs: DealFact[]) => xs.filter((d) => won(d, w) || lost(d, w) || (d.open && (ms(d.createdAt) ?? 0) <= w.to));

  const typeSummary = (t: DealType): TypeSummary => {
    const s = byOwner.filter((d) => d.type === t && won(d, w));
    const l = byOwner.filter((d) => d.type === t && lost(d, w));
    const p = prev ? byOwner.filter((d) => d.type === t && won(d, prev)) : [];
    return {
      signed: s.length,
      quoted: quoted(byOwner.filter((d) => d.type === t)).length,
      tcv: stat(s.map((d) => d.tcv)),
      arr: stat(s.map((d) => d.arr)),
      oneTime: avg(s.map((d) => d.oneTime)),
      winRate: rate(s.length, l.length),
      daysToSign: stat(s.map((d) => daysTo(d.createdAt, d.wonAt)).filter((x): x is number => x != null)).median,
      beds: avg(s.map((d) => d.beds)),
      perBed: avg(s.filter((d) => d.beds > 0).map((d) => (d.oneTime + d.arr) / d.beds)),
      prevTcv: prev && p.length ? avg(p.map((d) => d.tcv)) : null,
    };
  };

  const rated = signed.filter((d) => d.type === 'opex' && d.rate != null && d.rate > 0);
  const lists = rated.map((d) => d.rateList).filter((x): x is number => x != null && x > 0);
  const list = lists.length ? stat(lists).median : null;
  const worked = deals.filter((d) => d.saves.some((at) => inWindow(at, w)));

  const quarters = quartersTo(now).map((q) => {
    const inQ = (d: DealFact) => {
      const t = ms(d.wonAt);
      return t != null && t >= q.from && t <= q.to;
    };
    return { key: q.key, label: q.label, opex: stat(byOwner.filter((d) => d.type === 'opex' && inQ(d)).map((d) => d.tcv)), capex: stat(byOwner.filter((d) => d.type === 'capex' && inQ(d)).map((d) => d.tcv)) };
  });

  const scatter = quoted(deals)
    .filter((d) => d.discount != null && d.beds > 0)
    .map((d) => ({ dealId: d.dealId, quoteId: d.quoteId, name: d.name, beds: d.beds, discount: d.discount!, outcome: (won(d, w) ? 'won' : lost(d, w) ? 'lost' : 'open') as 'won' | 'lost' | 'open' }));

  const bands = BANDS.map((b) => {
    const wn = signed.filter((d) => d.discount != null && bandOf(d.discount) === b.key).length;
    const ls = lostNow.filter((d) => d.discount != null && bandOf(d.discount) === b.key).length;
    return { key: b.key, label: b.label, won: wn, lost: ls, winRate: rate(wn, ls) };
  });

  const bySku = new Map<string, ProductFact[]>();
  for (const d of signed) for (const p of d.products) bySku.set(p.sku, [...(bySku.get(p.sku) ?? []), p]);
  const products = Array.from(bySku.entries())
    .map(([sku, ps]) => {
      const a = avg(ps.map((p) => p.price))!;
      const l = avg(ps.map((p) => p.list))!;
      return { sku, name: ps[0].name, unit: ps[0].unit, deals: ps.length, avg: a, list: l, off: l > 0 ? 1 - a / l : 0, belowFloor: ps.filter((p) => p.price < p.list * FLOOR_PCT).length, min: Math.min(...ps.map((p) => p.price)), max: Math.max(...ps.map((p) => p.price)) };
    })
    .sort((a, b) => b.deals - a.deals || b.avg * b.deals - a.avg * a.deals);

  return {
    period: f.period,
    types: { opex: typeSummary('opex'), capex: typeSummary('capex') },
    rate: { avg: avg(rated.map((d) => d.rate!)), list, n: rated.length },
    approval: { needed: worked.filter((d) => d.approvals.some((at) => inWindow(at, w))).length, of: worked.length },
    quarters,
    rates: { values: rated.map((d) => d.rate!), floor: list != null ? list * FLOOR_PCT : null, list, median: stat(rated.map((d) => d.rate!)).median },
    scatter,
    bands,
    products,
    install: { waived: signed.filter((d) => d.install === 'waived').length, credited: signed.filter((d) => d.install === 'credited').length, full: signed.filter((d) => d.install === 'full').length },
    signed: signed.length,
    closed: signed.length + lostNow.length,
  };
}

export function pilotReport(all: DealFact[], f: InsightsFilters, now: number): PilotReport {
  const { now: w, prev } = windowOf(f.period, now);
  const deals = all.filter((d) => (f.owner == null || d.ownerId === f.owner) && (!f.type || d.type === f.type));
  const signed = deals.filter((d) => won(d, w));
  const lostNow = deals.filter((d) => lost(d, w));
  const typeOfDeal = (d: DealFact): PilotType => d.pilot?.type ?? 'none';
  const pilots = signed.filter((d) => d.pilot);
  const freeShare = (xs: DealFact[]) => {
    const p = xs.filter((d) => d.pilot);
    return p.length ? p.filter((d) => d.pilot!.type === 'free').length / p.length : null;
  };
  const paid = pilots.filter((d) => d.pilot!.type === 'paid');
  const paidPct = paid.filter((d) => d.rate && d.rate > 0).map((d) => d.pilot!.rate / d.rate!);
  const days = (d: DealFact) => daysTo(d.createdAt, d.wonAt);

  const byType = PILOT_TYPES.map((t) => {
    const s = signed.filter((d) => typeOfDeal(d) === t.key);
    const l = lostNow.filter((d) => typeOfDeal(d) === t.key);
    const sd = s.map(days).filter((x): x is number => x != null);
    const closed = [...s, ...l];
    return {
      ...t,
      won: s.length,
      lost: l.length,
      winRate: rate(s.length, l.length),
      days: stat(sd).median,
      signedDays: sd,
      beds: t.key === 'none' ? null : avg(closed.map((d) => d.pilot!.beds)),
      rate: t.key === 'none' ? null : avg(closed.map((d) => d.pilot!.rate)),
      tcv: avg(s.map((d) => d.tcv)),
    };
  });

  const mix = quartersTo(now).map((q) => {
    const inQ = deals.filter((d) => {
      const t = ms(d.wonAt);
      return t != null && t >= q.from && t <= q.to;
    });
    const counts = { free: 0, paid: 0, full: 0, none: 0 } as Record<PilotType, number>;
    for (const d of inQ) counts[typeOfDeal(d)]++;
    return { key: q.key, label: q.label, counts, total: inQ.length };
  });

  const shares = pilots.filter((d) => d.beds > 0).map((d) => Math.min(1, d.pilot!.beds / d.beds));
  const medianShare = stat(shares).median;
  const months = pilots.map((d) => d.pilot!.months);
  const std = stat(months).median;
  const longer = pilots.filter((d) => std != null && d.pilot!.months > std);
  const notLonger = pilots.filter((d) => std != null && d.pilot!.months <= std);
  const md = (xs: DealFact[]) => stat(xs.map(days).filter((x): x is number => x != null)).median;
  const diff = (a: number | null, b: number | null) => (a == null || b == null ? null : a - b);
  const big = pilots.filter((d) => d.beds > 0 && d.pilot!.beds / d.beds > 0.35);
  const small = pilots.filter((d) => d.beds > 0 && d.pilot!.beds / d.beds <= 0.35);

  return {
    signed: signed.length,
    withPilot: pilots.length,
    medianMonths: std,
    medianBeds: stat(pilots.map((d) => d.pilot!.beds)).median,
    free: { n: pilots.filter((d) => d.pilot!.type === 'free').length, share: freeShare(signed), prevShare: prev ? freeShare(deals.filter((d) => won(d, prev))) : null },
    paidRate: { avg: avg(paid.map((d) => d.pilot!.rate)), pctOfFull: avg(paidPct), n: paid.length },
    givenUp: { total: pilots.reduce((s, d) => s + d.pilot!.givenUp, 0), free: pilots.filter((d) => d.pilot!.type === 'free').reduce((s, d) => s + d.pilot!.givenUp, 0) },
    byType,
    mix,
    size: {
      shareOfAccount: shares,
      medianShare,
      standard: notLonger.length,
      longer: longer.length,
      longerDays: longer.length >= 2 && notLonger.length >= 2 ? diff(md(longer), md(notLonger)) : null,
      bigShareDays: big.length >= 2 && small.length >= 2 ? diff(md(big), md(small)) : null,
    },
  };
}

export interface Finding {
  tone: 'amber' | 'red' | 'blue' | 'grey';
  strong: string;
  text: string;
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const days = (x: number) => `${Math.round(x)} day${Math.round(x) === 1 ? '' : 's'}`;
export const SMALL = 3;

/** What stands out on the Pricing tab (up to four). */
export function pricingFindings(r: PricingReport, money: (n: number) => string): Finding[] {
  const out: Finding[] = [];
  const b = Object.fromEntries(r.bands.map((x) => [x.key, x]));
  const deep = [b.b15, b.b25].filter((x) => x.won + x.lost >= SMALL);
  const mid = b.b5;
  if (deep.length && mid.won + mid.lost >= SMALL && mid.winRate != null) {
    const best = Math.max(...deep.map((x) => x.winRate ?? 0));
    if (best <= mid.winRate) out.push({ tone: 'amber', strong: 'Discounts past 15% don’t win more often', text: `: ${deep.map((x) => `${pct(x.winRate ?? 0)} at ${x.label} off`).join(', ')}, against ${pct(mid.winRate)} at 5–15%.` });
  }
  const sc = r.scatter.filter((x) => x.beds > 0);
  if (sc.length >= 6) {
    const sorted = [...sc].sort((a, b) => a.beds - b.beds);
    const third = Math.floor(sorted.length / 3);
    const small = sorted.slice(0, third);
    const large = sorted.slice(-third);
    const a = small.reduce((s, x) => s + x.discount, 0) / small.length;
    const z = large.reduce((s, x) => s + x.discount, 0) / large.length;
    if (z - a >= 0.05) out.push({ tone: 'blue', strong: `Deals over ${large[0].beds} beds average ${pct(z)} off list`, text: `, against ${pct(a)} under ${small[small.length - 1].beds + 1} beds.` });
  }
  const o = r.types.opex;
  const c = r.types.capex;
  if (o.signed >= 2 && c.signed >= 2 && o.daysToSign != null && c.daysToSign != null && Math.abs(c.daysToSign - o.daysToSign) >= 7) {
    const slower = c.daysToSign > o.daysToSign;
    out.push({ tone: 'grey', strong: `Capex deals take ${days(Math.abs(c.daysToSign - o.daysToSign))} ${slower ? 'longer' : 'less'} to sign`, text: o.tcv.median && c.tcv.median ? ` and are ${(c.tcv.median / o.tcv.median).toFixed(1)}× the contract value.` : '.' });
  }
  if (r.install.waived > 0) out.push({ tone: 'amber', strong: `Installation was waived on ${r.install.waived} of ${r.signed} signed deals`, text: '.' });
  if (r.approval.needed > 0 && r.approval.of > 0) out.push({ tone: 'red', strong: `${r.approval.needed} of ${r.approval.of} deals needed pricing approval`, text: ` on a version saved in this period.` });
  if (r.rate.avg != null && r.rate.list) out.push({ tone: 'grey', strong: `Subscriptions sign at ${money(r.rate.avg)} a bed on average`, text: `, ${pct(1 - r.rate.avg / r.rate.list)} off the ${money(r.rate.list)} list.` });
  return out.slice(0, 4);
}

/** What stands out on the Pilots tab (up to four). */
export function pilotFindings(r: PilotReport, money: (n: number) => string): Finding[] {
  const out: Finding[] = [];
  const t = Object.fromEntries(r.byType.map((x) => [x.key, x]));
  const free = t.free;
  const paid = t.paid;
  if (free.won >= 2 && paid.won >= 2 && free.days != null && paid.days != null && Math.abs(free.days - paid.days) >= 5) {
    const sooner = free.days < paid.days;
    const wr = free.winRate != null && paid.winRate != null ? ` They win ${pct(free.winRate)} of the time (pilot price: ${pct(paid.winRate)})` : '';
    const v = free.tcv && paid.tcv ? `, at ${free.tcv < paid.tcv ? `a ${pct(1 - free.tcv / paid.tcv)} smaller` : `a ${pct(free.tcv / paid.tcv - 1)} larger`} contract on average.` : '.';
    out.push({ tone: 'blue', strong: `Free pilots sign ${days(Math.abs(free.days - paid.days))} ${sooner ? 'sooner' : 'later'} than paid ones.`, text: wr ? wr + v : '' });
  }
  if (r.free.share != null && r.free.prevShare != null && Math.abs(r.free.share - r.free.prevShare) >= 0.05) out.push({ tone: 'amber', strong: `Free pilots ${r.free.share > r.free.prevShare ? 'rose' : 'fell'} to ${pct(r.free.share)} of pilots`, text: `, from ${pct(r.free.prevShare)} the period before.${r.givenUp.free > 0 ? ` ${money(r.givenUp.free)} of pilot fees given up.` : ''}` });
  else if (r.givenUp.total > 0) out.push({ tone: 'amber', strong: `${money(r.givenUp.total)} of pilot fees given up`, text: ` against the full rate${r.givenUp.free > 0 ? `, ${money(r.givenUp.free)} of it on free pilots` : ''}.` });
  if (r.size.bigShareDays != null && Math.abs(r.size.bigShareDays) >= 7) out.push({ tone: 'grey', strong: `Pilots over 35% of the account took ${days(Math.abs(r.size.bigShareDays))} ${r.size.bigShareDays > 0 ? 'longer' : 'less'} to sign.`, text: r.size.bigShareDays > 0 ? ' Smaller first sites may move faster.' : '' });
  if (r.size.longerDays != null && Math.abs(r.size.longerDays) >= 7) out.push({ tone: 'grey', strong: `Pilots longer than ${r.medianMonths} months took ${days(Math.abs(r.size.longerDays))} ${r.size.longerDays > 0 ? 'longer' : 'less'} to sign.`, text: '' });
  return out.slice(0, 4);
}
