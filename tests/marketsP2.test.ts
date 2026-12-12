/**
 * Markets P2: a market's format and rate, its readiness check and the Live switch, pilot prices and a cost book per
 * market, and deals priced from their market's own column of the price book (nothing converted).
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, getQuoteEditor, loadPriceBook } from '@/lib/data/quotes';
import { marketMoney, marketRates, markEquipmentNotSold, readinessOf, setMarketLive, setMarketRate, updateMarketFormat } from '@/lib/data/markets';
import { costBookState, liveCostBook, publishCostBook, saveCostDraft } from '@/lib/data/costBook';
import { listPriceBookRows, setMarketPilotPrice, setMarketPrice } from '@/lib/data/priceBook';
import { emptyCostInputs } from '@/lib/margin/costBook';
import { formatMoney, moneyOf } from '@/lib/money';
import { SKU } from '@/lib/pricing/catalog';
import { pilotPolicy } from '@/lib/pricing/pilot';
import { evaluateGuardrails } from '@/lib/pricing/guardrails';
import { defaultDraft, repriceDraft } from '@/lib/quote/draft';
import { isEquipmentPurchase } from '@/lib/markets/readiness';

let db: Client;
let dir: string;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-markets-p2-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('market format', () => {
  it('Switzerland rounds prices to 5 rappen', async () => {
    const ch = await marketMoney(db, 'CH');
    expect(ch.round).toBe(0.05);
    expect(formatMoney(ch, 12.53, { cents: true })).toBe('CHF 12.55');
    expect(formatMoney(ch, 1450)).toBe('CHF 1’450');
  });

  it('the format drawer changes how a market writes money', async () => {
    const f = await updateMarketFormat(db, 'SE', { symbol: 'SEK', after: false, separators: 'comma-dot', minor: 0 });
    expect(formatMoney(f, 1450.5)).toBe('SEK 1,451');
    const back = await updateMarketFormat(db, 'SE', { symbol: 'kr', after: true, separators: 'space-comma', minor: 2, round: null });
    expect(formatMoney(back, 1450.5, { cents: true })).toBe('1 450,50 kr');
    // An unchanged symbol keeps its spacing (Austria writes "€ 1.450").
    const at = await updateMarketFormat(db, 'AT', { symbol: '€', after: false });
    expect(at.symbol).toBe('€ ');
    await expect(updateMarketFormat(db, 'SE', { currency: 'kronor' })).rejects.toThrow(/three-letter/);
    await expect(updateMarketFormat(db, 'SE', { round: 0.3 })).rejects.toThrow(/rounding/);
    await expect(updateMarketFormat(db, 'XX', {})).rejects.toThrow(/Unknown/);
  });
});

describe('rate and cost book per market', () => {
  it('a rate starts the market’s cost book from the US one, marked converted until published', async () => {
    await expect(setMarketRate(db, 'US', 1, null)).rejects.toThrow(/no rate/);
    await expect(setMarketRate(db, 'NO', 0, null)).rejects.toThrow(/above zero/);
    // No US cost book yet: nothing to convert.
    expect((await setMarketRate(db, 'DK', 7, null)).startedCostBook).toBe(false);

    const us = emptyCostInputs();
    us.sensor = { value: 100, source: 'assumption', basis: 'Test figure' };
    us.cloud = { value: 2, source: 'assumption', basis: '' };
    us.removal = { value: 0.25, source: 'assumption', basis: '' };
    us.paymentTerms = { value: 1, source: 'assumption', basis: '' };
    await saveCostDraft(db, us, null);
    await publishCostBook(db, null, 'US');

    const r = await setMarketRate(db, 'NO', '10,5', null);
    expect(r).toEqual({ rate: 10.5, startedCostBook: true });
    expect((await marketRates(db, 'NO'))[0].rate).toBe(10.5);
    const no = await costBookState(db, 'NO');
    expect(no.live).toBeNull();
    expect(no.converted?.rate).toBe(10.5);
    // Money is converted; percentages and months are not.
    expect(no.draft!.inputs.sensor.value).toBe(1050);
    expect(no.draft!.inputs.cloud.value).toBe(21);
    expect(no.draft!.inputs.removal.value).toBe(0.25);
    expect(no.draft!.inputs.paymentTerms.value).toBe(1);
    expect(no.draft!.inputs.sensor.basis).toMatch(/Converted from the US at 1 USD = 10.5/);
    // A second rate doesn't start it again.
    expect((await setMarketRate(db, 'NO', 11, null)).startedCostBook).toBe(false);

    // The US book is untouched; publishing Norway's is the check.
    expect((await liveCostBook(db))!.inputs.sensor.value).toBe(100);
    const v = await publishCostBook(db, null, 'Checked', 'NO');
    expect(v.versionNo).toBe(1);
    expect((await costBookState(db, 'NO')).converted).toBeNull();
    expect((await liveCostBook(db, 'NO'))!.inputs.sensor.value).toBe(1050);
    expect((await liveCostBook(db, 'US'))!.versionNo).toBe(1);
  });
});

describe('readiness and the Live switch', () => {
  it('blocks Norway until every item it sells has a price, then goes Live', async () => {
    let r = await readinessOf(db, 'NO');
    expect(r.status).toBe('reference');
    expect(r.ready).toBe(false);
    const capex = r.checks.find((c) => c.key === 'capex')!;
    expect(capex.state).toBe('block');
    const cat = new Map((await listPriceBookRows(db)).map((x) => [x.sku, x.category ?? null]));
    expect(capex.skus!.length).toBeGreaterThan(0);
    expect(capex.skus!.every((s) => isEquipmentPurchase({ sku: s, category: cat.get(s) ?? null }))).toBe(true);
    expect(r.checks.find((c) => c.key === 'costBook')!.state).toBe('ok');
    expect(r.checks.find((c) => c.key === 'entity')!.state).toBe('ok');
    await expect(setMarketLive(db, 'NO', true, null)).rejects.toThrow(/isn't ready/);

    // Fix: equipment purchase not sold in Norway; every other unpriced item priced.
    expect(await markEquipmentNotSold(db, 'NO', null)).toBe(capex.skus!.length);
    r = await readinessOf(db, 'NO');
    expect(r.checks.find((c) => c.key === 'capex')!.state).toBe('ok');
    const rows = await listPriceBookRows(db);
    for (const sku of r.checks.find((c) => c.key === 'prices')!.skus ?? []) await setMarketPrice(db, sku, 'NO', rows.find((x) => x.sku === sku)!.pricingModel === 'multiplier' ? 1.3 : 500, null);
    r = await readinessOf(db, 'NO');
    expect(r.ready).toBe(true);
    expect(r.checks.find((c) => c.key === 'prices')!.detail).toMatch(/^(\d+) of \1 items/);

    expect(await setMarketLive(db, 'NO', true, null)).toBe('live');
    expect((await readinessOf(db, 'NO')).status).toBe('live');
    await expect(setMarketLive(db, 'US', false, null)).rejects.toThrow(/always live/);
  });

  it('a market with deals stays Live', async () => {
    await createDeal(db, 'Cedar Point', { market: 'NO' });
    await expect(setMarketLive(db, 'NO', false, null)).rejects.toThrow(/stays Live/);
  });
});

describe('a deal priced in Norway', () => {
  it('takes Norway’s list and pilot prices, not the US ones', async () => {
    const { quoteId } = await createDeal(db, 'Maple Grove', { market: 'NO' });
    const ed = (await getQuoteEditor(db, quoteId))!;
    const k = ed.draft.commercial;
    expect(k.platformRate).toBe(1250);
    expect(k.installRate).toBe(2900);
    // No Norwegian pilot price yet: the subscription's pilot rule (the US share of list) at Norway's price.
    expect(k.pilotRate).toBe(Math.round((1250 * 75) / 99));
    // Skilled nursing isn't sold in Norway.
    const { book } = await loadPriceBook(db, 'NO');
    expect(book[SKU.snf].notSold).toBe(true);
    expect(book[SKU.snf].list).toBe(0);

    // A pilot price of its own wins.
    await setMarketPilotPrice(db, SKU.platform, 'NO', 900, null);
    expect((await listPriceBookRows(db)).find((x) => x.sku === SKU.platform)!.markets.NO.pilot).toBe(900);
    const next = await createDeal(db, 'Willow Haven', { market: 'NO' });
    expect((await getQuoteEditor(db, next.quoteId))!.draft.commercial.pilotRate).toBe(900);
    await setMarketPilotPrice(db, SKU.platform, 'NO', null, null);
  });

  it('guardrails use Norway’s pilot and floor, in kroner', async () => {
    const { book } = await loadPriceBook(db, 'NO');
    const pol = pilotPolicy(book, 'NO');
    expect(pol.postPilotFloor).toBeCloseTo((1250 * 89) / 99, 2);
    expect(pilotPolicy(book, 'US')).toEqual({ standardPilot: 75, postPilotFloor: 89 });
    const d = defaultDraft('Maple Grove', book);
    d.commercial.platformRate = 1000; // under the floor, above half of list
    const money = moneyOf(await marketMoney(db, 'NO'));
    const g = evaluateGuardrails(d, book[SKU.platform].list, { ble: book[SKU.ecallBle].list, inovonics: 0 }, money, pol);
    const floor = g.findings.find((f) => f.code === 'BELOW_POST_PILOT_FLOOR')!;
    expect(floor.message).toMatch(/1 000 kr is below the post-pilot floor of 1 123,74 kr/);
    // A US-sized pilot rate would read as a huge discount in kroner.
    expect(g.findings.some((f) => f.code === 'PILOT_BELOW_LADDER')).toBe(false);
  });

  it('a draft moved to Norway takes every price again from Norway’s book', async () => {
    const { book: us } = await loadPriceBook(db);
    const { book: no } = await loadPriceBook(db, 'NO');
    const d = defaultDraft('Maple Grove', us);
    d.commercial.ecall = 'ble';
    d.commercial.specialRate = 80;
    d.commercial.specialTermMonths = 6;
    const moved = repriceDraft(structuredClone(d), no, 'NO');
    expect(moved.commercial.platformRate).toBe(1250);
    expect(moved.commercial.ecallRate).toBe(150);
    expect(moved.commercial.ecall).toBe('ble');
    expect(moved.commercial.specialRate).toBeNull();
    const back = repriceDraft(moved, us, 'US');
    expect(back.commercial.platformRate).toBe(us[SKU.platform].list);
    expect(back.commercial.items).toBeUndefined();
  });
});
