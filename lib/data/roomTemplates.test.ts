import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, saveVersion } from './quotes';
import { linkByToken, saveShareLink } from './shareLinks';
import { addResource, getRoom, listResources, roomForLink, saveRoom, updateResource } from './dealRooms';
import { saveBytes, readBytes } from './storedFiles';
import { saveLibraryBytes } from './libraryFiles';
import { addItemsToDeal, archiveItem, createItem, replaceItemFile } from './library';
import { applyTemplate, copyRoom, getBuiltFrom, getTemplate, listTemplates, patchBuiltFrom, roomSources, saveAsTemplate, startBlank, swapName, updateFromRoom, updateTemplate } from './roomTemplates';
import { isSlot } from '@/lib/resources/model';

let db: Client;
let dir: string;
let kw: { id: number; role: string };
let ms: { id: number; role: string };
let admin: { id: number; role: string };
let src: { quoteId: number; dealId: number };
let dst: { quoteId: number; dealId: number };
let libItem: number;
const bytes = (s: string) => new TextEncoder().encode(s);
const text = (b: Uint8Array) => new TextDecoder().decode(b);

async function user(email: string, name: string, role = 'rep') {
  return { id: Number((await db.execute({ sql: 'INSERT INTO users (email, name, role) VALUES (?, ?, ?) RETURNING id', args: [email, name, role] })).rows[0].id), role };
}
async function deal(name: string, owner: number) {
  const d = await createDeal(db, name, { userId: owner });
  await db.execute({ sql: 'UPDATE deals SET owner_id = ? WHERE id = ?', args: [owner, d.dealId] });
  return d;
}

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-roomtpl-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  kw = await user('kevin@teton.ai', 'Kevin Winn');
  ms = await user('maria@teton.ai', 'Maria Santos');
  admin = await user('admin@teton.ai', 'Ada Admin', 'admin');
  src = await deal('Maple Grove Senior Living', kw.id);
  dst = await deal('Cedar Ridge Senior Living', ms.id);
  // Maple Grove's room: a library deck, an uploaded FAQ, a link mentioning the customer, a document, and a recording
  // whose page points at the FAQ.
  const f = await saveLibraryBytes(db, { name: 'Teton overview.pdf', mime: 'application/pdf', data: bytes('deck-v1') }, kw.id);
  libItem = (await createItem(db, { fileId: f, title: 'Teton overview deck' }, kw.id)).id;
  await addItemsToDeal(db, src.quoteId, [libItem], 'docs', kw.id);
  const faqFile = await saveBytes(db, src.dealId, { name: 'Security FAQ.pdf', mime: 'application/pdf', data: bytes('faq') }, kw.id);
  const faq = await addResource(db, src.quoteId, { kind: 'file', fileId: faqFile, title: 'Security FAQ', recommended: true }, kw.id);
  await updateResource(db, src.quoteId, faq.id, { recommended: true, allowDownload: false });
  await addResource(db, src.quoteId, { kind: 'link', url: 'https://example.com/story', title: 'Why Maple Grove Senior Living chose Teton' }, kw.id);
  await addResource(db, src.quoteId, { kind: 'document', pageId: 'doc-roi1', title: 'ROI analysis' }, kw.id);
  const more = await addResource(db, src.quoteId, { kind: 'link', url: 'https://example.com/more', title: 'More' }, kw.id);
  await updateResource(db, src.quoteId, more.id, { blocks: [{ type: 'related', title: 'See also', ids: [faq.id] }] });
  await saveRoom(db, src.quoteId, { note: 'Great to meet the Maple Grove Senior Living team.', team: [{ userId: ms.id, line: 'Install lead' }], novelty: true, sections: [{ id: 'docs', name: 'Decks' }, { id: 'cases', name: 'Stories' }] });
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('swapping the customer name', () => {
  it('replaces whole names in any case and leaves short ones alone', () => {
    expect(swapName('Why maple grove senior living chose us', 'Maple Grove Senior Living', '{customer}')).toBe('Why {customer} chose us');
    expect(swapName('Maple Grove Senior Livings', 'Maple Grove Senior Living', 'X')).toBe('Maple Grove Senior Livings');
    expect(swapName('AB rocks', 'AB', 'X')).toBe('AB rocks');
  });
});

