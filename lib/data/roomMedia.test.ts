import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from './quotes';
import { addResource, roomForLink, saveRoom } from './dealRooms';
import { insertSection, listSections, updateSection } from './roomSite';
import { linkByToken, saveShareLink } from './shareLinks';
import { addSaved, saveSection } from './savedSections';
import { oneTimeSplit, pilotItems, pilotRows, versionProposal } from './roomFacts';
import { getQuoteEditor, saveDraft, saveVersion } from './quotes';
import { newCommunity } from '@/lib/quote/draft';
import { getLogo, logoVersion, setLogo } from './roomLogo';
import { US_MONEY } from '@/lib/money';
import { newBody, normalizeBody, remapBody, sectionCards, withPicks, type RoomSection } from '@/lib/resources/site';
import { copySections } from './duplicateDeal';
import type { PriceLine } from '@/lib/pricing/lines';
import type { PriceBook } from '@/lib/pricing/catalog';

let db: Client;
let dir: string;
let dana = 0;
let deal: { quoteId: number; dealId: number };

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-media-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  dana = Number((await db.execute({ sql: "INSERT INTO users (email, name, role) VALUES ('dana@example.com', 'Dana Lee', 'rep') RETURNING id", args: [] })).rows[0].id);
  deal = await createDeal(db, 'Maple Grove', { userId: dana });
  await saveRoom(db, deal.quoteId, { style: 'website', enabled: true });
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

const block = (p: Record<string, unknown>) => ({ id: `b${Math.random().toString(36).slice(2, 7)}`, kind: 'empty', title: '', text: '', resourceId: null, label: '', action: 'link', url: null, pageId: null, ...p });

describe('carousel and layout sections', () => {
  it('keeps what each holds, tidied', () => {
    const c = normalizeBody('carousel', { resourceIds: [3, 3, 'x', 5, -1], titles: { 3: '  Floor  plan ', 9: 'gone', 5: '' } });
    expect(c).toEqual({ resourceIds: [3, 5], titles: { 3: 'Floor plan' } });
    const l = normalizeBody('layout', {
      rows: [
        { id: 'r1', blocks: [block({ id: 'a', kind: 'card', resourceId: 4 }), block({ id: 'a', kind: 'text', title: 'Why {customer}' }), block({ kind: 'button', label: 'Go', action: 'link', url: 'javascript:alert(1)' }), block({ kind: 'text' })] },
        { id: 'r2', blocks: [] },
      ],
    });
    expect(l.rows).toHaveLength(2);
    expect(l.rows[0].blocks).toHaveLength(3);
    // Ids stay unique, a bad link is dropped, and a row is never left without a block.
    expect(new Set(l.rows[0].blocks.map((b) => b.id)).size).toBe(3);
    expect(l.rows[0].blocks[2]).toMatchObject({ kind: 'button', url: null });
    expect(l.rows[1].blocks.map((b) => b.kind)).toEqual(['empty']);
    expect(newBody('layout').rows[0].blocks.map((b) => b.kind)).toEqual(['empty', 'empty', 'empty']);
  });

  it('lists their cards, and points them at copies', () => {
    const lay = { id: 1, pageId: 'p', position: 0, type: 'layout', title: '', hidden: false, updatedAt: '', body: normalizeBody('layout', { rows: [{ id: 'r', blocks: [block({ kind: 'card', resourceId: 7 }), block({ kind: 'card', resourceId: 8 }), block({ kind: 'card', resourceId: 7 })] }] }) } as RoomSection;
    expect(sectionCards(lay)).toEqual([7, 8]);
    const map = new Map([[7, 70]]);
    const moved = remapBody('layout', lay.body, map);
    expect(moved.rows[0].blocks.map((b) => [b.kind, b.resourceId])).toEqual([['card', 70], ['empty', null], ['card', 70]]);
    const car = remapBody('carousel', { resourceIds: [7, 8], titles: { 7: 'Seven', 8: 'Eight' } }, map);
    expect(car).toEqual({ resourceIds: [70], titles: { 70: 'Seven' } });
  });

  it('shows the prospect only the blocks with something in them, and copies with the cards', async () => {
    const a = await addResource(db, deal.quoteId, { kind: 'link', url: 'https://example.com/a', title: 'Case study' }, dana);
    const b = await addResource(db, deal.quoteId, { kind: 'link', url: 'https://example.com/b', title: 'Pilot recap' }, dana);
    const car = await insertSection(db, deal.quoteId, { pageId: 'overview', type: 'carousel', title: 'A closer look', body: { resourceIds: [a.id, b.id, 99999], titles: { [b.id]: 'Recap' } } }, dana);
    const lay = await insertSection(db, deal.quoteId, { pageId: 'overview', type: 'layout', title: 'Highlights' }, dana);
    const cur = (await listSections(db, deal.dealId)).find((x) => x.id === lay.id)!;
    const row = normalizeBody('layout', cur.body).rows[0];
    await updateSection(db, deal.quoteId, lay.id, {
      body: { rows: [{ ...row, blocks: [{ ...row.blocks[0], kind: 'text', title: 'For {customer}', text: 'Hi' }, { ...row.blocks[1], kind: 'card', resourceId: b.id }, row.blocks[2]] }, { id: 'r9', blocks: [block({ kind: 'card', resourceId: 99999 })] }] },
    });
    const saved = (await listSections(db, deal.dealId)).find((x) => x.id === car.id)!;
    expect(saved.body).toEqual({ resourceIds: [a.id, b.id], titles: { [b.id]: 'Recap' } });

    const made = await saveShareLink(db, deal.quoteId, { content: 'room', emails: ['Maria Santos <maria@abc.example>'] }, dana);
    const room = (await roomForLink(db, (await linkByToken(db, made.token))!, null, { who: { email: 'maria@abc.example', team: false } }))!;
    const seen = room.roomSections.find((x) => x.id === lay.id)!;
    expect(seen.type === 'layout' && seen.body.rows.map((r) => r.blocks.map((x) => x.kind))).toEqual([['text', 'card']]);
    expect(seen.type === 'layout' && seen.body.rows[0].blocks[0].title).toBe('For Maple Grove');
    expect(room.roomSections.some((x) => x.id === car.id)).toBe(true);

    // Saved and dropped into another deal: its cards come too, and point at their copies.
    const s = await saveSection(db, deal.quoteId, lay.id, { name: 'Highlights' }, { id: dana, role: 'rep' });
    const other = await createDeal(db, 'Cedar Ridge', { userId: dana });
    await saveRoom(db, other.quoteId, { style: 'website', enabled: true });
    const put = await addSaved(db, other.quoteId, s.id, { pageId: 'overview' }, { id: dana, role: 'rep' });
    const copy = put.sections.find((x) => x.id === put.id)!;
    expect(sectionCards(copy)).toHaveLength(1);
    expect(sectionCards(copy)[0]).not.toBe(b.id);
  });
});

