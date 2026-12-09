import { describe, expect, it } from 'vitest';
import { priceBook } from '@/lib/pricing/catalog';
import { defaultDraft, newCommunity, type QuoteDraft } from '@/lib/quote/draft';
import { applyChoices, choicesOf } from '@/lib/quote/products';
import { computeOutputs } from '@/lib/quote/outputs';
import { calcPage } from '@/lib/roiCalc/page';
import { calc, sanitizeOverrides, trimOverrides, baseValues } from '@/lib/roiCalc/calc';
import { annualCost, basedOnLine, roiCostBasis, roiOptional, roiOutOf, roiProductWords, withoutProducts } from './roiProducts';

const book = priceBook();
const draft = (presentation: QuoteDraft['presentation'] = 'opex', ecall = true, ca = 12): QuoteDraft => {
  let d = defaultDraft('ABC Senior Living', book, new Date(Date.UTC(2026, 10, 12)));
  d.communities = [
    { ...newCommunity(0), name: 'Maple Grove', alBeds: 60 },
    { ...newCommunity(1), name: 'Cedar Ridge', alBeds: 40 },
  ];
  d.presentation = presentation;
  d = applyChoices(d, { ...choicesOf(d), ecall: ecall ? 'ble' : 'none', commonArea: ca > 0 }, book);
  if (ca) d.communities = d.communities.map((c, i) => ({ ...c, commonAreaSensors: i === 0 ? ca : 0 }));
  return d;
};

describe('Products in the ROI', () => {
  it('only E-Call and common area sensors the deal has can be left out; Resident Monitoring is always in', () => {
    expect(roiOptional(draft())).toEqual(['ecall', 'commonArea']);
    expect(roiOptional(draft('opex', false))).toEqual(['commonArea']);
    expect(roiOptional(draft('opex', true, 0))).toEqual(['ecall']);
    expect(roiOptional(draft('opex', false, 0))).toEqual([]);
    expect(roiOutOf(draft('opex', false), ['ecall', 'commonArea', 'monitoring'])).toEqual(['commonArea']);
  });

  it('leaving a product out takes its cost (devices and installation with it) off; the value is unchanged', () => {
    for (const p of ['opex', 'capex'] as const) {
      const d = draft(p);
      const out = computeOutputs(d, book).outputs;
      const all = roiCostBasis(d, out, []);
      expect(all.annual).toBeCloseTo(annualCost(d, out), 6);
      const noEcall = roiCostBasis(d, out, ['ecall']);
      const noCa = roiCostBasis(d, out, ['commonArea']);
      const neither = roiCostBasis(d, out, ['ecall', 'commonArea']);
      expect(noEcall.annual).toBeLessThan(all.annual);
      if (p === 'opex') {
        expect(neither.annual).toBeLessThan(noEcall.annual);
        expect(noCa.annual).toBeLessThan(all.annual);
      } else {
        // Common area sensors aren't priced on an equipment purchase: nothing to leave out.
        expect(roiOptional(d)).toEqual(['ecall']);
        expect(noCa.out).toEqual([]);
      }
      // The same as pricing the deal without E-Call.
      const bare = withoutProducts(d, ['ecall']);
      expect(bare.commercial.ecall).toBe('none');
      expect(noEcall.annual).toBeCloseTo(annualCost(bare, computeOutputs(bare, book).outputs), 6);
      // Value: the same with or without.
      expect(calc({ ...d, roiOut: ['ecall'] }, {}).total).toBeCloseTo(calc(d, {}).total, 6);
    }
  });

  it('the calculator: the card leaves products out; the prospect choice wins only where the rep lets them choose', () => {
    const d = draft();
    const out = computeOutputs(d, book).outputs;
    const all = calcPage(d, out, {});
    const card = calcPage({ ...d, roiOut: ['ecall'] }, out, {});
    expect(card.cost).toBeLessThan(all.cost);
    expect(card.mine.total).toBeCloseTo(all.mine.total, 6);
    expect(card.products).toMatchObject({ optional: ['ecall', 'commonArea'], out: ['ecall'], canChoose: false });
    expect(card.scope).toBe('Based on Resident monitoring and Common area sensors. E-Call is in the pricing, not in this return.');
    // Not allowed: their choice is ignored.
    expect(calcPage({ ...d, roiOut: ['ecall'] }, out, { prodOut: [] }).cost).toBeCloseTo(card.cost, 6);
    // Allowed: theirs wins, including "everything in".
    const sw = { ...d, roiOut: ['ecall' as const], roiProdSwitch: true };
    expect(calcPage(sw, out, { prodOut: [] }).cost).toBeCloseTo(all.cost, 6);
    expect(calcPage(sw, out, { prodOut: ['commonArea'] }).products.out).toEqual(['commonArea']);
    expect(calcPage(sw, out, {}).products.canChoose).toBe(true);
    // Communities and products together.
    const both = calcPage({ ...sw, roiOnly: [d.communities[0].id] }, out, {});
    expect(both.scope).toBe('Based on Maple Grove (1 of 2 communities) · Resident monitoring and Common area sensors. E-Call is in the pricing, not in this return.');
  });

  it('a deal saved before products were picked (E-Call on, no products list) can leave E-Call out', () => {
    const d = { ...draft(), products: [] };
    expect(roiOptional(d)).toEqual(['ecall', 'commonArea']);
    expect(withoutProducts(d, ['ecall']).commercial.ecall).toBe('none');
    const out = computeOutputs(d, book).outputs;
    expect(roiCostBasis(d, out, ['ecall']).annual).toBeLessThan(roiCostBasis(d, out, []).annual);
  });

  it('the saved choice survives cleaning and trimming; unknown entries drop', () => {
    const d = draft();
    const o = sanitizeOverrides({ prodOut: ['ecall', 'bogus'], occupancy: 0.9 });
    expect(o.prodOut).toEqual(['ecall']);
    expect(trimOverrides(baseValues(d), o).prodOut).toEqual(['ecall']);
    expect(sanitizeOverrides({ occupancy: 0.9 }).prodOut).toBeUndefined();
  });

  it('the line: either part, both, or nothing', () => {
    const d = draft();
    expect(basedOnLine(null, null)).toBeNull();
    expect(basedOnLine({ names: ['Maple Grove'], total: 2 }, null)).toBe('Based on Maple Grove (1 of 2 communities).');
    expect(roiProductWords(d, [])).toBeNull();
    expect(basedOnLine(null, roiProductWords(d, ['ecall', 'commonArea']))).toBe('Based on Resident monitoring. E-Call and Common area sensors are in the pricing, not in this return.');
  });
});
