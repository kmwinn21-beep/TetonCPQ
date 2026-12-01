import { describe, expect, it } from 'vitest';
import { priceBook, SKU } from '@/lib/pricing/catalog';
import { defaultDraft, newCommunity, type QuoteDraft } from '@/lib/quote/draft';
import { applyChoices, choicesOf } from '@/lib/quote/products';
import { generateScenarios } from '@/lib/quote/scenarios';
import { namesFromBook } from './names';
import { DEFAULT_LAYOUT, sanitizeLayout } from './layout';
import { cmpPageOf, cmpPageOrder, moveCmpSection, moveOption, moveProduct, orderOptions } from './comparison';
import { addIncluded, cmpMode, comparisonOptions, groupsOf, includedRows, mergedRows, removeIncluded, toggleMark, withCmpPages } from './comparison';

const book = priceBook();
const deal = (): QuoteDraft => {
  const d = defaultDraft('M', book, new Date(Date.UTC(2026, 10, 30)));
  d.communities = [{ ...newCommunity(0), name: 'MC', mcBeds: 22, pilot: true }];
  d.commercial.pilotRate = 0;
  d.commercial.installCreditPct = 1;
  return applyChoices(d, { ...choicesOf(d), ecall: 'none' }, book);
};
// A price book with its own card and display names (what the pills and rows must show).
const named = (d: QuoteDraft) => ({
  ...d,
  names: namesFromBook({
    ...book,
    [SKU.platform]: { ...book[SKU.platform]!, cardName: 'Monitor Plus', displayName: 'Monitor Plus subscription' },
    [SKU.bundleBle]: { ...book[SKU.bundleBle]!, cardName: 'Monitor Plus + Call' },
    [SKU.capexBase]: { ...book[SKU.capexBase]!, displayName: 'Starter kit' },
  }),
});

