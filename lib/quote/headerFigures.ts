/**
 * The figures on the deal page's header cards: the products card's four tiles (pilot, one-time, recurring, deal
 * type) and the contract total, and the scope card's summary. Worked out from the draft and the price book, the same
 * way the proposal does.
 */
import { SKU, type PriceBook } from '@/lib/pricing/catalog';
import { buildPriceLines, lineTotal } from '@/lib/pricing/lines';
import { computeCapex, pilotFeesOf } from '@/lib/pricing/capex';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { scopeByCommunity } from '@/lib/proposal/scopeByCommunity';
import type { QuoteDraft } from '@/lib/quote/draft';
import type { MarginBasis } from '@/lib/margin/dealMargin';

export type DealType = 'opex' | 'capex';

export interface HeaderFigures {
  type: DealType;
  basis: MarginBasis;
  /** Null: no pilot on this deal. */
  pilot: { rate: number; months: number; beds: number; total: number } | null;
  oneTime: number;
  /** Per month once every community is live (after the pilot). */
  recurringMonthly: number;
  /** The recurring fees over the term (subscription) or ownership period (equipment purchase), pilot left out. */
  recurringTotal: number;
  termMonths: number;
  /** Everything over the pilot and term (or ownership period). */
  total: number;
}

/** Opex (subscription) or capex (equipment purchase): what the proposal shows. */
export const dealTypeOf = (d: Pick<QuoteDraft, 'presentation'>): DealType => (d.presentation === 'capex' ? 'capex' : 'opex');

/** Per month once every community is live: each community's latest segment of each recurring product. */
function runRate(lines: ReturnType<typeof buildPriceLines>): number {
  // Grouped by community and product: an introductory rate and the full rate are the same product at different times.
  const latest = new Map<string, number>();
  for (const l of lines) {
    const k = `${l.communityPosition}|${l.sku}`;
    latest.set(k, Math.max(latest.get(k) ?? -Infinity, l.startMonth));
  }
  return lines.filter((l) => l.startMonth === latest.get(`${l.communityPosition}|${l.sku}`)).reduce((s, l) => s + l.qty * l.unitNet, 0);
}

const isPilotLine = (description: string) => /\bpilot\b/i.test(description) && !/credit/i.test(description);

export function headerFigures(draft: QuoteDraft, book: PriceBook): HeaderFigures {
  const type = dealTypeOf(draft);
  const inputs = toModelInputs(draft);
  const lines = buildPriceLines(draft, inputs, book);
  const pilotLines = lines.filter((l) => l.billing === 'monthly' && isPilotLine(l.description));
  const withPilot = !!draft.schedule?.withPilot && draft.communities.some((c) => c.pilot);
  const pilotBeds = pilotLines.filter((l) => l.sku === SKU.platform || l.sku === SKU.snf).reduce((s, l) => s + l.qty, 0);
  const months = Math.max(0, Number(draft.schedule?.pilotLengthMonths) || 0);

  if (type === 'capex') {
    const c = computeCapex(draft);
    const sum = (f: (x: (typeof c.communities)[number]) => number) => c.communities.reduce((s, x) => s + f(x), 0);
    const pilotTotal = pilotFeesOf(draft).reduce((s, n) => s + n, 0);
    const oneTime = sum((x) => x.equipment + (x.softwareUpfront ?? 0));
    const recurringMonthly = sum((x) => x.softwareMonthly + (x.itemsMonthly ?? 0));
    const recurringTotal = recurringMonthly * c.ownershipMonths + sum((x) => x.renewals + (x.itemsRenewals ?? 0));
    return {
      type,
      basis: 'purchase',
      pilot: withPilot ? { rate: draft.commercial.pilotRate, months, beds: pilotBeds || pilotUnits(draft), total: pilotTotal } : null,
      oneTime,
      recurringMonthly,
      recurringTotal,
      termMonths: c.ownershipMonths,
      total: pilotTotal + oneTime + recurringTotal,
    };
  }

  const recurring = lines.filter((l) => l.billing === 'monthly' && !isPilotLine(l.description));
  const pilotTotal = pilotLines.reduce((s, l) => s + lineTotal(l), 0);
  const oneTime = lines.filter((l) => l.billing === 'one_time').reduce((s, l) => s + lineTotal(l), 0);
  const recurringTotal = recurring.reduce((s, l) => s + lineTotal(l), 0);
  return {
    type,
    basis: 'subscription',
    pilot: withPilot ? { rate: draft.commercial.pilotRate, months, beds: pilotBeds || pilotUnits(draft), total: pilotTotal } : null,
    oneTime,
    recurringMonthly: runRate(recurring),
    recurringTotal,
    termMonths: Math.max(0, ...recurring.map((l) => l.termMonths ?? 0)),
    total: pilotTotal + oneTime + recurringTotal,
  };
}

/** Beds in the pilot (when no pilot line counts them, e.g. a free pilot). */
const pilotUnits = (d: QuoteDraft) => toModelInputs(d).communities.reduce((s, c, i) => s + (d.communities[i]?.pilot ? c.units : 0), 0);

export interface ScopeSummary {
  rooms: number;
  beds: number;
  sensors: number | null;
  commonAreaSensors: number;
  edge: number | null;
  ecallDevices: number | null;
}

/** The scope card's numbers (the Scope page's totals). */
export function scopeSummary(draft: QuoteDraft): ScopeSummary {
  const s = scopeByCommunity(draft);
  return {
    rooms: s.total.totalUnits,
    beds: s.total.beds,
    sensors: s.total.sensors?.total ?? null,
    commonAreaSensors: s.total.sensors?.commonArea ?? 0,
    edge: s.total.edge,
    ecallDevices: s.total.devices,
  };
}
