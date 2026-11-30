import { describe, expect, it } from 'vitest';
import { allProducts, defaultDraft, newCommunity, normalizeDraft, type QuoteDraft } from '@/lib/quote/draft';
import { priceBook } from '@/lib/pricing/catalog';
import { computeCapex } from '@/lib/pricing/capex';
import { capexSoftwareRows, capexUnitCards, deviceWords, mixOf, narrowDraft, viewOrOwn, viewsOf } from './offer';

const book = priceBook();

/** One community per entry: its products, and a room type of 100 rooms. */
function deal(communities: Array<{ monitoring: boolean; ecall: boolean; pendants?: number; wall?: number }>, opts: { ecall?: 'ble' | 'inovonics'; presentation?: 'opex' | 'capex' } = {}): QuoteDraft {
  const d = defaultDraft('Offer deal', book, new Date('2026-12-01T00:00:00Z'));
  d.presentation = opts.presentation ?? 'capex';
  d.commercial.ecall = opts.ecall ?? 'inovonics';
  d.schedule = { ...d.schedule, withPilot: false };
  d.communities = communities.map((p, i) => ({
    ...newCommunity(i),
    id: `c${i}`,
    name: `Community ${i + 1}`,
    pilot: false,
    products: allProducts({ monitoring: p.monitoring, ecall: p.ecall }),
    roomTypes: [{ id: `t${i}`, name: 'Apartment', care: 'al' as const, rooms: 100, sensors: 1, ...(p.pendants != null ? { pendants: p.pendants } : {}), ...(p.wall != null ? { wall: p.wall } : {}) }],
  }));
  return normalizeDraft(d);
}

describe('the Offer: what a deal sells', () => {
  it('works out the mix from the communities’ products', () => {
    expect(mixOf(deal([{ monitoring: true, ecall: false }]))).toBe('mon');
    expect(mixOf(deal([{ monitoring: false, ecall: true }]))).toBe('ecall');
    expect(mixOf(deal([{ monitoring: true, ecall: true }]))).toBe('both');
    expect(mixOf(deal([{ monitoring: true, ecall: false }, { monitoring: false, ecall: true }]))).toBe('both');
  });

  it('offers only what the deal prices: a bundle is one price, separately priced parts can be shown alone', () => {
    expect(viewsOf(deal([{ monitoring: false, ecall: true }]))).toEqual(['ecall']);
    expect(viewsOf(deal([{ monitoring: true, ecall: true }]))).toEqual(['both']);
    const mixed = deal([{ monitoring: true, ecall: false }, { monitoring: false, ecall: true }]);
    expect(viewsOf(mixed)).toEqual(['both', 'mon', 'ecall']);
    expect(viewOrOwn(mixed, 'ecall')).toBe('ecall');
    // A view the deal doesn't price falls back to its own mix.
    expect(viewOrOwn(deal([{ monitoring: false, ecall: true }]), 'mon')).toBe('ecall');
    expect(viewOrOwn(deal([{ monitoring: true, ecall: true }]), 'ecall')).toBe('both');
  });

  it('narrows a deal to one part, priced on its own', () => {
    const mixed = deal([{ monitoring: true, ecall: false }, { monitoring: false, ecall: true }]);
    const ec = narrowDraft(mixed, 'ecall');
    expect(ec.communities.map((c) => c.id)).toEqual(['c1']);
    expect(mixOf(ec)).toBe('ecall');
    const mon = narrowDraft(mixed, 'mon');
    expect(mon.communities.map((c) => c.id)).toEqual(['c0']);
    expect(mon.commercial.ecall).toBe('none');
    // Equipment adds up: the two parts make the whole.
    expect(computeCapex(ec).equipment + computeCapex(mon).equipment).toBe(computeCapex(mixed).equipment);
    expect(narrowDraft(mixed, 'both')).toBe(mixed);
  });

  it('names devices by kind, or “devices” when there are both', () => {
    expect(deviceWords(deal([{ monitoring: false, ecall: true, pendants: 0, wall: 1 }])).many).toBe('pull-cords');
    expect(deviceWords(deal([{ monitoring: false, ecall: true, pendants: 1, wall: 0 }])).many).toBe('pendants');
    expect(deviceWords(deal([{ monitoring: false, ecall: true, pendants: 1, wall: 1 }]))).toMatchObject({ many: 'devices', Many: 'Devices', rm: 'Devices/rm' });
    expect(deviceWords(deal([{ monitoring: false, ecall: true, pendants: 0, wall: 1 }], { ecall: 'ble' })).many).toBe('wall buttons');
  });
});

