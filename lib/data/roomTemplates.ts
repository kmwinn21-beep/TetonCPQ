/**
 * Deal room templates and copies: start a deal's room from a team template, from another deal's room, or blank; save
 * a room as a template; keep templates up to date.
 *
 * What travels: settings (tab name, Your Team heading and note, sections, Novelty Mode), cards with their pages, and
 * uploaded files (copied). Cards from the content library stay linked to their item, so a room built from a template
 * gets the item's current file. A deal's own documents, one pagers and floor plans can't travel, so their cards become
 * slots that wait for this deal's own (prospects never see a slot). Views, comments and the people on a link never
 * travel. The source customer's name is swapped for the new one ({customer} inside a template).
 */
import type { Client } from '@libsql/client';
import { dealOfQuote, deleteResource, getRoom, listResources, saveRoom } from './dealRooms';
import { getItem } from './library';
import { copyDealFileToLibrary, copyLibraryFileToDeal } from './libraryFiles';
import { copyDealFileToDeal } from './storedFiles';
import { insertSection, listSections, seedSite } from './roomSite';
import { SECTION_TYPES, isStyle, normalizeBody, normalizePages, normalizeSite, remapBody, type RoomPage, type RoomStyle, type SectionType, type SiteHeader } from '@/lib/resources/site';
import { normalizeBlocks, normalizeSections, normalizeTeam, sectionFor, SLOT_KINDS, type Block, type BuiltFrom, type Resource, type RoomSettings, type Section, type TeamMember } from '@/lib/resources/model';

const httpError = (message: string, status = 400) => Object.assign(new Error(message), { status });
const line = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const json = <T,>(v: unknown, fb: T): T => {
  try {
    return v == null ? fb : (JSON.parse(String(v)) as T);
  } catch {
    return fb;
  }
};

export interface TemplateRoom {
  tabName: string;
  heading: string;
  note: string | null;
  showBooking: boolean;
  /** Kept only when "The people on Your Team" was on (null: whoever uses it is the main contact, no teammates). */
  contactUserId: number | null;
  team: TeamMember[];
  sections: Section[];
  novelty: boolean;
  /** The room's style, and a website room's pages, header and sections (their cards by ref). Kept for a classic
   * room too, when it has them, so switching later brings them back. */
  style: RoomStyle;
  pages: RoomPage[];
  site: SiteHeader;
  siteSections: TemplateSection[];
}
export interface TemplateSection {
  pageId: string;
  type: SectionType;
  title: string;
  hidden: boolean;
  body: unknown;
}
export interface TemplateCard {
  /** Its id in the room it came from (pages' "Related" blocks point at these). */
  ref: number;
  kind: Resource['kind'];
  sectionId: string;
  title: string;
  description: string | null;
  hidden: boolean;
  allowDownload: boolean;
  url: string | null;
  /** The template's own copy of an uploaded file (library_files.id); a library card uses its item's current file. */
  fileId: number | null;
  fileName: string | null;
  libraryItemId: number | null;
  /** A document, one pager or floor plan: this deal's own is picked once it's built. */
  slot: boolean;
  meta: { roomNumbers: boolean; duration: number | null; recommended: boolean; comments: boolean; icon: Resource['icon']; lockPerf?: boolean; notify?: boolean };
  blocks: Block[];
}
export interface RoomTemplate {
  id: number;
  name: string;
  description: string | null;
  shared: boolean;
  ownerId: number | null;
  ownerName: string | null;
  room: TemplateRoom;
  cards: TemplateCard[];
  used: number;
  updatedAt: string;
  archived: boolean;
  /** The person asking can change or retire it (its owner, or an admin for a team template). */
  canEdit: boolean;
}
type Actor = { id: number; role: string };

// ---------------------------------------------------------------- name swapping

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Replaces one customer name with another in a text (whole words, any case). Names under 3 letters are left alone. */
export function swapName(text: string, from: string, to: string): string {
  const f = from.trim();
  if (f.length < 3 || !text) return text;
  return text.replace(new RegExp(`(?<![\\w])${esc(f)}(?![\\w])`, 'gi'), to);
}
export function swapDeep<T>(v: T, from: string, to: string): T {
  if (typeof v === 'string') return swapName(v, from, to) as T;
  if (Array.isArray(v)) return v.map((x) => swapDeep(x, from, to)) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k === 'id' || k === 'type' ? x : swapDeep(x, from, to)])) as T;
  return v;
}
/** How many card titles mention the customer by name. */
export const mentionCount = (cards: Array<{ title: string }>, customer: string) => (customer.trim().length < 3 ? 0 : cards.filter((c) => swapName(c.title, customer, '\u0000') !== c.title).length);

