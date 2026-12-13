import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { MARKETS } from '@/lib/pricing/markets';
import { createDeal, listDeals, saveVersion } from './quotes';
import { accessForQuote } from './access';
import { getUser } from './users';
import { listTeam } from './userTokens';
import { dealMarket, listMarkets, liveMarkets, setUserMarkets, syncMarketFromGeography } from './markets';
import { saveDealDetails } from './dealDetails';

let db: Client;
let dir: string;
const ids: Record<'rep' | 'ukRep' | 'ceo', number> = {} as never;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-mkt-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  for (const [k, role] of [['rep', 'rep'], ['ukRep', 'rep'], ['ceo', 'ceo']] as const) {
    const r = await db.execute({ sql: 'INSERT INTO users (email, name, role) VALUES (?, ?, ?) RETURNING id', args: [`${k}@x.test`, k, role] });
    ids[k] = Number(r.rows[0].id);
  }
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const user = async (id: number) => (await getUser(db, id))!;

describe('markets', () => {
  it('seeds the price book’s markets, with only the US live', async () => {
    const ms = await listMarkets(db);
    expect(ms.map((m) => m.code)).toEqual(MARKETS.map((m) => m.code));
    expect(ms.find((m) => m.code === 'NO')).toMatchObject({ name: 'Norway', currency: 'NOK', status: 'reference' });
    expect(await liveMarkets(db)).toEqual(['US']);
  });

  it('starts people in the US with their role’s default access, and lets an admin change it', async () => {
    expect(await user(ids.rep)).toMatchObject({ homeMarket: 'US', marketAccess: null, marketList: [] });
    await setUserMarkets(db, ids.ukRep, { homeMarket: 'UK', marketAccess: 'chosen', marketList: ['US', 'UK'] });
    expect(await user(ids.ukRep)).toMatchObject({ homeMarket: 'UK', marketAccess: 'chosen', marketList: ['US'] });
    // Moving home into the chosen list drops it from the list.
    await setUserMarkets(db, ids.ukRep, { homeMarket: 'US' });
    expect(await user(ids.ukRep)).toMatchObject({ homeMarket: 'US', marketList: [] });
    await setUserMarkets(db, ids.ukRep, { homeMarket: 'UK', marketAccess: 'home' });
    await expect(setUserMarkets(db, ids.ukRep, { homeMarket: 'XX' })).rejects.toThrow(/home market/);
    const team = await listTeam(db);
    expect(team.find((t) => t.id === ids.ukRep)).toMatchObject({ homeMarket: 'UK', marketAccess: 'home' });
  });

  it('puts new deals in a live market: a UK rep’s deal stays in the US until the UK is live', async () => {
    const a = await createDeal(db, 'Maple Grove', { userId: ids.ukRep });
    expect(await dealMarket(db, a.dealId)).toBe('US');
    await db.execute("UPDATE markets SET status = 'live' WHERE code = 'UK'");
    const b = await createDeal(db, 'Cedar Ridge', { userId: ids.ukRep });
    expect(await dealMarket(db, b.dealId)).toBe('UK');
    await db.execute("UPDATE markets SET status = 'reference' WHERE code = 'UK'");
  });

  it('hides deals in other markets from the list and from direct access, except owners and collaborators', async () => {
    const us = await createDeal(db, 'ABC Senior Living', { userId: ids.ceo });
    const uk = await createDeal(db, 'Willow Haven', { userId: ids.ceo, market: 'UK' });
    const rep = await user(ids.rep);
    const names = (await listDeals(db, rep.id, rep)).map((d) => d.customerName);
    expect(names).toContain('ABC Senior Living');
    expect(names).not.toContain('Willow Haven');
    await expect(accessForQuote(db, uk.quoteId, rep)).rejects.toThrow(/not found/);
    await expect(accessForQuote(db, us.quoteId, rep)).resolves.toMatchObject({ dealId: us.dealId });
    // The CEO sees everything; the UK rep sees UK deals (and their own US one).
    const ceo = await user(ids.ceo);
    expect((await listDeals(db, ceo.id, ceo)).map((d) => d.customerName)).toContain('Willow Haven');
    const ukRep = await user(ids.ukRep);
    const ukNames = (await listDeals(db, ukRep.id, ukRep)).map((d) => d.customerName);
    expect(ukNames).toContain('Willow Haven');
    expect(ukNames).toContain('Maple Grove');
    expect(ukNames).not.toContain('ABC Senior Living');
    // A collaborator reaches the deal whatever the market.
    await db.execute({ sql: 'INSERT INTO deal_collaborators (deal_id, user_id, added_by) VALUES (?, ?, ?)', args: [uk.dealId, rep.id, ids.ceo] });
    await expect(accessForQuote(db, uk.quoteId, rep)).resolves.toMatchObject({ isCollaborator: true });
    expect((await listDeals(db, rep.id, rep)).map((d) => d.customerName)).toContain('Willow Haven');
    // Without a viewer (internal callers) everything is listed, with each deal's market.
    expect((await listDeals(db)).find((d) => d.customerName === 'Willow Haven')?.market).toBe('UK');
  });

  it('follows the geography to a live market, and only before a saved version', async () => {
    const d = await createDeal(db, 'Cedar Point', { userId: ids.ceo });
    // UK geography, UK not live: stays US.
    await saveDealDetails(db, d.dealId, { geography: 'UK', hubspotUrl: 'https://app.hubspot.com/contacts/1/deal/2' });
    expect(await dealMarket(db, d.dealId)).toBe('US');
    await db.execute("UPDATE markets SET status = 'live' WHERE code = 'UK'");
    expect(await syncMarketFromGeography(db, d.dealId, 'UK')).toBe('UK');
    expect(await syncMarketFromGeography(db, d.dealId, 'US')).toBe('US');
    await saveVersion(db, d.quoteId, 'v1', ids.ceo);
    expect(await syncMarketFromGeography(db, d.dealId, 'UK')).toBe('US');
    await db.execute("UPDATE markets SET status = 'reference' WHERE code = 'UK'");
  });
});
