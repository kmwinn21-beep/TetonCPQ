import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from './quotes';
import { listResources, updateResource } from './dealRooms';
import { saveBytes } from './storedFiles';
import { readLibraryFile, saveLibraryBytes } from './libraryFiles';
import { addCategory, addItemsToDeal, archiveItem, createItem, deleteCategory, duplicateOf, getItem, listCategories, listItems, outcomeOf, promptOn, renameCategory, reorderCategories, replaceItemFile, saveResourceToLibrary, setPrompt, updateItem } from './library';
import { filterItems, tagCounts, winRate } from './libraryModel';
import { addResource } from './dealRooms';

let db: Client;
let dir: string;
let kw: number;
const deals: Array<{ dealId: number; quoteId: number }> = [];
const bytes = (s: string) => new TextEncoder().encode(s);

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-library-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  kw = Number((await db.execute("INSERT INTO users (email, name, role) VALUES ('kevin@teton.ai', 'Kevin Winn', 'rep') RETURNING id")).rows[0].id);
  for (const n of ['Maple Grove', 'Lakeside', 'ABC Senior Living', 'Riverbend']) deals.push(await createDeal(db, n, { userId: kw }));
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('categories', () => {
  it('start with the four defaults, and can be added, renamed, reordered and deleted (moving items)', async () => {
    expect((await listCategories(db)).map((c) => c.name)).toEqual(['Decks & documents', 'Case studies', 'Videos', 'Links']);
    let cats = await addCategory(db, 'Security & IT');
    await expect(addCategory(db, 'security & it')).rejects.toThrow(/already/);
    const sec = cats.find((c) => c.name === 'Security & IT')!;
    cats = await renameCategory(db, sec.id, 'Security');
    cats = await reorderCategories(db, [sec.id]);
    expect(cats[0].name).toBe('Security');
    const it = await createItem(db, { url: 'https://example.com/soc2', categoryId: sec.id }, kw);
    await expect(deleteCategory(db, sec.id, null)).rejects.toThrow(/move its items/);
    const links = cats.find((c) => c.name === 'Links')!;
    await deleteCategory(db, sec.id, links.id);
    expect((await getItem(db, it.id)).categoryName).toBe('Links');
    await archiveItem(db, it.id, true);
  });
});