// ---------------------------------------------------------------- reading

const toTemplate = (r: Record<string, unknown>, u: Actor): RoomTemplate => {
  const room = json<Partial<TemplateRoom>>(r.room, {});
  const ownerId = r.owner_id == null ? null : Number(r.owner_id);
  const shared = Number(r.shared) === 1;
  return {
    id: Number(r.id),
    name: String(r.name),
    description: r.description == null ? null : String(r.description),
    shared,
    ownerId,
    ownerName: r.owner_name == null ? null : String(r.owner_name),
    room: {
      tabName: String(room.tabName ?? '') || 'Resources',
      heading: String(room.heading ?? '') || '{customer}’s Teton Team',
      note: room.note ? String(room.note) : null,
      showBooking: room.showBooking !== false,
      contactUserId: room.contactUserId == null ? null : Number(room.contactUserId),
      team: normalizeTeam(room.team ?? []),
      sections: normalizeSections(room.sections ?? []),
      novelty: room.novelty === true,
      style: isStyle(room.style) ? room.style : 'classic',
      pages: normalizePages(room.pages ?? []),
      site: normalizeSite(room.site ?? {}),
      siteSections: (Array.isArray(room.siteSections) ? room.siteSections : []).flatMap((x) =>
        x && SECTION_TYPES.some((t) => t.type === x.type) ? [{ pageId: String(x.pageId), type: x.type, title: String(x.title ?? ''), hidden: x.hidden === true, body: normalizeBody(x.type, x.body) }] : [],
      ),
    },
    cards: json<TemplateCard[]>(r.cards, []).map((c) => ({ ...c, blocks: normalizeBlocks(c.blocks) })),
    used: Number(r.used ?? 0),
    updatedAt: String(r.updated_at),
    archived: r.archived_at != null,
    canEdit: ownerId === u.id || (shared && u.role === 'admin'),
  };
};

const SELECT = 'SELECT t.*, u.name AS owner_name FROM room_templates t LEFT JOIN users u ON u.id = t.owner_id';

/** Templates this person can use: the team's (shared) and their own. Retired ones only with `archived`. */
export async function listTemplates(db: Client, u: Actor, opts: { archived?: boolean } = {}): Promise<RoomTemplate[]> {
  const r = await db.execute({
    sql: `${SELECT} WHERE (t.shared = 1 OR t.owner_id = ?) AND ${opts.archived ? 't.archived_at IS NOT NULL' : 't.archived_at IS NULL'} ORDER BY t.used DESC, t.updated_at DESC, t.id DESC`,
    args: [u.id],
  });
  return r.rows.map((x) => toTemplate(x as unknown as Record<string, unknown>, u));
}

export async function getTemplate(db: Client, id: number, u: Actor): Promise<RoomTemplate> {
  const r = await db.execute({ sql: `${SELECT} WHERE t.id = ? AND (t.shared = 1 OR t.owner_id = ?)`, args: [id, u.id] });
  if (!r.rows.length) throw httpError('Template not found', 404);
  return toTemplate(r.rows[0] as unknown as Record<string, unknown>, u);
}

// ---------------------------------------------------------------- saving a room as a template

export interface SaveInput {
  name?: unknown;
  description?: unknown;
  shared?: unknown;
  /** Keep the people on Your Team (else whoever uses it becomes the main contact). */
  keepTeam?: unknown;
  novelty?: unknown;
  /** The cards to keep (all when omitted). */
  cardIds?: unknown;
}

