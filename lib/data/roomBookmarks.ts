/**
 * A prospect's bookmarks in a website deal room: whole sections ('s') and single cards inside a section ('c'). They
 * see them on their Bookmarks tab; the deal's owner hears about them:
 * - in-app: one notification per person per hour (later bookmarks in that hour join it),
 * - by email (Templates → Emails › "Prospect bookmarks"): held 10 minutes, and each new bookmark in that time joins
 *   the same email, never more than an hour from the first. Resend holds the scheduled email; a newer batch cancels
 *   and replaces it (the same way the team's replies to prospects are batched).
 * The deal's own team can bookmark in a preview, for themselves: they aren't counted or notified.
 */
import type { Client } from '@libsql/client';
import { mailer } from '@/lib/email/send';
import { emailConfig } from '@/lib/email/registry';
import { bookmarksEmail } from '@/lib/email/templates';
import type { PublicLink } from './shareLinks';

export type BookmarkKind = 's' | 'c';
export interface Bookmark {
  kind: BookmarkKind;
  /** The section, or the card. */
  id: number;
  /** Where it was saved (a card's section; a section's own id). */
  sectionId: number | null;
  createdAt: string;
}
/** A bookmark with what it's on, for the team's views. */
export interface NamedBookmark extends Bookmark {
  bookmarkId: number;
  email: string;
  name: string | null;
  /** The section's or card's title now. */
  title: string;
  /** For a card: the section it was saved in. For a section: its type. */
  where: string | null;
  /** A card's kind (file, link…), or 'section'. */
  type: string;
}

export const HOLD_MS = 10 * 60_000;
export const MAX_HOLD_MS = 60 * 60_000;
/** One in-app notification gathers a person's bookmarks for this long. */
export const BATCH_MS = 60 * 60_000;

const httpError = (message: string, status: number) => Object.assign(new Error(message), { status });
const sqlTime = (d: Date) => d.toISOString().replace('T', ' ').slice(0, 19);
const parseTime = (s: string) => new Date(s.includes('T') ? s : `${s.replace(' ', 'T')}Z`);

/** This person's bookmarks on the deal, newest first. */
export async function listBookmarks(db: Client, dealId: number, email: string): Promise<Bookmark[]> {
  const r = await db.execute({ sql: 'SELECT kind, target_id, section_id, created_at FROM room_bookmarks WHERE deal_id = ? AND email = ? AND removed_at IS NULL ORDER BY created_at DESC, id DESC', args: [dealId, email.trim().toLowerCase()] });
  return r.rows.map((x) => ({ kind: x.kind === 'c' ? 'c' : 's', id: Number(x.target_id), sectionId: x.section_id == null ? null : Number(x.section_id), createdAt: String(x.created_at) }));
}

/**
 * Bookmarks a section or a card (in a section of this deal's room), or takes it off. The section has to be this
 * deal's and not deleted; a card has to be in it. Tells the owner about new ones (not for the deal's own team).
 */
