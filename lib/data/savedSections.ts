/**
 * Website deal rooms: sections that travel between rooms.
 *
 * - Saved sections (Library › Saved sections): a section saved with its content, ready to drop into any room. A copy
 *   both ways: adding one gives the room its own cards, and changing a room never changes the saved one. Cards keep
 *   their files in the library's store (as room templates do), and library cards stay linked to their item.
 * - Other rooms: sections copied straight from another deal's room (a classic room's sections become sections of
 *   cards). Comments, views and the people on its link stay behind.
 * - The library: an item dropped in as its own section.
 *
 * The source customer's name becomes {customer} in a section's text, which each room fills with its own.
 */
import type { Client } from '@libsql/client';
import { SECTION_TYPES, normalizeBody, sectionCards, type OtherRoom, type RoomSection, type SavedSection, type SectionType } from '@/lib/resources/site';
import type { Resource } from '@/lib/resources/model';
import { dealOfQuote, getRoom, listResources } from './dealRooms';
import { addItemsToDeal } from './library';
import { buildCards, snapshotCards, swapDeep, type CardSource, type TemplateCard } from './roomTemplates';
import { insertSection, listSections } from './roomSite';

const httpError = (message: string, status = 400) => Object.assign(new Error(message), { status });
const line = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const json = <T,>(v: unknown, fb: T): T => {
  try {
    return v == null ? fb : (JSON.parse(String(v)) as T);
  } catch {
    return fb;
  }
};
const isType = (v: unknown): v is SectionType => SECTION_TYPES.some((t) => t.type === v);
type Actor = { id: number; role: string };
/** Where new sections go: a page, after a section (0: the top; omitted: the end). */
export interface Place {
  pageId?: unknown;
  after?: unknown;
}

// ---------------------------------------------------------------- saved sections

const toSaved = (r: Record<string, unknown>, u: Actor): SavedSection => {
  const ownerId = r.owner_id == null ? null : Number(r.owner_id);
  const shared = Number(r.shared) === 1;
  return {
    id: Number(r.id),
    name: String(r.name),
    type: String(r.type) as SectionType,
    title: String(r.title ?? ''),
    cards: json<unknown[]>(r.cards, []).length,
    shared,
    ownerId,
    ownerName: r.owner_name == null ? null : String(r.owner_name),
    used: Number(r.used ?? 0),
    updatedAt: String(r.updated_at),
    archived: r.archived_at != null,
    canEdit: ownerId === u.id || (shared && u.role === 'admin'),
  };
};
const SELECT = 'SELECT s.*, u.name AS owner_name FROM saved_sections s LEFT JOIN users u ON u.id = s.owner_id';

/** Saved sections this person can use: everyone's (shared) and their own. Retired ones only with `archived`. */
export async function listSaved(db: Client, u: Actor, opts: { archived?: boolean } = {}): Promise<SavedSection[]> {
  const r = await db.execute({
    sql: `${SELECT} WHERE (s.shared = 1 OR s.owner_id = ?) AND ${opts.archived ? 's.archived_at IS NOT NULL' : 's.archived_at IS NULL'} ORDER BY s.updated_at DESC, s.id DESC`,
    args: [u.id],
  });
  return r.rows.filter((x) => isType(x.type)).map((x) => toSaved(x as unknown as Record<string, unknown>, u));
}

async function savedRow(db: Client, id: number, u: Actor) {
  const r = await db.execute({ sql: `${SELECT} WHERE s.id = ? AND (s.shared = 1 OR s.owner_id = ?)`, args: [id, u.id] });
  if (!r.rows.length || !isType(r.rows[0].type)) throw httpError('Saved section not found', 404);
  return r.rows[0] as unknown as Record<string, unknown>;
}

async function nameTaken(db: Client, name: string, u: Actor, except = 0) {
  const r = await db.execute({ sql: 'SELECT 1 FROM saved_sections WHERE lower(name) = lower(?) AND id <> ? AND archived_at IS NULL AND (shared = 1 OR owner_id = ?) LIMIT 1', args: [name, except, u.id] });
  if (r.rows.length) throw httpError('There’s already a saved section with that name');
}