/** A room's settings and cards as template content (files copied into the template's own store). */
async function contentOf(db: Client, quoteId: number, input: SaveInput, userId: number) {
  const d = await dealOfQuote(db, quoteId);
  const room = await getRoom(db, d.dealId, d.ownerId);
  const all = await listResources(db, d.dealId);
  const keep = Array.isArray(input.cardIds) ? new Set(input.cardIds.map(Number)) : null;
  const cards = await snapshotCards(db, d.dealId, all.filter((r) => !keep || keep.has(r.id)), d.customer, userId);
  const keepTeam = input.keepTeam === true;
  const tRoom: TemplateRoom = {
    tabName: room.tabName,
    heading: swapName(room.heading, d.customer, '{customer}'),
    note: room.note ? swapName(room.note, d.customer, '{customer}') : null,
    showBooking: room.showBooking,
    contactUserId: keepTeam ? room.contactUserId : null,
    team: keepTeam ? room.team : [],
    sections: room.sections,
    novelty: input.novelty === undefined ? room.novelty : input.novelty === true,
    style: room.style,
    pages: room.pages,
    site: swapDeep(room.site, d.customer, '{customer}'),
    siteSections: (await listSections(db, d.dealId)).map((x) => swapDeep({ pageId: x.pageId, type: x.type, title: x.title, hidden: x.hidden, body: x.body }, d.customer, '{customer}')),
  };
  return { room: tRoom, cards };
}

/**
 * Cards as template content: files copied into the library's store (so they outlive the deal), the customer's name
 * swapped for {customer}. Library cards stay linked to their item.
 */
export async function snapshotCards(db: Client, dealId: number, cardsIn: Resource[], customer: string, userId: number): Promise<TemplateCard[]> {
  const cards: TemplateCard[] = [];
  const fileMap = new Map<number, number>();
  const copyFile = async (id: number) => {
    if (!fileMap.has(id)) fileMap.set(id, await copyDealFileToLibrary(db, dealId, id, userId));
    return fileMap.get(id)!;
  };
  for (const r of cardsIn) {
    const slot = SLOT_KINDS.includes(r.kind);
    const blocks = await withFiles(r.blocks, copyFile);
    cards.push(
      swapDeep(
        {
          ref: r.id,
          kind: r.kind,
          sectionId: r.sectionId,
          title: r.title,
          description: r.description,
          hidden: r.hidden,
          allowDownload: r.allowDownload,
          url: r.url,
          // Library cards follow the library (this copy is the fallback if the item is retired).
          fileId: r.file ? await copyFile(r.file.id) : null,
          fileName: r.file?.name ?? null,
          libraryItemId: r.libraryItemId ?? null,
          slot,
          meta: { roomNumbers: r.roomNumbers, duration: r.duration, recommended: r.recommended, comments: r.comments, icon: r.icon, ...r.calc },
          blocks: slot && r.kind === 'floorplan' ? [] : blocks,
        },
        customer,
        '{customer}',
      ),
    );
  }
  return cards;
}

/** Replaces the file ids in image and file blocks with copies (copy: old id → new id). */
async function withFiles(blocks: Block[], copy: (id: number) => Promise<number>): Promise<Block[]> {
  const out: Block[] = [];
  for (const b of blocks) {
    if ((b.type === 'image' || b.type === 'file') && b.fileId) {
      try {
        out.push({ ...b, fileId: await copy(b.fileId) });
      } catch {
        out.push({ ...b, fileId: null });
      }
    } else out.push(b);
  }
  return out;
}

export async function saveAsTemplate(db: Client, quoteId: number, input: SaveInput, u: Actor): Promise<RoomTemplate> {
  const name = line(input.name, 80);
  if (!name) throw httpError('Give the template a name');
  const dup = await db.execute({ sql: 'SELECT 1 FROM room_templates WHERE lower(name) = lower(?) AND archived_at IS NULL AND (shared = 1 OR owner_id = ?)', args: [name, u.id] });
  if (dup.rows.length) throw httpError('There’s already a template with that name');
  const c = await contentOf(db, quoteId, input, u.id);
  if (!c.cards.length) throw httpError('Add a card to the room first');
  const r = await db.execute({
    sql: 'INSERT INTO room_templates (name, description, shared, owner_id, room, cards) VALUES (?, ?, ?, ?, ?, ?) RETURNING id',
    args: [name, line(input.description, 200) || null, input.shared === false ? 0 : 1, u.id, JSON.stringify(c.room), JSON.stringify(c.cards)],
  });
  const id = Number(r.rows[0].id);
  return getTemplate(db, id, u);
}