describe('options comparison', () => {
  it('four options in a steady order; pills and rows named from the price book', () => {
    const d = named(deal());
    const opts = comparisonOptions(d, generateScenarios(d, [], { ecall: true, buy: true }), book);
    expect(opts.map((o) => o.key)).toEqual(['mon-subscription', 'mon-capex', 'ec-subscription', 'ec-capex']);
    expect(groupsOf(opts).map((g) => [g.product, g.span])).toEqual([['Monitor Plus', 2], ['Monitor Plus + Call', 2]]);
    const subRows = mergedRows(opts.filter((o) => o.buy === 'subscription'));
    expect(subRows.find((r) => r.key === 'sub')?.label).toContain('Monitor Plus subscription');
    const capRows = mergedRows(opts.filter((o) => o.buy === 'capex'));
    expect(capRows.find((r) => r.key === 'base')?.label).toContain('Starter kit');
    // Each option's rows keep their order: the base package, then the base package with E-Call, then the rest.
    expect(capRows.map((r) => r.key).slice(0, 2)).toEqual(['base', 'baseec']);
    // What's included: the subscription row by its display name.
    expect(includedRows(d, {}).find((r) => r.id === 'sub')?.text).toBe('Monitor Plus subscription');
  });

  it("the line items add up to each option's monthly figure (bundle discount included)", () => {
    const d = deal();
    const opts = comparisonOptions(d, generateScenarios(d, [], { ecall: true, buy: false }), book);
    for (const o of opts) expect(o.table.monthly).toBeCloseTo(o.fig.monthly, 2);
  });

  it("What's included: marks switch on any row, rows are added and removed", () => {
    const d = deal();
    let l = { ...DEFAULT_LAYOUT };
    expect(includedRows(d, l).find((r) => r.id === 'mon')?.marks['mon-capex']).toBe(true);
    l = toggleMark(d, l, 'mon', 'mon-capex');
    expect(includedRows(d, l).find((r) => r.id === 'mon')?.marks['mon-capex']).toBe(false);
    l = addIncluded(d, l, 'add-x1');
    expect(includedRows(d, l).at(-1)).toMatchObject({ id: 'add-x1', added: true });
    l = removeIncluded(d, l, 'support');
    expect(includedRows(d, l).some((r) => r.id === 'support')).toBe(false);
    // Stored and read back.
    const back = sanitizeLayout(JSON.parse(JSON.stringify(l)), (h) => h);
    expect(includedRows(d, back).map((r) => r.id)).toEqual(includedRows(d, l).map((r) => r.id));
    expect(includedRows(d, back).find((r) => r.id === 'mon')?.marks['mon-capex']).toBe(false);
  });

  it('the comparison pages: full or one page, in place of each other', () => {
    const p = ['cover', 'execsum', 'scope', 'roi'];
    const full = withCmpPages(p, 'full');
    expect(full).toEqual(['cover', 'execsum', 'scope', 'cmp-1', 'cmp-2', 'cmp-3', 'roi']);
    expect(cmpMode(full)).toBe('full');
    const one = withCmpPages(full, 'one');
    expect(one).toEqual(['cover', 'execsum', 'scope', 'cmp-one', 'roi']);
    expect(withCmpPages(one, null)).toEqual(p);
    expect(sanitizeLayout({ ...DEFAULT_LAYOUT, bcPages: one }, (h) => h).bcPages).toEqual(one);
  });

  it("each product's columns stay together, and the rep can reorder products and columns", () => {
    const d = deal();
    let sc = generateScenarios(d, [], { ecall: true, buy: true }, 'inovonics');
    sc = generateScenarios(d, sc, { ecall: true, buy: true }, 'ble');
    const opts = comparisonOptions(d, sc, book);
    // No E-Call, Bluetooth, Inovonics: subscription then purchase within each.
    expect(opts.map((o) => `${o.ecall}-${o.buy}`)).toEqual(['none-subscription', 'none-capex', 'ble-subscription', 'ble-capex', 'inovonics-subscription', 'inovonics-capex']);
    // Inovonics first, then its purchase column before its subscription.
    let order = moveProduct(opts, 'inovonics', -1);
    order = moveProduct(orderOptions(opts, order), 'inovonics', -1);
    let o2 = orderOptions(opts, order);
    expect(o2.map((o) => o.ecall)).toEqual(['inovonics', 'inovonics', 'none', 'none', 'ble', 'ble']);
    o2 = orderOptions(opts, moveOption(o2, o2[1].id, -1));
    expect(o2.slice(0, 2).map((o) => o.buy)).toEqual(['capex', 'subscription']);
    // A column can't leave its product.
    expect(moveOption(o2, o2[1].id, 1)).toEqual(o2.map((o) => o.id));
    // A scenario added later keeps its product together.
    const more = comparisonOptions(d, sc.slice(0, -1), book);
    const kept = orderOptions(more, o2.map((o) => o.id));
    const runs = kept.map((o) => o.ecall).filter((e, i, a) => e !== a[i - 1]);
    expect(new Set(runs).size).toBe(runs.length);
  });

  it('the full comparison: sections move between its pages', () => {
    const present = ['scope', 'installed', 'pilot', 'included', 'pricing', 'glance', 'years', 'fine'];
    let l = { ...DEFAULT_LAYOUT };
    // Line items up to page 1 (last there), then What's included down past it, onto page 2, then page 3 (first there).
    l = moveCmpSection(l, 'pricing', -1, present);
    expect(cmpPageOrder(l, 'cmp-1', present)).toEqual(['scope', 'installed', 'pilot', 'included', 'pricing']);
    l = { ...l, bcBlocks: { ...l.bcBlocks, 'cmp-1': ['scope', 'installed', 'pilot', 'pricing', 'included'] } };
    l = moveCmpSection(l, 'included', 1, present);
    l = moveCmpSection(l, 'included', 1, present);
    expect(cmpPageOf(l, 'included')).toBe('cmp-3');
    expect(cmpPageOrder(l, 'cmp-3', present)).toEqual(['included', 'glance', 'years', 'fine']);
    expect(cmpPageOrder(l, 'cmp-2', present)).toEqual([]);
    // Not past the first or last page; stored and read back.
    expect(moveCmpSection(l, 'scope', -1, present)).toBe(l);
    expect(sanitizeLayout(JSON.parse(JSON.stringify(l)), (h) => h).bcCmpPlace).toEqual(l.bcCmpPlace);
  });
});