describe('recommendations', () => {
  it('keeps the picks in order, with a note each for the cards it has', () => {
    const b = normalizeBody('picks', { resourceIds: [4, 4, 9, 'x'], sectionIds: [7], order: ['s7', 'c9', 'c99', 's7'], notes: { 4: 'Start here', 9: '  ', 12: 'gone', s7: 'The app, screen by screen' }, text: 'For {customer}' });
    // The order given, then what it missed; notes only for what's picked.
    expect(b).toEqual({ resourceIds: [4, 9], sectionIds: [7], order: ['s7', 'c9', 'c4'], notes: { 4: 'Start here', s7: 'The app, screen by screen' }, text: 'For {customer}' });
    expect(newBody('picks')).toMatchObject({ resourceIds: [], sectionIds: [], order: [], notes: {} });
    // Copied elsewhere: cards point at their copies; section picks (this room's sections) drop out.
    expect(remapBody('picks', b, new Map([[4, 40]]))).toEqual({ resourceIds: [40], sectionIds: [], order: ['c40'], notes: { 40: 'Start here' }, text: 'For {customer}' });
    // Taking one out keeps the rest in order, with their notes.
    expect(withPicks(b, ['c4', 's7'])).toMatchObject({ resourceIds: [4], sectionIds: [7], order: ['c4', 's7'], notes: { 4: 'Start here', s7: 'The app, screen by screen' } });
  });

  it('picks whole sections: the prospect sees the ones they can, and a copied deal points at its copies', async () => {
    const a = await addResource(db, deal.quoteId, { kind: 'link', url: 'https://example.com/s1', title: 'Screens' }, dana);
    const car = await insertSection(db, deal.quoteId, { pageId: 'overview', type: 'carousel', title: 'A closer look', body: { resourceIds: [a.id] } }, dana);
    const off = await insertSection(db, deal.quoteId, { pageId: 'overview', type: 'text', title: 'Internal', hidden: true, body: { body: 'x' } }, dana);
    const pk = await insertSection(db, deal.quoteId, { pageId: 'overview', type: 'picks', title: 'Picks', body: { sectionIds: [car.id, off.id, 999999], order: [`s${off.id}`, `s${car.id}`], notes: { [`s${car.id}`]: 'Start here' } } }, dana);
    const saved = (await listSections(db, deal.dealId)).find((x) => x.id === pk.id)!;
    expect(saved.type === 'picks' && saved.body.order).toEqual([`s${off.id}`, `s${car.id}`]);
    const made = await saveShareLink(db, deal.quoteId, { content: 'room', emails: ['Maria Santos <maria@abc.example>'] }, dana);
    const room = (await roomForLink(db, (await linkByToken(db, made.token))!, null, { who: { email: 'maria@abc.example', team: false } }))!;
    const seen = room.roomSections.find((x) => x.id === pk.id)!;
    expect(seen.type === 'picks' && seen.body.order).toEqual([`s${car.id}`]);

    const other = await createDeal(db, 'Willow Haven', { userId: dana });
    const b2 = await addResource(db, other.quoteId, { kind: 'link', url: 'https://example.com/s1', title: 'Screens' }, dana);
    await copySections(db, deal.dealId, other.dealId, new Map([[a.id, b2.id]]), null);
    const copies = await listSections(db, other.dealId);
    const car2 = copies.find((x) => x.type === 'carousel' && x.body.resourceIds.includes(b2.id))!;
    const pk2 = copies.find((x) => x.type === 'picks' && x.title === 'Picks')!;
    expect(pk2.type === 'picks' && pk2.body.order).toContain(`s${car2.id}`);
    expect(pk2.type === 'picks' && pk2.body.notes[`s${car2.id}`]).toBe('Start here');
  });

  it('shows the prospect only the picks they can open, and none when there are none', async () => {
    const a = await addResource(db, deal.quoteId, { kind: 'link', url: 'https://example.com/r1', title: 'Overview video' }, dana);
    const sec = await insertSection(db, deal.quoteId, { pageId: 'overview', type: 'picks', title: 'Dana’s picks for you', body: { resourceIds: [99999, a.id], notes: { [a.id]: 'Worth it for {customer}' } } }, dana);
    const empty = await insertSection(db, deal.quoteId, { pageId: 'overview', type: 'picks', title: 'More picks' }, dana);
    expect(sectionCards((await listSections(db, deal.dealId)).find((x) => x.id === sec.id)!)).toEqual([a.id]);
    const made = await saveShareLink(db, deal.quoteId, { content: 'room', emails: ['Maria Santos <maria@abc.example>'] }, dana);
    const room = (await roomForLink(db, (await linkByToken(db, made.token))!, null, { who: { email: 'maria@abc.example', team: false } }))!;
    const seen = room.roomSections.find((x) => x.id === sec.id)!;
    expect(seen.type === 'picks' && seen.body.notes[a.id]).toBe('Worth it for Maple Grove');
    expect(room.roomSections.some((x) => x.id === empty.id)).toBe(false);
  });
});

