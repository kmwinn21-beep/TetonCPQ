import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { listPriceBookRows } from '@/lib/data/priceBook';
import { getApprovalRoles, setApprovalRoles, setItemThresholds } from '@/lib/data/thresholds';
import { defaultThresholds, normalizeApprovalRoles, normalizeThresholds, thresholdProblems, thresholdSummary } from './thresholds';

// Made-up thresholds for an item listed at $10.
const T = {
  mode: 'price',
  sameEverywhere: true,
  markets: { US: { repLimit: 9, tiers: [{ role: 'deal_desk', down: 7.5 }, { role: 'exec', down: 6 }], floor: 6 } },
  conditions: [{ key: 'pilotBelow', on: true, value: 0, role: 'deal_desk' }],
  note: '  Check the   bundle discount. ',
};

describe('approval thresholds (shape)', () => {
  it('cleans what is sent: numbers, known conditions, a trimmed note', () => {
    const t = normalizeThresholds({ ...T, markets: { US: { repLimit: '9', tiers: [{ role: 'deal_desk', down: -3 }], floor: 'x' } }, conditions: [{ key: 'nope', on: true }] });
    expect(t.markets.US).toEqual({ repLimit: 9, tiers: [{ role: 'deal_desk', down: null }], floor: null });
    expect(t.conditions.map((c) => c.key)).toEqual(['pilotBelow', 'introLonger', 'creditAbove', 'smallDeal', 'volume']);
    expect(t.conditions.every((c) => !c.on)).toBe(true);
    expect(normalizeThresholds(T).note).toBe('Check the bundle discount.');
    expect(normalizeThresholds({ mode: 'pct', markets: { US: { repLimit: 140 } } }).markets.US.repLimit).toBe(100);
  });

  it('checks each step goes down (price) or further off (%)', () => {
    const ok = normalizeThresholds(T).markets.US;
    expect(thresholdProblems(ok, 'price', 10)).toEqual([]);
    expect(thresholdProblems({ ...ok, floor: 8 }, 'price', 10)[0]).toMatch(/floor/i);
    expect(thresholdProblems({ ...ok, repLimit: 11 }, 'price', 10)).toContain('The rep limit is above the list price.');
    expect(thresholdProblems({ repLimit: 10, tiers: [{ role: 'deal_desk', down: 25 }], floor: 40 }, 'pct', null)).toEqual([]);
    expect(thresholdProblems({ repLimit: 30, tiers: [{ role: 'deal_desk', down: 20 }], floor: null }, 'pct', null)).toHaveLength(1);
  });

  it('summarises for History, and keeps approval roles clean', () => {
    expect(thresholdSummary(normalizeThresholds(T))).toBe('rep $9, Deal Desk $7.5, VP Sales or CEO $6, floor $6 · 1 condition');
    expect(thresholdSummary(null)).toBe('none');
    const roles = normalizeApprovalRoles([{ name: 'Finance', userIds: [3, 3, 'x'] }, { name: '' }, { id: 'deal_desk', name: 'Deal Desk', userIds: [1] }]);
    expect(roles).toEqual([{ id: 'finance', name: 'Finance', userIds: [3] }, { id: 'deal_desk', name: 'Deal Desk', userIds: [1] }]);
    expect(normalizeApprovalRoles('nope').map((r) => r.id)).toEqual(['deal_desk', 'exec']);
    expect(defaultThresholds().markets.US).toEqual({ repLimit: null, tiers: [], floor: null });
  });
});

describe('approval thresholds (stored)', () => {
  let dir: string;
  let db: Client;
  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'teton-thr-'));
    db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
    await migrate(db);
  });
  afterAll(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('saves an item’s thresholds, shows them on the row, logs History, and clears them', async () => {
    const sku = (await listPriceBookRows(db)).find((r) => r.pricingModel === 'per_bed_month')!.sku;
    const list = (await listPriceBookRows(db)).find((r) => r.sku === sku)!.list;
    const t = { ...T, markets: { US: { repLimit: list * 0.9, tiers: [{ role: 'deal_desk', down: list * 0.75 }], floor: list * 0.6 } } };
    await setItemThresholds(db, sku, t, null);
    const row = (await listPriceBookRows(db)).find((r) => r.sku === sku)!;
    expect(row.thresholds?.markets.US.tiers[0].role).toBe('deal_desk');
    expect(row.history[0].field).toBe('thresholds');
    await expect(setItemThresholds(db, sku, { ...t, markets: { US: { repLimit: list * 0.5, tiers: [], floor: list * 0.8 } } }, null)).rejects.toThrow(/floor/i);
    await expect(setItemThresholds(db, sku, { ...t, markets: { US: { repLimit: null, tiers: [{ role: 'ghost', down: 1 }], floor: null } } }, null)).rejects.toThrow(/role/i);
    await setItemThresholds(db, sku, null, null);
    expect((await listPriceBookRows(db)).find((r) => r.sku === sku)!.thresholds).toBeNull();
  });

  it('approval roles: saved with people; one still in use can’t be removed', async () => {
    expect((await getApprovalRoles(db)).map((r) => r.name)).toEqual(['Deal Desk', 'VP Sales or CEO']);
    await setApprovalRoles(db, [{ id: 'deal_desk', name: 'Deal Desk', userIds: [1] }, { id: 'exec', name: 'VP Sales or CEO', userIds: [] }, { name: 'Finance', userIds: [] }], null);
    expect((await getApprovalRoles(db)).map((r) => r.id)).toEqual(['deal_desk', 'exec', 'finance']);
    const sku = (await listPriceBookRows(db))[0].sku;
    const list = (await listPriceBookRows(db))[0].list;
    await setItemThresholds(db, sku, { mode: 'price', markets: { US: { repLimit: list, tiers: [{ role: 'finance', down: list * 0.5 }], floor: null } } }, null);
    await expect(setApprovalRoles(db, [{ id: 'deal_desk', name: 'Deal Desk', userIds: [] }], null)).rejects.toThrow(/still use/);
  });
});
