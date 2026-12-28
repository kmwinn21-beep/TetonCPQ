/**
 * The content library: decks, case studies, videos and links anyone can add to their deal rooms. Each item knows the
 * deal rooms that use (or used) it and how those deals turned out (won, lost, open; "no decision" and duplicates are
 * left out of won/lost), counted two ways: every deal room it was added to, and only those where someone on the
 * prospect's side opened it. Deal room cards added from the library, or saved to it, keep a link to their item.
 */
import type { Client, Row } from '@libsql/client';
import { addResource, dealOfQuote, listResources } from './dealRooms';
import { deleteFile } from './storedFiles';
import { copyDealFileToLibrary, copyLibraryFileToDeal, libraryFileInfo } from './libraryFiles';
import { embedOf, safeUrl } from '@/lib/resources/model';
import { embedFromInput, embedInput, isEmbedCode, isFramedEmbed, webEmbed } from '@/lib/resources/embed';
import {
  cleanTags,
  emptyTally,
  libraryKind,
  type LibraryCategory,
  type LibraryItem,
  type LibraryItemDetail,
  type LibraryKind,
  type LibraryProduct,
  type LibraryUse,
  type LibraryVersion,
  type Outcome,
} from './libraryModel';

const httpError = (message: string, status = 400) => Object.assign(new Error(message), { status });
const line = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const json = <T,>(v: unknown, fb: T): T => {
  try {
    return v == null ? fb : (JSON.parse(String(v)) as T);
  } catch {
    return fb;
  }
};
const product = (v: unknown): LibraryProduct | null => (v === 'rm' || v === 'ecall' || v === 'both' ? v : null);

/** How a deal turned out, from its status and (when archived) why. */
export function outcomeOf(status: unknown, reason: unknown): Outcome {
  if (status === 'won' || reason === 'won') return 'won';
  if (status === 'lost' || reason === 'lost') return 'lost';
  if (reason === 'no_decision' || reason === 'duplicate' || reason === 'other') return 'nd';
  return 'open';
}

// ---------------------------------------------------------------- categories

export async function listCategories(db: Client): Promise<LibraryCategory[]> {
  const r = await db.execute(`SELECT c.*, (SELECT COUNT(*) FROM library_items i WHERE i.category_id = c.id AND i.archived_at IS NULL) AS n FROM library_categories c ORDER BY c.position, c.id`);
  return r.rows.map((x) => ({ id: Number(x.id), name: String(x.name), position: Number(x.position), count: Number(x.n) }));
}

export async function addCategory(db: Client, name: unknown): Promise<LibraryCategory[]> {
  const n = line(name, 60);
  if (!n) throw httpError('Name the category');
  const all = await listCategories(db);
  if (all.some((c) => c.name.toLowerCase() === n.toLowerCase())) throw httpError(`There’s already a “${n}” category`);
  await db.execute({ sql: 'INSERT INTO library_categories (name, position) VALUES (?, ?)', args: [n, (all[all.length - 1]?.position ?? 0) + 1] });
  return listCategories(db);
}

export async function renameCategory(db: Client, id: number, name: unknown): Promise<LibraryCategory[]> {
  const n = line(name, 60);
  if (!n) throw httpError('Name the category');
  const all = await listCategories(db);
  if (!all.some((c) => c.id === id)) throw httpError('Category not found', 404);
  if (all.some((c) => c.id !== id && c.name.toLowerCase() === n.toLowerCase())) throw httpError(`There’s already a “${n}” category`);
  await db.execute({ sql: 'UPDATE library_categories SET name = ? WHERE id = ?', args: [n, id] });
  return listCategories(db);
}

export async function reorderCategories(db: Client, ids: unknown): Promise<LibraryCategory[]> {
  const all = await listCategories(db);
  const order = (Array.isArray(ids) ? ids : []).map(Number).filter((id) => all.some((c) => c.id === id));
  const rest = all.filter((c) => !order.includes(c.id)).map((c) => c.id);
  const stmts = [...order, ...rest].map((id, i) => ({ sql: 'UPDATE library_categories SET position = ? WHERE id = ?', args: [i + 1, id] }));
  if (stmts.length) await db.batch(stmts, 'write');
  return listCategories(db);
}