describe('equipment purchase unit prices and software (the Post-Pilot Overview)', () => {
  it('E-Call only: installation, devices and E-Call software; no sensors or monitoring software', () => {
    const d = deal([{ monitoring: false, ecall: true, pendants: 1, wall: 1 }]);
    const cards = capexUnitCards(computeCapex(d), d);
    expect(cards.map((c) => [c.k, c.min])).toEqual([
      ['ecinstall', 170],
      ['devices', 150],
      ['ecsoftware', 5],
    ]);
    expect(capexSoftwareRows(computeCapex(d), d)).toEqual([{ k: 'ecsoftware', name: 'E-Call software', unit: '$5 per bed, per month', amount: 500 }]);
  });

  it('the Inovonics takeover replaces the installation card', () => {
    const d = deal([{ monitoring: false, ecall: true }]);
    d.commercial.capex = { ...d.commercial.capex!, ecallExisting: true };
    expect(capexUnitCards(computeCapex(d), d)[0]).toMatchObject({ k: 'takeover', name: 'Inovonics takeover' });
  });

  it('bundle: base package + E-Call, sensors, software covering E-Call', () => {
    const d = deal([{ monitoring: true, ecall: true }]);
    const cards = capexUnitCards(computeCapex(d), d);
    expect(cards.map((c) => c.k)).toEqual(['bundle', 'sensors', 'software']);
    expect(cards[2].desc).toContain('E-Call');
    expect(capexSoftwareRows(computeCapex(d), d).map((r) => r.k)).toEqual(['software']);
  });

  it('monitoring only: base package, sensors, software', () => {
    const d = deal([{ monitoring: true, ecall: false }]);
    expect(capexUnitCards(computeCapex(d), d).map((c) => c.k)).toEqual(['base', 'sensors', 'software']);
  });

  it('separately priced parts: each software row at its own price, adding up to the total', () => {
    const d = deal([{ monitoring: true, ecall: false }, { monitoring: false, ecall: true }]);
    const c = computeCapex(d);
    const rows = capexSoftwareRows(c, d);
    expect(rows.map((r) => [r.k, r.amount])).toEqual([
      ['software', 100 * c.pricing.softwareRate],
      ['ecsoftware', 100 * 5],
    ]);
    expect(rows.reduce((t, r) => t + r.amount, 0)).toBe(c.softwareMonthly);
    // Three cards at most, and the monitoring software always among them.
    const cards = capexUnitCards(c, d);
    expect(cards.length).toBe(3);
    expect(cards.some((x) => x.k === 'software')).toBe(true);
  });
});

import { sanitizeLayout } from './layout';
const normalizeLayout = (v: unknown) => sanitizeLayout(v, (h) => h);

describe('Products shown in the layout', () => {
  it('keeps a valid view, per-page views and the ROI add-back; drops anything else', () => {
    const l = normalizeLayout({ bcMix: 'ecall', bcPageMix: { scope: 'mon', roi: 'nope', execsum: 'both' }, bcEcRoi: true });
    expect([l.bcMix, l.bcPageMix, l.bcEcRoi]).toEqual(['ecall', { scope: 'mon', execsum: 'both' }, true]);
    const none = normalizeLayout({ bcMix: 'standard', bcPageMix: 'x', bcEcRoi: 'yes' });
    expect([none.bcMix, none.bcPageMix, none.bcEcRoi]).toEqual([undefined, undefined, undefined]);
  });

  it('opens every saved layout as a business case (the Standard format is gone)', () => {
    expect(normalizeLayout({ format: 'standard' }).format).toBe('businessCase');
    expect(normalizeLayout(null).format).toBe('businessCase');
  });
});
