/**
 * Commission calculator data: the plan's rates and size tiers, each rep's numbers, who counts as a rep, and the deals
 * the calculator offers (the rep's own open US-dollar deals).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from '@/lib/data/quotes';
import { createUser } from '@/lib/data/users';
import { getPlan, listReps, repDeals, repNumbers, savePlan, saveRepNumbers } from '@/lib/data/commission';
import { allowed } from '@/lib/auth/permissions';
import { settingsTabsFor } from '@/lib/auth/settingsTabs';

let db: Client;
let dir: string;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-commission-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('commission settings', () => {
  it('starts empty, saves the plan, and refuses bad numbers', async () => {
    expect(await getPlan(db)).toMatchObject({ arrRate: null, pointValue: null, tiers: [] });
    const admin = await createUser(db, { email: 'admin@example.com', name: 'Riley Chen', role: 'admin' });
    const p = await savePlan(db, admin.id, { arrRate: '5', pointValue: '$500', tiers: [{ minBeds: 100, points: 3 }, { minBeds: 0, points: 1 }] });
    expect(p).toMatchObject({ arrRate: 5, pointValue: 500, tiers: [{ minBeds: 0, points: 1 }, { minBeds: 100, points: 3 }], updatedBy: 'Riley Chen' });
    await expect(savePlan(db, admin.id, { arrRate: '150' })).rejects.toThrow(/0 to 100/);
    await expect(savePlan(db, admin.id, { tiers: [{ minBeds: -1, points: 1 }] })).rejects.toThrow(/0 or more/);
  });

  it('lists reps and admins (the calculator permission), and saves a rep’s numbers', async () => {
    const rep = await createUser(db, { email: 'dana@example.com', name: 'Dana Lee', role: 'rep' });
    await createUser(db, { email: 'ops@example.com', name: 'Jordan Park', role: 'deal_desk' });
    expect((await listReps(db)).map((r) => r.name)).toEqual(['Dana Lee', 'Riley Chen']);
    const saved = await saveRepNumbers(db, rep.id, rep.id, { arrRate: '', pointValue: '600', ytdArr: '560,000', ytdPoints: '38' });
    expect(saved).toMatchObject({ arrRate: null, pointValue: 600, ytdArr: 560_000, ytdPoints: 38 });
    expect(await repNumbers(db, rep.id)).toMatchObject({ ytdArr: 560_000 });
  });

  it('gives reps the calculator and RevOps the settings by default', () => {
    expect(allowed({ role: 'rep' }, 'commission.calculator')).toBe(true);
    expect(allowed({ role: 'deal_desk' }, 'commission.calculator')).toBe(false);
    expect(allowed({ role: 'deal_desk' }, 'commission.manage')).toBe(true);
    expect(allowed({ role: 'rep' }, 'commission.manage')).toBe(false);
    expect(settingsTabsFor({ role: 'deal_desk' })).toContain('commission');
    expect(settingsTabsFor({ role: 'rep' })).not.toContain('commission');
  });

  it('offers the rep’s own open US-dollar deals', async () => {
    const rep = (await listReps(db)).find((r) => r.name === 'Dana Lee')!;
    await createDeal(db, 'Maple Grove', { userId: rep.userId, market: 'US' });
    await createDeal(db, 'Willow Haven', { userId: rep.userId, market: 'UK' });
    await createDeal(db, 'Cedar Ridge', { market: 'US' });
    const { deals, otherCurrency } = await repDeals(db, rep.userId);
    expect(deals.map((d) => d.name)).toEqual(['Maple Grove']);
    expect(deals[0].stage).toBe('Quote');
    expect(otherCurrency).toBe(1);
  });
});
