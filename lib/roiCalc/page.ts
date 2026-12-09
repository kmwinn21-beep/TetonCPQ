/**
 * The figures the calculator's page shows, from the shared version and someone's numbers: Teton's case and theirs,
 * the cost of Teton a year (as the proposal's returns page works it out), the stress tests and the four cases'
 * sensitivity columns (Teton's own; only "Yours" moves).
 */
import type { RoiCase } from '@/lib/model/types';
import type { QuoteDraft } from '@/lib/quote/draft';
import { capexFor, type StoredOutputs } from '@/lib/quote/outputs';
import { CRED_CASES } from '@/lib/proposal/credibility';
import { communityCostWeights, costShare, joinNames, roiMask } from '@/lib/proposal/roiScope';
import { calc, calcStress, changedKeys, baseValues, LINES, type CalcResult, type LineId, type Overrides } from './calc';

/** What Teton costs a year: the equipment purchase spread over its useful life, or the run-rate subscription. */
export function annualCostOf(draft: QuoteDraft, outputs: StoredOutputs): number {
  const sel = outputs.annual[outputs.roiCase].totals;
  if (draft.presentation !== 'opex') {
    const c = capexFor(outputs, draft);
    if (c.ownershipMonths > 0) return c.ownershipTotal / (c.ownershipMonths / 12);
  }
  return sel.annualRoi - outputs.kpis.runRateAnnualNetBenefit;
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
  cost: number;
  caseName: string;
  base: CalcResult;
  mine: CalcResult;
  changed: number;
  baseValues: ReturnType<typeof baseValues>;
  stress: ReturnType<typeof calcStress>;
  baseStress: ReturnType<typeof calcStress>;
  /** The communities it covers, when the proposal shows the return for some only ("Based on … (2 of 3 communities).") */
  scope: string | null;
  /** Sensitivity columns: Teton's four cases, with "Yours" after the modeled one once something has changed. */
  cols: Array<{ id: RoiCase | 'yours'; name: string; modeled: boolean; lines: Record<string, number>; total: number }>;
}

export function calcPage(draft: QuoteDraft, outputs: StoredOutputs, o: Overrides): CalcPage {
  // Some communities only (draft.roiOnly): their value, against their share of the cost of Teton.
  const mask = roiMask(draft.communities, draft.roiOnly);
  const cost = annualCostOf(draft, outputs) * costShare(mask ? communityCostWeights(draft, outputs, draft.presentation !== 'opex') : [], mask);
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
    cols.push({ id: c, name: modeled ? `Modeled ${CASE_NAME[c]}` : CASE_NAME[c], modeled, lines, total: Object.values(lines).reduce((s, v) => s + v, 0) });
    if (modeled && changed) cols.push({ id: 'yours', name: 'Yours', modeled: false, lines: Object.fromEntries(mine.lines.map((l) => [l.id, l.value])), total: mine.total });
  }
  const names = mask ? draft.communities.filter((_, i) => mask[i]).map((c, i) => c.name?.trim() || `Community ${i + 1}`) : [];
  const scope = mask && draft.roiLine !== false ? `Based on ${joinNames(names)} (${names.length} of ${draft.communities.length} communities).` : null;
  return { cost, scope, caseName: CASE_NAME[outputs.roiCase], base, mine, changed, baseValues: bv, stress: calcStress(mine, cost), baseStress: calcStress(base, cost), cols };
}

export const money = (n: number) => `${n < 0 ? '−' : ''}$${Math.round(Math.abs(n)).toLocaleString('en-US')}`;
export const times = (n: number) => `${n.toFixed(1)}×`;
/** A signed whole percent (−37.5% shows as −38%, not −37%). */
export const signedPct = (d: number) => `${d < 0 ? '−' : '+'}${Math.round(Math.abs(d) * 100)}%`;
