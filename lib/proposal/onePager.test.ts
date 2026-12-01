import { describe, expect, it } from 'vitest';
import { priceBook } from '@/lib/pricing/catalog';
import { computeCapex } from '@/lib/pricing/capex';
import { allProducts, defaultDraft, newCommunity, type QuoteDraft } from '@/lib/quote/draft';
import { draftForSystem, isOnePager, ONE_PAGERS, onePagerCounts, onePagerInfo, onePagerParts, onePagerScope, purchaseTable, subscriptionTable } from './onePager';
import { sanitizeLayout } from './layout';
import { removedBcPages } from './bcPages';

const book = priceBook();

function draft(): QuoteDraft {
  const d = defaultDraft('One SL', book, new Date(Date.UTC(2026, 10, 12)));
  d.implementation.desiredGoLive = '2027-03-01';
  d.commercial.installCreditPct = 1;
  d.commercial.sensorCreditSame = false;
  d.communities = [
    { ...newCommunity(0), name: 'Pilot', alBeds: 60, pilot: true, pilotUnits: 60, additionalSensors: 6, commonAreas: [{ id: 'a', name: 'Bath', kind: 'bathroom', count: 4, pendants: 1 }] },
    { ...newCommunity(1), name: 'Second', alBeds: 40, goLiveMonth: '2027-06' },
  ];
  return d;
}

