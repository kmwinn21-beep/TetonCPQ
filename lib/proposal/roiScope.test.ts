import { describe, expect, it } from 'vitest';
import { priceBook } from '@/lib/pricing/catalog';
import { defaultDraft, newCommunity, type QuoteDraft } from '@/lib/quote/draft';
import { computeOutputs } from '@/lib/quote/outputs';
import { annualCostOf, calcPage } from '@/lib/roiCalc/page';
import { calc } from '@/lib/roiCalc/calc';
import { communityCostWeights, costShare, joinNames, roiMask, withRoiChoice, withRoiScope } from './roiScope';
import { sanitizeLayout, type ProposalLayout, type BcDoc } from './layout';
import { addDoc } from './docs';

const book = priceBook();
const draft = (presentation: QuoteDraft['presentation'] = 'opex'): QuoteDraft => {
  const d = defaultDraft('ABC Senior Living', book, new Date(Date.UTC(2026, 10, 12)));
  d.communities = [
    { ...newCommunity(0), name: 'Maple Grove', alBeds: 60 },
    { ...newCommunity(1), name: 'Cedar Ridge', alBeds: 40 },
    { ...newCommunity(2), name: 'Pine Hollow', alBeds: 30 },
  ];
  d.presentation = presentation;
  return d;
};

describe('ROI for some communities', () => {
  it('a choice of every community, none, or unknown ids is every community', () => {
    const c = [{ id: 'a' }, { id: 'b' }];
    expect(roiMask(c, undefined)).toBeNull();
    expect(roiMask(c, [])).toBeNull();
    expect(roiMask(c, ['a', 'b'])).toBeNull();
    expect(roiMask(c, ['zz'])).toBeNull();
    expect(roiMask(c, ['b', 'zz'])).toEqual([false, true]);
  });

  it('splits the cost by what each community pays, and the shares add up', () => {
    for (const p of ['opex', 'capex'] as const) {
      const d = draft(p);
      const out = computeOutputs(d, book).outputs;
      const w = communityCostWeights(d, out, p !== 'opex');
      expect(w.every((x) => x > 0)).toBe(true);
      // Bigger communities pay more.
      expect(w[0]).toBeGreaterThan(w[2]);
      const a = costShare(w, [true, false, false]);
      const b = costShare(w, [false, true, true]);
      expect(a + b).toBeCloseTo(1, 9);
      expect(costShare(w, null)).toBe(1);
    }
    // Nothing priced: split evenly.
    expect(costShare([0, 0, 0, 0], [true, false, true, false])).toBeCloseTo(0.5, 9);
  });

  it('names read naturally', () => {
    expect(joinNames(['A'])).toBe('A');
    expect(joinNames(['A', 'B'])).toBe('A and B');
    expect(joinNames(['A', 'B', 'C'])).toBe('A, B and C');
  });

  it('the calculator adds up only the chosen communities, against their share of the cost', () => {
    const d = draft();
    const out = computeOutputs(d, book).outputs;
    const ids = [d.communities[0].id, d.communities[1].id];
    const scoped = withRoiScope(d, ids);
    expect(scoped.roiOnly).toEqual(ids);
    // Every community chosen: unchanged.
    expect(withRoiScope(d, d.communities.map((c) => c.id))).toBe(d);

    const all = calc(d, {});
    const some = calc(scoped, {});
    const third = calc(withRoiScope(d, [d.communities[2].id]), {});
    expect(some.total).toBeLessThan(all.total);
    expect(some.total + third.total).toBeCloseTo(all.total, 6);
    expect(some.underTotal + third.underTotal).toBeCloseTo(all.underTotal, 6);
    expect(some.working.units + third.working.units).toBe(all.working.units);
    const sel = out.annual[out.roiCase].communities;
    expect(some.total).toBeCloseTo(sel[0].annualRoi + sel[1].annualRoi, 6);

    const pAll = calcPage(d, out, {});
    const pSome = calcPage(scoped, out, {});
    const pThird = calcPage(withRoiScope(d, [d.communities[2].id]), out, {});
    expect(pAll.scope).toBeNull();
    expect(pSome.scope).toBe('Based on Maple Grove and Cedar Ridge (2 of 3 communities).');
    expect(pSome.cost + pThird.cost).toBeCloseTo(annualCostOf(d, out), 6);
    expect(pSome.cost).toBeLessThan(pAll.cost);
    // The calculator's own "don't name them" setting drops the line, not the scope.
    const quiet = calcPage(withRoiScope(d, [d.communities[0].id, d.communities[1].id], false), out, {});
    expect(quiet.scope).toBeNull();
    expect(quiet.cost).toBeCloseTo(pSome.cost, 6);
    // Teton's own case columns follow too.
    const modeled = (p: typeof pAll) => p.cols.find((c) => c.modeled)!.total;
    expect(modeled(pSome) + modeled(pThird)).toBeCloseTo(modeled(pAll), 6);
  });

  it('one choice for every page of the version: the proposal and each document', () => {
    const doc = (id: string, extra: Partial<ProposalLayout> = {}): BcDoc => ({ id, name: id, type: 'roi', edits: {}, layout: { bcPages: ['success', 'whatif'], ...extra } as ProposalLayout });
    const l = { bcPages: ['success'], bcDocs: [doc('doc-aaaa'), doc('doc-bbbb', { bcRoiComms: ['x'] })] } as ProposalLayout;
    const set = withRoiChoice(l, { ids: ['c-1'], line: false });
    expect(set.bcRoiComms).toEqual(['c-1']);
    expect(set.bcDocs!.map((d) => [d.layout.bcRoiComms, d.layout.bcRoiCommsLine])).toEqual([[['c-1'], false], [['c-1'], false]]);
    const all = withRoiChoice(set, { ids: undefined, line: undefined });
    expect('bcRoiComms' in all).toBe(false);
    expect(all.bcDocs!.every((d) => !('bcRoiComms' in d.layout) && !('bcRoiCommsLine' in d.layout))).toBe(true);
    // A new document starts with the version's choice.
    const added = addDoc(set, doc('doc-cccc'));
    expect(added.bcDocs!.at(-1)!.layout.bcRoiComms).toEqual(['c-1']);
    expect(added.bcDocs!.at(-1)!.layout.bcRoiCommsLine).toBe(false);
    expect('bcRoiComms' in addDoc(all, doc('doc-dddd')).bcDocs!.at(-1)!.layout).toBe(false);
  });

  it('the layout keeps a clean choice', () => {
    const l = sanitizeLayout({ bcRoiComms: ['c-1', 'c-1', 7, 'bad id!', 'c-2'], bcRoiCommsLine: false, bcSensFig: 'roc' }, (h) => h);
    expect(l.bcRoiComms).toEqual(['c-1', 'c-2']);
    expect(l.bcRoiCommsLine).toBe(false);
    expect(l.bcSensFig).toBe('roc');
    const e = sanitizeLayout({ bcRoiComms: [], bcRoiCommsLine: true, bcSensFig: 'x' }, (h) => h);
    expect(e.bcRoiComms).toBeUndefined();
    expect(e.bcRoiCommsLine).toBeUndefined();
    expect(e.bcSensFig).toBeUndefined();
  });
});
