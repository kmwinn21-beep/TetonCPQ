import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { strToU8, zipSync } from 'fflate';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { costBookState, liveCostBook, publishCostBook, saveCostDraft } from '@/lib/data/costBook';
import { COST_KEYS, costValues, emptyCostInputs, importCostWorkbook, missingCosts, normalizeCostInputs, sourceOf } from './costBook';
import { communityMargin, dealMargin, marginOf, type CommunityDeal, type Costs } from './dealMargin';
import { defaultDraft, newCommunity } from '@/lib/quote/draft';
import { priceBook } from '@/lib/pricing/catalog';
import { proposalProducts } from './products';

// Made-up round costs (the real ones live in the app's cost book, not in code).
const K: Costs = { computeUnit: 400, sensor: 100, freight: 10, installRoom: 300, installSensor: 100, survey: 2000, travel: 1000, cloud: 5, support: 5, hwReplaced: 0.1, signToInstall: 2, paymentTerms: 1, removal: 0.5, hwReusable: 0.5, targetInstallRoom: 200, targetInstallSensor: 50 };
const deal = (o: Partial<CommunityDeal> = {}): CommunityDeal => ({
  name: 'A',
  apts: 10,
  beds: 10,
  sensors: 15,
  oneTime: 2000,
  oneTimeMonth: 1,
  revenueByMonth: Object.fromEntries(Array.from({ length: 39 }, (_, i) => [i + 1, 1000])),
  goLiveMonth: 1,
  firstPostPilotMonth: 4,
  endMonth: 39,
  inPilot: true,
  customerOwnsHardware: false,
  ...o,
});