/** Replaces a template's content with a room's (⋯ → Update “…”). Rooms already built from it keep their own copy. */
export async function updateFromRoom(db: Client, id: number, quoteId: number, input: SaveInput, u: Actor): Promise<RoomTemplate> {
  const t = await getTemplate(db, id, u);
  if (!t.canEdit) throw httpError('Only its owner (or an admin, for a team template) can change it', 403);
  const c = await contentOf(db, quoteId, { keepTeam: t.room.contactUserId != null, ...input }, u.id);
  if (!c.cards.length) throw httpError('Add a card to the room first');
  await db.execute({ sql: "UPDATE room_templates SET room = ?, cards = ?, updated_at = datetime('now') WHERE id = ?", args: [JSON.stringify(c.room), JSON.stringify(c.cards), id] });
  await dropUnusedFiles(db, t.cards, c.cards);
  return getTemplate(db, id, u);
}

/** Template files no longer used by any template (and not a library item's) are removed. */
async function dropUnusedFiles(db: Client, before: TemplateCard[], after: TemplateCard[]) {
  const ids = (cs: TemplateCard[]) => cs.flatMap((c) => [c.fileId, ...c.blocks.map((b) => (b.type === 'image' || b.type === 'file' ? b.fileId : null))]).filter((n): n is number => !!n);
  const keep = new Set(ids(after));
  for (const f of new Set(ids(before))) {
    if (keep.has(f)) continue;
    const used = await db.execute({ sql: "SELECT 1 FROM room_templates WHERE cards LIKE ? LIMIT 1", args: [`%"fileId":${f}%`] });
    const lib = await db.execute({ sql: 'SELECT 1 FROM library_items WHERE file_id = ? UNION SELECT 1 FROM library_versions WHERE file_id = ? LIMIT 1', args: [f, f] });
    if (used.rows.length || lib.rows.length) continue;
    const s = await db.execute({ sql: 'SELECT r2_key FROM library_files WHERE id = ?', args: [f] });
    // Files in R2 may be shared with deals; only the database copy is removed here.
    if (s.rows.length && s.rows[0].r2_key == null) {
      await db.execute({ sql: 'DELETE FROM library_file_chunks WHERE file_id = ?', args: [f] });
      await db.execute({ sql: 'DELETE FROM library_files WHERE id = ?', args: [f] });
    }
  }
}

export interface TemplatePatch {
  name?: unknown;
  description?: unknown;
  shared?: unknown;
  archived?: unknown;
  heading?: unknown;
  note?: unknown;
  tabName?: unknown;
  novelty?: unknown;
  sections?: unknown;
  /** The cards in their new order, each { ref, title?, sectionId? } (cards left out are removed). */
  cards?: unknown;
}

/** Changes a template's details and contents from the Templates page. */
export async function updateTemplate(db: Client, id: number, patch: TemplatePatch, u: Actor): Promise<RoomTemplate> {
  const t = await getTemplate(db, id, u);
  if (!t.canEdit) throw httpError('Only its owner (or an admin, for a team template) can change it', 403);
  const name = patch.name === undefined ? t.name : line(patch.name, 80);
  if (!name) throw httpError('Give the template a name');
  if (name.toLowerCase() !== t.name.toLowerCase()) {
    const dup = await db.execute({ sql: 'SELECT 1 FROM room_templates WHERE lower(name) = lower(?) AND id <> ? AND archived_at IS NULL AND (shared = 1 OR owner_id = ?)', args: [name, id, u.id] });
    if (dup.rows.length) throw httpError('There’s already a template with that name');
  }
  const room: TemplateRoom = {
    ...t.room,
    heading: patch.heading === undefined ? t.room.heading : line(patch.heading, 120) || '{customer}’s Teton Team',
    note: patch.note === undefined ? t.room.note : String(patch.note ?? '').trim().slice(0, 1000) || null,
    tabName: patch.tabName === undefined ? t.room.tabName : line(patch.tabName, 30) || 'Resources',
    novelty: patch.novelty === undefined ? t.room.novelty : patch.novelty === true,
    sections: patch.sections === undefined ? t.room.sections : normalizeSections(patch.sections),
  };
  let cards = t.cards;
  if (Array.isArray(patch.cards)) {
    const byRef = new Map(t.cards.map((c) => [c.ref, c]));
    cards = patch.cards.flatMap((x) => {
      const o = (x ?? {}) as { ref?: unknown; title?: unknown; sectionId?: unknown };
      const c = byRef.get(Number(o.ref));
      if (!c) return [];
      byRef.delete(c.ref);
      return [{ ...c, title: o.title === undefined ? c.title : line(o.title, 160) || c.title, sectionId: o.sectionId === undefined ? c.sectionId : line(o.sectionId, 40) }];
    });
    if (!cards.length) throw httpError('A template needs at least one card');
  }
  // Cards in a removed section go to the first one.
  cards = cards.map((c) => (room.sections.some((s) => s.id === c.sectionId) ? c : { ...c, sectionId: room.sections[0]?.id ?? 'docs' }));
  const archived = patch.archived === undefined ? t.archived : patch.archived === true;
  await db.execute({
    sql: `UPDATE room_templates SET name = ?, description = ?, shared = ?, room = ?, cards = ?, archived_at = ${archived ? "COALESCE(archived_at, datetime('now'))" : 'NULL'}, updated_at = datetime('now') WHERE id = ?`,
    args: [name, patch.description === undefined ? t.description : line(patch.description, 200) || null, (patch.shared === undefined ? t.shared : patch.shared !== false) ? 1 : 0, JSON.stringify(room), JSON.stringify(cards), id],
  });
  if (cards !== t.cards) await dropUnusedFiles(db, t.cards, cards);
  return getTemplate(db, id, u);
}