describe('the pilot at a glance', () => {
  const line = (p: Partial<PriceLine>): PriceLine => ({ communityPosition: 0, communityName: 'Maple Grove North', sku: 'SENSOR', description: 'Sensor (pilot)', qty: 1, unitList: 10, unitNet: 10, billing: 'monthly', startMonth: 1, termMonths: 3, concessionCode: null, pilot: true, ...p });
  it('sums the pilot by product across its communities, with the rate per unit', () => {
    const book = { SENSOR: { name: 'Sensor', displayName: 'Teton sensor', pricingModel: 'per_bed_month' } } as unknown as PriceBook;
    const items = pilotItems({ names: {} } as never, book, [
      line({ qty: 40, unitNet: 25 }),
      line({ qty: 40, unitNet: -5, concessionCode: 'PILOT_CREDIT' }),
      line({ communityPosition: 1, communityName: 'Cedar Ridge', qty: 20, unitNet: 0, concessionCode: 'PILOT_DISCOUNT' }),
      line({ qty: 40, unitNet: 99, pilot: undefined, startMonth: 4, description: 'Sensor' }),
    ], US_MONEY);
    expect(items).toEqual([{ name: 'Teton sensor', qty: 60, monthly: '$800', unit: '$0–$25', per: 'bed' }]);
  });
  it('groups the pilot’s lines by community and product, less pilot credits, with display names', () => {
    const book = { SENSOR: { name: 'Sensor', displayName: 'Teton sensor' } } as unknown as PriceBook;
    const rows = pilotRows({ names: {} } as never, book, [
      line({ qty: 40, unitNet: 25 }),
      line({ qty: 40, unitNet: -5, concessionCode: 'PILOT_CREDIT' }),
      // A free pilot: its line carries the discount's code, and still counts.
      line({ communityPosition: 1, communityName: 'Cedar Ridge', qty: 20, unitNet: 0, concessionCode: 'PILOT_DISCOUNT' }),
      line({ qty: 40, unitNet: 99, pilot: undefined, startMonth: 4, description: 'Sensor' }),
      // As saved with the version: no flag, the description says it.
      line({ communityPosition: 2, communityName: 'Willow Haven', qty: 8, unitNet: 30, pilot: undefined, description: 'Sensor — pilot' }),
      line({ qty: 40, unitNet: 30, phase: 'conversion' }),
    ], US_MONEY);
    expect(rows).toEqual([
      { name: 'Teton sensor', community: 'Maple Grove North', qty: 40, monthly: '$800' },
      { name: 'Teton sensor', community: 'Cedar Ridge', qty: 20, monthly: '$0' },
      { name: 'Teton sensor', community: 'Willow Haven', qty: 8, monthly: '$240' },
    ]);
  });
});

