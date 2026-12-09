/**
 * Goal seek for the ROI calculator's return on cost: find Teton improvement metrics (per case) that give each case
 * the return the rep asks for, using the same engine and the same figures the prospect's calculator shows
 * (the four cases' lines over what Teton costs a year).
 *
 * Each case is solved on its own: a case's return depends only on its own metrics. Two ways to solve:
 * - together: every allowed metric moves in proportion to where it is now (the case keeps its shape);
 * - fewest: as few metrics as possible — the one that gets there with the smallest move (as a share of its range),
 *   adding the next only when one can't reach the goal alone.
 * Results are rounded to whole steps (1%, or 0.5% for LOC gaps), then stepped onto the goal to a tenth of a ×.
 */
import { ROI_CASES, type CaseMetrics, type RoiCase } from '@/lib/model/types';
import { uniformCaseMetrics } from '@/lib/model/defaults';
import { annualForCase } from '@/lib/model/annual';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import type { QuoteDraft } from '@/lib/quote/draft';
import type { StoredOutputs } from '@/lib/quote/outputs';
import { calc } from './calc';
import { annualCostOf, calcPage, FIELD } from './page';
import { roiMask } from '@/lib/proposal/roiScope';
import type { AnnualCaseResult } from '@/lib/model/annual';

export type MetricKey = keyof CaseMetrics;
export type SeekHow = 'together' | 'fewest';

export const SEEK_METRICS: Array<{ key: MetricKey; label: string; step: number; max: number }> = [
  { key: 'fallReduction', label: 'Fall reduction', step: 0.01, max: 1 },
  { key: 'locGapIdentifiedPerMonth', label: 'LOC gaps identified / mo', step: 0.005, max: 1 },
  { key: 'moveInUplift', label: 'Move-in uplift', step: 0.01, max: 1 },
  { key: 'staffingAlignment', label: 'Staffing alignment', step: 0.01, max: 1 },
  { key: 'techReplacement', label: 'Tech replacement', step: 0.01, max: 1 },
];

export type CaseTable = Record<RoiCase, CaseMetrics>;

/** The metrics each case runs on now (the workbook's uniform values while "Customize case metrics" is off). */
export function caseMetricsOf(d: QuoteDraft): CaseTable {
  const t = d.customizeCaseMetrics ? d.caseMetrics : uniformCaseMetrics(toModelInputs(d).client, d.caseMetrics);
  return Object.fromEntries(ROI_CASES.map((c) => [c, { ...t[c] }])) as CaseTable;
}

/** The draft with these metrics written in (customized, so they're used as they are). */
export function withCaseMetrics(d: QuoteDraft, t: CaseTable): QuoteDraft {
  return { ...d, customizeCaseMetrics: true, caseMetrics: Object.fromEntries(ROI_CASES.map((c) => [c, { ...t[c] }])) as CaseTable };
}

/** What it takes to work out a case's return on cost, the way the calculator's table does. */
export interface ReturnBasis {
  cost: number;
  fields: Array<(typeof FIELD)[keyof typeof FIELD]>;
  /** Some communities only (draft.roiOnly): their value, against their share of the cost. */
  mask?: boolean[] | null;
}

/** A case's value the way the calculator counts it: its lines, over the communities it covers. */
function valueOf(r: AnnualCaseResult, b: ReturnBasis): number {
  const sum = (x: Record<string, unknown>) => b.fields.reduce((s, f) => s + (Number(x[f]) || 0), 0);
  return b.mask ? r.communities.reduce((s, x, i) => s + (b.mask![i] ? sum(x as unknown as Record<string, unknown>) : 0), 0) : sum(r.totals as unknown as Record<string, unknown>);
}
export function returnBasis(d: QuoteDraft, outputs: StoredOutputs): ReturnBasis {
  const ids = new Set(calc(d, {}).lines.map((l) => l.id));
  // The communities and products it covers (the calculator's own cost basis), when it isn't all of them.
  const scoped = !!d.roiOnly?.length || !!d.roiOut?.length;
  return { cost: scoped ? calcPage(d, outputs, {}).cost : annualCostOf(d, outputs), mask: roiMask(d.communities, d.roiOnly), fields: (Object.keys(FIELD) as Array<keyof typeof FIELD>).filter((k) => ids.has(k)).map((k) => FIELD[k]) };
}

export function caseReturn(d: QuoteDraft, c: RoiCase, m: CaseMetrics, b: ReturnBasis): number {
  return valueOf(annualForCase(toModelInputs(withCaseMetrics(d, { ...caseMetricsOf(d), [c]: m })), c), b) / (b.cost || 1);
}

export function caseReturns(d: QuoteDraft, t: CaseTable, b: ReturnBasis): Record<RoiCase, number> {
  const inputs = toModelInputs(withCaseMetrics(d, t));
  return Object.fromEntries(
    ROI_CASES.map((c) => {
      return [c, valueOf(annualForCase(inputs, c), b) / (b.cost || 1)];
    }),
  ) as Record<RoiCase, number>;
}

export interface SeekResult {
  metrics: CaseTable;
  reach: Record<RoiCase, number>;
  hit: Record<RoiCase, boolean>;
}