// ---------------------------------------------------------------- building a room

export type CardSource = { from: 'template' } | { from: 'deal'; dealId: number };

/**
 * Adds these cards to a deal's room, copying files and linking library items. Returns how many were made and each
 * spec's new card id (by its ref); cards whose file is gone, or a second calculator or matrix, are skipped.
 */
export async function buildCards(db: Client, dealId: number, specs: TemplateCard[], src: CardSource, userId: number, sections: Section[]): Promise<{ count: number; refMap: Map<number, number> }> {
  const copyFile = async (id: number) => (src.from === 'template' ? copyLibraryFileToDeal(db, id, dealId, userId) : copyDealFileToDeal(db, src.dealId, id, dealId, userId));
  const refMap = new Map<number, number>();
  const made: Array<{ id: number; blocks: Block[]; kind?: string }> = [];
  let pos = 1;
  for (const c of specs) {
    let fileId: number | null = null;
    let url = c.url;
    const kind = c.kind;
    let libraryItemId = c.libraryItemId;
    if (libraryItemId && src.from === 'template') {
      // Linked to the library: the item's current file or address (an archived or deleted item falls back to the copy).
      try {
        const it = await getItem(db, libraryItemId);
        if (it.archived) throw new Error('archived');
        if (it.file) fileId = await copyLibraryFileToDeal(db, it.file.id, dealId, userId);
        else if (it.url) url = it.url;
      } catch {
        libraryItemId = null;
      }
    }
    if (!fileId && (c.kind === 'file' || c.kind === 'video')) {
      const own = c.fileId ?? null;
      if (own) {
        try {
          fileId = await copyFile(own);
        } catch {
          fileId = null;
        }
      }
      if (!fileId) continue; // the file is gone: nothing to show
    }
    const blocks = await withFiles(c.blocks, copyFile);
    const sectionId = sections.some((s) => s.id === c.sectionId) ? c.sectionId : sectionFor(kind);
    // One ROI calculator (and one decision matrix) a room.
    if (kind === 'matrix' && (made.some((m) => m.kind === 'matrix') || (await db.execute({ sql: "SELECT 1 FROM deal_resources WHERE deal_id = ? AND kind = 'matrix' AND deleted_at IS NULL", args: [dealId] })).rows.length)) continue;
    if (kind === 'calculator' && (made.some((m) => m.kind === 'calculator') || (await db.execute({ sql: "SELECT 1 FROM deal_resources WHERE deal_id = ? AND kind = 'calculator' AND deleted_at IS NULL", args: [dealId] })).rows.length)) continue;
    const meta = { roomNumbers: c.meta.roomNumbers, duration: c.meta.duration, recommended: c.meta.recommended, comments: c.meta.comments, icon: c.meta.icon, ...(kind === 'calculator' ? { lockPerf: c.meta.lockPerf === true, notify: c.meta.notify !== false } : {}) };
    const r = await db.execute({
      sql: `INSERT INTO deal_resources (deal_id, section_id, position, kind, title, description, hidden, allow_download, url, file_id, plan_id, page_id, meta, blocks, created_by, library_item_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?) RETURNING id`,
      args: [dealId, sectionId, pos++, kind, c.title, c.description, c.hidden ? 1 : 0, c.allowDownload ? 1 : 0, url, fileId, JSON.stringify(meta), JSON.stringify(blocks), userId, libraryItemId],
    });
    const id = Number(r.rows[0].id);
    refMap.set(c.ref, id);
    made.push({ id, blocks, kind });
  }
  // "Related" blocks point at the new cards.
  for (const m of made) {
    if (!m.blocks.some((b) => b.type === 'related')) continue;
    const blocks = m.blocks.map((b) => (b.type === 'related' ? { ...b, ids: b.ids.map((x) => refMap.get(x)).filter((x): x is number => !!x) } : b));
    await db.execute({ sql: 'UPDATE deal_resources SET blocks = ? WHERE id = ?', args: [JSON.stringify(blocks), m.id] });
  }
  return { count: made.length, refMap };
}

