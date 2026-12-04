/**
 * Figures for the ROI credibility pages of the business case: "Measuring success" (the return grouped by ROI type),
 * "What if" (stress tests and the ROI sensitivity table across the four cases). All from the model's four cases and
 * the annual cost of Teton the returns page uses, so every page shows the same math.
 */
import type { CommunityAnnualRoi } from '@/lib/model/annual';
import type { RoiCase } from '@/lib/model/types';
import { ROI_COMPONENTS, roiTagOf, sanitizeRoiTags, type RoiComponentKey, type RoiTags } from '@/lib/quote/roiTags';

export const CRED_CASES: RoiCase[] = ['stretch', 'target', 'base', 'underperforming'];

type Totals = Pick<CommunityAnnualRoi, 'recapturedCareRevenue' | 'moveInImpact' | 'nightShiftSavings' | 'revenueFromLosIncrease' | 'techReplacement' | 'fallCostAvoidance' | 'annualRoi'>;

/** Each ROI component, the model figure it produces, and its wording key on "What the program returns". */
export const SOURCES: Array<{ comp: RoiComponentKey; field: Exclude<keyof Totals, 'annualRoi'>; key: string; label: string }> = [
  { comp: 'careRevenueRecapture', field: 'recapturedCareRevenue', key: 'roi.benefit.care', label: 'Care Revenue Capture' },
  { comp: 'moveInImpact', field: 'moveInImpact', key: 'roi.benefit.moveIn', label: 'Move-in impact' },
  { comp: 'staffingAlignment', field: 'nightShiftSavings', key: 'roi.benefit.staffing', label: 'Staffing Alignment' },
  { comp: 'fallsDischarge', field: 'revenueFromLosIncrease', key: 'roi.benefit.los', label: 'Increased Length of Stay' },
  { comp: 'techReplacement', field: 'techReplacement', key: 'roi.benefit.tech', label: 'Tech replacement' },
  { comp: 'fallsHospitalization', field: 'fallCostAvoidance', key: 'roi.benefit.falls', label: 'Fall cost avoidance' },
];

export type CaseTotals = Record<RoiCase, Totals>;

/** A source of value with its amount in each case. Sources worth nothing in every case (switched off) are left out. */
export type SourceRow = { comp: RoiComponentKey; key: string; label: string; v: Record<RoiCase, number> };

export function sourceRows(cases: CaseTotals): SourceRow[] {
  return SOURCES.map((s) => ({ comp: s.comp, key: s.key, label: s.label, v: Object.fromEntries(CRED_CASES.map((c) => [c, Number(cases[c][s.field]) || 0])) as Record<RoiCase, number> }))
    .filter((r) => CRED_CASES.some((c) => r.v[c] !== 0));
}

/**
 * The return grouped by ROI type, for the selected case: Cost Savings and Cost Avoidance together first (the most
 * certain), then Revenue Growth, then any other type (Risk Mitigation, the team's own) on its own card. A component
 * without a type goes with the others under "Other". Groups with nothing in them are left out.
 */
export type TypeGroup = { id: string; title: string; types: string[]; total: number; items: Array<{ comp: RoiComponentKey; key: string; label: string; value: number }> };

export function groupsByType(rows: SourceRow[], sel: RoiCase, tags: RoiTags | undefined): TypeGroup[] {
  const clean = sanitizeRoiTags(tags);
  const typeOf = (k: RoiComponentKey) => roiTagOf(clean, k).type?.trim() || '';
  const groups: TypeGroup[] = [];
  const get = (id: string, title: string) => {
    let g = groups.find((x) => x.id === id);
    if (!g) groups.push((g = { id, title, types: [], total: 0, items: [] }));
    return g;
  };
  // Fixed order for the standard groups, so the most certain return reads first.
  get('savings', 'Cost Savings / Avoidance');
  get('growth', 'Revenue Growth');
  const order = ROI_COMPONENTS.map((c) => c.key);
  for (const r of [...rows].sort((a, b) => b.v[sel] - a.v[sel] || order.indexOf(a.comp) - order.indexOf(b.comp))) {
    const value = r.v[sel];
    if (value === 0) continue;
    const t = typeOf(r.comp);
    const low = t.toLowerCase();
    const g = low === 'cost savings' || low === 'cost avoidance' ? get('savings', 'Cost Savings / Avoidance') : low === 'revenue growth' ? get('growth', 'Revenue Growth') : t ? get(`t-${low}`, t) : get('other', 'Other');
    if (t && !g.types.includes(t)) g.types.push(t);
    g.items.push({ comp: r.comp, key: r.key, label: r.label, value });
    g.total += value;
  }
  // Card tags: the savings card always names both of its types, in order.
  const s = groups.find((g) => g.id === 'savings');
  if (s) s.types = ['Cost Savings', 'Cost Avoidance'].filter((t) => s.types.some((x) => x.toLowerCase() === t.toLowerCase()));
  return groups.filter((g) => g.items.length);
}