export interface SaveSectionInput {
  name?: unknown;
  shared?: unknown;
}

/** Saves a copy of a room's section, with its cards, to the library. */
export async function saveSection(db: Client, quoteId: number, sectionId: number, input: SaveSectionInput, u: Actor): Promise<SavedSection> {
  const d = await dealOfQuote(db, quoteId);
  const s = (await listSections(db, d.dealId)).find((x) => x.id === sectionId);
  if (!s) throw httpError('Section not found', 404);
  const name = line(input.name, 80) || s.title;
  if (!name) throw httpError('Give it a name');
  await nameTaken(db, name, u);
  const want = sectionCards(s);
  const all = await listResources(db, d.dealId);
  const cards = await snapshotCards(db, d.dealId, want.map((id) => all.find((r) => r.id === id)).filter((r): r is Resource => !!r), d.customer, u.id);
  const title = swapDeep(s.title, d.customer, '{customer}');
  const body = swapDeep(s.body, d.customer, '{customer}');
  const r = await db.execute({
    sql: 'INSERT INTO saved_sections (name, type, title, body, cards, shared, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id',
    args: [name, s.type, title, JSON.stringify(body), JSON.stringify(cards), input.shared === false ? 0 : 1, u.id],
  });
  return toSaved(await savedRow(db, Number(r.rows[0].id), u), u);
}

export interface SavedPatch {
  name?: unknown;
  shared?: unknown;
  archived?: unknown;
}

/** Renames, shares or retires a saved section (rooms that used it keep their copy). */
export async function updateSaved(db: Client, id: number, patch: SavedPatch, u: Actor): Promise<SavedSection> {
  const cur = toSaved(await savedRow(db, id, u), u);
  if (!cur.canEdit) throw httpError('Only whoever saved it (or an admin, for a shared one) can change it', 403);
  const name = patch.name === undefined ? cur.name : line(patch.name, 80);
  if (!name) throw httpError('Give it a name');
  if (name.toLowerCase() !== cur.name.toLowerCase()) await nameTaken(db, name, u, id);
  const shared = patch.shared === undefined ? cur.shared : patch.shared !== false;
  const archived = patch.archived === undefined ? cur.archived : patch.archived === true;
  await db.execute({
    sql: `UPDATE saved_sections SET name = ?, shared = ?, archived_at = ${archived ? "COALESCE(archived_at, datetime('now'))" : 'NULL'}, updated_at = datetime('now') WHERE id = ?`,
    args: [name, shared ? 1 : 0, id],
  });
  // (It can fall out of their reach: an admin making someone else's private.)
  const r = await db.execute({ sql: `${SELECT} WHERE s.id = ?`, args: [id] });
  return toSaved(r.rows[0] as unknown as Record<string, unknown>, u);
}

/** Drops a saved section into a room: its own copy of the cards, then the section. */
export async function addSaved(db: Client, quoteId: number, savedId: number, place: Place, u: Actor): Promise<{ id: number; sections: RoomSection[] }> {
  const row = await savedRow(db, savedId, u);
  if (row.archived_at != null) throw httpError('That saved section was retired');
  const d = await dealOfQuote(db, quoteId);
  const type = String(row.type) as SectionType;
  const specs = swapDeep(json<TemplateCard[]>(row.cards, []), '{customer}', d.customer || 'your team');
  const refMap = await placeCards(db, d.dealId, specs, { from: 'template' }, u.id);
  const out = await insertSection(db, quoteId, { ...place, type, title: String(row.title) || String(row.name), body: remap(type, json(row.body, {}), refMap) }, u.id);
  await db.execute({ sql: 'UPDATE saved_sections SET used = used + 1 WHERE id = ?', args: [savedId] });
  return out;
}

/** Points a section's cards at the copies (cards that didn't come along drop out). */
function remap(type: SectionType, body: unknown, refMap: Map<number, number>) {
  const b = normalizeBody(type, body) as Record<string, unknown>;
  if (Array.isArray(b.resourceIds)) b.resourceIds = b.resourceIds.map((x) => refMap.get(Number(x))).filter((x) => x != null);
  if ('resourceId' in b && b.resourceId != null) b.resourceId = refMap.get(Number(b.resourceId)) ?? null;
  return b;
}

