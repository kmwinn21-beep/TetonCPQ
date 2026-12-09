/**
 * The figures the calculator's page shows, from the shared version and someone's numbers: Teton's case and theirs,
 * the cost of Teton a year (as the proposal's returns page works it out), the stress tests and the four cases'
 * sensitivity columns (Teton's own; only "Yours" moves).
 */
import type { RoiCase } from '@/lib/model/types';
import type { QuoteDraft } from '@/lib/quote/draft';
import type { StoredOutputs } from '@/lib/quote/outputs';
import { CRED_CASES } from '@/lib/proposal/credibility';
import { costShare, roiMask } from '@/lib/proposal/roiScope';
import { annualCost, basedOnLine, roiCostBasis, roiOptional, roiOutOf, roiProductNames, roiProductWords, type RoiProduct } from '@/lib/proposal/roiProducts';
import { calc, calcStress, changedKeys, baseValues, LINES, type CalcResult, type LineId, type Overrides } from './calc';

/** What Teton costs a year: the equipment purchase spread over its useful life, or the run-rate subscription. */
export function annualCostOf(draft: QuoteDraft, outputs: StoredOutputs): number {
  return annualCost(draft, outputs);
}

/** The products left out of this return: the person's own choice where the rep lets them choose, else the card's. */
export function calcOut(draft: QuoteDraft, o: Overrides): RoiProduct[] {
  return roiOutOf(draft, draft.roiProdSwitch && o.prodOut ? o.prodOut : draft.roiOut);
}

/** Products this person put in or left out, against the card's choice (Teton's case): out is where they are now. */
export function prodChanges(draft: QuoteDraft, o: Overrides): Array<{ id: RoiProduct; out: boolean }> {
  const base = roiOutOf(draft, draft.roiOut);
  const mine = calcOut(draft, o);
  return roiOptional(draft)
    .filter((p) => base.includes(p) !== mine.includes(p))
    .map((id) => ({ id, out: mine.includes(id) }));
}

/** Everything this person changed: numbers and products. */
export function changeCount(draft: QuoteDraft, o: Overrides): number {
  return changedKeys(baseValues(draft), o).length + prodChanges(draft, o).length;
}

/** "1 number", "2 products", "2 numbers, 1 product". */
export function changeWords(numbers: number, products: number): string {
  const n = numbers ? `${numbers} ${numbers === 1 ? 'number' : 'numbers'}` : '';
  const p = products ? `${products} ${products === 1 ? 'product' : 'products'}` : '';
  return [n, p].filter(Boolean).join(', ');
}

export const CASE_NAME: Record<RoiCase, string> = { stretch: 'Stretch', target: 'Target', base: 'Base', underperforming: 'Under perform' };

export const FIELD: Record<LineId, 'nightShiftSavings' | 'fallCostAvoidance' | 'techReplacement' | 'recapturedCareRevenue' | 'moveInImpact' | 'revenueFromLosIncrease'> = {
  staff: 'nightShiftSavings',
  fall: 'fallCostAvoidance',
  tech: 'techReplacement',
  care: 'recapturedCareRevenue',
  move: 'moveInImpact',
  los: 'revenueFromLosIncrease',
};

export interface CalcPage {
  /** What Teton costs a year for this person's products. */
  cost: number;
  /** What it costs for the card's products: Teton's case. */
  baseCost: number;
  /** Products this person put in or left out (against the card). */
  prodChanges: Array<{ id: RoiProduct; out: boolean }>;
  caseName: string;
  base: CalcResult;
  mine: CalcResult;
  changed: number;
  baseValues: ReturnType<typeof baseValues>;
  stress: ReturnType<typeof calcStress>;
  baseStress: ReturnType<typeof calcStress>;
  /** The communities and products it covers, when it isn't all of them ("Based on … (2 of 3 communities)."). */
  scope: string | null;
  /** The products: the ones that can be left out, the ones that are, their names, and whether this person can choose. */
  products: { optional: RoiProduct[]; out: RoiProduct[]; names: Record<'monitoring' | RoiProduct, string>; canChoose: boolean };
  /** Sensitivity columns: Teton's four cases, with "Yours" after the modeled one once something has changed. */
  cols: Array<{ id: RoiCase | 'yours'; name: string; modeled: boolean; lines: Record<string, number>; total: number; cost: number }>;
}

export function calcPage(draft: QuoteDraft, outputs: StoredOutputs, o: Overrides): CalcPage {
  // Some communities only (draft.roiOnly): their value, against their share of the cost of Teton.
  // Products left out: their cost comes off; the value is the same (every benefit comes from Resident Monitoring).
  const mask = roiMask(draft.communities, draft.roiOnly);
  const basis = roiCostBasis(draft, outputs, calcOut(draft, o));
  const cost = basis.annual * costShare(mask ? basis.weights : [], mask);
  // Teton's case keeps the card's products; a product put in or left out is a change, like a number.
  const pc = prodChanges(draft, o);
  const bBasis = pc.length ? roiCostBasis(draft, outputs, roiOutOf(draft, draft.roiOut)) : basis;
  const baseCost = pc.length ? bBasis.annual * costShare(mask ? bBasis.weights : [], mask) : cost;
  const base = calc(draft, {});
  const mine = calc(draft, o);
  const bv = baseValues(draft);
  const changed = changedKeys(bv, o).length;
  const lineIds = new Set(base.lines.map((l) => l.id));
  const cols: CalcPage['cols'] = [];
  for (const c of CRED_CASES) {
    const t = outputs.annual[c].totals;
    const comms = outputs.annual[c].communities ?? [];
    const at = (f: (typeof FIELD)[LineId]) => (mask ? comms.reduce((s, x, i) => s + (mask[i] ? Number(x[f]) || 0 : 0), 0) : Number(t[f]) || 0);
    const lines = Object.fromEntries(LINES.filter((l) => lineIds.has(l.id)).map((l) => [l.id, at(FIELD[l.id])]));
    const modeled = c === outputs.roiCase;
    cols.push({ id: c, name: modeled ? `Modeled ${CASE_NAME[c]}` : CASE_NAME[c], modeled, lines, total: Object.values(lines).reduce((s, v) => s + v, 0), cost: baseCost });
    if (modeled && (changed || pc.length)) cols.push({ id: 'yours', name: 'Yours', modeled: false, lines: Object.fromEntries(mine.lines.map((l) => [l.id, l.value])), total: mine.total, cost });
  }
  const names = mask ? draft.communities.filter((_, i) => mask[i]).map((c, i) => c.name?.trim() || `Community ${i + 1}`) : [];
  const scope = basedOnLine(mask && draft.roiLine !== false ? { names, total: draft.communities.length } : null, roiProductWords(draft, basis.out));
  const optional = roiOptional(draft);
  const products = { optional, out: basis.out, names: roiProductNames(draft), canChoose: !!draft.roiProdSwitch && optional.length > 0 };
  return { cost, baseCost, prodChanges: pc, scope, products, caseName: CASE_NAME[outputs.roiCase], base, mine, changed, baseValues: bv, stress: calcStress(mine, cost), baseStress: calcStress(base, baseCost), cols };
}

export const money = (n: number) => `${n < 0 ? '−' : ''}$${Math.round(Math.abs(n)).toLocaleString('en-US')}`;
export const times = (n: number) => `${n.toFixed(1)}×`;
/** A signed whole percent (−37.5% shows as −38%, not −37%). */
export const signedPct = (d: number) => `${d < 0 ? '−' : '+'}${Math.round(Math.abs(d) * 100)}%`;