async function clearCards(db: Client, quoteId: number, dealId: number) {
  for (const r of await listResources(db, dealId)) await deleteResource(db, quoteId, r.id);
}

export async function getBuiltFrom(db: Client, dealId: number): Promise<BuiltFrom | null> {
  const r = await db.execute({ sql: 'SELECT built_from FROM deal_rooms WHERE deal_id = ?', args: [dealId] });
  const b = r.rows.length ? json<BuiltFrom | null>(r.rows[0].built_from, null) : null;
  return b && typeof b === 'object' && b.kind ? b : null;
}
async function setBuiltFrom(db: Client, dealId: number, b: BuiltFrom | null) {
  await db.execute({ sql: 'UPDATE deal_rooms SET built_from = ? WHERE deal_id = ?', args: [b ? JSON.stringify(b) : null, dealId] });
}
/** Ticks "Check the Your Team note", or closes the list. */
export async function patchBuiltFrom(db: Client, quoteId: number, patch: { noteChecked?: unknown; dismissed?: unknown }): Promise<BuiltFrom | null> {
  const d = await dealOfQuote(db, quoteId);
  const b = await getBuiltFrom(db, d.dealId);
  if (!b) return null;
  const next = { ...b, noteChecked: patch.noteChecked === undefined ? b.noteChecked : patch.noteChecked === true, dismissed: patch.dismissed === undefined ? b.dismissed : patch.dismissed === true };
  await setBuiltFrom(db, d.dealId, next);
  return next;
}

/**
 * A started room's style: a website room gets the pages, header and sections given (pointing at the new cards), or,
 * with none, its cards laid out on the standard pages. Sections from before are cleared either way.
 */
async function setUpStyle(db: Client, quoteId: number, dealId: number, customer: string, style: RoomStyle, from: { pages: RoomPage[]; site: SiteHeader | null; sections: TemplateSection[] } | null, refMap: Map<number, number>) {
  await db.execute({ sql: "UPDATE room_sections SET deleted_at = datetime('now') WHERE deal_id = ? AND deleted_at IS NULL", args: [dealId] });
  const pages = from && from.pages.length ? from.pages : null;
  const secs = pages ? from!.sections.filter((x) => pages.some((p) => p.id === x.pageId)) : [];
  if (secs.length) {
    const pos: Record<string, number> = {};
    await db.batch(
      secs.map((x) => ({
        sql: 'INSERT INTO room_sections (deal_id, page_id, position, type, title, hidden, body) VALUES (?, ?, ?, ?, ?, ?, ?)',
        args: [dealId, x.pageId, (pos[x.pageId] = (pos[x.pageId] ?? -1) + 1), x.type, x.title, x.hidden ? 1 : 0, JSON.stringify(remapBody(x.type, x.body, refMap))],
      })),
      'write',
    );
  }
  const room = await saveRoom(db, quoteId, { style, ...(pages ? { pages } : {}), ...(from?.site ? { site: from.site } : {}) });
  if (style === 'website' && !secs.length) await seedSite(db, dealId, room, customer);
}