describe('deal margin (the Cost analysis formulas)', () => {
  it('works out one community', () => {
    const c = communityMargin(deal(), K);
    // Hardware 10×400 + 15×100; freight 25×10; labour 10×300 + 5×100; survey + travel.
    expect([c.computeHw, c.sensorHw, c.freight, c.labour]).toEqual([4000, 1500, 250, 3500]);
    expect(c.upfront).toBe(4000 + 1500 + 250 + 3500 + 2000 + 1000);
    expect(c.netUpfront).toBe(12250 - 2000);
    expect([c.recurringMonthly, c.runningMonthly, c.contribution]).toEqual([1000, 100, 900]);
    expect(c.recoup).toBeCloseTo(10250 / 900, 6);
    expect(c.recoupNoFees).toBeCloseTo(12250 / 900, 6);
    expect(c.revenue).toBe(2000 + 39 * 1000);
    expect(c.cost).toBeCloseTo(12250 + 100 * 39 + 5500 * 0.1, 6);
    // Ends in the pilot: sunk = upfront + 3 months running; fees kept = one-time + 3 months; half the hardware back.
    expect(c.exit).toEqual({ sunk: 12550, removal: 1750, kept: 5000, reusable: 2750, net: 5000 + 2750 - 12550 - 1750 });
    // One-time fees billed at the end of the pilot (pilot sites) are still kept: the workbook's one-time fees + first invoice.
    expect(communityMargin(deal({ oneTimeMonth: 4 }), K).exit?.kept).toBe(5000);
    // Target rates: 10×200 + 5×50.
    expect(c.target.labour).toBe(2250);
    expect(c.target.recoup).toBeCloseTo((10250 - 1250) / 900, 6);
  });

  it('cash month by month: install, fees paid after terms, quarterly billing in advance, break-even', () => {
    const m = marginOf([deal()], K, 'subscription')!;
    const at = (n: number) => m.cash.find((r) => r.month === n)!;
    expect(at(1).in).toBe(2000); // one-time, signing + 1 month
    expect(at(2).out).toBe(12250); // install complete 2 months after signing
    expect(at(3)).toMatchObject({ in: 3000, out: 100 }); // first quarter in advance; first month's running cost
    expect(m.lowest.month).toBe(2);
    expect(m.breakEvenMonth).not.toBeNull();
    expect(m.cash[m.cash.length - 1].cum).toBeCloseTo(m.total.revenue - (m.total.upfront + m.total.runningMonthly * 39), 6);
  });

  it('adds up communities, and the sensitivity puts the biggest mover first', () => {
    const m = marginOf([deal(), deal({ name: 'B', apts: 5, beds: 5, sensors: 5, inPilot: false, firstPostPilotMonth: 1 })], K, 'subscription')!;
    expect(m.total.upfront).toBeCloseTo(m.communities[0].upfront + m.communities[1].upfront, 6);
    expect(m.total.exit?.net).toBeCloseTo(m.communities[0].exit!.net, 6); // only the pilot community
    expect(m.sensitivity[0].key).toBe('recurring');
    for (const s of m.sensitivity) expect((s.low ?? 0) <= (s.high ?? 0)).toBe(true);
  });

  it('never recoups when the running cost is more than the fees', () => {
    expect(communityMargin(deal({ revenueByMonth: { 1: 50 } }), K).recoup).toBeNull();
  });

  it('recouped at signing when the one-time fees cover the upfront cost', () => {
    expect(communityMargin(deal({ oneTime: 20000, revenueByMonth: {} }), K).recoup).toBe(0);
  });

  it('from a real draft: subscription lines and equipment purchase, E-Call-only communities left out', () => {
    const book = priceBook();
    const d = defaultDraft('M SL', book, new Date(Date.UTC(2026, 10, 12)));
    d.communities = [{ ...newCommunity(0), name: 'A', alBeds: 40, additionalSensors: 10 }];
    const sub = dealMargin(d, book, K, 'subscription')!;
    expect(sub.communities[0]).toMatchObject({ beds: 40, apts: 40, sensors: 50 });
    expect(sub.total.recurringMonthly).toBeGreaterThan(0);
    expect(sub.total.revenue).toBeGreaterThan(sub.total.oneTime);
    const buy = dealMargin(d, book, K, 'purchase')!;
    expect(buy.total.oneTime).toBeGreaterThan(sub.total.oneTime);
    expect(buy.total.exit?.reusable ?? 0).toBe(0);
  });

  it('lists the products on the proposal, one row per SKU, adding up to the revenue', () => {
    const book = priceBook();
    const d = defaultDraft('M SL', book, new Date(Date.UTC(2026, 10, 12)));
    d.communities = [
      { ...newCommunity(0), name: 'A', alBeds: 40, additionalSensors: 10 },
      { ...newCommunity(1), name: 'B', alBeds: 20 },
    ];
    const sub = proposalProducts(d, book, 'subscription');
    expect(new Set(sub.map((r) => `${r.sku}|${r.billing}`)).size).toBe(sub.length);
    const platform = sub.find((r) => r.billing === 'monthly' && r.qty === 60);
    expect(platform?.communities).toBe(2);
    // The pilot rate is kept apart from the main (after-pilot) price.
    const piloted = proposalProducts({ ...d, communities: d.communities.map((c, i) => ({ ...c, pilot: i === 0 })) }, book, 'subscription').find((r) => r.billing === 'monthly' && r.qty === 60);
    expect(piloted?.pilotUnits).toEqual([d.commercial.pilotRate]);
    expect(piloted?.termUnits).toEqual([d.commercial.platformRate]);
    expect(sub.reduce((t, r) => t + r.total, 0)).toBeCloseTo(dealMargin(d, book, K, 'subscription')!.total.revenue, 2);
    const buy = proposalProducts(d, book, 'purchase');
    expect(buy.length).toBeGreaterThan(0);
    expect(buy.every((r) => r.sku && r.qty > 0)).toBe(true);
  });
});