const TOL = 0.05; // the return shows to a tenth of a ×

/** One case: the metrics (allowed ones moved) that bring its return to the goal, or as close as they can. */
export function seekCase(d: QuoteDraft, c: RoiCase, goal: number, levers: MetricKey[], how: SeekHow, b: ReturnBasis, ref?: CaseMetrics): CaseMetrics {
  const base = caseMetricsOf(d)[c];
  const defs = SEEK_METRICS.filter((m) => levers.includes(m.key));
  if (!defs.length || !(goal > 0)) return base;
  const refM = ref ?? caseMetricsOf(d).target;
  const ev = (v: number[]) => {
    const m = { ...base };
    defs.forEach((def, j) => (m[def.key] = v[j]));
    return caseReturn(d, c, m, b);
  };
  // Lever j at scale s: in proportion to where it is now (from zero, a share of the Target case's value).
  const at = (j: number, s: number) => {
    const def = defs[j];
    const v0 = base[def.key];
    const v = v0 > 0 ? v0 * s : Math.max(0, s - 1) * (refM[def.key] || def.step * 10);
    return Math.min(def.max, Math.max(0, v));
  };
  const bisect = (f: (s: number) => number) => {
    let lo = 0;
    let hi = 1;
    while (f(hi) < goal && hi < 64) hi *= 2;
    if (f(hi) < goal) return { s: hi, ok: false };
    if (f(lo) > goal) return { s: lo, ok: false };
    for (let k = 0; k < 30; k++) {
      const mid = (lo + hi) / 2;
      if (f(mid) < goal) lo = mid;
      else hi = mid;
    }
    return { s: hi, ok: true };
  };
  let vals = defs.map((def) => base[def.key]);
  // Already there: leave it exactly as it is.
  if (Math.abs(ev(vals) - goal) < TOL) return base;
  if (how === 'together') {
    const r = bisect((s) => ev(defs.map((_, j) => at(j, s))));
    vals = defs.map((_, j) => at(j, r.s));
  } else {
    let free = defs.map((_, j) => j);
    while (free.length) {
      let best: { j: number; v: number; ok: boolean; score: number } | null = null;
      for (const j of free) {
        const f = (s: number) => ev(vals.map((v, i) => (i === j ? at(j, s) : v)));
        const r = bisect(f);
        const v = at(j, r.s);
        const score = r.ok ? Math.abs(v - base[defs[j].key]) / defs[j].max : 10 + Math.abs(f(r.s) - goal);
        if (!best || score < best.score) best = { j, v, ok: r.ok, score };
      }
      vals[best!.j] = best!.v;
      if (best!.ok) break;
      free = free.filter((j) => j !== best!.j);
    }
  }
  // Whole steps, then step onto the goal (only the metrics already moved, when solving for fewest changes).
  const snap = (v: number, j: number) => Math.min(defs[j].max, Math.max(0, Math.round(v / defs[j].step) * defs[j].step));
  vals = vals.map(snap);
  const moved = vals.map((v, j) => Math.abs(v - base[defs[j].key]) > 1e-9);
  // Fewest changes: step only what already moved; if that can't land on the goal, let one more in.
  let wide = how !== 'fewest' || !moved.some(Boolean);
  for (let k = 0; k < 60; k++) {
    const gap = goal - ev(vals);
    if (Math.abs(gap) < TOL) break;
    let best: number[] | null = null;
    let bestErr = Math.abs(gap);
    defs.forEach((def, j) => {
      if (!wide && !moved[j]) return;
      const t = vals.slice();
      t[j] = snap(t[j] + Math.sign(gap) * def.step, j);
      const e = Math.abs(goal - ev(t));
      if (e < bestErr - 1e-9) {
        bestErr = e;
        best = t;
      }
    });
    if (!best) {
      if (wide) break;
      wide = true;
      continue;
    }
    vals = best;
  }
  const out = { ...base };
  defs.forEach((def, j) => (out[def.key] = round6(vals[j])));
  return out;
}

const round6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Every case with a goal: solved on its own. Cases without a goal keep their metrics. */
export function seekGoals(d: QuoteDraft, outputs: StoredOutputs, goals: Partial<Record<RoiCase, number>>, levers: MetricKey[], how: SeekHow): SeekResult {
  const b = returnBasis(d, outputs);
  const now = caseMetricsOf(d);
  const metrics = Object.fromEntries(ROI_CASES.map((c) => [c, goals[c] != null ? seekCase(d, c, goals[c]!, levers, how, b, now.target) : now[c]])) as CaseTable;
  const reach = caseReturns(d, metrics, b);
  const hit = Object.fromEntries(ROI_CASES.map((c) => [c, goals[c] == null || Math.abs(reach[c] - goals[c]!) < TOL])) as Record<RoiCase, boolean>;
  return { metrics, reach, hit };
}

/** How many metrics differ between two tables. */
export function metricChanges(a: CaseTable, b: CaseTable): number {
  let n = 0;
  for (const c of ROI_CASES) for (const m of SEEK_METRICS) if (Math.abs(a[c][m.key] - b[c][m.key]) > 1e-9) n++;
  return n;
}