describe('copying another deal’s room', () => {
  it('lists deals with rooms, not this one', async () => {
    const s = await roomSources(db, dst.quoteId);
    expect(s.map((x) => x.customer)).toEqual(['Maple Grove Senior Living']);
    expect(s[0].cards).toBe(5);
  });

  it('copies cards, files and settings; documents become slots; the name is swapped', async () => {
    const r = await copyRoom(db, dst.quoteId, { fromQuoteId: src.quoteId }, ms);
    expect(r.cards).toBe(5);
    const cards = await listResources(db, dst.dealId);
    expect(cards.map((c) => c.title)).toContain('Why Cedar Ridge Senior Living chose Teton');
    const doc = cards.find((c) => c.kind === 'document')!;
    expect(isSlot(doc)).toBe(true);
    const faq = cards.find((c) => c.title === 'Security FAQ')!;
    // Card settings weren't asked for: back to the defaults.
    expect(faq).toMatchObject({ recommended: false, allowDownload: true });
    expect(text((await readBytes(db, dst.dealId, faq.file!.id)).data)).toBe('faq');
    // The library card keeps its link; "Related" points at the new FAQ card.
    expect(cards.find((c) => c.title === 'Teton overview deck')!.libraryItemId).toBe(libItem);
    const more = cards.find((c) => c.title === 'More')!;
    expect(more.blocks.find((b) => b.type === 'related')).toMatchObject({ ids: [faq.id] });
    const room = await getRoom(db, dst.dealId, ms.id);
    // Maria stays the main contact; Kevin (the other room's contact) joins the team.
    expect(room.contactUserId).toBe(ms.id);
    expect(room.team.map((t) => t.userId)).toEqual([kw.id]);
    expect(room.note).toBe('Great to meet the Cedar Ridge Senior Living team.');
    expect(room.novelty).toBe(true);
    expect(await getBuiltFrom(db, dst.dealId)).toMatchObject({ kind: 'copy', name: 'Maple Grove Senior Living', noteChecked: false });
  });

  it('keeps card settings when asked, and only the picked cards', async () => {
    const pick = (await listResources(db, src.dealId)).filter((c) => c.title === 'Security FAQ').map((c) => c.id);
    await copyRoom(db, dst.quoteId, { fromQuoteId: src.quoteId, cardIds: pick, cardSettings: true, team: false }, ms);
    const cards = await listResources(db, dst.dealId);
    expect(cards).toHaveLength(1);
    expect(cards[0]).toMatchObject({ recommended: true, allowDownload: false });
  });

  it('hides slots from prospects until filled', async () => {
    await copyRoom(db, dst.quoteId, { fromQuoteId: src.quoteId }, ms);
    const v = await saveVersion(db, dst.quoteId, 'one');
    const s = await saveShareLink(db, dst.quoteId, { versionId: v.versionId, emails: ['Dana Lee <dana@cedar.example>'] }, ms.id);
    const l = (await linkByToken(db, s.token))!;
    const slot = (await listResources(db, dst.dealId)).find((c) => c.kind === 'document')!;
    expect((await roomForLink(db, l, new Set(['doc-new1'])))!.resources.some((r) => r.id === slot.id)).toBe(false);
    const filled = await updateResource(db, dst.quoteId, slot.id, { pageId: 'doc-new1' });
    expect(isSlot(filled)).toBe(false);
    expect((await roomForLink(db, l, new Set(['doc-new1'])))!.resources.some((r) => r.id === slot.id)).toBe(true);
  });
});

