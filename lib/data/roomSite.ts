/**
 * Website-style deal rooms: the sections on each page (room_sections). The pages and header live on deal_rooms (see
 * saveRoom); the cards a section shows are the deal's own cards (deal_resources), by id.
 */
import type { Client, Row } from '@libsql/client';
import type { RoomSettings } from '@/lib/resources/model';
import { SECTION_TYPES, newBody, normalizeBody, remapRows, withPicks, type RoomSection, type SectionBodies, type SectionType } from '@/lib/resources/site';
import { dealOfQuote, getRoom, listResources } from './dealRooms';

const httpError = (message: string, status: number) => Object.assign(new Error(message), { status });
const line = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const json = (v: unknown): unknown => {
  try {
    return v == null ? {} : JSON.parse(String(v));
  } catch {
    return {};
  }
};
const isType = (v: unknown): v is SectionType => SECTION_TYPES.some((t) => t.type === v);

const toSection = (x: Row): RoomSection => {
  const type = String(x.type) as SectionType;
  return { id: Number(x.id), pageId: String(x.page_id), position: Number(x.position), type, title: String(x.title), hidden: Number(x.hidden) === 1, body: normalizeBody(type, json(x.body)), updatedAt: String(x.updated_at) } as RoomSection;
};

export async function listSections(db: Client, dealId: number): Promise<RoomSection[]> {
  const r = await db.execute({ sql: 'SELECT * FROM room_sections WHERE deal_id = ? AND deleted_at IS NULL ORDER BY page_id, position, id', args: [dealId] });
  return r.rows.filter((x) => isType(x.type)).map(toSection);
}

/** Only the deal's own cards. */
async function cleanBody(db: Client, dealId: number, type: SectionType, v: unknown) {
  const body = normalizeBody(type, v);
  if (type !== 'cards' && type !== 'embed' && type !== 'carousel' && type !== 'layout' && type !== 'picks') return body;
  const own = new Set((await listResources(db, dealId)).map((x) => x.id));
  if ('resourceIds' in body) body.resourceIds = body.resourceIds.filter((n) => own.has(n));
  if ('rows' in body) body.rows = remapRows(body.rows, new Map([...own].map((n) => [n, n])));
  if ('resourceId' in body && body.resourceId && !own.has(body.resourceId)) body.resourceId = null;
  if (type === 'picks' && 'sectionIds' in body) {
    const pb = body as SectionBodies['picks'];
    const order = pb.order.filter((k) => k[0] !== 'c' || own.has(Number(k.slice(1))));
    if (!pb.sectionIds.length) return withPicks(pb, order);
    const r = await db.execute({ sql: `SELECT id FROM room_sections WHERE deal_id = ? AND deleted_at IS NULL AND type <> 'picks' AND id IN (${pb.sectionIds.map(() => '?').join(',')})`, args: [dealId, ...pb.sectionIds] });
    const mine = new Set(r.rows.map((x) => Number(x.id)));
    return withPicks(pb, order.filter((k) => k[0] !== 's' || mine.has(Number(k.slice(1)))));
  }
  return body;
}

export interface SectionInput {
  pageId?: unknown;
  type?: unknown;
  title?: unknown;
  hidden?: unknown;
  body?: unknown;
  /** Put it after this section (else at the end of its page; 0: at the top). */
  after?: unknown;
}

export async function addSection(db: Client, quoteId: number, input: SectionInput, userId: number | null): Promise<RoomSection[]> {
  return (await insertSection(db, quoteId, input, userId)).sections;
}

/** addSection, with the new section's id. */
export async function insertSection(db: Client, quoteId: number, input: SectionInput, userId: number | null): Promise<{ id: number; sections: RoomSection[] }> {
  const d = await dealOfQuote(db, quoteId);
  const room = await getRoom(db, d.dealId, d.ownerId);
  if (!isType(input.type)) throw httpError('Pick a kind of section', 400);
  const pageId = line(input.pageId, 24);
  if (!room.pages.some((p) => p.id === pageId)) throw httpError('That page isn’t in the room', 400);
  const type = input.type;
  const title = line(input.title, 120) || SECTION_TYPES.find((t) => t.type === type)!.title;
  const body = input.body === undefined ? newBody(type) : await cleanBody(db, d.dealId, type, input.body);
  const onPage = (await listSections(db, d.dealId)).filter((s) => s.pageId === pageId);
  const after = Number(input.after);
  const at = input.after === undefined || input.after === null ? onPage.length : after === 0 ? 0 : onPage.findIndex((s) => s.id === after) + 1 || onPage.length;
  const r = await db.execute({
    sql: 'INSERT INTO room_sections (deal_id, page_id, position, type, title, hidden, body, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
    args: [d.dealId, pageId, at, type, title, input.hidden === true ? 1 : 0, JSON.stringify(body), userId],
  });
  const id = Number(r.rows[0].id);
  const ids = onPage.map((s) => s.id);
  ids.splice(at, 0, id);
  await order(db, d.dealId, pageId, ids);
  return { id, sections: await listSections(db, d.dealId) };
}