describe('one-time costs, split', () => {
  const once = (sku: string, qty: number, unitNet: number, startMonth = 1): PriceLine => ({ communityPosition: 0, communityName: 'Maple Grove', sku, description: sku, qty, unitList: unitNet, unitNet, billing: 'one_time', startMonth, termMonths: null, concessionCode: null });
  it('counts installation (less its credits) and what falls in the pilot', () => {
    const lines = [once('TETON-INSTALL', 10, 200), once('TETON-INSTALL', 1, -500), once('COMMON-AREA-SETUP', 2, 100), once('CAPEX-SENSOR', 10, 50, 5)];
    expect(oneTimeSplit(lines, 3)).toEqual({ install: 1700, pilot: 1700 });
    expect(oneTimeSplit(lines, 0)).toEqual({ install: 1700, pilot: 0 });
    expect(oneTimeSplit(lines, 6).pilot).toBe(2200);
  });
});

describe('the editor’s proposal summary', () => {
  it('follows the draft’s inputs as they change, while a saved version keeps its figures', async () => {
    const { quoteId, dealId } = await createDeal(db, 'Willow Haven', { userId: dana });
    const ed = (await getQuoteEditor(db, quoteId))!;
    const d = { ...ed.draft, communities: [{ ...newCommunity(0), id: 'c1', name: 'Site A', alBeds: 100, pilot: true }], schedule: { ...ed.draft.schedule, withPilot: true, pilotLengthMonths: 3 } };
    await saveDraft(db, quoteId, { ...d, commercial: { ...d.commercial, pilotRate: 75 } });
    const v1 = await saveVersion(db, quoteId, 'First');
    const draftId = Number((await db.execute({ sql: "SELECT id FROM quote_versions WHERE quote_id = ? AND status = 'draft'", args: [quoteId] })).rows[0].id);
    await saveDraft(db, quoteId, { ...d, commercial: { ...d.commercial, pilotRate: 0 } });
    const saved = await versionProposal(db, dealId, v1.versionId);
    const draft = await versionProposal(db, dealId, draftId);
    expect(saved?.pilot?.rate).toBe('$75');
    expect(draft?.draft).toBe(true);
    expect(draft?.pilot?.rate).toBeNull();
    expect(draft?.pilot?.total).toBe('$0');
    // The headline cards: the pilot's costs, then the run rate after it, then what's billed once, split.
    const [pilot, monthly, once] = saved!.tiles;
    expect(pilot).toMatchObject({ label: 'Total pilot costs', value: '$22,500', sub: '3-month pilot', main: true });
    expect(pilot.foot?.map((x) => `${x.label} ${x.value}`)).toEqual(['Monthly $7,500', 'One-Time $0']);
    expect(monthly.label).toBe('Monthly recurring (post-pilot)');
    expect(monthly.foot?.[0]).toMatchObject({ label: 'annual recurring', after: true });
    expect(Number(monthly.foot![0].value.replace(/\D/g, ''))).toBe(Number(monthly.value.replace(/\D/g, '')) * 12);
    if (once) {
      expect(once.label).toBe('One-time');
      const sum = (once.foot ?? []).reduce((n, x) => n + Number(x.value.replace(/\D/g, '')), 0);
      expect(sum).toBe(Number(once.value.replace(/\D/g, '')));
      expect(once.foot?.[0].label).toMatch(/^(Install|Equip):$/);
    }
    expect(draft!.tiles[0].value).toBe('$0');
  });
});

describe('the customer’s logo', () => {
  it('is kept per deal, versioned, and can be taken away', async () => {
    expect(await logoVersion(db, deal.dealId)).toBeNull();
    const png = new Uint8Array([137, 80, 78, 71, 1, 2, 3]);
    const v = await setLogo(db, deal.dealId, { data: png, mime: 'image/png' }, dana);
    expect(v).toBeTruthy();
    expect(await logoVersion(db, deal.dealId)).toBe(v);
    expect([...(await getLogo(db, deal.dealId))!.data]).toEqual([...png]);
    await expect(setLogo(db, deal.dealId, { data: png, mime: 'image/svg+xml' }, dana)).rejects.toThrow(/PNG/);
    await setLogo(db, deal.dealId, null, dana);
    expect(await getLogo(db, deal.dealId)).toBeNull();
  });
});
