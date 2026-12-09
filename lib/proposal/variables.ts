/**
 * Variables for proposal text: every number the proposal knows (inputs, quantities, unit prices, line-item totals,
 * credits, returns, each option's figures), as {tokens} a rep can drop into any wording or custom element. They're
 * worked out from the version's deal, so they stay live with it (and with what-if changes).
 *
 * A token can carry a format: {v_x} as standard, {v_x__k} compact ($1.3K), {v_x__c} with cents.
 */
import type { PriceBook } from '@/lib/pricing/catalog';
import type { QuoteDraft } from '@/lib/quote/draft';
import type { StoredOutputs } from '@/lib/quote/outputs';
import { headerFigures } from '@/lib/quote/headerFigures';
import { optionFigures, optionName, scenarioDraft, shownOptions, type Scenario } from '@/lib/quote/scenarios';
import { FIELDS, getPath, type FieldKind } from './whatIf';
import { onePagerCounts, purchaseTable, subscriptionTable } from './onePager';

export type VarFmt = 'usd' | 'usd2' | 'count' | 'pct' | 'months' | 'mult' | 'num';

export interface ProposalVar {
  key: string;
  label: string;
  group: string;
  value: number;
  fmt: VarFmt;
}

export const VAR_GROUPS = ['Unit prices', 'Quantities', 'Totals', 'Line items', 'Pilot', 'Returns', 'Options', 'Inputs'] as const;

const slug = (s: string) => s.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 60);
const KIND: Partial<Record<FieldKind, VarFmt>> = { usd: 'usd', usd2: 'usd2', pct: 'pct', num: 'num', months: 'months', weeks: 'num', mult: 'mult' };

/** A value in a format: $1,250 · $1.3K (compact) · $1,250.00 (cents) · 36 · 50% · 3 months · 1.3×. */
export function formatVar(value: number, fmt: VarFmt, variant: '' | 'k' | 'c' = ''): string {
  if (!Number.isFinite(value)) return '—';
  const money = (n: number, cents: boolean) => {
    const neg = n < 0;
    const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
    return `${neg ? '−' : ''}$${s}`;
  };
  const compact = (n: number) => {
    const a = Math.abs(n);
    const s = a >= 1e6 ? `${(a / 1e6).toFixed(a >= 1e7 ? 0 : 1)}M` : a >= 1e3 ? `${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1)}K` : String(Math.round(a));
    return `${n < 0 ? '−' : ''}$${s.replace(/\.0([KM])$/, '$1')}`;
  };
  switch (fmt) {
    case 'usd':
    case 'usd2':
      return variant === 'k' ? compact(value) : money(value, variant === 'c' || (fmt === 'usd2' && !Number.isInteger(value)) || (!Number.isInteger(Math.round(value * 100) / 100) && Math.abs(value) < 100));
    case 'pct':
      return `${Math.round(value * 1000) / 10}%`;
    case 'months':
      return `${Math.round(value * 10) / 10} month${value === 1 ? '' : 's'}`;
    case 'mult':
      return `${Math.round(value * 100) / 100}×`;
    case 'count':
      return Math.round(value).toLocaleString('en-US');
    default:
      return (Math.round(value * 100) / 100).toLocaleString('en-US');
  }
}