export async function setBookmark(
  db: Client,
  l: PublicLink,
  who: { email: string; name?: string | null; team: boolean },
  input: { kind?: unknown; id?: unknown; sectionId?: unknown; on?: unknown },
  opts: { baseUrl: string; now?: Date },
): Promise<Bookmark[]> {
  const now = opts.now ?? new Date();
  const email = who.email.trim().toLowerCase();
  const kind: BookmarkKind = input.kind === 'c' ? 'c' : 's';
  const id = Math.round(Number(input.id));
  const sectionId = kind === 's' ? id : Math.round(Number(input.sectionId));
  if (!(id > 0) || !(sectionId > 0)) throw httpError('Pick something to bookmark', 400);
  const sec = await db.execute({ sql: 'SELECT body FROM room_sections WHERE id = ? AND deal_id = ? AND deleted_at IS NULL', args: [sectionId, l.dealId] });
  if (!sec.rows.length) throw httpError('That section isn’t in this deal room', 404);
  if (kind === 'c') {
    let ids: number[] = [];
    try {
      const b = JSON.parse(String(sec.rows[0].body)) as { resourceIds?: unknown[] };
      ids = (b.resourceIds ?? []).map(Number);
    } catch {}
    const card = await db.execute({ sql: 'SELECT 1 FROM deal_resources WHERE id = ? AND deal_id = ? AND deleted_at IS NULL', args: [id, l.dealId] });
    if (!card.rows.length || !ids.includes(id)) throw httpError('That isn’t in this section', 404);
  }
  const name = who.name || l.people.find((p) => p.email === email)?.name || l.team.find((t) => t.email === email)?.name || null;
  const cur = await db.execute({ sql: 'SELECT id, removed_at, mail_at FROM room_bookmarks WHERE deal_id = ? AND email = ? AND kind = ? AND target_id = ?', args: [l.dealId, email, kind, id] });
  const row = cur.rows[0];
  const team = who.team ? 1 : 0;
  if (input.on === false) {
    if (row && row.removed_at == null) {
      await db.execute({ sql: 'UPDATE room_bookmarks SET removed_at = ? WHERE id = ?', args: [sqlTime(now), Number(row.id)] });
      // Still waiting in the owner's email: send that email again without it.
      if (!team && row.mail_at != null && parseTime(String(row.mail_at)).getTime() > now.getTime()) await tellOwner(() => rescheduleMail(db, l, email, opts.baseUrl, now));
    }
    return listBookmarks(db, l.dealId, email);
  }
  if (row && row.removed_at == null) return listBookmarks(db, l.dealId, email);
  let bid: number;
  if (row) {
    await db.execute({ sql: 'UPDATE room_bookmarks SET removed_at = NULL, created_at = ?, section_id = ?, link_id = ?, name = ?, mail_id = NULL, mail_at = NULL WHERE id = ?', args: [sqlTime(now), sectionId, l.id, name, Number(row.id)] });
    bid = Number(row.id);
  } else {
    const r = await db.execute({ sql: 'INSERT INTO room_bookmarks (deal_id, link_id, email, name, kind, target_id, section_id, team, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id', args: [l.dealId, l.id, email, name, kind, id, sectionId, team, sqlTime(now)] });
    bid = Number(r.rows[0].id);
  }
  if (!team && l.ownerId != null) await tellOwner(() => notifyOwner(db, l, email, bid, opts.baseUrl, now));
  return listBookmarks(db, l.dealId, email);
}

/**
 * Telling the owner (the in-app notification, the email) never undoes the bookmark: the prospect's save stands even
 * when the email service refuses (it's logged instead).
 */
async function tellOwner(f: () => Promise<void>) {
  try {
    await f();
  } catch (e) {
    console.error('[bookmarks] couldn’t tell the owner', e);
  }
}

async function notifyOwner(db: Client, l: PublicLink, email: string, bid: number, baseUrl: string, now: Date) {
  if (l.ownerId == null) return;
  {
    // In-app: joins this person's notification from the last hour, if it's still unread; else a new one.
    const open = await db.execute({
      sql: `SELECT n.id FROM user_notifications n JOIN room_bookmarks b ON b.id = n.task_id
            WHERE n.user_id = ? AND n.deal_id = ? AND n.kind = 'prospect_bookmark' AND n.read_at IS NULL AND b.email = ? AND n.created_at > ? LIMIT 1`,
      args: [l.ownerId, l.dealId, email, sqlTime(new Date(now.getTime() - BATCH_MS))],
    });
    if (!open.rows.length) await db.execute({ sql: "INSERT OR IGNORE INTO user_notifications (user_id, deal_id, kind, task_id, created_at) VALUES (?, ?, 'prospect_bookmark', ?, ?)", args: [l.ownerId, l.dealId, bid, sqlTime(now)] });
    await rescheduleMail(db, l, email, baseUrl, now);
  }
}

/** Bookmarks with what they're on (sections and cards that still exist), newest first. */
export async function namedBookmarks(db: Client, dealId: number, where: { email?: string; since?: string; until?: string; ids?: number[] } = {}): Promise<NamedBookmark[]> {
  const conds = ['b.deal_id = ?', 'b.removed_at IS NULL', 'b.team = 0'];
  const args: Array<string | number> = [dealId];
  if (where.email) (conds.push('b.email = ?'), args.push(where.email));
  if (where.since) (conds.push('b.created_at >= ?'), args.push(where.since));
  if (where.until) (conds.push('b.created_at < ?'), args.push(where.until));
  if (where.ids) {
    if (!where.ids.length) return [];
    conds.push(`b.id IN (${where.ids.map(() => '?').join(',')})`);
    args.push(...where.ids);
  }
  const r = await db.execute({
    sql: `SELECT b.*, s.title AS s_title, s.type AS s_type, r.title AS r_title, r.kind AS r_kind
          FROM room_bookmarks b
          LEFT JOIN room_sections s ON s.id = b.section_id AND s.deleted_at IS NULL
          LEFT JOIN deal_resources r ON b.kind = 'c' AND r.id = b.target_id AND r.deleted_at IS NULL
          WHERE ${conds.join(' AND ')} ORDER BY b.created_at DESC, b.id DESC`,
    args,
  });
  return r.rows
    .filter((x) => (x.kind === 'c' ? x.r_title != null : x.s_title != null))
    .map((x) => ({
      bookmarkId: Number(x.id),
      kind: x.kind === 'c' ? ('c' as const) : ('s' as const),
      id: Number(x.target_id),
      sectionId: x.section_id == null ? null : Number(x.section_id),
      createdAt: String(x.created_at),
      email: String(x.email),
      name: x.name == null ? null : String(x.name),
      title: String(x.kind === 'c' ? x.r_title : x.s_title) || 'Untitled',
      where: x.kind === 'c' ? (x.s_title == null ? null : String(x.s_title)) : x.s_type == null ? null : String(x.s_type),
      type: x.kind === 'c' ? String(x.r_kind) : 'section',
    }));
}

