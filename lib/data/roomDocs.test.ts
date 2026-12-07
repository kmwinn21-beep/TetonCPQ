import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, saveVersion } from './quotes';
import { linkByToken, saveShareLink, type PublicLink } from './shareLinks';
import { activityFor, addResource, deleteResource, listResources, logEvent, roomForLink, updateResource } from './dealRooms';
import { saveProposalCustomization } from './proposalText';
import { roomDocsFor } from './roomDocs';
import { createDoc, docPrint } from '@/lib/proposal/docs';
import type { ProposalLayout } from '@/lib/proposal/layout';

let db: Client;
let dir: string;
let quoteId: number;
let dealId: number;
let kw: number;
let l: PublicLink;
const layout = {} as ProposalLayout;
const roi = createDoc({ edits: {}, layout }, { name: 'ROI analysis', type: 'roi', start: 'blank', id: 'doc-roi1' });
const cfo = createDoc({ edits: {}, layout }, { name: 'CFO notes', type: 'other', start: 'blank', id: 'doc-cfo1' });

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-roomdocs-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  kw = Number((await db.execute("INSERT INTO users (email, name, role) VALUES ('kevin@teton.ai', 'Kevin Winn', 'rep') RETURNING id")).rows[0].id);
  const d = await createDeal(db, 'ABC Senior Living', { userId: kw });
  quoteId = d.quoteId;
  dealId = d.dealId;
  await db.execute({ sql: 'UPDATE deals SET owner_id = ? WHERE id = ?', args: [kw, d.dealId] });
  const v = await saveVersion(db, quoteId, 'one');
  await saveProposalCustomization(db, v.versionId, { layout: { bcDocs: [roi, cfo] } }, kw);
  const s = await saveShareLink(db, quoteId, { versionId: v.versionId, emails: ['Dana Lee <dana@abc.com>'] }, kw);
  l = (await linkByToken(db, s.token))!;
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('documents in the deal room', () => {
  it('adds a document card once, with comments on by default', async () => {
    await expect(addResource(db, quoteId, { kind: 'document', pageId: 'p-roi' }, kw)).rejects.toThrow('Pick a document');
    const r = await addResource(db, quoteId, { kind: 'document', pageId: roi.id, title: 'ROI analysis' }, kw);
    expect(r).toMatchObject({ kind: 'document', pageId: roi.id, title: 'ROI analysis', comments: true });
    await expect(addResource(db, quoteId, { kind: 'document', pageId: roi.id }, kw)).rejects.toThrow('already in the deal room');
    const off = await updateResource(db, quoteId, r.id, { comments: false });
    expect(off.comments).toBe(false);
    expect((await updateResource(db, quoteId, r.id, { title: 'Your ROI' })).comments).toBe(false);
    await deleteResource(db, quoteId, r.id);
    // Taken out, it can go back in.
    const again = await addResource(db, quoteId, { kind: 'document', pageId: roi.id }, kw);
    expect(again.title).toBe('Document');
    await deleteResource(db, quoteId, again.id);
  });

  it('shows the prospect only documents the shared version has', async () => {
    const a = await addResource(db, quoteId, { kind: 'document', pageId: roi.id, title: 'ROI analysis' }, kw);
    const b = await addResource(db, quoteId, { kind: 'document', pageId: 'doc-gone1', title: 'Made later' }, kw);
    const { docs } = await roomDocsFor(db, l, { email: 'dana@abc.com' });
    expect([...docs.keys()].sort()).toEqual([cfo.id, roi.id].sort());
    const room = (await roomForLink(db, l, new Set(docs.keys())))!;
    const ids = room.resources.map((r) => r.id);
    expect(ids).toContain(a.id);
    expect(ids).not.toContain(b.id);
    // Without the shared version's documents, no document cards at all.
    expect((await roomForLink(db, l))!.resources.some((r) => r.kind === 'document')).toBe(false);
    // The rep still sees both.
    expect((await listResources(db, dealId)).filter((r) => r.kind === 'document')).toHaveLength(2);
    await deleteResource(db, quoteId, a.id);
    await deleteResource(db, quoteId, b.id);
  });

  it('hides documents from someone whose access hides the proposal', async () => {
    await db.execute({ sql: 'INSERT INTO agreement_people (deal_id, email, level, show_proposal) VALUES (?, ?, ?, 0)', args: [l.dealId, 'ops@abc.com', 'none'] });
    const hidden = await roomDocsFor(db, l, { email: 'ops@abc.com' });
    const team = await roomDocsFor(db, l, { email: 'kevin@teton.ai', team: true });
    expect(team.docs.size).toBe(2);
    expect(hidden.docs.size).toBe(0);
  });
});

describe('reading a document', () => {
  it('counts the pages each person read, and their downloads', async () => {
    const a = await addResource(db, quoteId, { kind: 'document', pageId: roi.id, title: 'ROI analysis' }, kw);
    for (const detail of ['Your return', 'Your return', 'Your return', 'Assumptions']) await logEvent(db, l, 'dana@abc.com', { target: 'item', resourceId: a.id, kind: 'page', detail });
    await logEvent(db, l, 'dana@abc.com', { target: 'item', resourceId: a.id, kind: 'download' });
    const c = (await activityFor(db, quoteId)).cells[`r${a.id}|dana@abc.com`];
    expect(c).toMatchObject({ pagesRead: 2, downloads: 1, topPage: { id: 'Your return', count: 3 } });
    await deleteResource(db, quoteId, a.id);
  });
});

describe('docPrint', () => {
  it('changes when the document changes and ignores key order', () => {
    const p = docPrint(roi);
    expect(docPrint(structuredClone(roi))).toBe(p);
    expect(docPrint({ ...roi, edits: { 'bc.title': 'New' } })).not.toBe(p);
    const renamed = { ...roi, name: 'Renamed' };
    expect(docPrint(renamed)).toBe(p);
  });
});
