import { describe, expect, it } from 'vitest';
import { priceBook, SKU } from '@/lib/pricing/catalog';
import { defaultDraft, newCommunity, type QuoteDraft } from '@/lib/quote/draft';
import { namesFromBook } from '@/lib/proposal/names';
import { applyChoices, choicesOf, dealProducts } from './products';
import { dealOption, generateScenarios, makeScenarioDeal, normalizeScenarios, optionFigures, optionKey, optionName, productLabel, scenarioDraft, shownOptions, standardIncluded } from './scenarios';

const book = priceBook();
/** Resident monitoring only, as a subscription, 22 memory care beds with a free 3-month pilot. */
const monDeal = (): QuoteDraft => {
  const d = defaultDraft('M', book, new Date(Date.UTC(2026, 10, 30)));
  d.communities = [{ ...newCommunity(0), name: 'MC', mcBeds: 22, pilot: true }];
  d.commercial.pilotRate = 0;
  d.commercial.installCreditPct = 1;
  return applyChoices(d, { ...choicesOf(d), ecall: 'none' }, book);
};

describe('scenarios', () => {
  it('the deal is the first option; Compare options adds the other three for the 2×2', () => {
    const d = monDeal();
    expect(dealOption(d)).toEqual({ ecall: 'none', buy: 'subscription' });
    const sc = generateScenarios(d, [], { ecall: true, buy: true });
    expect(sc.map(optionKey).sort()).toEqual(['ec-capex', 'ec-subscription', 'mon-capex']);
    // Not added twice.
    expect(generateScenarios(d, sc, { ecall: true, buy: true })).toHaveLength(3);
    // Only E-Call asked: one.
    expect(generateScenarios(d, [], { ecall: true, buy: false }).map(optionKey)).toEqual(['ec-subscription']);
    expect(shownOptions(d, sc).map(optionKey)).toEqual(['mon-subscription', 'mon-capex', 'ec-subscription', 'ec-capex']);
  });

  it('a scenario draft changes only its products and how they buy; the deal is untouched', () => {
    const d = monDeal();
    const ec = scenarioDraft(d, { ecall: 'ble', buy: 'subscription' }, book);
    expect(ec.commercial.ecall).toBe('ble');
    expect(dealProducts(ec)).toContain('ecall');
    expect(ec.communities[0].mcBeds).toBe(22);
    expect(d.commercial.ecall).toBe('none');
    const cx = scenarioDraft(d, { ecall: 'none', buy: 'capex' }, book);
    expect(cx.presentation).toBe('capex');
    expect(cx.scenarios).toBeUndefined();
  });

  it('figures: subscription vs purchase over the same four years', () => {
    const d = monDeal();
    const sub = optionFigures(d, book);
    expect(sub.upfront).toBe(0);
    expect(sub.monthly).toBeCloseTo(22 * d.commercial.platformRate, 2);
    expect(sub.pilot).toBe(0);
    // The free pilot, then 45 months at the monthly price.
    expect(sub.total).toBeCloseTo(45 * sub.monthly, 2);
    expect(sub.years).toHaveLength(4);
    expect(sub.years[0]).toBeCloseTo(9 * sub.monthly, 2);
    const cx = optionFigures(scenarioDraft(d, { ecall: 'none', buy: 'capex' }, book), book);
    expect(cx.upfront).toBeCloseTo(22 * d.commercial.capex.basePrice, 2);
    expect(cx.monthly).toBeCloseTo(22 * d.commercial.capex.softwareRate, 2);
  });

  it("a scenario's own prices apply to it only", () => {
    const d = monDeal();
    const base = optionFigures(scenarioDraft(d, { ecall: 'ble', buy: 'subscription' }, book), book).monthly;
    const own = optionFigures(scenarioDraft(d, { ecall: 'ble', buy: 'subscription', rates: { platform: d.commercial.platformRate - 4 } }, book), book).monthly;
    expect(base - own).toBeCloseTo(22 * 4, 2);
    const cx = optionFigures(scenarioDraft(d, { ecall: 'ble', buy: 'capex', rates: { baseEcall: 5000, software: 8 } }, book), book);
    expect(cx.upfront).toBeCloseTo(22 * 5000, 2);
    expect(cx.monthly).toBeCloseTo(22 * 8, 2);
  });

  it('make this the deal: the inputs follow the scenario and the old deal stays as a scenario', () => {
    const d = monDeal();
    d.scenarios = generateScenarios(d, [], { ecall: true, buy: false });
    d.scenarios[0].rates = { ecall: 8 };
    const id = d.scenarios[0].id;
    const next = makeScenarioDeal(d, id, book);
    expect(dealOption(next)).toEqual({ ecall: 'ble', buy: 'subscription' });
    expect(next.commercial.ecallRate).toBe(8);
    expect(next.scenarios?.map(optionKey)).toEqual(['mon-subscription']);
  });

  it('names come from the price book: card names on pills, display names on rows', () => {
    const d = monDeal();
    d.names = namesFromBook({ ...book, [SKU.platform]: { ...book[SKU.platform]!, cardName: 'Teton One' }, [SKU.bundleBle]: { ...book[SKU.bundleBle]!, cardName: 'Teton One + E-Call' }, [SKU.capexSoftware]: { ...book[SKU.capexSoftware]!, displayName: 'Software & support' } });
    expect(productLabel(d, 'none')).toBe('Teton One');
    expect(productLabel(d, 'ble')).toBe('Teton One + E-Call');
    expect(optionName(d, { ecall: 'ble', buy: 'capex' })).toBe('Teton One + E-Call · Purchase');
    const rows = standardIncluded(d, { mon: 'Monitoring', ecall: 'E-Call', display: (sku, fb) => (sku === SKU.capexSoftware ? 'Software & support' : fb) });
    expect(rows.find((r) => r.id === 'software')?.text).toBe('Software & support');
    expect(rows.find((r) => r.id === 'ecall')?.marks).toMatchObject({ 'mon-subscription': false, 'ec-capex': true });
  });

  it('stored scenarios are validated', () => {
    expect(normalizeScenarios([{ id: 'a', ecall: 'ble', buy: 'capex', rates: { base: 4000, bogus: 1, software: -3 } }, { id: 'a' }, { id: '!!' }, 3])).toEqual([
      { id: 'a', ecall: 'ble', buy: 'capex', on: true, rates: { base: 4000 } },
    ]);
    // A name being typed keeps its spaces (a trailing one is the next word's start); a blank one drops out.
    expect(normalizeScenarios([{ id: 'b', name: 'Option ', ecall: 'none', buy: 'capex' }])[0].name).toBe('Option ');
    expect(normalizeScenarios([{ id: 'c', name: '   ', ecall: 'none', buy: 'capex' }])[0].name).toBeUndefined();
  });
});
