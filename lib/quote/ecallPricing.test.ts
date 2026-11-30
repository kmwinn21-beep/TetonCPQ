import { describe, expect, it } from 'vitest';
import { allProducts, defaultDraft, newCommunity, normalizeDraft, type QuoteDraft } from './draft';
import { ecallUnits, pendantScope } from './roomTypes';
import { toModelInputs } from './toModelInputs';
import { computeCapex } from '@/lib/pricing/capex';
import { buildPriceLines } from '@/lib/pricing/lines';
import { priceBook } from '@/lib/pricing/catalog';

const book = priceBook();

/** Dan's example: 100 apartments, one resident each, a pendant per resident and two pull-cords per apartment. */
function apartments(opts: { monitoring?: boolean; presentation?: 'opex' | 'capex' } = {}): QuoteDraft {
  const d = defaultDraft('E-Call deal', book, new Date('2026-12-01T00:00:00Z'));
  d.presentation = opts.presentation ?? 'opex';
  d.commercial.ecall = 'inovonics';
  d.commercial.ecallRate = 15;
  d.schedule = { ...d.schedule, withPilot: false };
  d.communities = [
    {
      ...newCommunity(0),
      name: 'Oak Hill',
      pilot: false,
      products: allProducts({ monitoring: opts.monitoring ?? false, ecall: true }),
      roomTypes: [{ id: 'apt', name: 'Apartment', care: 'al', rooms: 100, sensors: 1, pendants: 1, wall: 2 }],
    },
  ];
  return normalizeDraft(d);
}

describe('E-Call pricing (Commercial Overview)', () => {
  it('subscription: $15 a bed a month covers a pendant and a pull-cord; the 2nd pull-cord is a $150 additional device', () => {
    const d = apartments();
    const ps = pendantScope(d.communities[0], true);
    expect(ps).toMatchObject({ roomPendants: 100, roomWall: 200 });
    expect(ecallUnits(ps, 'room', { wear: 1, wall: 1 })).toEqual({ monthly: 100, extra: { wear: 0, wall: 100, areas: 0 } });
    const lines = buildPriceLines(d, toModelInputs(d), book);
    expect(lines.find((l) => l.description.startsWith('E-Call (Inovonics)'))).toMatchObject({ qty: 100, unitNet: 15 });
    expect(lines.filter((l) => l.description.startsWith('Additional E-Call devices')).map((l) => [l.description, l.qty, l.unitNet])).toEqual([['Additional E-Call devices (pull-cords)', 100, 150]]);
  });

  it('purchase: $170 a bed plus every device at $150 ($620 an apartment), or the takeover at $100 a room', () => {
    const d = apartments({ presentation: 'capex' });
    const c = computeCapex(d).communities[0];
    expect(c.basePackages).toBe(100 * 170);
    expect(c.ecallDeviceSplit).toMatchObject({ wear: 100, wall: 200 });
    expect(c.equipment).toBe(100 * 620);
    expect(c.softwareMonthly).toBe(100 * 5);
    d.commercial.capex = { ...d.commercial.capex!, ecallExisting: true };
    expect(computeCapex(d).communities[0].equipment).toBe(100 * 550);
  });

  it('purchase with resident monitoring: each base package + E-Call includes a pendant and a pull-cord', () => {
    const c = computeCapex(apartments({ monitoring: true, presentation: 'capex' })).communities[0];
    // The 2nd pull-cord in each apartment is bought.
    expect(c.ecallDeviceSplit).toMatchObject({ wear: 0, wall: 100 });
    expect(c.ecallDeviceCost).toBe(100 * 150);
  });

  it('existing deals move from the old list prices to today’s; prices a rep set stay', () => {
    const d = apartments();
    const old = { ...d, commercial: { ...d.commercial, ecallDevices: { bleButton: 100, inoPendant: 160, inoPullcord: 150 }, capex: { ...d.commercial.capex!, ecallInstallBle: 240, ecallInstallInovonics: 480 } } } as unknown as QuoteDraft;
    const n = normalizeDraft(old).commercial;
    expect(n.ecallDevices).toEqual({ bleWearable: 75, bleButton: 75, inoPendant: 150, inoPullcord: 150 });
    expect([n.capex?.ecallInstallBle, n.capex?.ecallInstallInovonics]).toEqual([115, 170]);
    // The first purchase figure ($165) and a custom price.
    const custom = { ...old, commercial: { ...old.commercial, ecallDevices: { bleButton: 90, inoPendant: 140, inoPullcord: 120 }, capex: { ...old.commercial.capex!, ecallInstallBle: 165, ecallInstallInovonics: 400 } } } as QuoteDraft;
    const m = normalizeDraft(custom).commercial;
    expect(m.ecallDevices).toEqual({ bleWearable: 90, bleButton: 90, inoPendant: 140, inoPullcord: 120 });
    expect([m.capex?.ecallInstallBle, m.capex?.ecallInstallInovonics]).toEqual([115, 400]);
    // Coverage: one wearable and one wall device per bed unless the price book says otherwise.
    expect(n.ecallCovers?.inovonics).toEqual({ wear: 1, wall: 1 });
  });

  it('a price book item that covers more devices covers more on new deals', () => {
    const b = priceBook();
    b['ECALL-INOVONICS'] = { ...b['ECALL-INOVONICS'], covers: { wear: 1, wall: 2 } };
    const d = defaultDraft('X', b, new Date('2026-12-01T00:00:00Z'));
    expect(d.commercial.ecallCovers?.inovonics).toEqual({ wear: 1, wall: 2 });
    const a = apartments();
    a.commercial.ecallCovers = d.commercial.ecallCovers;
    expect(buildPriceLines(a, toModelInputs(a), b).some((l) => l.description.startsWith('Additional E-Call devices'))).toBe(false);
  });

  it('a room type can have no wearables (pull-cords only): they are not counted or bought', () => {
    const d = apartments({ presentation: 'capex' });
    d.communities[0].roomTypes = [{ ...d.communities[0].roomTypes![0], pendants: 0, wall: 1 }];
    const n = normalizeDraft(d);
    expect(n.communities[0].roomTypes?.[0].pendants).toBe(0);
    expect(pendantScope(n.communities[0], true)).toMatchObject({ roomPendants: 0, roomWall: 100 });
    expect(computeCapex(n).communities[0].ecallDeviceSplit).toMatchObject({ wear: 0, wall: 100 });
  });
});