/** Every variable for a deal (the deal as the proposal shows it). */
export function proposalVariables(draft: QuoteDraft, outputs: StoredOutputs | null, book: PriceBook = {}, scenarios: Scenario[] = []): ProposalVar[] {
  const out: ProposalVar[] = [];
  const seen = new Set<string>();
  const add = (key: string, label: string, group: string, value: unknown, fmt: VarFmt) => {
    const n = typeof value === 'number' ? value : Number(value);
    if (value == null || value === '' || !Number.isFinite(n)) return;
    const k = `v_${slug(key)}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push({ key: k, label, group, value: n, fmt });
  };

  // Line items, named from the price book: unit price, quantity and total of each.
  const presentation = draft.presentation ?? 'opex';
  try {
    const tables = [...(presentation !== 'capex' ? [['sub', 'subscription', subscriptionTable(draft, null)] as const] : []), ...(presentation !== 'opex' ? [['cap', 'purchase', purchaseTable(draft, null)] as const] : [])];
    for (const [p, what, t] of tables) {
      for (const r of t.rows) {
        if (r.kind === 'total') {
          add(`${p}_total_upfront`, `Total upfront (${what})`, 'Totals', r.total, 'usd');
          continue;
        }
        const label = r.label.replace(/^Plus /, '');
        add(`${p}_${r.key}_unit`, `${label} · unit price`, 'Unit prices', r.min, 'usd');
        if (r.qty != null) add(`${p}_${r.key}_qty`, `${label} · quantity`, 'Quantities', r.qty, 'count');
        add(`${p}_${r.key}_total`, `${label} · total${r.kind === 'monthly' ? ' per month' : ''}`, 'Line items', r.total, 'usd');
      }
      add(`${p}_upfront`, `Due at installation (${what})`, 'Totals', t.upfront, 'usd');
      add(`${p}_monthly`, `Per month (${what})`, 'Totals', t.monthly, 'usd');
    }
  } catch {
    // A deal that can't be priced yet simply offers fewer variables.
  }

  // Quantities.
  try {
    const n = onePagerCounts(draft);
    add('beds', 'Beds', 'Quantities', n.beds, 'count');
    add('sensors', 'Sensors (incl. common areas)', 'Quantities', n.sensors, 'count');
    add('edge_units', 'Edge units', 'Quantities', n.edges, 'count');
    add('ecall_devices', 'E-Call devices', 'Quantities', n.devices, 'count');
    add('common_area_sensors', 'Common area sensors', 'Quantities', n.caSensors, 'count');
    add('common_areas', 'Common areas (E-Call)', 'Quantities', n.areas, 'count');
  } catch {
    /* as above */
  }
  add('communities', 'Communities', 'Quantities', draft.communities?.length ?? 0, 'count');
  add('pilot_communities', 'Pilot communities', 'Quantities', (draft.communities ?? []).filter((c) => c.pilot).length, 'count');

  // Totals and the pilot.
  try {
    const f = headerFigures(draft, book);
    add('one_time', 'One-time total', 'Totals', f.oneTime, 'usd');
    add('recurring_monthly', 'Per month once in service', 'Totals', f.recurringMonthly, 'usd');
    add('recurring_total', 'Recurring over the term', 'Totals', f.recurringTotal, 'usd');
    add('term_total', 'Total over the pilot and term', 'Totals', f.total, 'usd');
    add('term_months', 'Term length', 'Totals', f.termMonths, 'months');
    if (f.pilot) {
      add('pilot_total', 'Pilot total cost', 'Pilot', f.pilot.total, 'usd');
      add('pilot_months', 'Pilot length', 'Pilot', f.pilot.months, 'months');
      add('pilot_beds', 'Pilot beds', 'Pilot', f.pilot.beds, 'count');
      add('pilot_rate', 'Pilot rate per bed per month', 'Pilot', f.pilot.rate, 'usd');
    }
  } catch {
    /* as above */
  }

  // Returns.
  const kp = outputs?.kpis;
  if (kp) {
    add('investment_12', 'Total investment, first 12 months', 'Returns', kp.totalInvestment12, 'usd');
    add('net_benefit_12', 'Net benefit, first 12 months', 'Returns', kp.netBenefit12, 'usd');
    add('gross_return_per_dollar', 'Gross return per $1', 'Returns', kp.grossReturnPerDollar12, 'mult');
    add('stabilized_net', 'Stabilized annual net benefit', 'Returns', kp.runRateAnnualNetBenefit, 'usd');
    add('stabilized_return', 'Stabilized gross return', 'Returns', kp.stabilizedGrossReturn, 'mult');
    if (kp.discountedPaybackMonth != null) add('payback_months', 'Discounted payback', 'Returns', kp.discountedPaybackMonth, 'months');
    add('net_per_occupied_unit_month', 'Net benefit per occupied unit per month', 'Returns', kp.netBenefitPerOccupiedUnitMonth, 'usd');
  }

  // Each option shown in a comparison.
  if (scenarios.length) {
    try {
      for (const o of shownOptions(draft, scenarios)) {
        const f = optionFigures(scenarioDraft(draft, o, book), book);
        const nm = optionName(draft, o);
        const id = o.deal ? 'deal' : o.id;
        add(`opt_${id}_upfront`, `${nm} · upfront`, 'Options', f.upfront, 'usd');
        add(`opt_${id}_monthly`, `${nm} · per month`, 'Options', f.monthly, 'usd');
        add(`opt_${id}_total`, `${nm} · ${f.pilotMonths ? 'pilot + 4 years' : 'over 4 years'}`, 'Options', f.total, 'usd');
        add(`opt_${id}_perbed`, `${nm} · per bed per month`, 'Options', f.perBedMonth, 'usd');
        if (f.pilotMonths) add(`opt_${id}_perbed_paid`, `${nm} · per bed per paid month`, 'Options', f.perBedPaidMonth, 'usd');
      }
    } catch {
      /* as above */
    }
  }

  // Every deal input with a number (rates, prices, credits, assumptions).
  for (const fld of FIELDS) {
    const fmt = KIND[fld.kind];
    if (!fmt) continue;
    const v = getPath(draft, fld.path);
    if (typeof v !== 'number') continue;
    const group = /price|rate|cost|credit/i.test(fld.label) && fld.group === 'Pricing' ? 'Unit prices' : 'Inputs';
    add(`in_${fld.path}`, fld.label, group, v, fmt);
  }
  return out;
}

/**
 * Values only some deals have (a pilot, E-Call, subscription or purchase pricing, a payback inside the horizon). Fine
 * in default wording, but a deal without one shows a dash, so the picker tags them "Some deals".
 */
export const isSomeDealsVar = (key: string) => /^v_(pilot_|sub_|cap_|ecall_|common_area|payback_)/.test(key.replace(/__[kc]$/, ''));
/** Groups that mean nothing outside one deal (its own comparison options): left out of the picker in Default text. */
export const DEAL_ONLY_GROUPS: readonly string[] = ['Options'];

/** The token values for text: each variable as standard, compact and with cents. */
export function variableValues(vars: ProposalVar[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const v of vars) {
    out[v.key] = formatVar(v.value, v.fmt);
    if (v.fmt === 'usd' || v.fmt === 'usd2') {
      out[`${v.key}__k`] = formatVar(v.value, v.fmt, 'k');
      out[`${v.key}__c`] = formatVar(v.value, v.fmt, 'c');
    }
  }
  return out;
}
