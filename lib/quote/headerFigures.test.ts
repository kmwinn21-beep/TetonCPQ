import { describe, expect, it } from 'vitest';
import { priceBook } from '@/lib/pricing/catalog';
import { buildPriceLines, lineTotal } from '@/lib/pricing/lines';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { defaultDraft, newCommunity } from '@/lib/quote/draft';
import { proposalProducts } from '@/lib/margin/products';
import { dealTypeOf, headerFigures, scopeSummary } from './headerFigures';

const book = priceBook();
const draft = () => {
  const d = defaultDraft('H SL', book, new Date(Date.UTC(2026, 10, 12)));
  d.communities = [
    { ...newCommunity(0), name: 'A', alBeds: 40, additionalSensors: 10, pilot: true },
    { ...newCommunity(1), name: 'B', alBeds: 20, pilot: false },
  ];
  return d;
};

describe('header card figures', () => {
  it('opex: pilot, one-time and recurring add up to the contract total', () => {
    const d = draft();
    const f = headerFigures(d, book);
    expect(f.type).toBe('opex');
    expect(f.pilot).toMatchObject({ rate: d.commercial.pilotRate, months: d.schedule.pilotLengthMonths, beds: 40 });
    expect(f.pilot!.total).toBeCloseTo(40 * d.commercial.pilotRate * d.schedule.pilotLengthMonths, 2);
    const all = buildPriceLines(d, toModelInputs(d), book).reduce((s, l) => s + lineTotal(l), 0);
    expect(f.total).toBeCloseTo(all, 2);
    // The run rate: each community's latest rate, once (not every billing segment added up).
    expect(f.recurringMonthly * f.termMonths).toBeGreaterThanOrEqual(f.recurringTotal * 0.99);
    expect(f.recurringMonthly * (f.termMonths - d.schedule.pilotLengthMonths - 1)).toBeLessThanOrEqual(f.recurringTotal);
    // The products table adds up to the same total.
    expect(proposalProducts(d, book, f.basis).reduce((s, r) => s + r.total, 0)).toBeCloseTo(f.total, 2);
  });

  it('no pilot: the pilot tile is empty', () => {
    const d = draft();
    d.communities = d.communities.map((c) => ({ ...c, pilot: false }));
    expect(headerFigures(d, book).pilot).toBeNull();
  });

  it('a free pilot still shows (rate 0)', () => {
    const d = draft();
    d.commercial.pilotRate = 0;
    expect(headerFigures(d, book).pilot).toMatchObject({ rate: 0, beds: 40 });
  });

  it('capex: equipment purchase', () => {
    const d = { ...draft(), presentation: 'capex' as const };
    const f = headerFigures(d, book);
    expect([dealTypeOf(d), f.basis]).toEqual(['capex', 'purchase']);
    expect(f.oneTime).toBeGreaterThan(0);
    expect(f.total).toBeCloseTo((f.pilot?.total ?? 0) + f.oneTime + f.recurringTotal, 2);
  });

  it('scope summary: rooms, beds, sensors', () => {
    const s = scopeSummary(draft());
    expect(s.beds).toBe(60);
    expect(s.sensors).toBeGreaterThanOrEqual(70);
  });
});
