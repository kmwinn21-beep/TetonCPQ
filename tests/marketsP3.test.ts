/**
 * Markets P3: ROI defaults per market. A market's own money figures (wage, hospitalization cost, rent, …) in its
 * currency, where a new deal's business case starts; the readiness check clears once they're set.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, getQuoteEditor } from '@/lib/data/quotes';
import { listMarkets, marketRoi, readinessOf, setMarketRoi } from '@/lib/data/markets';
import { applyRoiDefaults, convertRoi, parseRoi, ROI_KEYS, US_ROI, type RoiDefaults } from '@/lib/markets/roi';
import { defaultDraft } from '@/lib/quote/draft';
import { priceBook, SEED_PRODUCTS } from '@/lib/pricing/catalog';
import { DEFAULT_CLIENT } from '@/lib/model/defaults';

let db: Client;
let dir: string;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-markets-p3-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const norway: RoiDefaults = {
  avgRent: 52000,
  careRevenuePerResident: 18000,
  locGapUpliftPerTierStep: 4000,
  costPerHospitalization: 90000,
  nightHourlyWage: 320,
  supportiveTechSpendPerResident: 2500,
  reimbursementPerOccupiedUnitMonth: 900,
};

describe('ROI figures', () => {
  it('the US figures are the standard deal defaults', () => {
    expect(US_ROI.nightHourlyWage).toBe(DEFAULT_CLIENT.nightHourlyWage);
    expect(US_ROI.costPerHospitalization).toBe(DEFAULT_CLIENT.costPerHospitalization);
    expect(US_ROI.reimbursementPerOccupiedUnitMonth).toBe(86);
  });

  it('every figure is required, from 0 up; text with a decimal comma is read', () => {
    expect(parseRoi(norway)).toEqual(norway);
    expect(parseRoi({ ...norway, nightHourlyWage: '320,5' })!.nightHourlyWage).toBe(320.5);
    const { avgRent: _drop, ...missing } = norway;
    expect(parseRoi(missing)).toBeNull();
    expect(parseRoi({ ...norway, avgRent: -1 })).toBeNull();
    expect(parseRoi({ ...norway, avgRent: 'lots' })).toBeNull();
    expect(parseRoi(null)).toBeNull();
  });

  it('fill from the US at the rate: whole numbers', () => {
    const c = convertRoi(10.5);
    for (const k of ROI_KEYS) expect(c[k]).toBe(Math.round(US_ROI[k] * 10.5));
  });

  it('a draft takes them on its client and CFO inputs; revenue per resident follows rent + care again', () => {
    const d = defaultDraft('Maple Grove', priceBook(SEED_PRODUCTS));
    d.client = { ...d.client, avgRevenuePerResidentOverride: 7000 };
    applyRoiDefaults(d, norway);
    expect(d.client.nightHourlyWage).toBe(320);
    expect(d.client.costPerHospitalization).toBe(90000);
    expect(d.client.avgRent).toBe(52000);
    expect(d.cfo.reimbursementPerOccupiedUnitMonth).toBe(900);
    expect(d.client.avgRevenuePerResidentOverride).toBeNull();
  });
});

describe('a market’s ROI defaults', () => {
  it('the US keeps the standard figures; bad input is refused', async () => {
    await expect(setMarketRoi(db, 'US', norway, null)).rejects.toThrow(/standard/);
    await expect(setMarketRoi(db, 'NO', { ...norway, avgRent: '' }, null)).rejects.toThrow(/every figure/);
    await expect(setMarketRoi(db, 'ZZ', norway, null)).rejects.toThrow(/Unknown/);
  });

  it('until set, deals start from the US figures and readiness warns', async () => {
    expect(await marketRoi(db, 'NO')).toEqual(US_ROI);
    const roi = (await readinessOf(db, 'NO')).checks.find((c) => c.key === 'roi')!;
    expect(roi.state).toBe('warn');
    expect((await readinessOf(db, 'US')).checks.find((c) => c.key === 'roi')!.state).toBe('ok');
  });

  it('once set: listed, readiness clear, and a new Norway deal starts from them', async () => {
    await setMarketRoi(db, 'NO', norway, null);
    const row = (await listMarkets(db)).find((m) => m.code === 'NO')!;
    expect(row.roi).toEqual(norway);
    expect(row.roiSetAt).toBeTruthy();
    const roi = (await readinessOf(db, 'NO')).checks.find((c) => c.key === 'roi')!;
    expect(roi.state).toBe('ok');
    expect(roi.detail).toMatch(/NOK/);

    const { quoteId } = await createDeal(db, 'Cedar Ridge', { market: 'NO' });
    const d = (await getQuoteEditor(db, quoteId))!.draft;
    expect(d.client.nightHourlyWage).toBe(320);
    expect(d.client.costPerHospitalization).toBe(90000);
    expect(d.cfo.reimbursementPerOccupiedUnitMonth).toBe(900);
  });

  it('a US deal keeps the US figures', async () => {
    const { quoteId } = await createDeal(db, 'Willow Haven', { market: 'US' });
    expect((await getQuoteEditor(db, quoteId))!.draft.client.nightHourlyWage).toBe(US_ROI.nightHourlyWage);
  });
});