describe('cost book', () => {
  it('cleans what it stores: numbers ≥ 0, percentages ≤ 100%, a known source', () => {
    const c = normalizeCostInputs({ sensor: { value: '12.5', source: 'measured', basis: '  BOM  ' }, removal: { value: 3 }, cloud: { value: -1, source: 'bogus' } });
    expect(c.sensor).toEqual({ value: 12.5, source: 'measured', basis: 'BOM' });
    expect(c.removal.value).toBe(1);
    expect(c.cloud).toEqual({ value: null, source: 'assumption', basis: '' });
    expect(missingCosts(emptyCostInputs())).toHaveLength(16);
  });

  it('reads the source from the basis wording', () => {
    expect([sourceOf('Measured. BOM'), sourceOf('Partner list price. X'), sourceOf('Derived. AWS'), sourceOf("Teton's target rate"), sourceOf('Assumption, not measured')]).toEqual(['measured', 'partner', 'derived', 'partner', 'assumption']);
  });

  it('imports a workbook’s Cost analysis sheet', () => {
    const rows: Array<[string, number, string]> = [
      ['Compute unit (Edge II), cost', 400, 'Measured. BOM'],
      ['Sensor, cost', 100, 'Measured. Same'],
      ['Outbound freight', 10, 'Measured.'],
      ['Installation, room with compute unit and first sensor', 300, 'Partner list price.'],
      ['Installation, each further sensor', 100, 'Partner list price.'],
      ['Walkthrough and Wi-Fi survey', 2000, 'Partner list price.'],
      ['Teton on-site travel', 1000, 'Assumption, not measured'],
      ['Cloud', 5, 'Derived. AWS'],
      ['Support and customer success', 5, 'Assumption.'],
      ['Hardware replaced over the term', 0.1, 'Assumption'],
      ['Signing to install complete', 2, 'Measured.'],
      ['Payment terms', 1, 'Assumption: 30 days'],
      ['Removal, if a community stops', 0.5, 'Assumption'],
      ['Hardware reusable after removal', 0.5, 'Assumption'],
      ['Target installation, room with compute unit and first sensor', 200, "Teton's target rate"],
      ['Target installation, each further sensor', 50, "Teton's target rate"],
    ];
    const cell = (ref: string, v: string | number) => (typeof v === 'number' ? `<c r="${ref}"><v>${v}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${v.replace(/&/g, '&amp;')}</t></is></c>`);
    const sheet = `<worksheet><sheetData><row r="2">${cell('B2', 'Cost to deliver, break-even and time to recoup (internal)')}</row>${rows.map(([l, v, b], i) => `<row r="${i + 6}">${cell(`B${i + 6}`, l)}${cell(`C${i + 6}`, v)}${cell(`J${i + 6}`, b)}</row>`).join('')}<row r="23">${cell('B23', 'Cost to deliver')}</row><row r="24">${cell('B24', 'Sensor, cost')}${cell('C24', 999)}</row></sheetData></worksheet>`;
    const xlsx = zipSync({
      'xl/workbook.xml': strToU8('<workbook><sheets><sheet name="Summary" sheetId="1" r:id="rId1"/><sheet name="Cost analysis" sheetId="2" r:id="rId2"/></sheets></workbook>'),
      'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Target="/xl/worksheets/sheet2.xml" Id="rId2"/></Relationships>'),
      'xl/worksheets/sheet1.xml': strToU8('<worksheet/>'),
      'xl/worksheets/sheet2.xml': strToU8(sheet),
    });
    const r = importCostWorkbook(xlsx);
    expect(r.missing).toEqual([]);
    expect(r.inputs.sensor).toEqual({ value: 100, source: 'measured', basis: 'Measured. Same' });
    expect(r.inputs.targetInstallRoom?.source).toBe('partner');
    expect(costValues(normalizeCostInputs(r.inputs))).toEqual(K);
    expect(() => importCostWorkbook(strToU8('not a zip'))).toThrow(/xlsx/);
  });
});

describe('cost book versions', () => {
  let db: Client;
  let dir: string;
  beforeAll(async () => {
    dir = mkdtempSync(path.join(tmpdir(), 'teton-cost-'));
    db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
    await migrate(db);
  });
  afterAll(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it('a draft, published as a version; the next publish records what changed', async () => {
    expect(await liveCostBook(db)).toBeNull();
    await expect(publishCostBook(db, null, '')).rejects.toThrow(/no changes/);
    const first = normalizeCostInputs(Object.fromEntries(COST_KEYS.map((k) => [k, { value: K[k], source: 'measured' }])));
    await saveCostDraft(db, first, null);
    expect((await costBookState(db)).draft?.inputs.sensor.value).toBe(100);
    const v1 = await publishCostBook(db, null, 'First');
    expect([v1.versionNo, v1.note, v1.inputs.sensor.value]).toEqual([1, 'First', 100]);
    expect((await costBookState(db)).draft).toBeNull();
    await saveCostDraft(db, { ...first, sensor: { value: 120, source: 'measured', basis: '' } }, null);
    await publishCostBook(db, null, '');
    const s = await costBookState(db);
    expect(s.live?.versionNo).toBe(2);
    expect(s.history[0].changed).toEqual(['sensor']);
  });
});
