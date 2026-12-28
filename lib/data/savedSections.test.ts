import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from './quotes';
import { addResource, listResources, saveRoom } from './dealRooms';
import { insertSection, listSections } from './roomSite';
import { addFromLibrary, addSaved, copySectionsFrom, listSaved, otherRooms, saveSection, updateSaved } from './savedSections';
import { createItem } from './library';

let db: Client;
let dir: string;
const dana = { id: 0, role: 'rep' };
const jordan = { id: 0, role: 'rep' };
const riley = { id: 0, role: 'admin' };
let a: { quoteId: number; dealId: number };
let b: { quoteId: number; dealId: number };
let c: { quoteId: number; dealId: number };

const user = async (email: string, name: string, role: string) => Number((await db.execute({ sql: 'INSERT INTO users (email, name, role) VALUES (?, ?, ?) RETURNING id', args: [email, name, role] })).rows[0].id);

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-saved-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  dana.id = await user('dana@example.com', 'Dana Lee', 'rep');
  jordan.id = await user('jordan@example.com', 'Jordan Park', 'rep');
  riley.id = await user('riley@example.com', 'Riley Chen', 'admin');
  a = await createDeal(db, 'Maple Grove', { userId: dana.id });
  b = await createDeal(db, 'Cedar Ridge', { userId: dana.id });
  c = await createDeal(db, 'Willow Haven', { userId: jordan.id });
  for (const d of [a, b]) await saveRoom(db, d.quoteId, { style: 'website' });
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('saved sections', () => {
  it('saves a copy with its cards and drops it into another room with its own cards', async () => {
    const deck = await addResource(db, a.quoteId, { kind: 'link', url: 'https://example.com/maple-grove-plan', title: 'Maple Grove pilot plan' }, dana.id);
    const s = await insertSection(db, a.quoteId, { pageId: 'resources', type: 'cards', title: 'Plan for Maple Grove', body: { resourceIds: [deck.id], layout: 'list' } }, dana.id);
    const saved = await saveSection(db, a.quoteId, s.id, { name: 'Pilot plan', shared: true }, dana);
    expect(saved).toMatchObject({ name: 'Pilot plan', type: 'cards', title: 'Plan for {customer}', cards: 1, shared: true, canEdit: true });

    const before = (await listResources(db, b.dealId)).length;
    const made = await addSaved(db, b.quoteId, saved.id, { pageId: 'overview', after: 0 }, jordan);
    const cards = await listResources(db, b.dealId);
    expect(cards.length).toBe(before + 1);
    const copy = cards.find((r) => r.title === 'Cedar Ridge pilot plan')!;
    expect(copy).toBeTruthy();
    const sec = made.sections.find((x) => x.id === made.id)!;
    expect(sec).toMatchObject({ pageId: 'overview', position: 0, type: 'cards', title: 'Plan for {customer}', body: { resourceIds: [copy.id], layout: 'list' } });
    expect((await listSaved(db, jordan))[0].used).toBe(1);
    await expect(saveSection(db, a.quoteId, s.id, { name: 'pilot PLAN' }, jordan)).rejects.toThrow('already a saved section');

    // A copy: changing the room doesn't change the saved one.
    await db.execute({ sql: "UPDATE room_sections SET title = 'Changed' WHERE id = ?", args: [s.id] });
    expect((await listSaved(db, dana))[0].title).toBe('Plan for {customer}');
  });

  it('private ones are their owner’s; only the owner (or an admin, if shared) changes them', async () => {
    const s = await insertSection(db, a.quoteId, { pageId: 'overview', type: 'text', body: { body: 'Notes for Maple Grove' } }, dana.id);
    const mine = await saveSection(db, a.quoteId, s.id, { name: 'Call notes', shared: false }, dana);
    expect((await listSaved(db, dana)).some((x) => x.id === mine.id)).toBe(true);
    expect((await listSaved(db, jordan)).some((x) => x.id === mine.id)).toBe(false);
    await expect(addSaved(db, c.quoteId, mine.id, { pageId: 'overview' }, jordan)).rejects.toThrow('not found');
    const shared = (await listSaved(db, jordan)).find((x) => x.name === 'Pilot plan')!;
    expect(shared.canEdit).toBe(false);
    await expect(updateSaved(db, shared.id, { name: 'Mine now' }, jordan)).rejects.toThrow('Only whoever saved it');
    expect((await updateSaved(db, shared.id, { name: 'Pilot plan (team)' }, riley)).name).toBe('Pilot plan (team)');
    const gone = await updateSaved(db, mine.id, { archived: true }, dana);
    expect(gone.archived).toBe(true);
    expect((await listSaved(db, dana)).some((x) => x.id === mine.id)).toBe(false);
    expect((await listSaved(db, dana, { archived: true })).map((x) => x.id)).toEqual([mine.id]);
    await expect(addSaved(db, b.quoteId, mine.id, { pageId: 'overview' }, dana)).rejects.toThrow('retired');
  });
});