describe('one pagers', () => {
  it('names nine pages, three per scope', () => {
    expect(ONE_PAGERS).toHaveLength(9);
    expect(onePagerParts('op-both-capex')).toEqual({ scope: 'both', mode: 'capex' });
    expect(isOnePager('op-rm-opex')).toBe(true);
    expect(isOnePager('pilot')).toBe(false);
  });

  it('follows the deal’s products', () => {
    const d = draft();
    expect(onePagerScope(d)).toBe('both');
    expect(onePagerScope({ ...d, commercial: { ...d.commercial, ecall: 'none' } })).toBe('rm');
    const ec = { ...d, communities: d.communities.map((c) => ({ ...c, products: allProducts({ monitoring: false, ecall: true }) })) };
    expect(onePagerScope(ec)).toBe('ec');
    expect(onePagerInfo(d)).toEqual({ scope: 'both', pilot: true });
  });

  it('keeps the page ids through the layout sanitizer, and never lists them as removed built-in pages', () => {
    const l = sanitizeLayout({ bcPages: ['cover', 'op-rm-both', 'op-nope'], bcOpPilotTable: ['op-rm-both', 'x'] }, (h) => h);
    expect(l.bcPages).toEqual(['cover', 'op-rm-both']);
    expect(l.bcOpPilotTable).toEqual(['op-rm-both']);
    expect(removedBcPages(['cover'])).not.toContain('op-rm-both');
  });

  it('prices each E-Call system: the deal’s own rate, the other at its comparison rate', () => {
    const d = draft();
    d.commercial.ecall = 'ble';
    d.commercial.ecallRate = 8;
    d.commercial.ecallCompareRate = 13;
    expect(draftForSystem(d, 'ble').commercial).toMatchObject({ ecall: 'ble', ecallRate: 8 });
    expect(draftForSystem(d, 'inov').commercial).toMatchObject({ ecall: 'inovonics', ecallRate: 13 });
    const ble = subscriptionTable(d, 'ble');
    const inov = subscriptionTable(d, 'inov');
    const ec = (t: typeof ble) => t.rows.find((r) => r.key === 'ecall')!;
    // 100 rooms + 4 common areas, per room.
    expect(ec(ble)).toMatchObject({ qty: 104, min: 8, total: 832, kind: 'monthly' });
    expect(ec(inov)).toMatchObject({ qty: 104, min: 13, total: 1352 });
    expect(ec(ble).label).toBe('E-Call, per room (incl. 4 common areas)');
  });

  it('subscription: standard monthly fees, and one-time charges net of the pilot credits', () => {
    const d = draft();
    d.commercial.ecall = 'none';
    const t = subscriptionTable(d, null);
    const sub = t.rows.find((r) => r.key === 'sub')!;
    expect(sub).toMatchObject({ qty: 100, min: d.commercial.platformRate, total: 100 * d.commercial.platformRate });
    // 60 pilot beds credited 100%, 40 at the full rate.
    expect(t.rows.find((r) => r.key === 'install')).toMatchObject({ qty: 100, min: 0, max: d.commercial.installRate, total: 40 * d.commercial.installRate, note: 'After 100% pilot credit at pilot sites' });
    expect(t.rows.find((r) => r.key === 'sensors')).toMatchObject({ qty: 6, total: 6 * d.commercial.sensorPrice });
    expect(t.rows.find((r) => r.key === 'sensors')?.note).toBeUndefined();
    expect(t.rows.some((r) => r.total < 0)).toBe(false);
    expect(t.monthly).toBe(sub.total);
    expect(t.upfront).toBe(40 * d.commercial.installRate + 6 * d.commercial.sensorPrice);
    // The sensor credit is its own setting.
    d.commercial.sensorCreditPct = 0.5;
    expect(subscriptionTable(d, null).rows.find((r) => r.key === 'sensors')).toMatchObject({ min: d.commercial.sensorPrice / 2, total: 3 * d.commercial.sensorPrice, note: 'After 50% pilot credit' });
  });

  it('purchase: equipment after the conversion credit at pilot communities, with a total, then software per month', () => {
    const d = draft();
    d.commercial.ecall = 'none';
    d.commercial.capex = { ...(d.commercial.capex ?? {}), conversionCredit: 250 } as typeof d.commercial.capex;
    const t = purchaseTable(d, null);
    const c = computeCapex(d);
    const p = c.pricing.basePrice;
    expect(t.rows.map((r) => r.key)).toEqual(['base', 'sensors', 'total', 'software']);
    expect(t.rows.find((r) => r.key === 'base')).toMatchObject({ qty: 100, min: p - 250, max: p, total: 60 * (p - 250) + 40 * p, note: 'After $250 conversion credit at pilot sites' });
    expect(t.rows.find((r) => r.key === 'sensors')).toMatchObject({ qty: 6, min: c.pricing.sensorPrice - 250, total: 6 * (c.pricing.sensorPrice - 250) });
    expect(t.upfront).toBe(c.equipment);
    expect(t.rows.find((r) => r.key === 'total')!.total).toBe(t.upfront);
    expect(t.monthly).toBe(100 * c.pricing.softwareRate);
  });

  it('purchase: additional sensors can take their own conversion credit (or none) at pilot communities', () => {
    const d = draft();
    d.commercial.ecall = 'none';
    d.commercial.capex = { ...(d.commercial.capex ?? {}), conversionCredit: 250, sensorConversionCredit: 0 } as typeof d.commercial.capex;
    const c = computeCapex(d);
    const t = purchaseTable(d, null);
    expect(t.rows.find((r) => r.key === 'sensors')).toMatchObject({ qty: 6, min: c.pricing.sensorPrice, total: 6 * c.pricing.sensorPrice });
    expect(t.rows.find((r) => r.key === 'base')?.min).toBe(c.pricing.basePrice - 250);
    d.commercial.capex = { ...d.commercial.capex, sensorConversionCredit: 100 } as typeof d.commercial.capex;
    expect(purchaseTable(d, null).rows.find((r) => r.key === 'sensors')).toMatchObject({ min: c.pricing.sensorPrice - 100, note: 'After $100 conversion credit' });
  });

  it('E-Call devices: a row per type, priced by each system’s own price book item; totals unchanged', () => {
    const d = draft();
    d.commercial.ecall = 'ble';
    d.commercial.installCreditPct = 0;
    for (const sys of ['ble', 'inov'] as const) {
      for (const make of [purchaseTable, subscriptionTable]) {
        const one = make(d, sys);
        const each = make(d, sys, { splitDevices: true });
        const dev = one.rows.find((r) => r.key === 'devices');
        const parts = each.rows.filter((r) => r.key === 'devwear' || r.key === 'devwall');
        expect(dev, `${sys} ${make.name}`).toBeTruthy();
        expect(parts.reduce((t, r) => t + r.total, 0)).toBeCloseTo(dev!.total, 6);
        expect(parts.reduce((t, r) => t + (r.qty ?? 0), 0)).toBe(dev!.qty);
        expect([each.upfront, each.monthly]).toEqual([one.upfront, one.monthly]);
        expect(each.rows.some((r) => r.key === 'devices')).toBe(false);
        // The common-area devices are wall-mounted.
        const wall = parts.find((r) => r.key === 'devwall')!;
        expect(wall.item).toBe(sys === 'ble' ? 'Bluetooth wall button' : 'Inovonics pull-cord station');
      }
    }
    // Per-room subscriptions say what each room includes.
    expect(subscriptionTable(d, 'ble').cover).toEqual({ wear: 1, wall: 1 });
  });

  it('purchase with E-Call uses each system’s base package', () => {
    const d = draft();
    const ble = purchaseTable(d, 'ble').rows.find((r) => r.key === 'baseec')!;
    const inov = purchaseTable(d, 'inov').rows.find((r) => r.key === 'baseec')!;
    const p = computeCapex(d).pricing;
    expect([ble.min, inov.min]).toEqual([p.bleBasePrice, p.inovonicsBasePrice]);
  });

  it('counts the scope', () => {
    expect(onePagerCounts(draft())).toMatchObject({ beds: 100, edges: 100, sensors: 106, areas: 4 });
  });
});

