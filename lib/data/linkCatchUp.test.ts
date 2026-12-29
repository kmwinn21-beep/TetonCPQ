import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, getQuoteEditor, saveDraft, saveVersion } from './quotes';
import { newCommunity } from '@/lib/quote/draft';
import type { QuoteDraft } from '@/lib/quote/draft';
import { insertSection } from './roomSite';
import { saveRoom } from './dealRooms';
import { getDealShareLink, saveShareLink } from './shareLinks';
import { catchUpPreview, moveLinkTo } from './linkCatchUp';
import { setMailer, type OutgoingEmail } from '@/lib/email/send';

let db: Client;
let dir: string;
let dana = 0;
let deal: { quoteId: number; dealId: number };
let v1 = 0;
let d: QuoteDraft;
const sent: OutgoingEmail[] = [];

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-catchup-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  dana = Number((await db.execute({ sql: "INSERT INTO users (email, name, role) VALUES ('dana@example.com', 'Dana Lee', 'rep') RETURNING id", args: [] })).rows[0].id);
  deal = await createDeal(db, 'Maple Grove', { userId: dana });
  const ed = (await getQuoteEditor(db, deal.quoteId))!;
  d = { ...ed.draft, communities: [{ ...newCommunity(0), id: 'c1', name: 'Site A', alBeds: 100, pilot: true }], schedule: { ...ed.draft.schedule, withPilot: true, pilotLengthMonths: 3 } };
  await saveDraft(db, deal.quoteId, { ...d, commercial: { ...d.commercial, pilotRate: 75 } });
  v1 = (await saveVersion(db, deal.quoteId, 'one')).versionId;
  setMailer({ async send(e) { sent.push(e); return { id: String(sent.length) }; }, async cancel() { return true; } });
});
afterAll(() => {
  setMailer(null);
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('Save version: moving the shared link along', () => {
  it('asks nothing without a link', async () => {
    expect((await catchUpPreview(db, deal.quoteId)).ask).toBe(false);
  });

  it('lists what changes when the link shows an older version, and moves it (and back)', async () => {
    await saveShareLink(db, deal.quoteId, { content: 'both', versionId: v1, emails: ['Maria Santos <maria@abc.example>'] }, dana);
    await saveRoom(db, deal.quoteId, { style: 'website', enabled: true });
    await insertSection(db, deal.quoteId, { pageId: 'overview', type: 'proposal', title: 'Your proposal at a glance', body: {} }, dana);
    // The draft changes: a cheaper pilot, so the numbers move.
    await saveDraft(db, deal.quoteId, { ...d, commercial: { ...d.commercial, pilotRate: 50 } });
    const p = await catchUpPreview(db, deal.quoteId);
    expect(p).toMatchObject({ ask: true, from: { id: v1, no: 1 }, to: 2, dealName: 'Maple Grove', canEmail: false, emailOn: true });
    expect(p.rows!.map((r) => r.title)).toEqual(['The shared link', 'Proposal tab', 'Your proposal at a glance']);
    expect(p.rows![0]).toMatchObject({ was: 'v1', now: 'v2' });
    expect(p.figures![0]).toEqual({ label: 'Total pilot costs', was: '$22,500', now: '$15,000' });
    expect(p.rows![2]).toMatchObject({ was: '$22,500', now: '$15,000' });
    const v2 = await saveVersion(db, deal.quoteId, 'two');
    expect(await moveLinkTo(db, deal.quoteId, v2.versionId)).toEqual({ versionNo: 2, emailed: [] });
    expect((await getDealShareLink(db, deal.quoteId))!.versionNo).toBe(2);
    // The next save would leave it behind again: v2 → v3.
    expect(await catchUpPreview(db, deal.quoteId)).toMatchObject({ ask: true, from: { no: 2 }, to: 3, figures: [] });
    // Undo.
    await moveLinkTo(db, deal.quoteId, v1);
    expect((await getDealShareLink(db, deal.quoteId))!.versionNo).toBe(1);
  });

  it('emails the people who were sent the link, and refuses a draft or another deal’s version', async () => {
    await db.execute({ sql: "UPDATE share_link_emails SET emailed_at = datetime('now')", args: [] });
    const v = await db.execute({ sql: "SELECT id FROM quote_versions WHERE quote_id = ? AND version_no = 2 AND status != 'draft'", args: [deal.quoteId] });
    const r = await moveLinkTo(db, deal.quoteId, Number(v.rows[0].id), { notify: true, baseUrl: 'https://app.example', rep: { name: 'Dana Lee', email: 'dana@example.com' }, figures: [{ label: 'Total pilot costs', was: '$25,000', now: '$22,500' }] });
    expect(r.emailed).toEqual(['maria@abc.example']);
    expect(sent.at(-1)).toMatchObject({ to: 'maria@abc.example', replyTo: 'dana@example.com', subject: 'Dana Lee updated your proposal: Maple Grove proposal' });
    expect(sent.at(-1)!.html).toContain('$22,500');
    const draft = await db.execute({ sql: "SELECT id FROM quote_versions WHERE quote_id = ? AND status = 'draft'", args: [deal.quoteId] });
    await expect(moveLinkTo(db, deal.quoteId, Number(draft.rows[0].id))).rejects.toThrow(/Save the version/);
    const other = await createDeal(db, 'Cedar Ridge', { userId: dana });
    const ov = await saveVersion(db, other.quoteId, 'x');
    await expect(moveLinkTo(db, deal.quoteId, ov.versionId)).rejects.toThrow(/isn’t part of this deal/);
  });
});