/** Deletes a category; its items move to another one (required when it has any). */
export async function deleteCategory(db: Client, id: number, moveTo: unknown): Promise<LibraryCategory[]> {
  const all = await listCategories(db);
  const c = all.find((x) => x.id === id);
  if (!c) throw httpError('Category not found', 404);
  const used = Number((await db.execute({ sql: 'SELECT COUNT(*) AS n FROM library_items WHERE category_id = ?', args: [id] })).rows[0].n);
  const to = Number(moveTo);
  if (used && !all.some((x) => x.id === to && x.id !== id)) throw httpError('Pick a category to move its items to');
  await db.batch(
    [
      ...(used ? [{ sql: 'UPDATE library_items SET category_id = ? WHERE category_id = ?', args: [to, id] }] : []),
      { sql: 'DELETE FROM library_categories WHERE id = ?', args: [id] },
    ],
    'write',
  );
  return listCategories(db);
}

async function categoryFor(db: Client, v: unknown, kind: LibraryKind, isDeck = false): Promise<number | null> {
  const all = await listCategories(db);
  const want = Number(v);
  if (all.some((c) => c.id === want)) return want;
  const guess = kind === 'link' ? 'Links' : kind === 'video' || (kind === 'embed' && !isDeck) ? 'Videos' : 'Decks & documents';
  return (all.find((c) => c.name === guess) ?? all[0])?.id ?? null;
}

// ---------------------------------------------------------------- items

const SELECT_ITEMS = `SELECT i.*, c.name AS category_name, u.name AS created_by_name, f.name AS f_name, f.mime AS f_mime, f.size AS f_size
  FROM library_items i LEFT JOIN library_categories c ON c.id = i.category_id LEFT JOIN users u ON u.id = i.created_by LEFT JOIN library_files f ON f.id = i.file_id`;

const toItem = (x: Row): LibraryItem => {
  const url = x.url == null ? null : String(x.url);
  return {
    id: Number(x.id),
    kind: String(x.kind) as LibraryKind,
    title: String(x.title),
    categoryId: x.category_id == null ? null : Number(x.category_id),
    categoryName: x.category_name == null ? null : String(x.category_name),
    product: product(x.product),
    tags: cleanTags(json(x.tags, [])),
    url,
    provider: String(x.kind) === 'embed' ? embedOf(url)?.provider ?? null : null,
    file: x.file_id == null || x.f_name == null ? null : { id: Number(x.file_id), name: String(x.f_name), mime: String(x.f_mime), size: Number(x.f_size) },
    createdBy: x.created_by_name == null ? null : String(x.created_by_name),
    createdAt: String(x.created_at),
    updatedAt: String(x.updated_at),
    archived: x.archived_at != null,
    added: emptyTally(),
    opened: emptyTally(),
    dealNames: [],
  };
};

/** Every use of library items in deal rooms (one per item and deal: the live card if there is one), with outcomes and prospect opens. */
async function usesOf(db: Client, itemId?: number): Promise<Map<number, LibraryUse[]>> {
  const r = await db.execute({
    sql: `SELECT r.id, r.library_item_id, r.deal_id, r.created_at, r.deleted_at, cu.name AS added_by, d.customer_name, d.status, d.archive_reason, d.archived_at, d.updated_at AS deal_updated,
                 ou.name AS owner_name, (SELECT q.id FROM quotes q WHERE q.deal_id = d.id ORDER BY q.id LIMIT 1) AS quote_id
          FROM deal_resources r JOIN deals d ON d.id = r.deal_id LEFT JOIN users ou ON ou.id = d.owner_id LEFT JOIN users cu ON cu.id = r.created_by
          WHERE r.library_item_id IS NOT NULL${itemId ? ' AND r.library_item_id = ?' : ''} ORDER BY r.id`,
    args: itemId ? [itemId] : [],
  });
  const ids = r.rows.map((x) => Number(x.id));
  const seen = new Map<number, { people: number; seconds: number }>();
  for (let i = 0; i < ids.length; i += 400) {
    const part = ids.slice(i, i + 400);
    const ev = await db.execute({
      sql: `SELECT resource_id, COUNT(DISTINCT email) AS people, SUM(CASE WHEN kind = 'time' THEN value ELSE 0 END) AS secs FROM resource_events WHERE target = 'item' AND resource_id IN (${part.map(() => '?').join(',')}) GROUP BY resource_id`,
      args: part,
    });
    for (const e of ev.rows) seen.set(Number(e.resource_id), { people: Number(e.people), seconds: Math.round(Number(e.secs) || 0) });
  }
  const out = new Map<number, LibraryUse[]>();
  for (const x of r.rows) {
    const item = Number(x.library_item_id);
    const list = out.get(item) ?? [];
    const outcome = outcomeOf(x.status, x.archive_reason);
    const s = seen.get(Number(x.id)) ?? { people: 0, seconds: 0 };
    const use: LibraryUse = {
      resourceId: Number(x.id),
      dealId: Number(x.deal_id),
      quoteId: x.quote_id == null ? null : Number(x.quote_id),
      dealName: String(x.customer_name ?? ''),
      ownerName: x.owner_name == null ? null : String(x.owner_name),
      addedAt: String(x.created_at),
      addedBy: x.added_by == null ? null : String(x.added_by),
      removedAt: x.deleted_at == null ? null : String(x.deleted_at),
      outcome,
      outcomeAt: x.archived_at != null ? String(x.archived_at) : outcome === 'won' || outcome === 'lost' ? String(x.deal_updated) : null,
      openedBy: s.people,
      seconds: s.seconds,
    };
    // One row per deal: a live card wins over a removed one; opens add up.
    const same = list.find((u) => u.dealId === use.dealId);
    if (!same) list.push(use);
    else {
      same.openedBy = Math.max(same.openedBy, use.openedBy);
      same.seconds += use.seconds;
      if (same.removedAt && !use.removedAt) Object.assign(same, { resourceId: use.resourceId, addedAt: use.addedAt, addedBy: use.addedBy, removedAt: null });
    }
    out.set(item, list);
  }
  return out;
}