describe('budgetary quote matches the price lines (Heritage-shaped deal)', () => {
  it('six pilot communities, 50% install and sensor credits: one-time rows equal what is billed', async () => {
    const { buildPriceLines, lineTotal } = await import('@/lib/pricing/lines');
    const { toModelInputs } = await import('@/lib/quote/toModelInputs');
    const { normalizeDraft } = await import('@/lib/quote/draft');
    const d = defaultDraft('Heritage', book, new Date(Date.UTC(2026, 10, 12)));
    d.commercial.ecall = 'none';
    d.commercial.installRate = 400;
    d.commercial.sensorPrice = 300;
    d.commercial.installCreditPct = 0.5;
    d.commercial.sensorCreditPct = 0.5;
    d.schedule.withPilot = true;
    const p = allProducts({ monitoring: true, ecall: false });
    const sites: Array<[string, number, number, number]> = [['Blue Springs', 45, 30, 57], ['Lenexa', 44, 29, 52], ['Olathe', 41, 35, 69], ['Raymore', 45, 30, 55], ['Staley Hills', 45, 16, 49], ['Tiffany Springs', 44, 17, 50]];
    d.communities = sites.map(([name, al, mc, extra], i) => ({ ...newCommunity(i), name, alBeds: al, mcBeds: mc, additionalSensors: extra, products: p, pilot: true }));
    const n = normalizeDraft(d);
    const t = subscriptionTable(n, null);
    const install = t.rows.find((r) => r.key === 'install')!;
    const sensors = t.rows.find((r) => r.key === 'sensors')!;
    expect(install).toMatchObject({ qty: 421, min: 200, max: 200, total: 84_200, note: 'After 50% pilot credit' });
    expect(sensors).toMatchObject({ qty: 332, min: 150, max: 150, total: 49_800, note: 'After 50% pilot credit' });
    const billed = buildPriceLines(n, toModelInputs(n), {}).filter((l) => l.billing === 'one_time').reduce((s, l) => s + lineTotal(l), 0);
    expect(t.upfront).toBe(billed);
    expect(t.upfront).toBe(134_000);
  });
});
