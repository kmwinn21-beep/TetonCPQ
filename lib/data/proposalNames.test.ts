import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { newCommunity, defaultDraft } from '@/lib/quote/draft';
import { createDeal, getQuoteEditor, getVersion, saveDraft, saveVersion, loadPriceBook } from './quotes';
import { updateItemDetails } from './items';
import { getPriceBookSettings, setFamilyNames } from './priceBook';
import { cardName, displayName, familyName, namesFromBook } from '@/lib/proposal/names';
import { capexUnitCards } from '@/lib/proposal/offer';
import { computeCapex } from '@/lib/pricing/capex';
import { priceBook, SKU } from '@/lib/pricing/catalog';
import { diffDrafts } from '@/lib/quote/diff';

let db: Client;
let dir: string;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-names-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  await migrate(db);
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('proposal names', () => {
  it('built-in items start with today’s proposal wording; a cleared name stays cleared', async () => {
    const { book } = await loadPriceBook(db);
    expect([book[SKU.capexBase]?.displayName, book[SKU.capexBase]?.cardName]).toEqual(['Base packages', 'Base package']);
    expect(book[SKU.capexEcallInstallInovonics]?.cardName).toBe('E-Call infrastructure & installation');
    await updateItemDetails(db, SKU.capexBase, { cardName: '' }, null);
    await migrate(db);
    const after = (await loadPriceBook(db)).book;
    expect(after[SKU.capexBase]?.cardName ?? null).toBeNull();
  });

  it('empty names fall back to the item name; no snapshot: the standard wording', () => {
    const names = namesFromBook({ X: { sku: 'X', name: 'Widget', pricingModel: 'per_unit_once', list: 1, description: '', displayName: 'Widget Pro', cardName: null } });
    expect(displayName({ names }, 'X', 'fallback')).toBe('Widget Pro');
    expect(cardName({ names }, 'X', 'fallback')).toBe('Widget');
    expect(displayName({}, 'X', 'fallback')).toBe('fallback');
    expect(familyName({}, 'mon')).toBe('AI Resident Monitoring & Fall Prevention/Detection');
  });

  it('a saved version keeps the names it was saved with; the next version picks up changes', async () => {
    const { quoteId } = await createDeal(db, 'Names Senior Living', { now: new Date(Date.UTC(2026, 10, 12)) });
    const ed = (await getQuoteEditor(db, quoteId))!;
    await saveDraft(db, quoteId, { ...ed.draft, presentation: 'capex', communities: [{ ...newCommunity(0), name: 'Site A', alBeds: 80 }] });
    await updateItemDetails(db, SKU.capexSoftware, { displayName: 'Platform & support', cardName: 'Platform' }, null);
    await setFamilyNames(db, { mon: 'Teton Monitoring' }, null);
    const v1 = await saveVersion(db, quoteId, 'v1');
    const d1 = (await getVersion(db, v1.versionId))!.inputs;
    expect(displayName(d1, SKU.capexSoftware, 'x')).toBe('Platform & support');
    expect(cardName(d1, SKU.capexSoftware, 'x')).toBe('Platform');
    expect(familyName(d1, 'mon')).toBe('Teton Monitoring');
    // The card on the proposal uses it.
    expect(capexUnitCards(computeCapex(d1), d1).find((c) => c.k === 'software')?.name).toBe('Platform');
    // A rename later doesn't touch the saved version.
    await updateItemDetails(db, SKU.capexSoftware, { displayName: 'Software & support' }, null);
    expect(displayName((await getVersion(db, v1.versionId))!.inputs, SKU.capexSoftware, 'x')).toBe('Platform & support');
    // The open draft has no snapshot, and the names never show as a change.
    const ed2 = (await getQuoteEditor(db, quoteId))!;
    expect(ed2.draft.names).toBeUndefined();
    expect(diffDrafts(d1, ed2.draft)).toEqual([]);
    const v2 = await saveVersion(db, quoteId, 'v2');
    expect(displayName((await getVersion(db, v2.versionId))!.inputs, SKU.capexSoftware, 'x')).toBe('Software & support');
  });

  it('family names: empty goes back to the standard name; names are checked', async () => {
    await setFamilyNames(db, { mon: '' }, null);
    expect((await getPriceBookSettings(db)).families.mon).toBe('AI Resident Monitoring & Fall Prevention/Detection');
    await expect(setFamilyNames(db, { ecall: 'x'.repeat(81) }, null)).rejects.toThrow(/80/);
    await expect(updateItemDetails(db, SKU.capexBase, { displayName: 'y'.repeat(81) }, null)).rejects.toThrow(/80/);
  });

  it('the built-in book (tests, previews) carries the standard wording', () => {
    const b = priceBook();
    expect(b[SKU.install]?.displayName).toBe('Installation');
    const d = { ...defaultDraft('X', b), names: namesFromBook(b) };
    expect(displayName(d, SKU.capexSensor, 'x')).toBe('Additional Sensors');
  });
});