function tallyInto(it: LibraryItem, uses: LibraryUse[]) {
  for (const u of uses) {
    it.added.rooms++;
    it.added[u.outcome]++;
    if (u.openedBy > 0) {
      it.opened.rooms++;
      it.opened[u.outcome]++;
    }
  }
  it.dealNames = [...new Set(uses.map((u) => u.dealName))];
}

export async function listItems(db: Client, opts: { archived?: boolean } = {}): Promise<LibraryItem[]> {
  const r = await db.execute(`${SELECT_ITEMS} WHERE i.archived_at IS ${opts.archived ? 'NOT ' : ''}NULL ORDER BY i.id DESC`);
  const uses = await usesOf(db);
  return r.rows.map((x) => {
    const it = toItem(x);
    tallyInto(it, uses.get(it.id) ?? []);
    return it;
  });
}

export async function getItem(db: Client, id: number): Promise<LibraryItemDetail> {
  const r = await db.execute({ sql: `${SELECT_ITEMS} WHERE i.id = ?`, args: [id] });
  if (!r.rows.length) throw httpError('Not in the library', 404);
  const it = toItem(r.rows[0]);
  const uses = (await usesOf(db, id)).get(id) ?? [];
  tallyInto(it, uses);
  const v = await db.execute({
    sql: 'SELECT v.*, f.name, f.size, u.name AS by_name FROM library_versions v JOIN library_files f ON f.id = v.file_id LEFT JOIN users u ON u.id = v.replaced_by WHERE v.item_id = ? ORDER BY v.id DESC',
    args: [id],
  });
  const versions: LibraryVersion[] = v.rows.map((x) => ({ fileName: String(x.name), size: Number(x.size), mode: x.mode === 'new' ? 'new' : 'everywhere', replacedAt: String(x.replaced_at), replacedBy: x.by_name == null ? null : String(x.by_name) }));
  const order: Record<Outcome, number> = { open: 0, won: 1, lost: 2, nd: 3 };
  uses.sort((a, b) => order[a.outcome] - order[b.outcome] || b.addedAt.localeCompare(a.addedAt));
  return { ...it, uses, versions };
}

export interface ItemInput {
  kind?: unknown;
  title?: unknown;
  categoryId?: unknown;
  product?: unknown;
  tags?: unknown;
  url?: unknown;
  /** A library file (uploaded to the library). */
  fileId?: unknown;
}

/** Adds an item: an uploaded library file, or a link / video address. */
export async function createItem(db: Client, input: ItemInput, userId: number): Promise<LibraryItemDetail> {
  let kind: LibraryKind;
  let url: string | null = null;
  let fileId: number | null = null;
  let title = line(input.title, 160);
  let isDeck = false;
  if (input.fileId != null) {
    const f = await libraryFileInfo(db, Number(input.fileId));
    if (!f.complete) throw httpError('The file is still uploading');
    fileId = f.id;
    kind = f.mime.startsWith('video/') ? 'video' : 'file';
    title ||= f.name.replace(/\.[a-z0-9]{1,6}$/i, '').replace(/[_-]+/g, ' ').trim();
  } else {
    const raw = String(input.url ?? '');
    // A deal room card saved as an embed keeps being one (its address already passed the embed check).
    const e = embedFromInput(raw) ?? (input.kind === 'embed' ? webEmbed(raw) : null);
    const asEmbed = e ? safeUrl(embedInput(raw)) : null;
    if (!e && isEmbedCode(raw)) throw httpError('That embed code’s address can’t be shown inside a deal room (it needs a public https address)');
    if (e && input.kind !== 'link') {
      kind = 'embed';
      url = asEmbed;
      // Decks and other sites' pages go under Decks & documents, as they do in a deal room.
      isDeck = isFramedEmbed(e);
    } else {
      url = safeUrl(raw);
      if (!url) throw httpError('Enter a web address');
      kind = 'link';
    }
    title ||= kind === 'embed' ? (e?.provider === 'web' ? e.host ?? 'Embed' : isDeck ? 'Deck' : 'Video') : new URL(url!).hostname.replace(/^www\./, '');
  }
  const r = await db.execute({
    sql: 'INSERT INTO library_items (kind, title, category_id, product, tags, url, file_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
    args: [kind, title, await categoryFor(db, input.categoryId, kind, isDeck), product(input.product), JSON.stringify(cleanTags(input.tags)), url, fileId, userId],
  });
  return getItem(db, Number(r.rows[0].id));
}

