import { describe, expect, it } from 'vitest';
import { priceBook, SKU } from '@/lib/pricing/catalog';
import { computeCapex } from '@/lib/pricing/capex';
import { defaultDraft, newCommunity } from '@/lib/quote/draft';
import { capexDeviceRows, deviceSkus } from './devices';
import { capexUnitCards } from './offer';
import { namesFromBook } from './names';

const book = priceBook();
function draft() {
  const d = defaultDraft('Dev SL', book, new Date(Date.UTC(2026, 10, 12)));
  d.commercial.ecall = 'inovonics';
  d.communities = [{ ...newCommunity(0), name: 'A', alBeds: 40, commonAreas: [{ id: 'a', name: 'Bath', kind: 'bathroom', count: 3, pendants: 2 }] }];
  return d;
}

describe('E-Call devices by type', () => {
  it('the purchase’s devices split by type add up to the device total', () => {
    const c = computeCapex(draft());
    const rows = capexDeviceRows(c);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.reduce((s, r) => s + r.qty, 0)).toBe(c.ecallDevices);
    expect(rows.reduce((s, r) => s + r.total, 0)).toBeCloseTo(c.ecallDeviceCost ?? 0, 6);
    // Common-area devices are wall-mounted.
    expect(rows.find((r) => r.t === 'wall')!.qty).toBeGreaterThanOrEqual(6);
  });

  it('unit price cards: a card per type, named with each item’s card name', () => {
    const b = priceBook();
    b[SKU.ecallInoPullcord] = { ...b[SKU.ecallInoPullcord]!, cardName: 'Pull-cords (wall)' };
    const d = { ...draft(), names: namesFromBook(b) };
    const c = computeCapex(d);
    const one = capexUnitCards(c, d);
    const each = capexUnitCards(c, d, { splitDevices: true });
    expect(one.some((u) => u.k === 'devices')).toBe(true);
    expect(each.some((u) => u.k === 'devices')).toBe(false);
    expect(each.find((u) => u.k === 'devwall')?.name).toBe('Pull-cords (wall)');
    expect(deviceSkus('ble').wear).toBe(SKU.ecallBleWearable);
  });
});
