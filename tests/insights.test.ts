/**
 * Insights → Pricing and Pilots data: deal facts from each deal's priced version, won and lost, one currency.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, loadPriceBook } from '@/lib/data/quotes';
import { createUser } from '@/lib/data/users';
import { insightsData, pricingFacts } from '@/lib/data/insights';
import { pilotReport, pricingReport } from '@/lib/insights/pricing';
import { SKU } from '@/lib/pricing/catalog';
import type { QuoteDraft } from '@/lib/quote/draft';

let db: Client;
let dir: string;
const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY).toISOString().replace('T', ' ').slice(0, 19);
let list = 0;

async function priced(quoteId: number, change: (d: QuoteDraft) => void) {
  const r = await db.execute({ sql: "SELECT id, inputs_json FROM quote_versions WHERE quote_id = ? AND status = 'draft'", args: [quoteId] });
  const d = JSON.parse(String(r.rows[0].inputs_json)) as QuoteDraft;
  d.communities[0].alBeds = 80;
  d.communities[0].products = { ...d.communities[0].products!, al: { monitoring: true, ecall: false } };
  d.communities[0].pilot = true;
  d.communities[0].pilotUnits = 20;
  change(d);
  await db.execute({ sql: 'UPDATE quote_versions SET inputs_json = ? WHERE id = ?', args: [JSON.stringify(d), Number(r.rows[0].id)] });
}

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-insights-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  list = (await loadPriceBook(db, 'US')).book[SKU.platform]!.list;
  const dana = (await createUser(db, { email: 'dana@example.com', name: 'Dana Lee', role: 'rep' })).id;
  // Signed, free pilot, 10% off list.
  const a = await createDeal(db, 'Maple Grove', { userId: dana, now: new Date(Date.now() - 60 * DAY), market: 'US' });
  await priced(a.quoteId, (d) => {
    d.commercial.platformRate = list * 0.9;
    d.commercial.pilotRate = 0;
  });
  await db.execute({ sql: "INSERT INTO deal_stage_reached (deal_id, stage, reached_at) VALUES (?, 'quote', ?), (?, 'won', ?)", args: [a.dealId, ago(60), a.dealId, ago(10)] });
  await db.execute({ sql: "UPDATE deals SET status = 'won' WHERE id = ?", args: [a.dealId] });
  // Lost, paid pilot.
  const b = await createDeal(db, 'Cedar Ridge', { userId: dana, now: new Date(Date.now() - 50 * DAY), market: 'US' });
  await priced(b.quoteId, (d) => {
    d.commercial.platformRate = list;
    d.commercial.pilotRate = list / 2;
  });
  await db.execute({ sql: "UPDATE deals SET archived_at = ?, archive_reason = 'lost' WHERE id = ?", args: [ago(5), b.dealId] });
  // Archived as a duplicate: left out.
  const c = await createDeal(db, 'Willow Haven', { userId: dana, market: 'US' });
  await db.execute({ sql: "UPDATE deals SET archived_at = ?, archive_reason = 'duplicate' WHERE id = ?", args: [ago(5), c.dealId] });
  // Open, no pilot.
  const e = await createDeal(db, 'Cedar Point', { userId: dana, market: 'US' });
  await priced(e.quoteId, (d) => {
    d.schedule.withPilot = false;
    d.communities[0].pilot = false;
  });
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('pricing facts', () => {
  it('reads contract value, ARR, rate and pilot from a draft', async () => {
    const book = (await loadPriceBook(db, 'US')).book;
    const r = await db.execute("SELECT v.inputs_json FROM quote_versions v JOIN quotes q ON q.id = v.quote_id JOIN deals d ON d.id = q.deal_id WHERE d.customer_name = 'Maple Grove' AND v.status = 'draft'");
    const f = pricingFacts(JSON.parse(String(r.rows[0].inputs_json)), book);
    expect(f.type).toBe('opex');
    expect(f.beds).toBe(80);
    expect(f.rate).toBeCloseTo(list * 0.9);
    expect(f.rateList).toBe(list);
    expect(f.pilot?.type).toBe('free');
    expect(f.pilot?.beds).toBe(20);
    expect(f.arr).toBeGreaterThan(0);
    expect(f.tcv).toBeGreaterThan(f.arr);
    expect(f.discount).toBeGreaterThan(0);
    expect(f.products.find((p) => p.sku === SKU.platform)?.price).toBeCloseTo(list * 0.9);
  });
});

describe('insights data', () => {
  it('loads signed, lost and open deals, not other archived ones', async () => {
    const d = await insightsData(db, { market: null });
    expect(d.deals.map((x) => x.name).sort()).toEqual(['Cedar Point', 'Cedar Ridge', 'Maple Grove']);
    const won = d.deals.find((x) => x.name === 'Maple Grove')!;
    expect(won.wonAt).not.toBeNull();
    expect(d.deals.find((x) => x.name === 'Cedar Ridge')!.lostAt).not.toBeNull();
    expect(d.deals.find((x) => x.name === 'Cedar Point')!.open).toBe(true);
    expect(d.money.currency).toBe('USD');
    expect(d.owners.map((o) => o.name)).toEqual(['Dana Lee']);
  });
  it('builds the pricing and pilot reports', async () => {
    const d = await insightsData(db, { market: 'US' });
    const f = { period: 'year' as const, type: null, owner: null };
    const p = pricingReport(d.deals, f, Date.now());
    expect(p.types.opex.signed).toBe(1);
    expect(p.types.opex.winRate).toBe(0.5);
    expect(p.rate.avg).toBeCloseTo(list * 0.9);
    const pl = pilotReport(d.deals, f, Date.now());
    expect(pl.free.share).toBe(1);
    expect(pl.byType.find((t) => t.key === 'paid')!.lost).toBe(1);
  });
});