/** Changes an item's title, category, product or tags. */
export async function updateItem(db: Client, id: number, input: ItemInput): Promise<LibraryItemDetail> {
  const cur = await getItem(db, id);
  const cats = await listCategories(db);
  const cat = input.categoryId === undefined ? cur.categoryId : cats.some((c) => c.id === Number(input.categoryId)) ? Number(input.categoryId) : cur.categoryId;
  await db.execute({
    sql: "UPDATE library_items SET title = ?, category_id = ?, product = ?, tags = ?, updated_at = datetime('now') WHERE id = ?",
    args: [
      input.title === undefined ? cur.title : line(input.title, 160) || cur.title,
      cat,
      input.product === undefined ? cur.product : product(input.product),
      JSON.stringify(input.tags === undefined ? cur.tags : cleanTags(input.tags)),
      id,
    ],
  });
  return getItem(db, id);
}

export async function archiveItem(db: Client, id: number, archived: boolean): Promise<LibraryItemDetail> {
  await getItem(db, id);
  await db.execute({ sql: `UPDATE library_items SET archived_at = ${archived ? "datetime('now')" : 'NULL'} WHERE id = ?`, args: [id] });
  return getItem(db, id);
}

/**
 * Replaces an item's file. "everywhere": the open deal rooms using it show the new file too (won, lost and closed deals
 * keep the file they had); "new": only deal rooms that add it from now on. The old file is kept as a version.
 */
export async function replaceItemFile(db: Client, id: number, newFileId: unknown, mode: 'everywhere' | 'new', userId: number): Promise<LibraryItemDetail> {
  const cur = await getItem(db, id);
  if (!cur.file) throw httpError('Only uploaded files can be replaced');
  const f = await libraryFileInfo(db, Number(newFileId));
  if (!f.complete) throw httpError('The file is still uploading');
  if (f.mime.startsWith('video/') !== (cur.kind === 'video')) throw httpError(cur.kind === 'video' ? 'Replace a video with a video' : 'Replace a document with a document');
  await db.execute({ sql: 'INSERT INTO library_versions (item_id, file_id, mode, replaced_by) VALUES (?, ?, ?, ?)', args: [id, cur.file.id, mode, userId] });
  await db.execute({ sql: "UPDATE library_items SET file_id = ?, updated_at = datetime('now') WHERE id = ?", args: [f.id, id] });
  if (mode === 'everywhere') {
    for (const u of cur.uses.filter((x) => x.outcome === 'open' && !x.removedAt)) {
      const r = await db.execute({ sql: 'SELECT r.file_id, d.archived_at FROM deal_resources r JOIN deals d ON d.id = r.deal_id WHERE r.id = ?', args: [u.resourceId] });
      if (!r.rows.length || r.rows[0].archived_at != null) continue;
      const fresh = await copyLibraryFileToDeal(db, f.id, u.dealId, userId);
      await db.execute({ sql: "UPDATE deal_resources SET file_id = ?, updated_at = datetime('now') WHERE id = ?", args: [fresh, u.resourceId] });
      if (r.rows[0].file_id != null) await deleteFile(db, u.dealId, Number(r.rows[0].file_id)).catch(() => {});
    }
  }
  return getItem(db, id);
}

// ---------------------------------------------------------------- deal rooms

