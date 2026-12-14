/**
 * Usage dashboard data: counting uses, and the report (the sales cycle with and without a shared deal room, where
 * open deals wait, feature use and each person's numbers).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from '@/lib/data/quotes';
import { createUser } from '@/lib/data/users';
import { logUse, usageReport } from '@/lib/data/usage';
import { allowed } from '@/lib/auth/permissions';
import { grantsForRole } from '@/lib/data/permissions';

let db: Client;
let dir: string;
const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString().replace('T', ' ').slice(0, 19);
let dana: number;
let maria: number;
let quoteA: number;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-usage-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  dana = (await createUser(db, { email: 'dana@example.com', name: 'Dana Lee', role: 'rep' })).id;
  maria = (await createUser(db, { email: 'maria@example.com', name: 'Maria Santos', role: 'rep' })).id;
  await createUser(db, { email: 'jordan@example.com', name: 'Jordan Park', role: 'deal_desk' });
  const reach = async (dealId: number, stages: Record<string, number>) => {
    for (const [stage, d] of Object.entries(stages)) await db.execute({ sql: 'INSERT INTO deal_stage_reached (deal_id, stage, reached_at) VALUES (?, ?, ?)', args: [dealId, stage, ago(d)] });
  };
  // Signed, with the deal room shared after the quote started but before Proposal.
  const a = await createDeal(db, 'Maple Grove', { userId: dana, now: new Date(Date.now() - 50 * DAY), market: 'US' });
  quoteA = a.quoteId;
  await reach(a.dealId, { quote: 50, proposal: 29, agreement: 20, won: 5 });
  await db.execute({ sql: 'INSERT INTO deal_rooms (deal_id, enabled) VALUES (?, 1)', args: [a.dealId] });
  const v = Number((await db.execute({ sql: 'SELECT id FROM quote_versions WHERE quote_id = ?', args: [a.quoteId] })).rows[0].id);
  const link = await db.execute({ sql: "INSERT INTO share_links (deal_id, version_id, token, expires_on, created_by, content) VALUES (?, ?, 'tok-a', '2099-01-01', ?, 'room') RETURNING id", args: [a.dealId, v, dana] });
  await db.execute({ sql: 'INSERT INTO share_link_emails (link_id, email, emailed_at, first_opened_at) VALUES (?, ?, ?, ?)', args: [Number(link.rows[0].id), 'buyer@example.com', ago(40), ago(39)] });
  // Signed, no deal room.
  const b = await createDeal(db, 'Cedar Ridge', { userId: maria, now: new Date(Date.now() - 60 * DAY), market: 'US' });
  await reach(b.dealId, { quote: 60, proposal: 40, agreement: 25, won: 2 });
  // Open in Proposal for 25 days: stalled, no deal room.
  const c = await createDeal(db, 'Willow Haven', { userId: dana, now: new Date(Date.now() - 45 * DAY), market: 'US' });
  await reach(c.dealId, { quote: 45, proposal: 25 });
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('usage log', () => {
  it('counts pages and features, once per 10 minutes for the same deal', async () => {
    expect(await logUse(db, dana, { path: `/quotes/${quoteA}` })).toBe(true);
    expect(await logUse(db, dana, { path: `/quotes/${quoteA}?agreement=1` })).toBe(false);
    expect(await logUse(db, dana, { area: 'agreement', quoteId: quoteA })).toBe(true);
    expect(await logUse(db, dana, { path: '/profile' })).toBe(false);
    expect(await logUse(db, dana, { area: 'nope' })).toBe(false);
    expect(await logUse(db, maria, { path: '/deals' })).toBe(true);
    const rows = (await db.execute('SELECT area, deal_id FROM usage_events ORDER BY id')).rows.map((r) => [r.area, r.deal_id == null ? null : Number(r.deal_id)]);
    expect(rows.map((r) => r[0])).toEqual(['deal', 'agreement', 'deals']);
    expect(rows[0][1]).toBeGreaterThan(0);
  });
});

describe('usage report', () => {
  it('works out the sales cycle with and without a shared deal room (shared after Quote, before Proposal)', async () => {
    const r = await usageReport(db, { range: '30d', market: null, role: null });
    expect(r.signed).toMatchObject({ now: 2, prev: 0 });
    expect(r.proposals).toMatchObject({ now: 2, prev: 1 });
    expect(r.cycle.deals.map((d) => d.name)).toEqual(['Cedar Ridge', 'Maple Grove']);
    const m = Object.fromEntries(r.cycle.measures.map((x) => [x.key, x]));
    // Quote → Sign: a room shared any time before signature counts.
    expect(m.quote.all).toMatchObject({ n: 2 });
    expect(m.quote.all.median).toBeCloseTo(51.5, 1);
    expect(m.quote.room.median).toBeCloseTo(45, 1);
    expect(m.quote.none.median).toBeCloseTo(58, 1);
    expect(m.proposal.room.median).toBeCloseTo(24, 1);
    expect(m.proposal.none.median).toBeCloseTo(38, 1);
    expect(m.agreement.room.median).toBeCloseTo(15, 1);
    expect(m.agreement.none.median).toBeCloseTo(23, 1);
  });

  it('shows where open deals wait, feature use and each person', async () => {
    const r = await usageReport(db, { range: '30d', market: null, role: null });
    expect(r.stages.find((s) => s.id === 'proposal')).toMatchObject({ count: 1 });
    expect(r.stalled.map((d) => d.name)).toEqual(['Willow Haven']);
    expect(r.proposalRooms).toMatchObject({ open: 1, withRoom: 0 });
    expect(r.features.find((f) => f.key === 'deal')).toMatchObject({ people: 1, uses: 1 });
    expect(r.features.find((f) => f.key === 'agreement')).toMatchObject({ people: 1, uses: 1 });
    expect(r.active).toMatchObject({ now: 2 });
    expect(r.activeOf).toBe(3);
    expect(r.links).toEqual({ emailed: 0, opened: 0 });
    const d = r.people.find((p) => p.name === 'Dana Lee')!;
    expect(d).toMatchObject({ deals: 1, proposals: 2, role: 'Sales rep' });
    expect(d.agreementDays).toBeCloseTo(15, 1);
    expect(r.logSince).not.toBeNull();
  });

  it('narrows to a role or a market', async () => {
    const byRole = await usageReport(db, { range: 'year', market: null, role: 'deal_desk' });
    expect(byRole.people.map((p) => p.name)).toEqual(['Jordan Park']);
    expect(byRole.cycle.deals).toEqual([]);
    const byMarket = await usageReport(db, { range: 'year', market: 'GB', role: null });
    expect(byMarket.signed.now).toBe(0);
    const year = await usageReport(db, { range: 'year', market: null, role: null });
    expect(year.links).toEqual({ emailed: 1, opened: 1 });
  });

  it('is for admins, RevOps and the VP of Sales by default', async () => {
    const can = async (role: string) => allowed({ role, permissions: await grantsForRole(db, role) } as never, 'usage.view');
    expect(await can('admin')).toBe(true);
    expect(await can('deal_desk')).toBe(true);
    expect(await can('vp_sales')).toBe(true);
    expect(await can('rep')).toBe(false);
    expect(await can('ceo')).toBe(false);
  });
});
