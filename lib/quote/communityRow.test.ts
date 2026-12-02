import { describe, expect, it } from 'vitest';
import { priceBook } from '@/lib/pricing/catalog';
import { defaultDraft, newCommunity } from './draft';
import { communityIsValid, communityProblems } from './communityRow';
import { computeOutputs } from './outputs';

describe('what a community needs before a version is saved', () => {
  it('only a name: a community with no beds yet can be saved', () => {
    const c = { ...newCommunity(0), name: 'Oak Park', alBeds: 0, mcBeds: 0, ilBeds: 0, snfBeds: 0 };
    expect(communityProblems(c)).toEqual([]);
    expect(communityIsValid({ ...c, name: '  ' })).toBe(false);
    expect(communityProblems({ ...c, name: '' })).toEqual(['Needs a name']);
  });

  it('a deal whose only community has no beds still works out (nothing priced yet)', () => {
    const book = priceBook();
    const d = defaultDraft('M SL', book, new Date(Date.UTC(2026, 10, 12)));
    d.communities = [{ ...newCommunity(0), name: 'Oak Park', alBeds: 0, mcBeds: 0, ilBeds: 0, snfBeds: 0 }];
    const r = computeOutputs(d, book);
    expect(r.outputs).toBeTruthy();
    expect(Number.isFinite(r.outputs.kpis.totalInvestment12)).toBe(true);
  });
});