/** Adds library items to a deal room as cards (skipping ones already in it), linked to their items. */
export async function addItemsToDeal(db: Client, quoteId: number, ids: unknown, sectionId: unknown, userId: number): Promise<{ added: number[]; skipped: number }> {
  const d = await dealOfQuote(db, quoteId);
  const live = await db.execute({ sql: 'SELECT library_item_id FROM deal_resources WHERE deal_id = ? AND deleted_at IS NULL AND library_item_id IS NOT NULL', args: [d.dealId] });
  const have = new Set(live.rows.map((x) => Number(x.library_item_id)));
  const added: number[] = [];
  let skipped = 0;
  for (const raw of (Array.isArray(ids) ? ids : []).slice(0, 40)) {
    const id = Number(raw);
    if (have.has(id)) {
      skipped++;
      continue;
    }
    const it = await getItem(db, id);
    if (it.archived) throw httpError(`“${it.title}” was archived`);
    const base = { kind: it.kind, title: it.title, sectionId: sectionId ?? undefined };
    const r = it.file
      ? await addResource(db, quoteId, { ...base, fileId: await copyLibraryFileToDeal(db, it.file.id, d.dealId, userId) }, userId)
      : await addResource(db, quoteId, { ...base, url: it.url }, userId, { webEmbed: it.kind === 'embed' });
    await db.execute({ sql: 'UPDATE deal_resources SET library_item_id = ? WHERE id = ?', args: [id, r.id] });
    have.add(id);
    added.push(r.id);
  }
  return { added, skipped };
}

/** A deal room card's library item, if any (null for cards not from or saved to the library). */
export async function libraryLinks(db: Client, dealId: number): Promise<Record<number, number>> {
  const r = await db.execute({ sql: 'SELECT id, library_item_id FROM deal_resources WHERE deal_id = ? AND deleted_at IS NULL AND library_item_id IS NOT NULL', args: [dealId] });
  return Object.fromEntries(r.rows.map((x) => [Number(x.id), Number(x.library_item_id)]));
}

/** The library item a deal room card duplicates (same file name and size, or the same address), if there is one. */
export async function duplicateOf(db: Client, quoteId: number, resourceId: number): Promise<LibraryItem | null> {
  const d = await dealOfQuote(db, quoteId);
  const r = (await listResources(db, d.dealId)).find((x) => x.id === resourceId);
  if (!r) throw httpError('Resource not found', 404);
  const items = await listItems(db);
  return (
    items.find((it) =>
      r.file ? !!it.file && it.file.name.toLowerCase() === r.file.name.toLowerCase() && it.file.size === r.file.size : !!r.url && !!it.url && it.url.replace(/\/+$/, '') === r.url.replace(/\/+$/, ''),
    ) ?? null
  );
}

/** Saves a deal room card to the library (a copy of its file, or its address) and links the card to the new item. */
export async function saveResourceToLibrary(db: Client, quoteId: number, resourceId: number, input: ItemInput, userId: number): Promise<LibraryItemDetail> {
  const d = await dealOfQuote(db, quoteId);
  const r = (await listResources(db, d.dealId)).find((x) => x.id === resourceId);
  if (!r) throw httpError('Resource not found', 404);
  if (!libraryKind(r.kind)) throw httpError('Floor plans and one pagers belong to their deal, so they aren’t saved to the library');
  const it = r.file
    ? await createItem(db, { ...input, title: input.title ?? r.title, fileId: await copyDealFileToLibrary(db, d.dealId, r.file.id, userId) }, userId)
    : await createItem(db, { ...input, title: input.title ?? r.title, url: r.url, kind: r.kind }, userId);
  await db.execute({ sql: 'UPDATE deal_resources SET library_item_id = ? WHERE id = ?', args: [it.id, resourceId] });
  return getItem(db, it.id);
}

/** Links a deal room card to an item that's already in the library (instead of saving a duplicate). */
export async function linkResource(db: Client, quoteId: number, resourceId: number, itemId: number): Promise<void> {
  const d = await dealOfQuote(db, quoteId);
  if (!(await listResources(db, d.dealId)).some((x) => x.id === resourceId)) throw httpError('Resource not found', 404);
  await getItem(db, itemId);
  await db.execute({ sql: 'UPDATE deal_resources SET library_item_id = ? WHERE id = ?', args: [itemId, resourceId] });
}

// ---------------------------------------------------------------- "Save to the library?"

export async function promptOn(db: Client, userId: number): Promise<boolean> {
  const r = await db.execute({ sql: 'SELECT library_prompt FROM users WHERE id = ?', args: [userId] });
  return r.rows.length ? Number(r.rows[0].library_prompt) !== 0 : true;
}
export async function setPrompt(db: Client, userId: number, on: boolean): Promise<void> {
  await db.execute({ sql: 'UPDATE users SET library_prompt = ? WHERE id = ?', args: [on ? 1 : 0, userId] });
}
