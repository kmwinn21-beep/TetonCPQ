import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, saveVersion } from './quotes';
import { linkByToken, saveShareLink, type PublicLink } from './shareLinks';
import { addResource, getRoom, roomForLink, saveRoom, updateResource } from './dealRooms';
import { addSection, deleteSection, listSections, reorderSections, updateSection } from './roomSite';
import { normalizeBody, normalizeSite, ROI_MORE } from '@/lib/resources/site';

let db: Client;
let dir: string;
let quoteId: number;
let dealId: number;
let rep: number;
let l: PublicLink;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-site-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  rep = Number((await db.execute("INSERT INTO users (email, name, role) VALUES ('dana@example.com', 'Dana Lee', 'rep') RETURNING id")).rows[0].id);
  const d = await createDeal(db, 'ABC Senior Living', { userId: rep });
  quoteId = d.quoteId;
  dealId = d.dealId;
  await db.execute({ sql: 'UPDATE deals SET owner_id = ? WHERE id = ?', args: [rep, dealId] });
  const v = await saveVersion(db, quoteId, 'one');
  const s = await saveShareLink(db, quoteId, { versionId: v.versionId, emails: ['maria@abc.example'] }, rep);
  l = (await linkByToken(db, s.token))!;
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('website rooms', () => {
  it('start classic; switching lays the cards out on pages, keeping them all', async () => {
    expect((await getRoom(db, dealId, rep)).style).toBe('classic');
    const video = await addResource(db, quoteId, { kind: 'embed', url: 'https://www.loom.com/share/0123456789abcdef0123456789abcdef', title: 'Product demo' }, rep);
    const link = await addResource(db, quoteId, { kind: 'link', url: 'https://example.com/case', title: 'Case study' }, rep);
    await saveRoom(db, quoteId, { note: 'Hi team, everything is here.' });
    const s = await saveRoom(db, quoteId, { style: 'website' });
    expect(s.style).toBe('website');
    expect(s.pages.map((p) => p.id)).toEqual(['overview', 'resources']);
    const secs = await listSections(db, dealId);
    expect(secs.map((x) => [x.pageId, x.type])).toEqual([
      ['overview', 'welcome'],
      ['overview', 'embed'],
      ['overview', 'team'],
      ['overview', 'cta'],
      ['resources', 'cards'],
    ]);
    expect(secs[0].body).toEqual({ message: 'Hi team, everything is here.' });
    expect(secs[1].body).toEqual({ resourceId: video.id });
    expect(secs[4]).toMatchObject({ title: 'Case studies', body: { resourceIds: [link.id] } });
    // Back to classic and again: nothing is laid out twice.
    await saveRoom(db, quoteId, { style: 'classic' });
    await saveRoom(db, quoteId, { style: 'website' });
    expect((await listSections(db, dealId)).length).toBe(5);
  });

  it('adds, edits, moves, orders and deletes sections; only the deal’s own cards', async () => {
    const before = await listSections(db, dealId);
    const welcome = before.find((x) => x.type === 'welcome')!;
    let secs = await addSection(db, quoteId, { pageId: 'overview', type: 'text', after: welcome.id, body: { body: 'Agenda for Tuesday' } }, rep);
    const text = secs.find((x) => x.type === 'text')!;
    expect(secs.filter((x) => x.pageId === 'overview').map((x) => x.type)).toEqual(['welcome', 'text', 'embed', 'team', 'cta']);
    expect(text).toMatchObject({ title: 'Notes', body: { body: 'Agenda for Tuesday' } });
    await expect(addSection(db, quoteId, { pageId: 'nope', type: 'text' }, rep)).rejects.toThrow('isn’t in the room');
    await expect(addSection(db, quoteId, { pageId: 'overview', type: 'html' }, rep)).rejects.toThrow('Pick a kind');
    const cards = before.find((x) => x.type === 'cards')!;
    secs = await updateSection(db, quoteId, cards.id, { title: 'Proof', hidden: true, body: { resourceIds: [999999, ...(cards.type === 'cards' ? cards.body.resourceIds : [])] } });
    expect(secs.find((x) => x.id === cards.id)).toMatchObject({ title: 'Proof', hidden: true, body: { resourceIds: cards.type === 'cards' ? cards.body.resourceIds : [] } });
    secs = await updateSection(db, quoteId, text.id, { pageId: 'resources' });
    expect(secs.filter((x) => x.pageId === 'resources').map((x) => x.id)).toEqual([cards.id, text.id]);
    secs = await reorderSections(db, quoteId, 'resources', [text.id, cards.id]);
    expect(secs.filter((x) => x.pageId === 'resources').map((x) => x.id)).toEqual([text.id, cards.id]);
    secs = await deleteSection(db, quoteId, text.id);
    expect(secs.some((x) => x.id === text.id)).toBe(false);
    await updateSection(db, quoteId, cards.id, { hidden: false });
  });

  it('shows the prospect only what they may see, with the customer’s name', async () => {
    await saveRoom(db, quoteId, { site: { title: '{customer} & Teton', status: { show: true, stage: 'Pilot scoping' } } });
    let room = (await roomForLink(db, l))!;
    expect(room).toMatchObject({ style: 'website', site: { title: 'ABC Senior Living & Teton', status: { show: true, stage: 'Pilot scoping' } } });
    expect(room.pages.map((p) => p.id)).toEqual(['overview', 'resources']);
    // A hidden card drops out of its section; a section with nothing left (and then its page) isn't shown.
    const cards = (await listSections(db, dealId)).find((x) => x.type === 'cards')!;
    const ids = cards.type === 'cards' ? cards.body.resourceIds : [];
    for (const id of ids) await updateResource(db, quoteId, id, { hidden: true });
    room = (await roomForLink(db, l))!;
    expect(room.pages.map((p) => p.id)).toEqual(['overview']);
    expect(room.roomSections.some((x) => x.type === 'cards')).toBe(false);
    for (const id of ids) await updateResource(db, quoteId, id, { hidden: false });
    // A page taken away takes its sections.
    await saveRoom(db, quoteId, { pages: [{ id: 'overview', name: 'Overview' }] });
    expect((await listSections(db, dealId)).every((x) => x.pageId === 'overview')).toBe(true);
  });

  it('checks section content and the header', () => {
    expect(normalizeBody('cta', { action: 'link', url: 'javascript:alert(1)', label: '' })).toEqual({ text: '', label: 'Book a meeting', action: 'link', url: null });
    expect(normalizeBody('cards', { resourceIds: [3, '3', -1, 'x', 4] })).toEqual({ resourceIds: [3, 4], layout: 'grid' });
    expect(normalizeSite({ title: '', status: { next: 'Site survey · Jan 16' } }).title).toBe('{customer} & Teton');
    expect(normalizeSite({ status: { next: 'Site survey · Jan 16' } }).status).toEqual({ show: false, stage: '', next: 'Site survey · Jan 16', decision: '' });
  });

  it('ROI snapshot: shows every part and their numbers unless turned off', () => {
    expect(normalizeBody('roi', {})).toEqual({ text: '', measuring: true, scenarios: true, table: true, label: 'Open the ROI calculator', numbers: 'theirs', more: ROI_MORE });
    // The line beside the button: the rep's words, and empty stays empty.
    expect((normalizeBody('roi', { more: 'Try yours.' }) as { more: string }).more).toBe('Try yours.');
    expect((normalizeBody('roi', { more: '' }) as { more: string }).more).toBe('');
    // The Proposal summary's typed-over words: strings by element key, trimmed; anything else dropped.
    expect(normalizeBody('proposal', {})).toEqual({ lines: true, ov: {} });
    expect(normalizeBody('proposal', { lines: false, ov: { 'btn.full': '  See it all  ', 'bad key!': 'x', 't.total.v': 5 } })).toEqual({ lines: false, ov: { 'btn.full': 'See it all' } });
    expect(normalizeBody('roi', { measuring: false, table: false, label: '  See the math  ', numbers: 'teton', text: 'Hi' })).toEqual({ text: 'Hi', measuring: false, scenarios: true, table: false, label: 'See the math', numbers: 'teton', more: ROI_MORE });
    expect(normalizeBody('roi', { numbers: 'other', label: 7 }).numbers).toBe('theirs');
  });
});