/** Starts a deal room from a template (replacing whatever cards it has). */
export async function applyTemplate(db: Client, quoteId: number, templateId: number, u: Actor, styleIn?: unknown): Promise<{ cards: number }> {
  const t = await getTemplate(db, templateId, u);
  if (t.archived) throw httpError('That template was retired');
  const d = await dealOfQuote(db, quoteId);
  const cards = swapDeep(t.cards, '{customer}', d.customer || 'your team');
  await clearCards(db, quoteId, d.dealId);
  const settings: Partial<RoomSettings> = {
    tabName: t.room.tabName,
    heading: t.room.heading,
    note: t.room.note ? swapName(t.room.note, '{customer}', d.customer) : null,
    showBooking: t.room.showBooking,
    contactUserId: t.room.contactUserId ?? d.ownerId,
    team: t.room.team,
    sections: t.room.sections,
    novelty: t.room.novelty,
  };
  await saveRoom(db, quoteId, settings);
  const built = await buildCards(db, d.dealId, cards, { from: 'template' }, u.id, t.room.sections);
  const n = built.count;
  await setUpStyle(db, quoteId, d.dealId, d.customer, isStyle(styleIn) ? styleIn : t.room.style, t.room.siteSections.length ? { pages: t.room.pages, site: t.room.site, sections: t.room.siteSections } : null, built.refMap);
  await db.execute({ sql: 'UPDATE room_templates SET used = used + 1 WHERE id = ?', args: [templateId] });
  await setBuiltFrom(db, d.dealId, { kind: 'template', name: t.name, templateId, at: new Date().toISOString(), noteChecked: !settings.note, dismissed: false });
  return { cards: n };
}

export interface CopyInput {
  /** The other deal (its quote id). */
  fromQuoteId?: unknown;
  /** The cards to bring (all when omitted). */
  cardIds?: unknown;
  sections?: unknown;
  team?: unknown;
  cardSettings?: unknown;
  novelty?: unknown;
  /** 'website' | 'classic' (else the other room's). */
  style?: unknown;
}

/** Starts a deal room from another deal's room (replacing whatever cards it has). */
export async function copyRoom(db: Client, quoteId: number, input: CopyInput, u: Actor): Promise<{ cards: number }> {
  const fromQuote = Number(input.fromQuoteId);
  if (!Number.isInteger(fromQuote) || fromQuote === quoteId) throw httpError('Pick another deal');
  const from = await dealOfQuote(db, fromQuote);
  const d = await dealOfQuote(db, quoteId);
  if (from.dealId === d.dealId) throw httpError('Pick another deal');
  const fromRoom = await getRoom(db, from.dealId, from.ownerId);
  const here = await getRoom(db, d.dealId, d.ownerId);
  const keep = Array.isArray(input.cardIds) ? new Set(input.cardIds.map(Number)) : null;
  const withSettings = input.cardSettings === true;
  const src = (await listResources(db, from.dealId)).filter((r) => !keep || keep.has(r.id));
  if (!src.length) throw httpError('Pick at least one card');
  const cards: TemplateCard[] = src.map((r) => {
    const slot = SLOT_KINDS.includes(r.kind);
    return swapDeep(
      {
        ref: r.id,
        kind: r.kind,
        sectionId: r.sectionId,
        title: r.title,
        description: r.description,
        hidden: withSettings ? r.hidden : false,
        allowDownload: withSettings ? r.allowDownload : true,
        url: r.url,
        fileId: r.file?.id ?? null,
        fileName: r.file?.name ?? null,
        libraryItemId: r.libraryItemId ?? null,
        slot,
        meta: { roomNumbers: r.roomNumbers, duration: r.duration, recommended: withSettings ? r.recommended : false, comments: withSettings ? r.comments : true, icon: r.icon, ...(r.calc && withSettings ? r.calc : {}) },
        blocks: slot && r.kind === 'floorplan' ? [] : r.blocks,
      },
      from.customer,
      d.customer,
    );
  });
  await clearCards(db, quoteId, d.dealId);
  const sections = input.sections === false ? here.sections : fromRoom.sections;
  const team = input.team !== false;
  const contact = here.contactUserId ?? d.ownerId;
  await saveRoom(db, quoteId, {
    sections,
    novelty: input.novelty === undefined ? fromRoom.novelty : input.novelty === true,
    ...(team
      ? {
          heading: swapName(fromRoom.heading, from.customer, d.customer),
          note: fromRoom.note ? swapName(fromRoom.note, from.customer, d.customer) : null,
          tabName: fromRoom.tabName,
          contactUserId: contact,
          team: [...(fromRoom.contactUserId && fromRoom.contactUserId !== contact ? [{ userId: fromRoom.contactUserId, line: null }] : []), ...fromRoom.team.filter((t) => t.userId !== contact)],
        }
      : {}),
  });
  // (Library cards in a copy keep the other deal's file, the same content, and stay linked to their item.)
  const built = await buildCards(db, d.dealId, cards, { from: 'deal', dealId: from.dealId }, u.id, sections);
  const n = built.count;
  const theirs = await listSections(db, from.dealId);
  await setUpStyle(
    db,
    quoteId,
    d.dealId,
    d.customer,
    isStyle(input.style) ? input.style : fromRoom.style,
    theirs.length ? { pages: fromRoom.pages, site: swapDeep(fromRoom.site, from.customer, '{customer}'), sections: theirs.map((x) => swapDeep({ pageId: x.pageId, type: x.type, title: x.title, hidden: x.hidden, body: x.body }, from.customer, '{customer}')) } : null,
    built.refMap,
  );
  const note = team ? fromRoom.note : here.note;
  await setBuiltFrom(db, d.dealId, { kind: 'copy', name: from.customer, templateId: null, at: new Date().toISOString(), noteChecked: !note, dismissed: false });
  return { cards: n };
}