describe('copying from other rooms', () => {
  it('lists other rooms with their sections (a classic room’s sections of cards)', async () => {
    await addResource(db, c.quoteId, { kind: 'link', url: 'https://example.com/willow', title: 'Willow Haven case study' }, jordan.id);
    const rooms = await otherRooms(db, b.quoteId);
    expect(rooms.map((r) => r.customer).sort()).toEqual(['Maple Grove', 'Willow Haven']);
    const willow = rooms.find((r) => r.customer === 'Willow Haven')!;
    expect(willow.style).toBe('classic');
    expect(willow.sections).toEqual([{ key: 'ccases', title: 'Case studies', type: 'cards', cards: 1 }]);
  });

  it('copies sections in order with their cards, each card once, the other customer’s name swapped', async () => {
    const maple = (await otherRooms(db, b.quoteId)).find((r) => r.customer === 'Maple Grove')!;
    const keys = maple.sections.filter((s) => s.type === 'cards' || s.type === 'text').map((s) => s.key);
    const before = await listResources(db, b.dealId);
    const r = await copySectionsFrom(db, b.quoteId, { fromQuoteId: a.quoteId, keys, pageId: 'resources' }, dana);
    expect(r.ids.length).toBe(keys.length);
    const onPage = r.sections.filter((s) => s.pageId === 'resources');
    expect(onPage.slice(-keys.length).map((s) => s.id)).toEqual(r.ids);
    const text = r.sections.find((s) => r.ids.includes(s.id) && s.type === 'text')!;
    expect(text.body).toEqual({ body: 'Notes for {customer}' });
    const added = (await listResources(db, b.dealId)).filter((x) => !before.some((y) => y.id === x.id));
    expect(added.map((x) => x.title)).toEqual(['Cedar Ridge pilot plan']);
    await expect(copySectionsFrom(db, b.quoteId, { fromQuoteId: b.quoteId, keys }, dana)).rejects.toThrow('another deal');

    const cl = await copySectionsFrom(db, b.quoteId, { fromQuoteId: c.quoteId, keys: ['ccases'], pageId: 'resources', after: 0 }, dana);
    const sec = cl.sections.find((s) => s.id === cl.ids[0])!;
    expect(sec).toMatchObject({ position: 0, type: 'cards', title: 'Case studies' });
    const card = (await listResources(db, b.dealId)).find((x) => sec.type === 'cards' && x.id === sec.body.resourceIds[0])!;
    expect(card.title).toBe('Cedar Ridge case study');
  });
});

describe('the library', () => {
  it('drops an item in as its own section, reusing the room’s card if it has it', async () => {
    const it1 = await createItem(db, { kind: 'link', title: 'Security overview', url: 'https://example.com/security' }, dana.id);
    const r = await addFromLibrary(db, b.quoteId, it1.id, { pageId: 'overview' }, dana.id);
    const sec = r.sections.find((s) => s.id === r.id)!;
    expect(sec).toMatchObject({ type: 'cards', title: 'Security overview' });
    const again = await addFromLibrary(db, b.quoteId, it1.id, { pageId: 'resources' }, dana.id);
    const sec2 = again.sections.find((s) => s.id === again.id)!;
    expect(sec2.type === 'cards' && sec.type === 'cards' && sec2.body.resourceIds).toEqual(sec.type === 'cards' && sec.body.resourceIds);
    expect((await listResources(db, b.dealId)).filter((x) => x.title === 'Security overview').length).toBe(1);
    expect((await listSections(db, b.dealId)).filter((x) => x.title === 'Security overview').length).toBe(2);
  });
});