/** The stress tests on "What if": each a return on cost (gross ÷ the annual cost of Teton; 1.0× is break even). */
export type Stress = {
  /** Share of the projected value that covers the annual cost of Teton. */
  breakevenShare: number;
  /** Only the Cost Savings / Avoidance group delivers. */
  savingsOnly: number;
  /** Every source of value comes in at half. */
  half: number;
  /** Staffing Alignment delivers nothing. */
  noStaffing: number;
  /** The Underperforming case. */
  under: number;
};

export function stressTests(rows: SourceRow[], sel: RoiCase, tags: RoiTags | undefined, annualCost: number): Stress {
  const gross = (c: RoiCase) => rows.reduce((s, r) => s + r.v[c], 0);
  const g = gross(sel);
  const per = (n: number) => (annualCost > 0 ? n / annualCost : 0);
  const savings = groupsByType(rows, sel, tags).find((x) => x.id === 'savings')?.total ?? 0;
  const staffing = rows.find((r) => r.comp === 'staffingAlignment')?.v[sel] ?? 0;
  return {
    breakevenShare: g > 0 ? annualCost / g : 0,
    savingsOnly: per(savings),
    half: per(g / 2),
    noStaffing: per(g - staffing),
    under: per(gross('underperforming')),
  };
}

/** The ROI sensitivity table's bottom rows for the cases and sources shown. Average is the mean of the cases shown. */
export function sensitivity(rows: SourceRow[], cases: RoiCase[], annualCost: number) {
  const gross = (c: RoiCase) => rows.reduce((s, r) => s + r.v[c], 0);
  const mean = (f: (c: RoiCase) => number) => (cases.length ? cases.reduce((s, c) => s + f(c), 0) / cases.length : 0);
  const col = (c: RoiCase) => {
    const g = gross(c);
    return { gross: g, net: g - annualCost, multiple: annualCost > 0 ? g / annualCost : 0, pct: annualCost > 0 ? (g - annualCost) / annualCost : 0 };
  };
  const avgGross = mean(gross);
  return {
    col,
    avgRow: (r: SourceRow) => mean((c) => r.v[c]),
    avg: { gross: avgGross, net: avgGross - annualCost, multiple: annualCost > 0 ? avgGross / annualCost : 0, pct: annualCost > 0 ? (avgGross - annualCost) / annualCost : 0 },
  };
}

/**
 * The ROI sensitivity table by community: each community's sources of value in every case (from the model's own
 * per-community results), and its share of the annual cost of Teton, split by what each community actually pays
 * (`prices`: its yearly price, any consistent unit). The shares add up to `annualCost`, so the community totals
 * match the table by source. Only the sources in `keys` count (rows removed from the table drop out here too).
 */
export type CommunitySens = { i: number; v: Record<RoiCase, number>; rows: SourceRow[]; cost: number };

export function byCommunity(cases: Record<RoiCase, Totals[]>, keys: string[], prices: number[], annualCost: number): CommunitySens[] {
  const n = Math.max(0, ...CRED_CASES.map((c) => cases[c]?.length ?? 0));
  const priceSum = prices.slice(0, n).reduce((s, p) => s + Math.max(0, Number(p) || 0), 0);
  return Array.from({ length: n }, (_, i) => {
    const rows = sourceRows(Object.fromEntries(CRED_CASES.map((c) => [c, cases[c]?.[i] ?? ({} as Totals)])) as CaseTotals);
    const kept = SOURCES.filter((s) => keys.includes(s.key)).map((s) => rows.find((r) => r.key === s.key)).filter((r): r is SourceRow => !!r);
    const v = Object.fromEntries(CRED_CASES.map((c) => [c, kept.reduce((s, r) => s + r.v[c], 0)])) as Record<RoiCase, number>;
    const share = priceSum > 0 ? Math.max(0, Number(prices[i]) || 0) / priceSum : n ? 1 / n : 0;
    return { i, v, rows: kept, cost: annualCost * share };
  });
}
