import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { newCommunity } from '@/lib/quote/draft';
import { createDeal, deleteVersion, DraftConflictError, getExportHtml, getQuoteEditor, getVersion, getVersionLines, listDeals, listExports, markSent, saveDraft, saveVersion } from './quotes';

let db: Client;
let dir: string;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-cpq-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  await migrate(db); // idempotent
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('deals, drafts and versions', () => {
  it('seeds the price book', async () => {
    const rs = await db.execute("SELECT list_price FROM products WHERE sku = 'TETON-PLATFORM'");
    expect(Number(rs.rows[0].list_price)).toBe(99);
  });

  it('creates a deal with a default draft and saves frozen versions', async () => {
    const { quoteId } = await createDeal(db, 'Acme Senior Living', { now: new Date(Date.UTC(2026, 10, 12)) });
    let ed = (await getQuoteEditor(db, quoteId))!;
    expect(ed.draftVersionNo).toBe(1);
    expect(ed.draft.commercial.pilotRate).toBe(75);
    expect(ed.versions).toEqual([]);

    const draft = { ...ed.draft, communities: [{ ...newCommunity(0), name: 'Site A', alBeds: 120, pilot: true }] };
    await saveDraft(db, quoteId, draft);
    const v1 = await saveVersion(db, quoteId, 'First proposal');
    expect(v1.versionNo).toBe(1);

    ed = (await getQuoteEditor(db, quoteId))!;
    expect(ed.draftVersionNo).toBe(2);
    expect(ed.draft.communities[0].name).toBe('Site A');
    expect(ed.versions).toHaveLength(1);
    expect(ed.versions[0]).toMatchObject({ versionNo: 1, status: 'saved', changeNote: 'First proposal', rung: 1 });
    expect(ed.versions[0].totalInvestment12).toBeGreaterThan(0);

    // Edit the draft: the saved version is untouched.
    await saveDraft(db, quoteId, { ...ed.draft, commercial: { ...ed.draft.commercial, platformRate: 85 } });
    const saved = (await getVersion(db, v1.versionId))!;
    expect(saved.inputs.commercial.platformRate).toBe(99);

    const v2 = await saveVersion(db, quoteId, 'Discount');
    const second = (await getVersion(db, v2.versionId))!;
    expect(second.guardrails?.findings.map((f) => f.code)).toContain('BELOW_POST_PILOT_FLOOR');

    const rows = await db.execute({ sql: 'SELECT COUNT(*) AS n FROM communities WHERE quote_version_id = ?', args: [v1.versionId] });
    expect(Number(rows.rows[0].n)).toBe(1);
  });

  it("carries the proposal's wording and layout to each new version", async () => {
    const { quoteId } = await createDeal(db, 'Carry Co');
    const ed = (await getQuoteEditor(db, quoteId))!;
    await saveDraft(db, quoteId, { ...ed.draft, communities: [{ ...newCommunity(0), name: 'Site A', alBeds: 40 }] });
    const v1 = await saveVersion(db, quoteId, null);
    await db.execute({ sql: "INSERT INTO proposal_text (quote_version_id, edits_json, layout_json) VALUES (?, ?, ?)", args: [v1.versionId, '{"bc.title":"Custom"}', '{"format":"businessCase"}'] });
    // An input change, then a new version: the customizations come along.
    const ed2 = (await getQuoteEditor(db, quoteId))!;
    await saveDraft(db, quoteId, { ...ed2.draft, commercial: { ...ed2.draft.commercial, platformRate: 95 } });
    const v2 = await saveVersion(db, quoteId, null);
    const r = await db.execute({ sql: 'SELECT edits_json, layout_json FROM proposal_text WHERE quote_version_id = ?', args: [v2.versionId] });
    expect(r.rows[0]).toMatchObject({ edits_json: '{"bc.title":"Custom"}', layout_json: '{"format":"businessCase"}' });
    // The earlier version keeps its own.
    const r1 = await db.execute({ sql: 'SELECT edits_json FROM proposal_text WHERE quote_version_id = ?', args: [v1.versionId] });
    expect(r1.rows[0].edits_json).toBe('{"bc.title":"Custom"}');
  });

  it('refuses to change a sent version (or any version back to a draft), but can delete one with its rows', async () => {
    const { quoteId } = await createDeal(db, 'Frozen Co');
    const { versionId } = await saveVersion(db, quoteId, null);
    // Before it's in front of a prospect, updates that save themselves may land in it (lib/data/liveSync).
    const keep = await db.execute({ sql: 'SELECT inputs_json FROM quote_versions WHERE id = ?', args: [versionId] });
    await db.execute({ sql: 'UPDATE quote_versions SET inputs_json = inputs_json WHERE id = ?', args: [versionId] });
    await markSent(db, versionId, 'cfo@example.com', `<html><body>${'x'.repeat(200)}</body></html>`);
    await expect(db.execute({ sql: "UPDATE quote_versions SET inputs_json = '{}' WHERE id = ?", args: [versionId] })).rejects.toThrow(/frozen/);
    expect((await db.execute({ sql: 'SELECT inputs_json FROM quote_versions WHERE id = ?', args: [versionId] })).rows[0].inputs_json).toBe(keep.rows[0].inputs_json);
    await expect(db.execute({ sql: "UPDATE quote_versions SET status = 'draft' WHERE id = ?", args: [versionId] })).rejects.toThrow(/frozen/);
    const second = await saveVersion(db, quoteId, 'Second');
    expect((await getQuoteEditor(db, quoteId))!.activeVersionId).toBe(second.versionId);
    await deleteVersion(db, quoteId, second.versionId);
    const ed = (await getQuoteEditor(db, quoteId))!;
    expect(ed.versions.map((v) => v.id)).toEqual([versionId]);
    expect(ed.activeVersionId).toBe(versionId);
    const left = await db.execute({ sql: 'SELECT COUNT(*) AS n FROM quote_version_lines WHERE quote_version_id = ?', args: [second.versionId] });
    expect(Number(left.rows[0].n)).toBe(0);
    await expect(deleteVersion(db, quoteId, ed.draftVersionId)).rejects.toThrow(/not found/);
    // Marking it sent is allowed.
    await db.execute({ sql: "UPDATE quote_versions SET status = 'sent', sent_at = datetime('now') WHERE id = ?", args: [versionId] });
  });

  it('records approval needs for a free pilot without blocking', async () => {
    const { quoteId } = await createDeal(db, 'Free Pilot SL');
    const ed = (await getQuoteEditor(db, quoteId))!;
    await saveDraft(db, quoteId, { ...ed.draft, commercial: { ...ed.draft.commercial, pilotRate: 0, installCreditPct: 1 } });
    const { versionId } = await saveVersion(db, quoteId, null);
    const ev = await db.execute({ sql: 'SELECT rule_code, required_role, status FROM approval_events WHERE quote_version_id = ?', args: [versionId] });
    expect(ev.rows.map((r) => [r.rule_code, r.required_role, r.status])).toContainEqual(['FREE_PILOT', 'vp_sales_or_ceo', 'requested']);
  });

  it('stores price lines with each version and records a sent proposal', async () => {
    const { quoteId } = await createDeal(db, 'Sent SL');
    const ed = (await getQuoteEditor(db, quoteId))!;
    await saveDraft(db, quoteId, { ...ed.draft, communities: [{ ...newCommunity(0), name: 'Site', alBeds: 50, pilot: true }] });
    const { versionId } = await saveVersion(db, quoteId, 'to CFO');
    const lines = await getVersionLines(db, versionId, ['Site']);
    expect(lines.map((l) => l.description)).toContain('Teton subscription — pilot');
    expect(lines[0].communityName).toBe('Site');

    const html = '<!doctype html><html><body>' + 'x'.repeat(200) + '</body></html>';
    const { exportId } = await markSent(db, versionId, 'Jane CFO <jane@example.com>', html);
    const v = (await getVersion(db, versionId))!;
    expect(v.status).toBe('sent');
    expect(v.sentTo).toBe('Jane CFO <jane@example.com>');
    expect(await getExportHtml(db, exportId)).toBe(html);
    expect(await listExports(db, versionId)).toHaveLength(1);
    // still frozen after sending
    await expect(db.execute({ sql: "UPDATE quote_versions SET inputs_json = '{}' WHERE id = ?", args: [versionId] })).rejects.toThrow(/frozen/);
  });

  it('refuses a save from a stale copy instead of overwriting newer edits', async () => {
    const { quoteId } = await createDeal(db, 'Two Tabs SL');
    const ed = (await getQuoteEditor(db, quoteId))!;
    const tabA = ed.draftUpdatedAt;
    const tabB = ed.draftUpdatedAt;
    // Tab A ticks a pilot and saves.
    const a = await saveDraft(db, quoteId, { ...ed.draft, communities: [{ ...newCommunity(0), name: 'Site', alBeds: 40, pilot: true }] }, tabA);
    // Tab B, still on the old copy, edits something else: refused, so the pilot survives.
    await expect(saveDraft(db, quoteId, { ...ed.draft, customerName: 'Two Tabs SL (B)' }, tabB)).rejects.toBeInstanceOf(DraftConflictError);
    expect((await getQuoteEditor(db, quoteId))!.draft.communities[0].pilot).toBe(true);
    // Tab A keeps saving with the revision it got back.
    await expect(saveDraft(db, quoteId, { ...ed.draft, customerName: 'Two Tabs SL', communities: [{ ...newCommunity(0), name: 'Site', alBeds: 41, pilot: true }] }, a.updatedAt)).resolves.toBeTruthy();
  });

  it('never counts a tab\'s own earlier save as a conflict (overlapping autosaves, a lost reply)', async () => {
    const { quoteId } = await createDeal(db, 'One Tab SL');
    const ed = (await getQuoteEditor(db, quoteId))!;
    const base = ed.draftUpdatedAt;
    // Two saves leave the same tab with the same base revision; the first lands, then the second.
    await saveDraft(db, quoteId, { ...ed.draft, customerName: 'One Tab SL (1)' }, base, 'tab-a');
    await expect(saveDraft(db, quoteId, { ...ed.draft, customerName: 'One Tab SL (2)' }, base, 'tab-a')).resolves.toBeTruthy();
    expect((await getQuoteEditor(db, quoteId))!.draft.customerName).toBe('One Tab SL (2)');
    // Another tab still on that old revision is refused.
    await expect(saveDraft(db, quoteId, { ...ed.draft, customerName: 'Other tab' }, base, 'tab-b')).rejects.toBeInstanceOf(DraftConflictError);
    // ...and once it has saved, the first tab's stale base is a real conflict.
    const b = await saveDraft(db, quoteId, { ...ed.draft, customerName: 'Other tab' }, (await getQuoteEditor(db, quoteId))!.draftUpdatedAt, 'tab-b');
    await expect(saveDraft(db, quoteId, { ...ed.draft, customerName: 'Tab A again' }, base, 'tab-a')).rejects.toBeInstanceOf(DraftConflictError);
    // Keeping its changes: a save without a base revision goes through.
    await expect(saveDraft(db, quoteId, { ...ed.draft, customerName: 'Tab A kept' }, null, 'tab-a')).resolves.toBeTruthy();
    expect(b.updatedAt).toBeTruthy();
  });

  it('lists deals with their draft scope', async () => {
    const deals = await listDeals(db);
    const acme = deals.find((d) => d.customerName === 'Acme Senior Living')!;
    expect(acme).toMatchObject({ savedVersions: 2, communities: 1, beds: 120 });
  });
});