/**
 * Adds cards to a room for sections that show them. A library item the room already has is reused rather than added
 * twice. Returns each spec's card in the room (by its ref).
 */
async function placeCards(db: Client, dealId: number, specs: TemplateCard[], src: CardSource, userId: number): Promise<Map<number, number>> {
  const map = new Map<number, number>();
  if (!specs.length) return map;
  const here = await listResources(db, dealId);
  const byItem = new Map(here.filter((r) => r.libraryItemId).map((r) => [r.libraryItemId!, r.id]));
  const fresh: TemplateCard[] = [];
  for (const c of specs) {
    const have = c.libraryItemId ? byItem.get(c.libraryItemId) : undefined;
    if (have) map.set(c.ref, have);
    else fresh.push(c);
  }
  if (fresh.length) {
    const room = await getRoom(db, dealId, null);
    const built = await buildCards(db, dealId, fresh, src, userId, room.sections);
    for (const [k, v] of built.refMap) map.set(k, v);
  }
  return map;
}

// ---------------------------------------------------------------- other rooms

/** Other deals' rooms with something to copy, most recently changed first. */
export async function otherRooms(db: Client, quoteId: number): Promise<OtherRoom[]> {
  const d = await dealOfQuote(db, quoteId);
  const r = await db.execute({
    sql: `SELECT d.id AS deal_id, (SELECT MIN(id) FROM quotes q WHERE q.deal_id = d.id) AS quote_id, d.customer_name, d.owner_id, d.updated_at, u.name AS owner_name
          FROM deals d LEFT JOIN users u ON u.id = d.owner_id
          WHERE d.id <> ? AND (EXISTS (SELECT 1 FROM deal_resources r WHERE r.deal_id = d.id AND r.deleted_at IS NULL AND r.plan_id IS NULL)
                OR EXISTS (SELECT 1 FROM room_sections s JOIN deal_rooms m ON m.deal_id = s.deal_id WHERE s.deal_id = d.id AND s.deleted_at IS NULL AND m.style = 'website'))
          ORDER BY d.updated_at DESC LIMIT 60`,
    args: [d.dealId],
  });
  const out: OtherRoom[] = [];
  for (const x of r.rows) {
    if (x.quote_id == null) continue;
    const dealId = Number(x.deal_id);
    const room = await getRoom(db, dealId, x.owner_id == null ? null : Number(x.owner_id));
    const cards = await listResources(db, dealId);
    const sections =
      room.style === 'website'
        ? (await listSections(db, dealId)).map((s) => ({ key: `s${s.id}`, title: s.title, type: s.type, cards: sectionCards(s).length }))
        : room.sections.flatMap((s) => {
            const n = cards.filter((c) => c.sectionId === s.id).length;
            return n ? [{ key: `c${s.id}`, title: s.name, type: 'cards' as const, cards: n }] : [];
          });
    if (sections.length) out.push({ quoteId: Number(x.quote_id), customer: String(x.customer_name ?? ''), style: room.style, ownerName: x.owner_name == null ? null : String(x.owner_name), updatedAt: String(x.updated_at ?? ''), sections });
  }
  return out;
}

export interface CopyFromInput extends Place {
  fromQuoteId?: unknown;
  /** OtherRoom section keys, in the order to add them. */
  keys?: unknown;
}

