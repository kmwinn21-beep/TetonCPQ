import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { newCommunity } from '@/lib/quote/draft';
import { createDeal, getQuoteEditor, getVersion, markSent, saveDraft, saveVersion } from './quotes';
import { syncLive, versionLock } from './liveSync';

let db: Client;
let dir: string;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-live-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

async function dealWithVersion() {
  const { quoteId } = await createDeal(db, 'Acme Senior Living', { now: new Date(Date.UTC(2026, 10, 12)) });
  const ed = (await getQuoteEditor(db, quoteId))!;
  await saveDraft(db, quoteId, { ...ed.draft, communities: [{ ...newCommunity(0), id: 'c1', name: 'Site A', alBeds: 120 }] });
  const v1 = await saveVersion(db, quoteId, 'First');
  return { quoteId, v1 };
}

describe('updates that save themselves', () => {
  it('does nothing without a saved version or without live changes', async () => {
    const { quoteId: q0 } = await createDeal(db, 'No versions yet');
    expect(await syncLive(db, q0, null)).toBeNull();
    const { quoteId } = await dealWithVersion();
    expect(await syncLive(db, quoteId, null)).toBeNull();
  });

  it('updates the active version in place and logs one entry per run of edits', async () => {
    const { quoteId, v1 } = await dealWithVersion();
    let d = (await getQuoteEditor(db, quoteId))!.draft;
    const price = (await getVersion(db, v1.versionId))!.outputs!.kpis.totalInvestment12;
    d = { ...d, customerName: 'Acme Living', client: { ...d.client, avgRent: d.client.avgRent + 400 }, commercial: { ...d.commercial, platformRate: 50 } };
    await saveDraft(db, quoteId, d);
    expect(await syncLive(db, quoteId, null)).toEqual({ kind: 'updated', versionId: v1.versionId, versionNo: 1 });
    const v = (await getVersion(db, v1.versionId))!;
    expect(v.inputs.customerName).toBe('Acme Living');
    expect(v.inputs.client.avgRent).toBe(d.client.avgRent);
    // The price change waits for a saved version.
    expect(v.inputs.commercial.platformRate).not.toBe(50);
    expect(v.outputs!.kpis.totalInvestment12).toBe(price);
    // A second edit in the same run updates the same log entry.
    await saveDraft(db, quoteId, { ...d, customerName: 'Acme Living Group' });
    await syncLive(db, quoteId, null);
    const ed = (await getQuoteEditor(db, quoteId))!;
    const mine = ed.versions.find((x) => x.id === v1.versionId)!;
    expect(mine.edits).toHaveLength(1);
    expect(mine.edits[0].changes).toEqual(expect.arrayContaining(['Customer name: Acme Senior Living → Acme Living Group']));
    expect(ed.versions).toHaveLength(1);
  });

  it('saves a follow-on version once the active one was sent, keeping the sent one as it was', async () => {
    const { quoteId, v1 } = await dealWithVersion();
    await markSent(db, v1.versionId, 'buyer@example.com', `<html><body>${'x'.repeat(200)}</body></html>`, null);
    expect(await versionLock(db, v1.versionId)).toBe('sent');
    const d = (await getQuoteEditor(db, quoteId))!.draft;
    await saveDraft(db, quoteId, { ...d, customerName: 'Acme Living' });
    const r = await syncLive(db, quoteId, null);
    expect(r).toMatchObject({ kind: 'auto', versionNo: 2, from: 1 });
    expect((await getVersion(db, v1.versionId))!.inputs.customerName).toBe('Acme Senior Living');
    const ed = (await getQuoteEditor(db, quoteId))!;
    expect(ed.activeVersionId).toBe(r!.versionId);
    expect(ed.draftVersionNo).toBe(3);
    const v2 = ed.versions.find((x) => x.versionNo === 2)!;
    expect(v2.auto).toBe(true);
    expect(v2.changes).toEqual(['Customer name: Acme Senior Living → Acme Living']);
    // Later edits update the follow-on version in place (it hasn't been sent).
    await saveDraft(db, quoteId, { ...d, customerName: 'Acme Group' });
    expect(await syncLive(db, quoteId, null)).toMatchObject({ kind: 'updated', versionId: r!.versionId });
    // Saving a version still works and takes the next number.
    expect((await saveVersion(db, quoteId, 'Next')).versionNo).toBe(3);
  });
});

describe('the frozen rule', () => {
  it('still refuses changes to a sent version at the database level', async () => {
    const { v1 } = await dealWithVersion();
    await markSent(db, v1.versionId, 'buyer@example.com', `<html><body>${'x'.repeat(200)}</body></html>`, null);
    await expect(db.execute({ sql: "UPDATE quote_versions SET inputs_json = '{}' WHERE id = ?", args: [v1.versionId] })).rejects.toThrow(/frozen/);
  });
  it('never lets a saved version change number', async () => {
    const { v1 } = await dealWithVersion();
    await expect(db.execute({ sql: 'UPDATE quote_versions SET version_no = 99 WHERE id = ?', args: [v1.versionId] })).rejects.toThrow(/frozen/);
  });
});