/** "Start blank": the standard sections, and the starting choice doesn't show again. */
export async function startBlank(db: Client, quoteId: number, styleIn?: unknown): Promise<void> {
  const d = await dealOfQuote(db, quoteId);
  await saveRoom(db, quoteId, {});
  const style = isStyle(styleIn) ? styleIn : 'website';
  await setUpStyle(db, quoteId, d.dealId, d.customer, style, null, new Map());
  // A new website room starts with a mutual action plan to fill in, after the welcome.
  if (style === 'website') {
    const secs = await listSections(db, d.dealId);
    const welcome = secs.find((x) => x.type === 'welcome');
    if (welcome && !secs.some((x) => x.type === 'plan')) await insertSection(db, quoteId, { pageId: welcome.pageId, type: 'plan', after: welcome.id }, null);
  }
  await setBuiltFrom(db, d.dealId, { kind: 'blank', name: null, templateId: null, at: new Date().toISOString(), noteChecked: true, dismissed: true });
}

// ---------------------------------------------------------------- other deals' rooms

export interface RoomSource {
  quoteId: number;
  dealId: number;
  customer: string;
  ownerId: number | null;
  ownerName: string | null;
  cards: number;
  /** How often its prospects opened it. */
  opens: number;
  status: string;
}

/** Deals with cards in their room (not this one), most used first. */
export async function roomSources(db: Client, quoteId: number): Promise<RoomSource[]> {
  const d = await dealOfQuote(db, quoteId);
  const r = await db.execute({
    sql: `SELECT d.id AS deal_id, (SELECT MIN(id) FROM quotes q WHERE q.deal_id = d.id) AS quote_id, d.customer_name, d.owner_id, d.status, u.name AS owner_name,
            (SELECT COUNT(*) FROM deal_resources r WHERE r.deal_id = d.id AND r.deleted_at IS NULL) AS cards,
            (SELECT COUNT(*) FROM resource_events e WHERE e.deal_id = d.id AND e.kind = 'open') AS opens
          FROM deals d LEFT JOIN users u ON u.id = d.owner_id
          WHERE d.id <> ? AND EXISTS (SELECT 1 FROM deal_resources r WHERE r.deal_id = d.id AND r.deleted_at IS NULL)
          ORDER BY opens DESC, d.updated_at DESC LIMIT 200`,
    args: [d.dealId],
  });
  return r.rows
    .filter((x) => x.quote_id != null)
    .map((x) => ({ quoteId: Number(x.quote_id), dealId: Number(x.deal_id), customer: String(x.customer_name ?? ''), ownerId: x.owner_id == null ? null : Number(x.owner_id), ownerName: x.owner_name == null ? null : String(x.owner_name), cards: Number(x.cards), opens: Number(x.opens), status: String(x.status ?? '') }));
}
