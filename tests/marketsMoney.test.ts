/**
 * Markets: one deal priced and saved in the US, Norway and the UK. Each market prices from its own column of the price
 * book; here Norway's and the UK's columns hold the US figures, so the numbers must come out the same everywhere and
 * only how money reads changes. Every money string the deal stores or shows reads in its own market's format:
 * "1 450 kr" for Norway (no-break spaces), "£1,450" for the UK, never a "$".
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { newCommunity } from '@/lib/quote/draft';
import { createDeal, getQuoteEditor, getVersion, loadPriceBook, saveDraft, saveVersion } from '@/lib/data/quotes';
import { quoteMoney } from '@/lib/data/markets';
import { computeOutputs } from '@/lib/quote/outputs';
import { buildProposalData } from '@/components/proposal/proposalData';
import { moneyOf } from '@/lib/money';

let db: Client;
let dir: string;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-markets-money-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  // Norway's and the UK's columns hold the US list prices (and no pilot prices of their own).
  for (const m of ['NO', 'UK']) {
    await db.execute({ sql: 'DELETE FROM product_market_prices WHERE market = ?', args: [m] });
    await db.execute({ sql: 'INSERT INTO product_market_prices (sku, market, price, not_sold) SELECT sku, ?, list_price, 0 FROM products', args: [m] });
  }
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

/** Every string inside a value, however deep. */
function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => strings(x, out));
  return out;
}

/**
 * Every number inside a value (objects by key, whatever order they were built in): what the deal is worth. A market
 * deal keeps its generic items' prices on the deal (commercial.items / pilotPrices) where a US deal reads the same
 * figures from its line-up, so those two are left out.
 */
function numbers(v: unknown, out: number[] = []): number[] {
  if (typeof v === 'number') out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => numbers(x, out));
  else if (v && typeof v === 'object') Object.keys(v).sort().filter((k) => k !== 'items' && k !== 'pilotPrices').forEach((k) => numbers((v as Record<string, unknown>)[k], out));
  return out;
}

/** The same deal in a market: two communities, saved, then a price cut and saved again. */
async function dealIn(market: string) {
  const { quoteId } = await createDeal(db, 'Maple Grove', { market, now: new Date(Date.UTC(2026, 10, 12)) });
  const ed = (await getQuoteEditor(db, quoteId))!;
  const draft = {
    ...ed.draft,
    communities: [
      { ...newCommunity(0), id: 'c1', name: 'Cedar Ridge', alBeds: 96, mcBeds: 24, pilot: true },
      { ...newCommunity(1), id: 'c2', name: 'Willow Haven', alBeds: 140 },
    ],
  };
  await saveDraft(db, quoteId, draft);
  await saveVersion(db, quoteId, 'First');
  // A deep price cut: guardrail findings, and a change line with money in it.
  const cut = { ...draft, commercial: { ...draft.commercial, platformRate: Math.round(draft.commercial.platformRate * 0.6) } };
  await saveDraft(db, quoteId, cut);
  const v2 = await saveVersion(db, quoteId, 'Cut');
  const v = (await getVersion(db, v2.versionId))!;
  const money = moneyOf(await quoteMoney(db, quoteId));
  const { book } = await loadPriceBook(db, market);
  const { outputs, lines } = computeOutputs(v.inputs, book, money);
  const proposal = buildProposalData(v.inputs, outputs, lines, money);
  return { money, version: v, outputs, lines, proposal };
}

describe('a deal in each market', () => {
  it('prices the same and reads in its own money', async () => {
    const us = await dealIn('US');
    const no = await dealIn('NO');
    const uk = await dealIn('UK');

    // The same prices make the same deal in every market.
    expect(numbers(no.version.outputs)).toEqual(numbers(us.version.outputs));
    expect(numbers(uk.version.outputs)).toEqual(numbers(us.version.outputs));
    expect(numbers(no.proposal)).toEqual(numbers(us.proposal));
    expect(numbers(uk.lines)).toEqual(numbers(us.lines));
    const total = us.version.outputs!.kpis.totalInvestment12;
    expect(total).toBeGreaterThan(1000);

    // The US deal reads in dollars, as before.
    const usText = strings([us.version.guardrails, us.version.changes, us.proposal]);
    expect(usText.some((s) => /\$\d/.test(s))).toBe(true);
    expect(us.version.changes.join(' ')).toMatch(/\$\d/);

    for (const [m, sym, re] of [
      [no, 'kr', /\d\u00a0kr/],
      [uk, '£', /£\d/],
    ] as const) {
      const text = strings([m.version.guardrails, m.version.changes, m.proposal]);
      // Not a dollar anywhere: guardrail findings, the saved change list, the proposal's figures.
      expect(text.filter((s) => /\$\d|\$\s*$|per \$1/.test(s))).toEqual([]);
      expect(text.some((s) => re.test(s))).toBe(true);
      expect(m.version.changes.join(' ')).toMatch(re);
      expect(m.money.symbol).toBe(sym);
      // The same amount, in the market's format.
      expect(m.money(total)).toBe(m === no ? `${m.money.num(total)}\u00a0kr` : `£${m.money.num(total)}`);
    }
    // Norway groups with a space and writes decimals with a comma.
    expect(no.money(1234567.5, { cents: true })).toBe('1\u00a0234\u00a0567,50\u00a0kr');
    expect(uk.money(1234567.5, { cents: true })).toBe('£1,234,567.50');
    expect(us.money(1234567.5, { cents: true })).toBe('$1,234,567.50');
  });
});