/** Copies sections (and the cards they show) from another deal's room, in order, after `place`. */
export async function copySectionsFrom(db: Client, quoteId: number, input: CopyFromInput, u: Actor): Promise<{ ids: number[]; sections: RoomSection[] }> {
  const fromQuote = Number(input.fromQuoteId);
  if (!Number.isInteger(fromQuote) || fromQuote === quoteId) throw httpError('Pick another deal’s room');
  const from = await dealOfQuote(db, fromQuote);
  const d = await dealOfQuote(db, quoteId);
  if (from.dealId === d.dealId) throw httpError('Pick another deal’s room');
  const keys = [...new Set((Array.isArray(input.keys) ? input.keys : []).map(String))].slice(0, 30);
  if (!keys.length) throw httpError('Pick at least one section');
  const fromRoom = await getRoom(db, from.dealId, from.ownerId);
  const theirCards = await listResources(db, from.dealId);
  const theirSecs = fromRoom.style === 'website' ? await listSections(db, from.dealId) : [];
  const wanted: Array<{ type: SectionType; title: string; body: unknown }> = [];
  for (const k of keys) {
    if (k.startsWith('s') && fromRoom.style === 'website') {
      const s = theirSecs.find((x) => x.id === Number(k.slice(1)));
      if (s) wanted.push({ type: s.type, title: s.title, body: s.body });
    } else if (k.startsWith('c') && fromRoom.style !== 'website') {
      const s = fromRoom.sections.find((x) => x.id === k.slice(1));
      const ids = s ? theirCards.filter((c) => c.sectionId === s.id).map((c) => c.id) : [];
      if (s && ids.length) wanted.push({ type: 'cards', title: s.name, body: { resourceIds: ids, layout: 'grid' } });
    }
  }
  if (!wanted.length) throw httpError('Those sections aren’t in that room anymore');
  // Each card once, however many of the sections show it, with the other customer's name swapped for this one's.
  const used = new Set(wanted.flatMap((w) => sectionCards({ ...w, id: 0, pageId: '', position: 0, hidden: false, body: normalizeBody(w.type, w.body) } as RoomSection)));
  const specs: TemplateCard[] = theirCards
    .filter((r) => used.has(r.id))
    .map((r) =>
      swapDeep(
        {
          ref: r.id,
          kind: r.kind,
          sectionId: r.sectionId,
          title: r.title,
          description: r.description,
          hidden: false,
          allowDownload: r.allowDownload,
          url: r.url,
          fileId: r.file?.id ?? null,
          fileName: r.file?.name ?? null,
          libraryItemId: r.libraryItemId ?? null,
          slot: false,
          meta: { roomNumbers: r.roomNumbers, duration: r.duration, recommended: false, comments: r.comments, icon: r.icon },
          blocks: r.blocks,
        },
        from.customer,
        d.customer,
      ),
    );
  const refMap = await placeCards(db, d.dealId, specs, { from: 'deal', dealId: from.dealId }, u.id);
  const ids: number[] = [];
  let after = input.after;
  let sections: RoomSection[] = [];
  for (const w of wanted) {
    const made = await insertSection(db, quoteId, { pageId: input.pageId, after, type: w.type, title: swapDeep(w.title, from.customer, '{customer}'), body: remap(w.type, swapDeep(w.body, from.customer, '{customer}'), refMap) }, u.id);
    ids.push(made.id);
    sections = made.sections;
    after = made.id;
  }
  return { ids, sections };
}

// ---------------------------------------------------------------- the library

const inline = (r: Resource) => r.kind === 'embed' || r.kind === 'video' || (r.kind === 'file' && (r.file?.mime === 'application/pdf' || !!r.file?.mime.startsWith('image/')));

/**
 * Drops a library item into the room as its own section: a large embed for something that shows on the page (a
 * deck, video, PDF or embed), else a section with its card. Reuses the room's card if it already has the item.
 */
export async function addFromLibrary(db: Client, quoteId: number, itemId: number, place: Place, userId: number): Promise<{ id: number; sections: RoomSection[] }> {
  const d = await dealOfQuote(db, quoteId);
  await addItemsToDeal(db, quoteId, [itemId], undefined, userId);
  const card = (await listResources(db, d.dealId)).find((r) => r.libraryItemId === itemId);
  if (!card) throw httpError('That item couldn’t be added');
  const type: SectionType = inline(card) ? 'embed' : 'cards';
  return insertSection(db, quoteId, { ...place, type, title: card.title, body: type === 'embed' ? { resourceId: card.id } : { resourceIds: [card.id], layout: 'grid' } }, userId);
}
