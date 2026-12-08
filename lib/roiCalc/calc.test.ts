import { describe, expect, it } from 'vitest';
import { priceBook } from '@/lib/pricing/catalog';
import { defaultDraft, newCommunity, type QuoteDraft } from '@/lib/quote/draft';
import { computeOutputs } from '@/lib/quote/outputs';
import { annualForCase } from '@/lib/model/annual';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { baseValues, calc, calcStress, changedKeys, fmtValue, sanitizeOverrides, trimOverrides } from './calc';
import { calcPage, signedPct } from './page';

const book = priceBook();
const draft = (): QuoteDraft => {
  const d = defaultDraft('Maple Grove', book, new Date(Date.UTC(2026, 10, 12)));
  d.communities = [
    { ...newCommunity(0), name: 'A', alBeds: 60, occupancy: 0.9 },
    { ...newCommunity(1), name: 'B', alBeds: 40, occupancy: null },
  ];
  return d;
};

describe('ROI calculator', () => {
  it('with no changes it matches the engine and the stored outputs', () => {
    const d = draft();
    const r = calc(d, {});
    const t = annualForCase(toModelInputs(d), d.roiCase).totals;
    expect(r.total).toBeCloseTo(t.annualRoi, 6);
    const stored = computeOutputs(d, book).outputs;
    expect(r.total).toBeCloseTo(stored.annual[stored.roiCase].totals.annualRoi, 6);
    expect(r.lines.length).toBeGreaterThan(0);
    expect(r.savings + r.growth).toBeCloseTo(r.total, 6);
  });

  it('occupancy is the units-weighted average and an override applies to every community', () => {
    const d = draft();
    const b = baseValues(d);
    const units = toModelInputs(d).communities.map((c) => c.units);
    const expected = (units[0] * 0.9 + units[1] * d.client.occupancy) / (units[0] + units[1]);
    expect(b.occupancy).toBeCloseTo(expected, 9);
    const r = calc(d, { occupancy: 0.5 });
    expect(r.values.occupancy).toBeCloseTo(0.5, 9);
    expect(r.working.residents).toBeLessThan(calc(d, {}).working.residents);
  });

  it('rent flows into new-resident revenue unless the proposal sets it', () => {
    const d = draft();
    d.client.avgRevenuePerResidentOverride = null;
    const b = baseValues(d);
    const r = calc(d, { avgRent: b.avgRent + 1000 });
    expect(r.values.avgRevenue).toBeCloseTo(b.avgRevenue + 1000, 6);
    d.client.avgRevenuePerResidentOverride = 7000;
    expect(calc(d, { avgRent: 9000 }).values.avgRevenue).toBe(7000);
    expect(calc(d, { avgRevenue: 8000 }).values.avgRevenue).toBe(8000);
  });

  it('performance changes move the selected case only', () => {
    const d = draft();
    const base = calc(d, {});
    const r = calc(d, { fallRed: 0 });
    expect(r.values.fallRed).toBe(0);
    expect(r.total).toBeLessThan(base.total);
    expect(r.underTotal).toBeCloseTo(base.underTotal, 6);
  });

  it('a lower wage lowers staffing savings', () => {
    const d = draft();
    const b = baseValues(d);
    const s = (o: object) => calc(d, o).lines.find((l) => l.id === 'staff')?.value ?? 0;
    expect(s({ wage: b.wage / 2 })).toBeLessThan(s({}));
  });

  it('switched-off components leave their line out', () => {
    const d = draft();
    d.components = { ...d.components, techReplacement: false };
    expect(calc(d, {}).lines.some((l) => l.id === 'tech')).toBe(false);
  });

  it('sanitize keeps known, finite, in-range numbers and drops perf when locked', () => {
    const o = sanitizeOverrides({ occupancy: 2, wage: '30', bogus: 5, falls: 'x', hospPct: null, fallRed: 0.4 });
    expect(o).toEqual({ occupancy: 1, wage: 30, fallRed: 0.4 });
    expect(sanitizeOverrides({ wage: 30, fallRed: 0.4, staff: 0.1 }, { lockPerf: true })).toEqual({ wage: 30 });
    expect(sanitizeOverrides(null)).toEqual({});
    expect(sanitizeOverrides('x')).toEqual({});
  });

  it('changed keys and trim ignore values equal to the proposal', () => {
    const d = draft();
    const b = baseValues(d);
    const o = { wage: b.wage, shift: b.shift + 1, fallRed: 0.1 };
    expect(changedKeys(b, o)).toEqual(['shift', 'fallRed']);
    expect(trimOverrides(b, o)).toEqual({ shift: b.shift + 1, fallRed: 0.1 });
  });

  it('stress tests divide by the annual cost', () => {
    const d = draft();
    const r = calc(d, {});
    const s = calcStress(r, r.total / 4);
    expect(s.breakevenShare).toBeCloseTo(0.25, 9);
    expect(s.half).toBeCloseTo(2, 9);
    expect(s.savingsOnly).toBeCloseTo((r.savings / r.total) * 4, 9);
    expect(s.under).toBeCloseTo((r.underTotal / r.total) * 4, 9);
    expect(calcStress(r, 0).half).toBe(0);
  });

  it('page figures: a Yours column after the modeled case only once something changed', () => {
    const d = draft();
    const out = computeOutputs(d, book).outputs;
    const p0 = calcPage(d, out, {});
    expect(p0.cols.map((c) => c.id)).toEqual(['stretch', 'target', 'base', 'underperforming']);
    expect(p0.cols[1]).toMatchObject({ name: 'Modeled Target', modeled: true });
    expect(p0.cols[1].total).toBeCloseTo(p0.base.total, 4);
    expect(p0.cost).toBeGreaterThan(0);
    const p1 = calcPage(d, out, { wage: baseValues(d).wage + 5 });
    expect(p1.changed).toBe(1);
    expect(p1.cols.map((c) => c.id)).toEqual(['stretch', 'target', 'yours', 'base', 'underperforming']);
    expect(p1.cols[2].total).toBeCloseTo(p1.mine.total, 6);
    expect(p1.stress.half).toBeCloseTo(p1.mine.total / 2 / p1.cost, 9);
    expect(signedPct(-0.375)).toBe('−38%');
    expect(signedPct(0.125)).toBe('+13%');
  });

  it('formats values', () => {
    expect(fmtValue('occupancy', 0.876)).toBe('87.6%');
    expect(fmtValue('wage', 18.5)).toBe('$18.50');
    expect(fmtValue('hospCost', 12000)).toBe('$12,000');
    expect(fmtValue('los', 3)).toBe('3 mo');
    expect(fmtValue('shift', 12)).toBe('12h');
  });
});
