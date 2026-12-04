import { describe, expect, it } from 'vitest';
import { byCommunity, groupsByType, sensitivity, sourceRows, stressTests, type CaseTotals } from './credibility';

// The approved mock's figures (a test deal, not a real customer).
const t = (care: number, movein: number, staff: number, los: number, tech: number, falls: number) => ({
  recapturedCareRevenue: care,
  moveInImpact: movein,
  nightShiftSavings: staff,
  revenueFromLosIncrease: los,
  techReplacement: tech,
  fallCostAvoidance: falls,
  annualRoi: care + movein + staff + los + tech + falls,
});
const cases: CaseTotals = {
  stretch: t(979200, 373464, 217131, 136800, 91200, 37800),
  target: t(662400, 248976, 180943, 127680, 86640, 33600),
  base: t(489600, 174283, 144754, 76608, 82080, 21000),
  underperforming: t(331200, 74693, 0, 62016, 0, 16800),
};
const cost = 210668;

describe('ROI credibility pages', () => {
  it('lists every source with its amount per case, dropping ones worth nothing', () => {
    const rows = sourceRows(cases);
    expect(rows.map((r) => r.comp)).toEqual(['careRevenueRecapture', 'moveInImpact', 'staffingAlignment', 'fallsDischarge', 'techReplacement', 'fallsHospitalization']);
    expect(rows[2].v).toEqual({ stretch: 217131, target: 180943, base: 144754, underperforming: 0 });
    const off = { ...cases, target: { ...cases.target, techReplacement: 0 }, stretch: { ...cases.stretch, techReplacement: 0 }, base: { ...cases.base, techReplacement: 0 } };
    expect(sourceRows(off).some((r) => r.comp === 'techReplacement')).toBe(false);
  });

  it('groups the return by each component’s ROI type', () => {
    const g = groupsByType(sourceRows(cases), 'target', undefined);
    expect(g.map((x) => [x.id, x.total])).toEqual([
      ['savings', 301183],
      ['growth', 1039056],
    ]);
    expect(g[0].types).toEqual(['Cost Savings', 'Cost Avoidance']);
    expect(g[0].items.map((i) => i.comp)).toEqual(['staffingAlignment', 'techReplacement', 'fallsHospitalization']);
    // A component retyped as Risk Mitigation gets its own card; one with no type goes under Other.
    const g2 = groupsByType(sourceRows(cases), 'target', { fallsHospitalization: { depts: [], type: 'Risk Mitigation' }, techReplacement: { depts: [], type: null } });
    expect(g2.map((x) => [x.title, x.total])).toEqual([
      ['Cost Savings / Avoidance', 180943],
      ['Revenue Growth', 1039056],
      ['Other', 86640],
      ['Risk Mitigation', 33600],
    ]);
    expect(g2[0].types).toEqual(['Cost Savings']);
  });

  it('runs the stress tests', () => {
    const s = stressTests(sourceRows(cases), 'target', undefined, cost);
    expect(s.breakevenShare).toBeCloseTo(0.157, 3);
    expect(s.savingsOnly.toFixed(1)).toBe('1.4');
    expect(s.half.toFixed(1)).toBe('3.2');
    expect(s.noStaffing.toFixed(1)).toBe('5.5');
    expect(s.under.toFixed(1)).toBe('2.3');
  });

  it('totals the sensitivity table for the cases and rows shown', () => {
    const rows = sourceRows(cases);
    const s = sensitivity(rows, ['stretch', 'target', 'base', 'underperforming'], cost);
    expect(s.col('target')).toMatchObject({ gross: 1340239, net: 1129571 });
    expect(s.col('target').multiple.toFixed(1)).toBe('6.4');
    expect(Math.round(s.col('target').pct * 100)).toBe(536);
    expect(Math.round(s.col('underperforming').pct * 100)).toBe(130);
    expect(Math.round(s.avg.gross)).toBe(1162217);
    // Taking out a case and a row changes the average and totals.
    const s2 = sensitivity(rows.filter((r) => r.comp !== 'careRevenueRecapture'), ['target', 'base'], cost);
    expect(s2.col('target').gross).toBe(1340239 - 662400);
    expect(s2.avg.gross).toBe((1340239 - 662400 + 988325 - 489600) / 2);
  });
});

describe('byCommunity', () => {
  const t = (care: number, moveIn: number) => ({ recapturedCareRevenue: care, moveInImpact: moveIn, nightShiftSavings: 0, revenueFromLosIncrease: 0, techReplacement: 0, fallCostAvoidance: 0, annualRoi: care + moveIn });
  const cases = {
    stretch: [t(200, 20), t(100, 10)],
    target: [t(100, 10), t(50, 5)],
    base: [t(80, 8), t(40, 4)],
    underperforming: [t(40, 0), t(20, 0)],
  };
  it('splits the annual cost by each community’s price and sums its sources per case', () => {
    const r = byCommunity(cases, ['roi.benefit.care', 'roi.benefit.moveIn'], [3000, 1000], 400);
    expect(r.map((x) => x.cost)).toEqual([300, 100]);
    expect(r[0].v.target).toBe(110);
    expect(r[1].v.underperforming).toBe(20);
    expect(r[0].rows.map((x) => x.key)).toEqual(['roi.benefit.care', 'roi.benefit.moveIn']);
  });
  it('leaves out sources removed from the table', () => {
    const r = byCommunity(cases, ['roi.benefit.care'], [1, 1], 100);
    expect(r[0].v.target).toBe(100);
    expect(r[0].rows).toHaveLength(1);
    expect(r.map((x) => x.cost)).toEqual([50, 50]);
  });
  it('splits evenly when there are no prices', () => {
    expect(byCommunity(cases, ['roi.benefit.care'], [0, 0], 90).map((x) => x.cost)).toEqual([45, 45]);
  });
});