describe('templates', () => {
  let tid: number;
  it('saves a room as a template with {customer}, slots and file copies', async () => {
    await expect(saveAsTemplate(db, src.quoteId, { name: '' }, kw)).rejects.toThrow('name');
    const t = await saveAsTemplate(db, src.quoteId, { name: 'Assisted living · first proposal', description: 'For a first look', shared: true }, kw);
    tid = t.id;
    expect(t.cards.map((c) => c.title)).toContain('Why {customer} chose Teton');
    expect(t.room.note).toBe('Great to meet the {customer} team.');
    expect(t.cards.filter((c) => c.slot).map((c) => c.kind)).toEqual(['document']);
    // Team off: whoever uses it becomes the main contact.
    expect(t.room).toMatchObject({ contactUserId: null, team: [] });
    await expect(saveAsTemplate(db, src.quoteId, { name: 'assisted living · FIRST proposal' }, kw)).rejects.toThrow('already');
  });

  it('builds a room from it, with the library item’s current file', async () => {
    // The library deck is replaced after the template was saved.
    const f2 = await saveLibraryBytes(db, { name: 'Teton overview v2.pdf', mime: 'application/pdf', data: bytes('deck-v2') }, kw.id);
    await replaceItemFile(db, libItem, f2, 'new', kw.id);
    const r = await applyTemplate(db, dst.quoteId, tid, ms);
    expect(r.cards).toBe(5);
    const cards = await listResources(db, dst.dealId);
    const deck = cards.find((c) => c.title === 'Teton overview deck')!;
    expect(deck.libraryItemId).toBe(libItem);
    expect(text((await readBytes(db, dst.dealId, deck.file!.id)).data)).toBe('deck-v2');
    expect(cards.map((c) => c.title)).toContain('Why Cedar Ridge Senior Living chose Teton');
    expect((await getRoom(db, dst.dealId, ms.id)).contactUserId).toBe(ms.id);
    expect((await getTemplate(db, tid, kw)).used).toBe(1);
    const b = await getBuiltFrom(db, dst.dealId);
    expect(b).toMatchObject({ kind: 'template', name: 'Assisted living · first proposal', templateId: tid });
    expect(await patchBuiltFrom(db, dst.quoteId, { dismissed: true })).toMatchObject({ dismissed: true });
  });

  it('falls back to its own copy when the library item is retired', async () => {
    await archiveItem(db, libItem, true);
    await applyTemplate(db, dst.quoteId, tid, ms);
    const deck = (await listResources(db, dst.dealId)).find((c) => c.title === 'Teton overview deck')!;
    expect(deck.libraryItemId).toBeNull();
    expect(text((await readBytes(db, dst.dealId, deck.file!.id)).data)).toBe('deck-v1');
    await archiveItem(db, libItem, false);
  });

  it('lets the owner or an admin change a team template, and keeps “Just me” ones private', async () => {
    await expect(updateTemplate(db, tid, { name: 'Mine now' }, ms)).rejects.toThrow('owner');
    const t = await updateTemplate(db, tid, { description: 'Updated', cards: (await getTemplate(db, tid, kw)).cards.slice(0, 2).map((c) => ({ ref: c.ref })) }, admin);
    expect(t.cards).toHaveLength(2);
    const mine = await saveAsTemplate(db, src.quoteId, { name: 'Kevin only', shared: false, keepTeam: true }, kw);
    expect(mine.room.contactUserId).toBe(kw.id);
    expect((await listTemplates(db, ms)).map((x) => x.name)).not.toContain('Kevin only');
    expect((await listTemplates(db, kw)).map((x) => x.name)).toContain('Kevin only');
    await expect(getTemplate(db, mine.id, ms)).rejects.toThrow('not found');
  });

  it('updates from a room and retires', async () => {
    const t = await updateFromRoom(db, tid, src.quoteId, {}, kw);
    expect(t.cards).toHaveLength(5);
    await updateTemplate(db, tid, { archived: true }, kw);
    expect((await listTemplates(db, kw)).some((x) => x.id === tid)).toBe(false);
    expect((await listTemplates(db, kw, { archived: true })).some((x) => x.id === tid)).toBe(true);
    await expect(applyTemplate(db, dst.quoteId, tid, ms)).rejects.toThrow('retired');
  });

  it('starts blank', async () => {
    const d = await deal('Willow Haven', kw.id);
    await startBlank(db, d.quoteId);
    expect(await getBuiltFrom(db, d.dealId)).toMatchObject({ kind: 'blank', dismissed: true });
  });
});
