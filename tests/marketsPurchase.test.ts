import { describe, expect, it } from 'vitest';
import { priceBook, purchaseSold, SEED_PRODUCTS, type PriceBook } from '@/lib/pricing/catalog';
import { defaultDraft, onlyWhatsSold } from '@/lib/quote/draft';

const us = priceBook(SEED_PRODUCTS);
const noPurchase = (): PriceBook => Object.fromEntries(Object.entries(us).map(([k, p]) => [k, k.startsWith('CAPEX-') || p.category === 'Capital purchase' ? { ...p, notSold: true, list: 0 } : p]));

describe('equipment purchase where a market does not sell it', () => {
  it('the US sells it; a market with every purchase item not sold does not', () => {
    expect(purchaseSold(us)).toBe(true);
    expect(purchaseSold(noPurchase())).toBe(false);
  });

  it('one purchase item still sold keeps it on offer', () => {
    const b = noPurchase();
    const k = Object.keys(b).find((x) => x.startsWith('CAPEX-'))!;
    b[k] = { ...b[k], notSold: false, list: 100 };
    expect(purchaseSold(b)).toBe(true);
  });

  it('a deal there is a subscription, whatever it asked for', () => {
    for (const p of ['capex', 'both'] as const) {
      const d = () => ({ ...defaultDraft('ABC Senior Living', us), presentation: p });
      expect(onlyWhatsSold(d(), noPurchase()).presentation).toBe('opex');
      expect(onlyWhatsSold(d(), us).presentation).toBe(p);
    }
  });
});
