import { describe, expect, it } from 'vitest';
import { priceBook } from '@/lib/pricing/catalog';
import { defaultDraft, newCommunity, type QuoteDraft } from '@/lib/quote/draft';
import { computeOutputs } from '@/lib/quote/outputs';
import { ROI_CASES } from '@/lib/model/types';
import { calcPage } from './page';
import { caseMetricsOf, caseReturns, metricChanges, returnBasis, seekGoals, withCaseMetrics, type MetricKey } from './goalSeek';

const book = priceBook();
const draft = (): QuoteDraft => {
  const d = defaultDraft('Maple Grove', book, new Date(Date.UTC(2026, 10, 12)));
  d.communities = [
    { ...newCommunity(0), name: 'A', alBeds: 60, occupancy: 0.9 },
    { ...newCommunity(1), name: 'B', alBeds: 40, occupancy: null },
  ];
  return d;
};
const ALL: MetricKey[] = ['fallReduction', 'locGapIdentifiedPerMonth', 'moveInUplift', 'staffingAlignment', 'techReplacement'];

describe('ROI goal seek', () => {
  it('works out each case’s return the way the calculator’s table does', () => {
    const d = draft();
    const out = computeOutputs(d, book).outputs;
    const pg = calcPage(d, out, {});
    const r = caseReturns(d, caseMetricsOf(d), returnBasis(d, out));
    for (const col of pg.cols) if (col.id !== 'yours') expect(r[col.id]).toBeCloseTo(col.total / pg.cost, 6);
  });

  it('what Teton costs a year doesn’t move with the metrics', () => {
    const d = draft();
    const out = computeOutputs(d, book).outputs;
    const t = caseMetricsOf(d);
    t.target = { ...t.target, fallReduction: t.target.fallReduction * 1.5, staffingAlignment: 0.2 };
    const d2 = withCaseMetrics(d, t);
    expect(returnBasis(d2, computeOutputs(d2, book).outputs).cost).toBeCloseTo(returnBasis(d, out).cost, 6);
  });

  for (const how of ['together', 'fewest'] as const) {
    it(`hits each goal (${how}), and the calculator then shows those returns`, () => {
      const d = draft();
      const out = computeOutputs(d, book).outputs;
      const now = caseReturns(d, caseMetricsOf(d), returnBasis(d, out));
      const goals = { stretch: +(now.stretch * 1.15).toFixed(1), target: +(now.target * 0.95).toFixed(1), base: +(now.base * 0.9).toFixed(1), underperforming: +(now.underperforming * 1.2).toFixed(1) };
      const t0 = Date.now();
      const res = seekGoals(d, out, goals, ALL.filter((k) => k !== 'techReplacement'), how);
      const ms = Date.now() - t0;
      expect(ms).toBeLessThan(3000);
      for (const c of ROI_CASES) {
        expect(res.hit[c]).toBe(true);
        expect(Math.abs(res.reach[c] - goals[c])).toBeLessThan(0.05);
        expect(res.metrics[c].techReplacement).toBe(caseMetricsOf(d)[c].techReplacement);
      }
      const d2 = withCaseMetrics(d, res.metrics);
      const pg = calcPage(d2, computeOutputs(d2, book).outputs, {});
      for (const col of pg.cols) if (col.id !== 'yours') expect((col.total / pg.cost).toFixed(1)).toBe(goals[col.id].toFixed(1));
    });
  }

  it('fewest changes moves fewer metrics than moving together', () => {
    const d = draft();
    const out = computeOutputs(d, book).outputs;
    const now = caseReturns(d, caseMetricsOf(d), returnBasis(d, out));
    const goals = { stretch: +(now.stretch * 1.1).toFixed(1), target: +(now.target * 1.1).toFixed(1), base: +(now.base * 1.1).toFixed(1), underperforming: +(now.underperforming * 1.1).toFixed(1) };
    const a = seekGoals(d, out, goals, ALL, 'together');
    const b = seekGoals(d, out, goals, ALL, 'fewest');
    expect(metricChanges(caseMetricsOf(d), b.metrics)).toBeLessThan(metricChanges(caseMetricsOf(d), a.metrics));
    expect(metricChanges(caseMetricsOf(d), b.metrics)).toBeLessThanOrEqual(8);
  });

  it('says so when a goal is out of reach, and gets as close as it can within the caps', () => {
    const d = draft();
    const out = computeOutputs(d, book).outputs;
    const res = seekGoals(d, out, { target: 500 }, ['techReplacement'], 'together');
    expect(res.hit.target).toBe(false);
    expect(res.metrics.target.techReplacement).toBeLessThanOrEqual(1);
    expect(res.hit.stretch).toBe(true); // no goal: left as is
  });

  it('starts from the uniform values while Customize case metrics is off', () => {
    const d = draft();
    d.customizeCaseMetrics = false;
    const m = caseMetricsOf(d);
    expect(m.target.techReplacement).toBe(1);
    expect(withCaseMetrics(d, m).customizeCaseMetrics).toBe(true);
    const out = computeOutputs(d, book).outputs;
    const b = returnBasis(d, out);
    expect(caseReturns(withCaseMetrics(d, m), m, b).target).toBeCloseTo(caseReturns(d, m, b).target, 9);
  });
});

describe('ROI goal seek: goals already met', () => {
  it('leaves a case alone when its return already shows the goal', () => {
    const d = draft();
    const out = computeOutputs(d, book).outputs;
    const now = caseReturns(d, caseMetricsOf(d), returnBasis(d, out));
    const goals = Object.fromEntries(ROI_CASES.map((c) => [c, +now[c].toFixed(1)]));
    for (const how of ['together', 'fewest'] as const) expect(metricChanges(caseMetricsOf(d), seekGoals(d, out, goals, ALL, how).metrics)).toBe(0);
  });
});

describe('ROI goal seek: a narrower scope', () => {
  it('counts only the picked communities and products, like the calculator does', () => {
    const base = draft();
    const d = { ...base, roiOnly: [base.communities[0].id] };
    const out = computeOutputs(d, book).outputs;
    const b = returnBasis(d, out);
    expect(b.mask).toEqual([true, false]);
    expect(b.cost).toBeCloseTo(calcPage(d, out, {}).cost, 6);
    const pg = calcPage(d, out, {});
    const r = caseReturns(d, caseMetricsOf(d), b);
    for (const col of pg.cols) if (col.id !== 'yours') expect(r[col.id]).toBeCloseTo(col.total / pg.cost, 6);
    const all = caseReturns(draft(), caseMetricsOf(d), returnBasis(draft(), computeOutputs(draft(), book).outputs));
    expect(r.target).not.toBeCloseTo(all.target, 3);
  });
});
