import { describe, expect, it } from 'vitest';
import { communityDevices, isScopePage, parseScopePage, scopePageOrder, scopePlanId, scopePlanIds, scopeSumId, setScopePages, sumDevices, SCOPE_ALL } from './scopePages';
import { sanitizeLayout } from './layout';
import type { DraftCommunity } from '@/lib/quote/draft';

const both = { monitoring: true, ecall: true };
const community = (over: Partial<DraftCommunity> = {}): DraftCommunity =>
  ({
    id: 'c1',
    name: 'Oak Park',
    market: 'KY',
    ilBeds: 0,
    alBeds: 0,
    mcBeds: 0,
    snfBeds: 0,
    products: { il: both, al: both, mc: both, snf: both },
    sensorAllowancePct: 0.03,
    roomTypes: [
      { id: 'a', name: 'Private AL', care: 'al', rooms: 48, sensors: 1 },
      { id: 'b', name: 'Companion AL', care: 'al', rooms: 6, residents: 2, sensors: 2, edges: 1 },
      { id: 'c', name: 'Memory care suite', care: 'mc', rooms: 24, sensors: 1 },
    ],
    ...over,
  }) as unknown as DraftCommunity;

describe('scope page ids', () => {
  it('reads and writes the three kinds', () => {
    expect(parseScopePage(SCOPE_ALL)).toEqual({ kind: 'all' });
    expect(parseScopePage(scopeSumId('c 1/x'))).toEqual({ kind: 'sum', key: 'c_1_x' });
    expect(parseScopePage(scopePlanId(12, 3))).toEqual({ kind: 'plan', planId: 12, page: 3 });
    expect(isScopePage('scope')).toBe(false);
    expect(scopePlanIds(['cover', scopePlanId(4, 1), scopePlanId(4, 2), scopePlanId(9, 1)])).toEqual([4, 9]);
  });

  it('keeps scope pages in a saved layout', () => {
    const l = sanitizeLayout({ bcPages: ['cover', 'sitescope', SCOPE_ALL, scopePlanId(3, 1), 'sc-bogus', 'scope'], bcScopeNotes: 'off' }, (h) => h);
    expect(l.bcPages).toEqual(['cover', 'sitescope', SCOPE_ALL, scopePlanId(3, 1), 'scope']);
    expect(l.bcScopeNotes).toBe('off');
  });
});

describe('adding and removing scope pages', () => {
  const plans = [
    { id: 1, communityId: 'c1', name: 'First.pdf', mime: 'application/pdf' },
    { id: 2, communityId: 'c1', name: 'Second.pdf', mime: 'application/pdf' },
    { id: 3, communityId: 'c2', name: 'Main.pdf', mime: 'application/pdf' },
  ];
  const order = scopePageOrder([{ id: 'c1' }, { id: 'c2' }], plans, { 3: 2 });
  const base = ['cover', 'execsum', 'sitescope', 'scope', 'roi'];

  it('lists every page in reading order', () => {
    expect(order).toEqual([SCOPE_ALL, scopeSumId('c1'), scopePlanId(1, 1), scopePlanId(2, 1), scopeSumId('c2'), scopePlanId(3, 1), scopePlanId(3, 2)]);
  });

  it('adds after the Scope page in reading order, and removes what is unticked', () => {
    const a = setScopePages(base, [scopePlanId(3, 1), SCOPE_ALL, scopeSumId('c2')], order);
    expect(a).toEqual(['cover', 'execsum', 'sitescope', SCOPE_ALL, scopeSumId('c2'), scopePlanId(3, 1), 'scope', 'roi']);
    const b = setScopePages(a, [SCOPE_ALL, scopePlanId(3, 1)], order);
    expect(b).toEqual(['cover', 'execsum', 'sitescope', SCOPE_ALL, scopePlanId(3, 1), 'scope', 'roi']);
  });

  it('keeps pages the rep moved where they are, and puts new ones beside their neighbours', () => {
    const moved = ['cover', SCOPE_ALL, 'execsum', 'sitescope', 'scope', scopePlanId(3, 1), 'roi'];
    expect(setScopePages(moved, [SCOPE_ALL, scopePlanId(3, 1), scopePlanId(3, 2), scopeSumId('c1')], order)).toEqual(['cover', SCOPE_ALL, scopeSumId('c1'), 'execsum', 'sitescope', 'scope', scopePlanId(3, 1), scopePlanId(3, 2), 'roi']);
  });

  it('goes after a chosen page', () => {
    expect(setScopePages(base, [SCOPE_ALL], order, 'roi')).toEqual([...base, SCOPE_ALL]);
  });
});

describe('devices by room type', () => {
  it('counts each room type’s equipment, common areas and spares, with totals matching the parts', () => {
    const d = communityDevices(community({ commonAreas: [{ kind: 'dining', count: 2, sensors: 3, pendants: 1 }] as never, commonAreaSensors: 6 } as never), true);
    expect(d.rows.map((r) => [r.name, r.rooms, r.residents, r.sensorsPer, r.sensors, r.edges, r.wear, r.wall])).toEqual([
      ['Private AL', 48, 48, 1, 48, 48, 48, 48],
      ['Companion AL', 6, 12, 2, 12, 6, 12, 6],
      ['Memory care suite', 24, 24, 1, 24, 24, 24, 24],
    ]);
    expect(d.areas).toEqual({ count: 2, sensors: 6, wall: 2 });
    // 3% of 84 room sensors (2.52), rounded to the nearest sensor.
    expect(d.contingency.sensors).toBe(3);
    expect(d.total).toMatchObject({ rooms: 78, residents: 84, sensors: 84 + 6 + 3, edges: 78, wear: 84, wall: 78 + 2 });
    expect(d.monitoring && d.ecall).toBe(true);
  });

  it('leaves out E-Call when the deal has none, and sensors where a care setting has no monitoring', () => {
    const d = communityDevices(community({ products: { il: both, al: both, mc: { monitoring: false, ecall: true }, snf: both } } as never), false);
    const mc = d.rows.find((r) => r.name === 'Memory care suite');
    // Memory care has E-Call only, and the deal has no E-Call: not priced here, so no row.
    expect(mc).toBeUndefined();
    expect(d.ecall).toBe(false);
    expect(d.total.wear + d.total.wall).toBe(0);
    const e = communityDevices(community({ products: { il: both, al: both, mc: { monitoring: false, ecall: true }, snf: both } } as never), true);
    expect(e.rows.find((r) => r.name === 'Memory care suite')).toMatchObject({ sensorsPer: null, sensors: 0, edges: 0, wear: 24, wall: 24 });
  });

  it('uses beds by care setting when there are no room types', () => {
    const d = communityDevices(community({ roomTypes: [], alBeds: 40, mcBeds: 10, additionalSensors: 4 } as never), true);
    expect(d.rows.map((r) => [r.name, r.rooms, r.sensors, r.wear])).toEqual([['Assisted living', 40, 40, 40], ['Memory care', 10, 10, 10]]);
    expect(d.total.sensors).toBe(54);
    expect(sumDevices([d, d]).rooms).toBe(100);
  });
});