describe('items', () => {
  it('adds files, videos and links, with a category by kind', async () => {
    const f = await saveLibraryBytes(db, { name: 'Brookdale case study.pdf', mime: 'application/pdf', data: bytes('pdf-1') }, kw);
    const cs = (await listCategories(db)).find((c) => c.name === 'Case studies')!;
    const a = await createItem(db, { fileId: f, categoryId: cs.id, product: 'rm', tags: ['memory care', 'Falls', 'falls'] }, kw);
    expect(a).toMatchObject({ kind: 'file', title: 'Brookdale case study', categoryName: 'Case studies', product: 'rm', tags: ['memory care', 'Falls'] });
    const v = await createItem(db, { url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', title: 'How Teton works' }, kw);
    expect(v).toMatchObject({ kind: 'embed', provider: 'youtube', categoryName: 'Videos' });
    const l = await createItem(db, { url: 'https://www.mcknights.com/ai', tags: ['memory care'] }, kw);
    expect(l).toMatchObject({ kind: 'link', title: 'mcknights.com', categoryName: 'Links' });
    // Any site's embed code: an embed of its address, under Decks & documents.
    const w = await createItem(db, { url: '<iframe src="https://forms.example.com/embed/abc"></iframe>' }, kw);
    expect(w).toMatchObject({ kind: 'embed', provider: 'web', url: 'https://forms.example.com/embed/abc', title: 'forms.example.com', categoryName: 'Decks & documents' });
    await expect(createItem(db, { url: '<iframe src="http://forms.example.com/embed"></iframe>' }, kw)).rejects.toThrow(/public https/);
    await archiveItem(db, w.id, true); // (out of the way of the tests below)
    await updateItem(db, l.id, { title: 'McKnight’s: AI in memory care', product: 'both' });
    expect((await getItem(db, l.id)).title).toBe('McKnight’s: AI in memory care');
  });

  it('goes into deal rooms as linked cards, once each, and tracks outcomes and opens', async () => {
    const items = await listItems(db);
    const pdf = items.find((x) => x.kind === 'file')!;
    const vid = items.find((x) => x.kind === 'embed')!;
    const [maple, lake, abc, river] = deals;
    const r1 = await addItemsToDeal(db, maple.quoteId, [pdf.id, vid.id], 'cases', kw);
    expect(r1.added).toHaveLength(2);
    expect((await addItemsToDeal(db, maple.quoteId, [pdf.id], null, kw)).skipped).toBe(1);
    const cards = await listResources(db, maple.dealId);
    const card = cards.find((c) => c.libraryItemId === pdf.id)!;
    expect(card).toMatchObject({ kind: 'file', sectionId: 'cases', title: 'Brookdale case study' });
    expect(card.file?.name).toBe('Brookdale case study.pdf');
    // The deal's own copy of the file.
    const fid = (await db.execute({ sql: 'SELECT deal_id FROM stored_files WHERE id = ?', args: [card.file!.id] })).rows[0];
    expect(Number(fid.deal_id)).toBe(maple.dealId);
    await addItemsToDeal(db, lake.quoteId, [pdf.id], null, kw);
    await addItemsToDeal(db, abc.quoteId, [pdf.id], null, kw);
    await addItemsToDeal(db, river.quoteId, [pdf.id], null, kw);
    // Maple Grove won (signed), Lakeside lost (archived), Riverbend no decision, ABC open.
    await db.execute({ sql: "UPDATE deals SET status = 'won' WHERE id = ?", args: [maple.dealId] });
    await db.execute({ sql: "UPDATE deals SET archived_at = datetime('now'), archive_reason = 'lost' WHERE id = ?", args: [lake.dealId] });
    await db.execute({ sql: "UPDATE deals SET archived_at = datetime('now'), archive_reason = 'no_decision' WHERE id = ?", args: [river.dealId] });
    // Someone at Maple Grove opened it.
    const link = await db.execute({ sql: "INSERT INTO share_links (deal_id, version_id, token, expires_on, created_by) VALUES (?, (SELECT id FROM quote_versions WHERE quote_id = ? LIMIT 1), 'tok12345', '2099-01-01', ?) RETURNING id", args: [maple.dealId, maple.quoteId, kw] });
    await db.execute({ sql: "INSERT INTO resource_events (link_id, deal_id, email, target, resource_id, kind, value) VALUES (?, ?, 'dana@maple.com', 'item', ?, 'time', 95)", args: [Number(link.rows[0].id), maple.dealId, card.id] });
    const d = await getItem(db, pdf.id);
    expect(d.added).toEqual({ rooms: 4, won: 1, lost: 1, open: 1, nd: 1 });
    expect(d.opened).toEqual({ rooms: 1, won: 1, lost: 0, open: 0, nd: 0 });
    expect(winRate(d.added)).toBe(50);
    expect(d.uses.map((u) => [u.dealName, u.outcome])).toEqual([['ABC Senior Living', 'open'], ['Maple Grove', 'won'], ['Lakeside', 'lost'], ['Riverbend', 'nd']]);
    expect(d.uses.find((u) => u.dealName === 'Maple Grove')).toMatchObject({ openedBy: 1, seconds: 95 });
    expect(outcomeOf('archived', 'duplicate')).toBe('nd');
  });

  it('searches by title, file name, tag, deal and product; tags narrow; sorts by won deals', async () => {
    const items = await listItems(db);
    expect(filterItems(items, { q: 'maple' }).map((x) => [x.title, x.match])).toEqual([['Brookdale case study', 'Deal: Maple Grove'], ['How Teton works', 'Deal: Maple Grove']]);
    expect(filterItems(items, { q: 'case study.pdf' })[0].match).toBe('File: Brookdale case study.pdf');
    expect(filterItems(items, { q: 'falls' })[0].match).toBe('Tag: Falls');
    expect(filterItems(items, { q: 'nurse' }).map((x) => x.kind)).toEqual(['link']);
    expect(filterItems(items, { tags: ['memory care', 'falls'] }).map((x) => x.kind)).toEqual(['file']);
    expect(filterItems(items, { product: 'ecall' }).map((x) => x.kind)).toEqual(['link']);
    expect(filterItems(items, { sort: 'won' })[0].kind).toBe('file');
    expect(filterItems(items, { sort: 'unused' })[0].kind).toBe('link');
    expect(tagCounts(items)[0]).toEqual({ tag: 'memory care', count: 2 });
  });

  it('replaces a file everywhere (open deal rooms only) or for new deal rooms, keeping the old one', async () => {
    const pdf = (await listItems(db)).find((x) => x.kind === 'file')!;
    const [maple, , abc] = deals;
    const v2 = await saveLibraryBytes(db, { name: 'Brookdale case study v2.pdf', mime: 'application/pdf', data: bytes('pdf-2') }, kw);
    const vid = await saveLibraryBytes(db, { name: 'x.mp4', mime: 'video/mp4', data: bytes('v') }, kw);
    await expect(replaceItemFile(db, pdf.id, vid, 'everywhere', kw)).rejects.toThrow(/document/);
    const d = await replaceItemFile(db, pdf.id, v2, 'everywhere', kw);
    expect(d.file?.name).toBe('Brookdale case study v2.pdf');
    expect(d.versions).toMatchObject([{ fileName: 'Brookdale case study.pdf', mode: 'everywhere', replacedBy: 'Kevin Winn' }]);
    const abcCard = (await listResources(db, abc.dealId)).find((c) => c.libraryItemId === pdf.id)!;
    expect(abcCard.file?.name).toBe('Brookdale case study v2.pdf');
    const mapleCard = (await listResources(db, maple.dealId)).find((c) => c.libraryItemId === pdf.id)!;
    expect(mapleCard.file?.name).toBe('Brookdale case study.pdf');
    const v3 = await saveLibraryBytes(db, { name: 'Brookdale v3.pdf', mime: 'application/pdf', data: bytes('pdf-3') }, kw);
    await replaceItemFile(db, pdf.id, v3, 'new', kw);
    expect((await listResources(db, abc.dealId)).find((c) => c.libraryItemId === pdf.id)!.file?.name).toBe('Brookdale case study v2.pdf');
    const f = await readLibraryFile(db, (await getItem(db, pdf.id)).file!.id);
    expect('data' in f && new TextDecoder().decode(f.data)).toBe('pdf-3');
  });

  it('saves a deal room card to the library, spots duplicates, and unlinks a card whose file is replaced', async () => {
    const abc = deals[2];
    const fid = await saveBytes(db, abc.dealId, { name: 'Sunrise go-live.pdf', mime: 'application/pdf', data: bytes('sun') }, kw);
    const card = await addResource(db, abc.quoteId, { kind: 'file', fileId: fid }, kw);
    expect(await duplicateOf(db, abc.quoteId, card.id)).toBeNull();
    const it = await saveResourceToLibrary(db, abc.quoteId, card.id, { tags: ['pilot'] }, kw);
    expect(it).toMatchObject({ title: 'Sunrise go-live', tags: ['pilot'], added: { rooms: 1, open: 1 } });
    const f = await readLibraryFile(db, it.file!.id);
    expect('data' in f && new TextDecoder().decode(f.data)).toBe('sun');
    // The same file again in another card: a duplicate.
    const fid2 = await saveBytes(db, abc.dealId, { name: 'Sunrise go-live.pdf', mime: 'application/pdf', data: bytes('sun') }, kw);
    const card2 = await addResource(db, abc.quoteId, { kind: 'file', fileId: fid2 }, kw);
    expect((await duplicateOf(db, abc.quoteId, card2.id))?.id).toBe(it.id);
    // Replacing a linked card's file in the deal room unlinks it.
    const fid3 = await saveBytes(db, abc.dealId, { name: 'Other.pdf', mime: 'application/pdf', data: bytes('o') }, kw);
    await updateResource(db, abc.quoteId, card.id, { fileId: fid3 });
    expect((await listResources(db, abc.dealId)).find((c) => c.id === card.id)!.libraryItemId).toBeNull();
    // An embedded page saved from its card stays an embed.
    const web = await addResource(db, abc.quoteId, { kind: 'embed', url: '<iframe src="https://forms.example.com/embed/save"></iframe>' }, kw);
    expect(await saveResourceToLibrary(db, abc.quoteId, web.id, {}, kw)).toMatchObject({ kind: 'embed', provider: 'web', url: 'https://forms.example.com/embed/save' });
    // Floor plans and one pagers aren't saved.
    const op = await addResource(db, abc.quoteId, { kind: 'onepager', pageId: 'op1' }, kw);
    await expect(saveResourceToLibrary(db, abc.quoteId, op.id, {}, kw)).rejects.toThrow(/belong to their deal/);
  });

  it('remembers "don’t ask me again"', async () => {
    expect(await promptOn(db, kw)).toBe(true);
    await setPrompt(db, kw, false);
    expect(await promptOn(db, kw)).toBe(false);
  });
});
