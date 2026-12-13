import { describe, expect, it } from 'vitest';
import { calculate, cleanTiers, pointsFor, type CalcInput } from './plan';

const base: CalcInput = { kind: 'pilot', beds: 70, rate: 110, months: 3, waiverDeduction: 0, points: 3, arrRate: 0.05, pointValue: 500, ytdArr: 0, ytdPoints: 0, pacing: true };

describe('commission plan', () => {
  it('annualizes a 3-month pilot (× 4) and takes off a waiver deduction', () => {
    const r = calculate({ ...base, waiverDeduction: 14_000 });
    expect(r.contract).toBe(23_100);
    expect(r.arr).toBe(92_400);
    expect(r.commissionableArr).toBe(78_400);
    expect(r.arrCommission).toBeCloseTo(3_920);
    expect(r.pointsCommission).toBe(1_500);
    expect(r.total).toBeCloseTo(5_420);
    expect(r.firstHalf).toBeCloseTo(2_710);
  });

  it('defaults to no waiver deduction', () => {
    expect(calculate(base).commissionableArr).toBe(92_400);
  });

  it('pays the ARR kicker catch-up on the whole year when a deal passes $625K', () => {
    const r = calculate({ ...base, ytdArr: 560_000 });
    expect(r.arrKicker.crossed).toBe(true);
    // 6.5% on 652,400, less the 5% already owed on 560,000, less this deal's own 5%.
    expect(r.arrCatchUp).toBeCloseTo(652_400 * 0.065 - 560_000 * 0.05 - 92_400 * 0.05);
    expect(r.arrCommission + r.arrCatchUp).toBeCloseTo(652_400 * 0.065 - 28_000);
  });

  it('uses the kicker rate outright once the year is already past it', () => {
    const r = calculate({ ...base, ytdArr: 700_000 });
    expect(r.arrRateUsed).toBe(0.065);
    expect(r.arrCatchUp).toBe(0);
    expect(r.arrCommission).toBeCloseTo(92_400 * 0.065);
  });

  it('applies the Logo Points kicker to every point this year', () => {
    const r = calculate({ ...base, ytdPoints: 43 });
    expect(r.pointsKicker.crossed).toBe(true);
    expect(r.pointsCommission + r.pointsCatchUp).toBeCloseTo(46 * 500 * 1.25 - 43 * 500);
  });

  it('pays nothing this quarter under 50% pacing, but still shows what it’s worth', () => {
    const r = calculate({ ...base, pacing: false });
    expect(r.total).toBeGreaterThan(0);
    expect(r.firstHalf).toBe(0);
  });

  it('flags small, unpaid and non-standard pilots, and large deals', () => {
    const texts = (i: Partial<CalcInput>) => calculate({ ...base, ...i }).flags.filter((f) => f.tone !== 'ok').map((f) => f.text).join(' | ');
    expect(texts({ beds: 12 })).toMatch(/Under 20/);
    expect(texts({ rate: 0 })).toMatch(/unpaid/);
    expect(texts({ months: 6 })).toMatch(/6-month/);
    expect(texts({ waiverDeduction: 1 })).toMatch(/waived/);
    expect(texts({ beds: 2_000, ytdArr: 1_000_000 })).toMatch(/Large Deal Review/);
  });

  it('pays expansions 1% of First-Year ARR, no kicker', () => {
    const r = calculate({ ...base, kind: 'expansion', beds: 40, rate: 100, ytdArr: 900_000 });
    expect(r.arr).toBe(48_000);
    expect(r.total).toBeCloseTo(480);
    expect(r.arrCatchUp).toBe(0);
  });

  it('reads points from the size tiers', () => {
    const tiers = cleanTiers([{ minBeds: 200, points: 5 }, { minBeds: 0, points: 1 }, { minBeds: 100, points: 3 }]);
    expect(tiers.map((t) => t.minBeds)).toEqual([0, 100, 200]);
    expect(pointsFor(tiers, 99)).toBe(1);
    expect(pointsFor(tiers, 150)).toBe(3);
    expect(pointsFor(tiers, 400)).toBe(5);
    expect(() => cleanTiers([{ minBeds: 5, points: 1 }, { minBeds: 5, points: 2 }])).toThrow(/Two tiers/);
  });
});
