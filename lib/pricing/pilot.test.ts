import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { listPriceBookRows } from '@/lib/data/priceBook';
import { setItemPilot } from '@/lib/data/pilot';
import { loadPriceBook } from '@/lib/data/quotes';
import { defaultDraft, newCommunity, type QuoteDraft } from '@/lib/quote/draft';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { runModel } from '@/lib/model';
import { priceBook, SKU } from './catalog';
import { buildPriceLines } from './lines';
import { lineBilledThrough } from '@/lib/quote/pricingCheck';
import { itemPilotCredit, itemPilotPrice } from './items';
import { pilotOf, pilotSummary } from './pilot';

const book = priceBook();

/** 100 beds, 20 of them skilled nursing, a 3-month pilot at every bed; E-Call off. */
function deal(over: (d: QuoteDraft) => void = () => {}): QuoteDraft {
  const d = defaultDraft('Pilot SL', book, new Date(Date.UTC(2026, 10, 12)));
  d.commercial.ecall = 'none';
  d.schedule.withPilot = true;
  d.communities = [{ ...newCommunity(0), name: 'One', alBeds: 80, snfBeds: 20, pilot: true }];
  over(d);
  return d;
}
/** The price lines add up to what the model bills, month by month. */
function billed(d: QuoteDraft) {
  const inputs = toModelInputs(d);
  const r = runModel(inputs);
  const lines = buildPriceLines(d, inputs, book);
  const H = r.cashFlow.months.length;
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  expect(sum(lines.map((l) => lineBilledThrough(l, H)))).toBeCloseTo(sum(r.cashFlow.recurringFees) + sum(r.cashFlow.install), 6);
  return { r, lines };
}

describe('pilot pricing per item (defaults)', () => {
  it('built-in items keep today’s pilot behaviour unless the price book changes it', () => {
    expect(pilotOf(book[SKU.platform])).toMatchObject({ kind: 'subscription', rule: 'priced', price: 75, editable: true });
    expect(pilotOf(book[SKU.snf])).toMatchObject({ kind: 'snf', rule: 'subPilot', editable: true });
    expect(pilotOf(book[SKU.install])).toMatchObject({ kind: 'install', credit: 0, editable: true });
    expect(pilotOf(book[SKU.sensor])).toMatchObject({ kind: 'sensor', credit: null });
    expect(pilotOf(book[SKU.commonAreaMonthly]).kind).toBe('fixed');
    expect(pilotSummary(pilotOf({ ...book[SKU.snf], pilot: { rule: 'priced', price: 25, editable: false } }))).toBe('Pilot price $25 · locked');
  });
});

describe('skilled nursing pilot rate', () => {
  it('blank: the lower of the SNF and pilot rates (as before); set: its own, never above the SNF rate', () => {
    const before = billed(deal());
    const snfPilot = (lines: ReturnType<typeof buildPriceLines>) => lines.find((l) => l.sku === SKU.snf && l.pilot);
    expect(snfPilot(before.lines)).toMatchObject({ qty: 20, unitNet: 49 });
    const own = billed(deal((d) => (d.commercial.snfPilotRate = 25)));
    expect(snfPilot(own.lines)).toMatchObject({ qty: 20, unitNet: 25 });
    expect(own.r.cashFlow.recurringFees[0]).toBeCloseTo(before.r.cashFlow.recurringFees[0] - 20 * 24, 6);
    expect(snfPilot(billed(deal((d) => (d.commercial.snfPilotRate = 80))).lines)?.unitNet).toBe(49);
    expect(snfPilot(billed(deal((d) => (d.commercial.snfPilotRate = 0))).lines)?.unitNet).toBe(0);
  });

  it('new deals start from the price book’s pilot settings', () => {
    const b = { ...book, [SKU.snf]: { ...book[SKU.snf], pilot: { rule: 'priced' as const, price: 30 } }, [SKU.platform]: { ...book[SKU.platform], pilot: { price: 60 } }, [SKU.install]: { ...book[SKU.install], pilot: { credit: 0.5 } } };
    const d = defaultDraft('X', b, new Date(Date.UTC(2026, 10, 12)));
    expect([d.commercial.snfPilotRate, d.commercial.pilotRate, d.commercial.installCreditPct]).toEqual([30, 60, 0.5]);
    expect(defaultDraft('Y', book, new Date()).commercial.snfPilotRate).toBeNull();
  });
});

describe('items added in the price book', () => {
  const spec = { name: 'X', code: 'X', list: 40, billing: 'monthly' as const, counted: 'monitoredBeds' as const, pilot: 'priced' as const, pilotPrice: 10 };
  it('monthly: free, the deal price, or its own pilot price (deal override, never above the deal price)', () => {
    const d = deal();
    expect(itemPilotPrice(d, 'X', spec)).toBe(10);
    d.commercial.pilotPrices = { X: 15 };
    expect(itemPilotPrice(d, 'X', spec)).toBe(15);
    d.commercial.pilotPrices = { X: 90 };
    expect(itemPilotPrice(d, 'X', spec)).toBe(40);
    expect(itemPilotPrice(d, 'X', { ...spec, pilot: 'free' })).toBe(0);
    expect(itemPilotPrice(d, 'X', { ...spec, pilot: 'charged' })).toBe(40);
  });
  it('one-time: its own credit, else the deal’s install credit; full price; or free', () => {
    const d = deal((x) => (x.commercial.installCreditPct = 0.5));
    const once = { ...spec, billing: 'once' as const, pilot: 'credited' as const, pilotPrice: null };
    expect(itemPilotCredit(d, 'X', once)).toBe(0.5);
    expect(itemPilotCredit(d, 'X', { ...once, pilotCredit: 1 })).toBe(1);
    d.commercial.pilotCredits = { X: 0.25 };
    expect(itemPilotCredit(d, 'X', { ...once, pilotCredit: 1 })).toBe(0.25);
    expect(itemPilotCredit(d, 'X', { ...once, pilot: 'none' })).toBe(0);
    expect(itemPilotCredit(d, 'X', { ...once, pilot: 'waived' })).toBe(1);
  });
});

describe('pilot settings (stored)', () => {
  let dir: string;
  let db: Client;
  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'teton-pilot-'));
    db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
    await migrate(db);
  });
  afterAll(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('saves an item’s pilot pricing, shows it on the row and in the book, and logs History', async () => {
    await setItemPilot(db, SKU.snf, { rule: 'priced', price: 25, editable: false, credit: 0.4 }, null);
    const row = (await listPriceBookRows(db)).find((r) => r.sku === SKU.snf)!;
    expect(row.pilot).toEqual({ editable: false, rule: 'priced', price: 25 });
    expect(row.history[0]).toMatchObject({ field: 'pilot', newValue: 'Pilot price $25 · locked' });
    expect((await loadPriceBook(db)).book[SKU.snf].pilot?.price).toBe(25);
    await expect(setItemPilot(db, SKU.commonAreaMonthly, { editable: true }, null)).rejects.toThrow(/fixed/);
  });
});
