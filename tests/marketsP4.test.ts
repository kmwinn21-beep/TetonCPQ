/**
 * Markets P4: the Deals market switcher (who gets it, what it shows, the remembered choice) and contracting
 * entities (a list, a default per market, an override per deal, copied into what's sent).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, markSent, saveVersion } from '@/lib/data/quotes';
import { lastViewedMarket, readinessOf, setLastViewedMarket } from '@/lib/data/markets';
import { dealEntity, deleteEntity, legalNameOf, listEntities, marketEntity, saveEntity, setDealEntity, setMarketEntity } from '@/lib/data/entities';
import { ALL_MARKETS, switcherMarkets, viewMarket } from '@/lib/markets/access';
import { createUser } from '@/lib/data/users';

let db: Client;
let dir: string;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-markets-p4-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const MARKETS = [
  { code: 'US', name: 'United States', currency: 'USD', status: 'live' },
  { code: 'UK', name: 'United Kingdom', currency: 'GBP', status: 'live' },
  { code: 'NO', name: 'Norway', currency: 'NOK', status: 'reference' },
];

describe('market switcher', () => {
  it('a rep with one market gets none; leaders get the live markets, plus any market where they see a deal', () => {
    const rep = { role: 'rep' };
    expect(viewMarket(rep, null, switcherMarkets(rep, MARKETS, ['US', 'US']))).toBeNull();
    const ceo = { role: 'ceo' };
    const opts = switcherMarkets(ceo, MARKETS, ['US', 'US', 'UK']);
    expect(opts.map((o) => [o.code, o.deals])).toEqual([['US', 2], ['UK', 1]]);
    expect(switcherMarkets(ceo, MARKETS, ['NO']).map((o) => o.code)).toEqual(['US', 'UK', 'NO']);
    // A rep who collaborates on a UK deal sees both.
    expect(switcherMarkets(rep, MARKETS, ['US', 'UK']).map((o) => o.code)).toEqual(['US', 'UK']);
  });

  it('opens on their last choice, else home, else All markets', () => {
    const ceo = { role: 'ceo', homeMarket: 'UK' };
    const opts = switcherMarkets(ceo, MARKETS, []);
    expect(viewMarket(ceo, null, opts)).toBe('UK');
    expect(viewMarket(ceo, 'US', opts)).toBe('US');
    expect(viewMarket(ceo, ALL_MARKETS, opts)).toBe(ALL_MARKETS);
    expect(viewMarket(ceo, 'NO', opts)).toBe('UK');
    expect(viewMarket({ role: 'ceo', homeMarket: 'NO' }, null, opts)).toBe(ALL_MARKETS);
  });

  it('the choice is remembered on the user', async () => {
    const u = await createUser(db, { email: 'riley@example.com', name: 'Riley Chen', role: 'vp_sales' });
    expect(await lastViewedMarket(db, u.id)).toBeNull();
    await setLastViewedMarket(db, u.id, 'UK');
    expect(await lastViewedMarket(db, u.id)).toBe('UK');
    await setLastViewedMarket(db, u.id, ALL_MARKETS);
    expect(await lastViewedMarket(db, u.id)).toBe(ALL_MARKETS);
    await expect(setLastViewedMarket(db, u.id, 'ZZ')).rejects.toThrow(/Unknown/);
    await expect(setLastViewedMarket(db, u.id, 'nope')).rejects.toThrow(/Unknown/);
  });
});

describe('contracting entities', () => {
  it('one seeded default, signing as TETON_LEGAL_NAME (or Teton) as before', async () => {
    const [e, ...rest] = await listEntities(db);
    expect(rest).toEqual([]);
    expect(e).toMatchObject({ name: 'Teton', isDefault: true, legalName: null, markets: [] });
    const was = process.env.TETON_LEGAL_NAME;
    process.env.TETON_LEGAL_NAME = 'Teton Example Inc.';
    expect(legalNameOf(e)).toBe('Teton Example Inc.');
    delete process.env.TETON_LEGAL_NAME;
    expect(legalNameOf(e)).toBe('Teton');
    if (was !== undefined) process.env.TETON_LEGAL_NAME = was;
    expect((await marketEntity(db, 'UK'))!.own).toBe(false);
  });

  it('a market pointed at its own entity: new deals there sign under it; readiness says so', async () => {
    await expect(saveEntity(db, null, { name: '  ' }, null)).rejects.toThrow(/name/);
    const list = await saveEntity(db, null, { name: 'Teton UK Ltd', legalName: 'Teton UK Ltd', address: '1 Example Street, London', registrationNo: '00000000' }, null);
    const uk = list.find((e) => e.name === 'Teton UK Ltd')!;
    expect(uk.isDefault).toBe(false);
    await setMarketEntity(db, 'UK', uk.id);
    expect((await listEntities(db)).find((e) => e.id === uk.id)!.markets).toEqual(['UK']);
    const r = (await readinessOf(db, 'UK')).checks.find((c) => c.key === 'entity')!;
    expect(r.detail).toBe('Teton UK Ltd');
    expect((await readinessOf(db, 'NO')).checks.find((c) => c.key === 'entity')!.detail).toMatch(/^Teton \(default/);

    const { dealId } = await createDeal(db, 'Cedar Point', { market: 'UK' });
    expect(await dealEntity(db, dealId)).toMatchObject({ entity: { id: uk.id }, source: 'market' });
    const us = await createDeal(db, 'Maple Grove', { market: 'US' });
    expect(await dealEntity(db, us.dealId)).toMatchObject({ entity: { name: 'Teton' }, source: 'default' });

    // One deal switched by hand (a UK operator contracting through a US parent), and back.
    const def = (await listEntities(db)).find((e) => e.isDefault)!;
    expect(await setDealEntity(db, dealId, def.id)).toMatchObject({ entity: { id: def.id }, source: 'deal' });
    expect(await setDealEntity(db, dealId, null)).toMatchObject({ entity: { id: uk.id }, source: 'market' });
    await expect(setDealEntity(db, dealId, 9999)).rejects.toThrow(/Unknown/);
  });

  it('a sent version keeps the entity it went out with', async () => {
    const { quoteId, dealId } = await createDeal(db, 'Willow Haven', { market: 'UK' });
    const { versionId } = await saveVersion(db, quoteId, null);
    await markSent(db, versionId, 'cfo@example.com', `<html><body>${'x'.repeat(200)}</body></html>`);
    const uk = (await dealEntity(db, dealId))!.entity;
    await saveEntity(db, uk.id, { ...uk, address: '2 New Road, Leeds' }, null);
    const v = (await db.execute({ sql: 'SELECT entity_json FROM quote_versions WHERE id = ?', args: [versionId] })).rows[0];
    expect(JSON.parse(String(v.entity_json))).toMatchObject({ name: 'Teton UK Ltd', legalName: 'Teton UK Ltd', address: '1 Example Street, London' });
  });

  it('the default moves; an entity still in use can’t be removed', async () => {
    const uk = (await listEntities(db)).find((e) => e.name === 'Teton UK Ltd')!;
    await expect(deleteEntity(db, uk.id)).rejects.toThrow(/still use/);
    const def = (await listEntities(db)).find((e) => e.isDefault)!;
    await expect(deleteEntity(db, def.id)).rejects.toThrow(/default/);
    const spare = (await saveEntity(db, null, { name: 'Teton Nordic AS' }, null)).find((e) => e.name === 'Teton Nordic AS')!;
    await saveEntity(db, spare.id, { name: 'Teton Nordic AS', isDefault: true }, null);
    expect((await listEntities(db)).filter((e) => e.isDefault).map((e) => e.name)).toEqual(['Teton Nordic AS']);
    await saveEntity(db, def.id, { name: def.name, isDefault: true }, null);
    expect((await deleteEntity(db, spare.id)).some((e) => e.id === spare.id)).toBe(false);
  });
});