/** The bookmarks one in-app notification gathers: that person's, from the first one for an hour. */
export async function bookmarkBatch(db: Client, firstBookmarkId: number): Promise<{ email: string; name: string | null; items: NamedBookmark[] } | null> {
  const r = await db.execute({ sql: 'SELECT deal_id, email, name, created_at FROM room_bookmarks WHERE id = ?', args: [firstBookmarkId] });
  const x = r.rows[0];
  if (!x) return null;
  const start = parseTime(String(x.created_at));
  const items = await namedBookmarks(db, Number(x.deal_id), { email: String(x.email), since: sqlTime(start), until: sqlTime(new Date(start.getTime() + BATCH_MS)) });
  return { email: String(x.email), name: x.name == null ? null : String(x.name), items };
}

// ---------------------------------------------------------------- the owner's email

/** (Re)builds the owner's one email for this person's waiting bookmarks: cancels the scheduled one, schedules anew. */
async function rescheduleMail(db: Client, l: PublicLink, email: string, baseUrl: string, now: Date) {
  if (l.ownerId == null || !l.ownerEmail) return;
  const cfg = await emailConfig(db, 'bookmarks');
  if (!cfg.enabled) return;
  // Waiting: not in an email that has gone (or is about to).
  const soon = now.getTime() + 15_000;
  const r = await db.execute({ sql: 'SELECT id, removed_at, created_at, mail_id, mail_at FROM room_bookmarks WHERE deal_id = ? AND email = ? AND team = 0 AND created_at > ?', args: [l.dealId, email, sqlTime(new Date(now.getTime() - 2 * MAX_HOLD_MS))] });
  let rows = r.rows.filter((x) => x.mail_at == null || parseTime(String(x.mail_at)).getTime() > soon);
  for (const id of [...new Set(rows.map((x) => x.mail_id).filter((x) => x != null).map(String))]) {
    // Couldn't cancel it: it went, so its bookmarks are done.
    if (!(await mailer().cancel(id))) rows = rows.filter((x) => String(x.mail_id) !== id);
  }
  for (const x of rows.filter((y) => y.removed_at != null)) await db.execute({ sql: 'UPDATE room_bookmarks SET mail_id = NULL, mail_at = NULL WHERE id = ?', args: [Number(x.id)] });
  const live = rows.filter((x) => x.removed_at == null);
  if (!live.length) return;
  const items = await namedBookmarks(db, l.dealId, { ids: live.map((x) => Number(x.id)) });
  if (!items.length) return;
  const first = Math.min(...live.map((x) => parseTime(String(x.created_at)).getTime()));
  const sendAt = new Date(Math.min(now.getTime() + HOLD_MS, first + MAX_HOLD_MS));
  const q = await db.execute({ sql: 'SELECT id FROM quotes WHERE deal_id = ? ORDER BY id LIMIT 1', args: [l.dealId] });
  const quoteId = q.rows[0] ? Number(q.rows[0].id) : null;
  const who = items[0].name || email;
  const mail = bookmarksEmail({ baseUrl, url: quoteId != null ? `${baseUrl}/quotes/${quoteId}?room=activity` : baseUrl, who, email, dealName: l.dealName, ownerName: l.ownerName, items: items.map((b) => ({ kind: b.kind, title: b.title, where: b.kind === 'c' ? b.where : null })), t: cfg.text });
  const { id } = await mailer().send({ fromName: 'Teton Proposals', to: l.ownerEmail, replyTo: email, scheduledAt: sendAt, ...mail });
  for (const x of live) await db.execute({ sql: 'UPDATE room_bookmarks SET mail_id = ?, mail_at = ? WHERE id = ?', args: [id, sqlTime(sendAt), Number(x.id)] });
}