export async function updateSection(db: Client, quoteId: number, id: number, input: SectionInput): Promise<RoomSection[]> {
  const d = await dealOfQuote(db, quoteId);
  const cur = (await listSections(db, d.dealId)).find((s) => s.id === id);
  if (!cur) throw httpError('Section not found', 404);
  let pageId = cur.pageId;
  if (input.pageId !== undefined) {
    const room = await getRoom(db, d.dealId, d.ownerId);
    pageId = line(input.pageId, 24);
    if (!room.pages.some((p) => p.id === pageId)) throw httpError('That page isn’t in the room', 400);
  }
  const title = input.title === undefined ? cur.title : line(input.title, 120) || cur.title;
  const hidden = input.hidden === undefined ? cur.hidden : input.hidden === true;
  const body = input.body === undefined ? cur.body : await cleanBody(db, d.dealId, cur.type, input.body);
  const moved = pageId !== cur.pageId;
  await db.execute({
    sql: `UPDATE room_sections SET page_id = ?, title = ?, hidden = ?, body = ?, updated_at = datetime('now')${moved ? ', position = 100000' : ''} WHERE id = ?`,
    args: [pageId, title, hidden ? 1 : 0, JSON.stringify(body), id],
  });
  if (moved) await order(db, d.dealId, pageId, (await listSections(db, d.dealId)).filter((s) => s.pageId === pageId).map((s) => s.id));
  return listSections(db, d.dealId);
}

export async function deleteSection(db: Client, quoteId: number, id: number): Promise<RoomSection[]> {
  const d = await dealOfQuote(db, quoteId);
  await db.execute({ sql: "UPDATE room_sections SET deleted_at = datetime('now') WHERE id = ? AND deal_id = ?", args: [id, d.dealId] });
  return listSections(db, d.dealId);
}

/** A page's sections in a new order (ids not on that page are ignored; ones left out keep their place after). */
export async function reorderSections(db: Client, quoteId: number, pageId: unknown, idsIn: unknown): Promise<RoomSection[]> {
  const d = await dealOfQuote(db, quoteId);
  const pid = line(pageId, 24);
  const onPage = (await listSections(db, d.dealId)).filter((s) => s.pageId === pid).map((s) => s.id);
  const want = (Array.isArray(idsIn) ? idsIn : []).map(Number).filter((n) => onPage.includes(n));
  await order(db, d.dealId, pid, [...new Set([...want, ...onPage])]);
  return listSections(db, d.dealId);
}

async function order(db: Client, dealId: number, pageId: string, ids: number[]) {
  if (!ids.length) return;
  await db.batch(ids.map((id, i) => ({ sql: 'UPDATE room_sections SET position = ? WHERE id = ? AND deal_id = ? AND page_id = ?', args: [i, id, dealId, pageId] })), 'write');
}

/**
 * A room's first time as a website: its cards laid out on the pages, so switching style loses nothing. The Overview
 * gets a welcome (from the Your Team note), the first video or embed full width, the team and a next step; the
 * Resources page gets a section of cards for each of the classic sections. Does nothing once a room has sections.
 */
export async function seedSite(db: Client, dealId: number, room: RoomSettings, customer: string): Promise<void> {
  const has = await db.execute({ sql: 'SELECT 1 FROM room_sections WHERE deal_id = ? AND deleted_at IS NULL LIMIT 1', args: [dealId] });
  if (has.rows.length || !room.pages.length) return;
  const cards = await listResources(db, dealId);
  const first = room.pages[0].id;
  const second = room.pages[1]?.id ?? first;
  const lead = cards.find((x) => x.recommended && (x.kind === 'embed' || x.kind === 'video')) ?? cards.find((x) => x.kind === 'embed' || x.kind === 'video') ?? null;
  const rows: Array<{ page: string; type: SectionType; title: string; body: unknown }> = [
    { page: first, type: 'welcome', title: `Welcome, ${customer || 'and thanks for your time'}`, body: room.note ? { message: room.note } : newBody('welcome') },
  ];
  if (lead) rows.push({ page: first, type: 'embed', title: lead.title, body: { resourceId: lead.id } });
  rows.push({ page: first, type: 'team', title: 'Your Teton team', body: {} }, { page: first, type: 'cta', title: 'Ready for next steps?', body: newBody('cta') });
  for (const s of room.sections) {
    const ids = cards.filter((x) => x.sectionId === s.id && x.id !== lead?.id).map((x) => x.id);
    if (ids.length) rows.push({ page: second, type: 'cards', title: s.name, body: { resourceIds: ids, layout: 'grid' } });
  }
  const pos: Record<string, number> = {};
  await db.batch(
    rows.map((x) => ({
      sql: 'INSERT INTO room_sections (deal_id, page_id, position, type, title, body) VALUES (?, ?, ?, ?, ?, ?)',
      args: [dealId, x.page, (pos[x.page] = (pos[x.page] ?? -1) + 1), x.type, x.title, JSON.stringify(normalizeBody(x.type, x.body))],
    })),
    'write',
  );
}
