/**
 * Proposal links shared with prospects. A deal has at most one live link: it shows one saved version of the
 * proposal to the emails the rep lists (and, if the rep turns it on, only with a 6-digit code as well). Links expire
 * (30 days by default) and can be turned off. Prospects comment on the business case (a page, a section, or the
 * whole proposal); the deal's owner gets an in-app notification for each comment and for each person's first visit.
 */
import type { AgreementPayload } from './agreements';
import { randomBytes, randomInt } from 'node:crypto';
import type { Client, Row } from '@libsql/client';

const httpError = (message: string, status: number) => Object.assign(new Error(message), { status });

export const DEFAULT_LINK_DAYS = 30;
export const MAX_LINK_DAYS = 365;
export const EXPIRY_WARNING_DAYS = 7;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type LinkContent = 'both' | 'room';
export const linkContent = (v: unknown): LinkContent => (v === 'room' || v === 'calc' || v === 'matrix' ? 'room' : 'both');
/** What the rep picks in the Share dialog: the proposal + deal room, the deal room only, the ROI calculator only, or the decision matrix only. */
export type ShareChoice = LinkContent | 'calc' | 'matrix';
export const shareChoice = (l: Pick<ShareLink, 'content' | 'calcOnly'> & { matrixOnly?: boolean }): ShareChoice => (l.calcOnly ? 'calc' : l.matrixOnly ? 'matrix' : l.content);

import { NO_PARTS, parseParts, partsList, type ShareParts } from '@/lib/share/parts';
export { NO_PARTS, SHARE_PARTS, parseParts, partsList, type SharePart, type ShareParts } from '@/lib/share/parts';
/** The parts a "… only" choice (Share before ticks) stands for. */
export const choiceParts = (c: ShareChoice, live?: ShareParts | null): ShareParts =>
  c === 'calc' ? { ...NO_PARTS, calc: true } : c === 'matrix' ? { ...NO_PARTS, matrix: true } : { proposal: c === 'both', room: true, calc: !!live?.calc, matrix: !!live?.matrix };

export interface ShareLinkPerson {
  email: string;
  /** Their name, as the rep gave it (for "Hey Dana"). */
  name: string | null;
  /** When the share email last went to them. */
  emailedAt: string | null;
  firstOpenedAt: string | null;
  lastOpenedAt: string | null;
  views: number;
  /** Added by someone on the prospect's side (their email); null: the rep added them. */
  addedBy: string | null;
  /** Their name, when they're on the link. */
  addedByName: string | null;
  /** Added from the calculator: they started from Teton's case, or a copy of the adder's numbers. */
  startFrom: 'teton' | 'copy' | null;
  /** Their role, when a teammate who added them gave one. */
  role: string | null;
}
export interface ShareLink {
  id: number;
  token: string;
  dealId: number;
  versionId: number;
  versionNo: number;
  /** What it shows: the proposal and the deal room, or the deal room only (no proposal yet). */
  content: LinkContent;
  /** Calculator only: the link opens the ROI calculator on its own (content is 'room': no proposal). */
  calcOnly: boolean;
  /** The calculator was shared on this link: it works on it even without the proposal (a card in the deal room). */
  calcShared: boolean;
  /** They may change the calculator's numbers (off: Teton's case, read only). */
  calcEdit: boolean;
  /** Calculator only: people on the link may add others. */
  calcAddPeople: boolean;
  /** Decision matrix only: the link opens the vendor decision matrix on its own (content is 'room'). */
  matrixOnly: boolean;
  /** Decision matrix only: people on the link may bring in teammates. */
  matrixAddPeople: boolean;
  /**
   * What the prospect gets, one tab each: the proposal, the deal room, the ROI calculator, the decision matrix. With
   * one of the last two alone, the link opens on it (calcOnly / matrixOnly). For a link saved before ticks, what its
   * choice shows.
   */
  parts: ShareParts;
  /** The parts were ticked (else they're worked out from an older link's choice, which keeps its old rules). */
  partsSet: boolean;
  /** The calculator card's title: the calculator page's heading (null: no calculator card). */
  calcTitle: string | null;
  /** The deal's active version number: what the calculator reads on a calculator-only or deal-room-only link. */
  activeVersionNo: number | null;
  /** Last day it opens (yyyy-mm-dd, inclusive). Before the first email it isn't counting down (see expiryDays). */
  expiresOn: string;
  /** Not emailed to anyone yet: how many days it will last from the first email. Null once it's counting down. */
  expiryDays: number | null;
  allowComments: boolean;
  allowPdf: boolean;
  /** Signing in also needs a 6-digit code emailed to them. */
  verifyEmail: boolean;
  /** The share email: the proposal's name, the opening line ({first name} filled in), a note. */
  proposalName: string | null;
  intro: string | null;
  note: string | null;
  createdAt: string;
  people: ShareLinkPerson[];
}

/** yyyy-mm-dd of a date (UTC), or today; plus some days. */
export const isoDay = (d = new Date(), plusDays = 0) => new Date(d.getTime() + plusDays * 86400000).toISOString().slice(0, 10);
/** Whole days from today until the last day (0 = it's the last day; negative = expired). */
export const daysLeft = (expiresOn: string, today = isoDay()) => Math.round((Date.parse(`${expiresOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);

export function normalizeEmails(raw: unknown): string[] {
  return normalizePeople(raw).map((p) => p.email);
}
/** People to share with: emails (strings, "Name <email>", or { email, name }), checked and without repeats. */
export function normalizePeople(raw: unknown): Array<{ email: string; name: string | null }> {
  const items = Array.isArray(raw) ? raw : String(raw ?? '').split(/[,;\n]+/);
  const out = new Map<string, { email: string; name: string | null }>();
  for (const it of items) {
    let email = '';
    let name: string | null = null;
    if (it && typeof it === 'object') {
      email = String((it as { email?: unknown }).email ?? '');
      name = String((it as { name?: unknown }).name ?? '').trim() || null;
    } else {
      const t = String(it ?? '').trim();
      const m = t.match(/^(.*)<([^>]+)>$/);
      if (m) {
        name = m[1].replace(/"/g, '').trim() || null;
        email = m[2];
      } else email = t;
    }
    email = email.trim().toLowerCase();
    if (!email) continue;
    if (!EMAIL.test(email) || email.length > 200) throw httpError(`“${email}” isn’t an email address`, 400);
    out.set(email, { email, name: name ? name.slice(0, 80) : out.get(email)?.name ?? null });
  }
  return [...out.values()].slice(0, 50);
}

const newToken = () => randomBytes(12).toString('base64url');
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

async function linkRow(db: Client, where: string, args: Array<string | number>): Promise<ShareLink | null> {
  const r = await db.execute({ sql: `SELECT l.*, v.version_no, (SELECT COUNT(*) FROM deal_resources r WHERE r.deal_id = l.deal_id AND r.kind = 'calculator' AND r.deleted_at IS NULL AND r.hidden = 0) AS has_calc, (SELECT COUNT(*) FROM deal_resources r WHERE r.deal_id = l.deal_id AND r.kind = 'matrix' AND r.deleted_at IS NULL AND r.hidden = 0) AS has_matrix, (SELECT title FROM deal_resources r WHERE r.deal_id = l.deal_id AND r.kind = 'calculator' AND r.deleted_at IS NULL ORDER BY r.id LIMIT 1) AS calc_title, (SELECT av.version_no FROM quotes q JOIN quote_versions av ON av.id = q.active_version_id WHERE q.deal_id = l.deal_id AND av.status <> 'draft' ORDER BY q.id DESC LIMIT 1) AS active_version_no FROM share_links l JOIN quote_versions v ON v.id = l.version_id WHERE ${where} ORDER BY l.id DESC LIMIT 1`, args });
  if (!r.rows.length) return null;
  const x = r.rows[0];
  const people = await db.execute({ sql: 'SELECT * FROM share_link_emails WHERE link_id = ? ORDER BY id', args: [Number(x.id)] });
  return toLink(x, people.rows);
}
/** A link's parts: as ticked, or (an older link) what its choice shows, from the cards in its deal room. */
function partsOfRow(x: Row): { parts: ShareParts; partsSet: boolean } {
  const set = x.parts == null ? null : parseParts(String(x.parts));
  if (set) return { parts: set, partsSet: true };
  const calcOnly = Number(x.calc_only) === 1;
  const matrixOnly = Number(x.matrix_only) === 1 && !calcOnly;
  const both = linkContent(x.content) === 'both';
  if (calcOnly) return { parts: { ...NO_PARTS, calc: true }, partsSet: false };
  if (matrixOnly) return { parts: { ...NO_PARTS, matrix: true }, partsSet: false };
  return { parts: { proposal: both, room: true, calc: Number(x.has_calc) > 0 && (both || Number(x.calc_shared) === 1), matrix: Number(x.has_matrix) > 0 }, partsSet: false };
}
const toLink = (x: Row, people: Row[]): ShareLink => ({
  id: Number(x.id),
  token: String(x.token),
  dealId: Number(x.deal_id),
  versionId: Number(x.version_id),
  versionNo: Number(x.version_no),
  content: linkContent(x.content),
  calcOnly: Number(x.calc_only) === 1,
  calcShared: Number(x.calc_shared) === 1 || Number(x.calc_only) === 1,
  calcEdit: x.calc_edit == null || Number(x.calc_edit) === 1,
  calcAddPeople: x.calc_add_people == null || Number(x.calc_add_people) === 1,
  matrixOnly: Number(x.matrix_only) === 1 && Number(x.calc_only) !== 1,
  matrixAddPeople: x.matrix_add_people == null || Number(x.matrix_add_people) === 1,
  ...partsOfRow(x),
  calcTitle: x.calc_title == null ? null : String(x.calc_title),
  activeVersionNo: x.active_version_no == null ? null : Number(x.active_version_no),
  expiryDays: x.expiry_days == null ? null : Number(x.expiry_days),
  expiresOn: String(x.expires_on),
  allowComments: Number(x.allow_comments) === 1,
  allowPdf: Number(x.allow_pdf) === 1,
  verifyEmail: Number(x.verify_email) === 1,
  proposalName: x.proposal_name == null ? null : String(x.proposal_name),
  intro: x.intro == null ? null : String(x.intro),
  note: x.note == null ? null : String(x.note),
  createdAt: String(x.created_at),
  people: people.map((p) => ({
    email: String(p.email),
    name: p.name == null ? null : String(p.name),
    emailedAt: p.emailed_at == null ? null : String(p.emailed_at),
    firstOpenedAt: p.first_opened_at == null ? null : String(p.first_opened_at),
    lastOpenedAt: p.last_opened_at == null ? null : String(p.last_opened_at),
    views: Number(p.views),
    addedBy: p.added_by == null ? null : String(p.added_by),
    addedByName: p.added_by == null ? null : (people.find((q) => String(q.email) === String(p.added_by))?.name as string | null | undefined) ?? null,
    startFrom: p.start_from === 'copy' ? 'copy' : p.start_from === 'teton' ? 'teton' : null,
    role: p.role == null ? null : String(p.role),
  })),
});

async function dealOfQuote(db: Client, quoteId: number) {
  const r = await db.execute({ sql: 'SELECT deal_id FROM quotes WHERE id = ?', args: [quoteId] });
  if (!r.rows.length) throw httpError('Deal not found', 404);
  return Number(r.rows[0].deal_id);
}

/** The deal's live link (not turned off), if any. */
export async function getDealShareLink(db: Client, quoteId: number): Promise<ShareLink | null> {
  return linkRow(db, 'l.deal_id = ? AND l.revoked_at IS NULL', [await dealOfQuote(db, quoteId)]);
}

export interface ShareLinkInput {
  /** The version it shows. Deal room only: optional (any version of the deal; else the deal's draft). */
  versionId?: number | null;
  /** 'calc': the ROI calculator only (stored as a deal-room link with calcOnly); 'matrix': the decision matrix only (likewise). */
  content?: ShareChoice;
  /** What's ticked: 'proposal', 'room', 'calc', 'matrix' (wins over content). */
  parts?: unknown;
  emails: unknown;
  /** Calculator: they may change the numbers (default on), and may add people (calculator only; default on). */
  calcEdit?: boolean;
  calcAddPeople?: boolean;
  /** Calculator only: the calculator page's heading (its card's title). Blank keeps what's there. */
  calcTitle?: string | null;
  /** Calculator only: the communities it covers ([] or null: every one), and whether to name them under its headings. Saved on the calculator card. */
  calcComms?: unknown;
  calcCommsLine?: unknown;
  /** Calculator only: products left out where it starts, and whether the prospect can turn them on and off. Saved on the card. */
  calcOut?: unknown;
  calcProdSwitch?: unknown;
  /** Decision matrix only: people on the link may bring in teammates (default on). */
  matrixAddPeople?: boolean;
  /** Decision matrix only: where a new matrix starts (ignored once the prospect's team has saved a setup). */
  matrixStart?: { blank?: unknown; vendors?: unknown } | null;
  allowComments?: boolean;
  allowPdf?: boolean;
  /** yyyy-mm-dd; default 30 days from today. Before the first email this sets how long it lasts from that email. */
  expiresOn?: string | null;
  /** Before the first email: how many days it lasts from the first email (instead of expiresOn). */
  expiryDays?: number | null;
  /** Signing in also needs a 6-digit code emailed to them. */
  verifyEmail?: boolean;
  proposalName?: string | null;
  intro?: string | null;
  note?: string | null;
}

/** Creates the deal's link, or changes the live one (who, what it allows, when it expires, the version it shows). */
export async function saveShareLink(db: Client, quoteId: number, input: ShareLinkInput, userId: number, today = isoDay()): Promise<ShareLink> {
  const dealId = await dealOfQuote(db, quoteId);
  const live0 = await getDealShareLink(db, quoteId);
  // Ticked parts (Share's checkboxes), or an older "… only" choice.
  const ticked = input.parts === undefined ? null : parseParts(input.parts);
  if (input.parts !== undefined && !ticked) throw httpError('Tick at least one thing to share', 400);
  const n = ticked ? partsList(ticked).length : 0;
  const calcOnly = ticked ? n === 1 && ticked.calc : input.content === 'calc';
  const matrixOnly = ticked ? n === 1 && ticked.matrix : input.content === 'matrix';
  const content: LinkContent = ticked ? (ticked.proposal ? 'both' : 'room') : linkContent(input.content);
  const wantCalc = ticked ? ticked.calc : calcOnly;
  const wantMatrix = ticked ? ticked.matrix : matrixOnly;
  // The calculator needs a saved version's figures, like the proposal.
  const versionId = await linkVersion(db, quoteId, dealId, wantCalc ? 'both' : content, input.versionId, live0?.versionId ?? null);
  if (wantCalc) {
    const why = await calcBlocker(db, versionId);
    if (why) throw httpError(why, 400);
  }
  // Ticked: the calculator is on the link only while it's ticked. Before ticks: once shared, it stayed on the link (as
  // a card in the deal room) when the rep moved on to the room or proposal.
  const calcShared = ticked ? ticked.calc : calcOnly || !!live0?.calcShared;
  // Nothing for Teton to email: the calculator and/or the matrix without the proposal or the deal room.
  const lite = ticked ? !ticked.proposal && !ticked.room : calcOnly || matrixOnly;
  const people = normalizePeople(input.emails);
  // Nobody yet is fine: then only the deal's team can open it (to build and preview the deal room).
  const emails = people.map((p) => p.email);
  const live = live0;
  // The countdown starts at the first email: until then the link keeps a length in days.
  // Calculator or matrix only: nothing is emailed, so it counts down from today.
  const pending = !lite && (!live || (live.expiryDays != null && !live.people.some((p) => p.emailedAt)));
  let expiresOn: string;
  let expiryDays: number | null = null;
  if (pending && input.expiryDays != null) {
    expiryDays = Math.round(Number(input.expiryDays));
    if (!(expiryDays >= 1)) throw httpError('A link has to last at least a day', 400);
    if (expiryDays > MAX_LINK_DAYS) throw httpError(`Links can last up to ${MAX_LINK_DAYS} days`, 400);
    expiresOn = isoDay(new Date(`${today}T00:00:00Z`), expiryDays);
  } else {
    expiresOn = input.expiresOn ? String(input.expiresOn).slice(0, 10) : isoDay(new Date(`${today}T00:00:00Z`), DEFAULT_LINK_DAYS);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(expiresOn) || Number.isNaN(Date.parse(expiresOn))) throw httpError('Pick an expiry date', 400);
    const left = daysLeft(expiresOn, today);
    if (left < 0) throw httpError('The expiry date has passed: pick today or later', 400);
    if (left > MAX_LINK_DAYS) throw httpError(`Links can last up to ${MAX_LINK_DAYS} days`, 400);
    if (pending) expiryDays = Math.max(1, left);
  }
  const opt = (v: unknown, max: number) => (v == null ? null : String(v).replace(/\r\n?/g, '\n').trim().slice(0, max) || null);
  const calcEdit = input.calcEdit ?? live0?.calcEdit ?? true;
  const calcAdd = input.calcAddPeople ?? live0?.calcAddPeople ?? true;
  const matrixAdd = input.matrixAddPeople ?? live0?.matrixAddPeople ?? true;
  const args = [versionId, content, expiresOn, expiryDays, input.allowComments === false ? 0 : 1, input.allowPdf === false ? 0 : 1, input.verifyEmail ? 1 : 0, opt(input.proposalName, 120), opt(input.intro, 300), opt(input.note, 2000), calcOnly ? 1 : 0, calcShared ? 1 : 0, calcEdit ? 1 : 0, calcAdd ? 1 : 0, matrixOnly ? 1 : 0, matrixAdd ? 1 : 0, ticked ? partsList(ticked).join(',') : null];
  let id: number;
  if (live) {
    id = live.id;
    await db.execute({ sql: "UPDATE share_links SET version_id = ?, content = ?, expires_on = ?, expiry_days = ?, allow_comments = ?, allow_pdf = ?, verify_email = ?, proposal_name = ?, intro = ?, note = ?, calc_only = ?, calc_shared = ?, calc_edit = ?, calc_add_people = ?, matrix_only = ?, matrix_add_people = ?, parts = ?, access_code = NULL, updated_at = datetime('now') WHERE id = ?", args: [...args, id] });
  } else {
    const r = await db.execute({ sql: 'INSERT INTO share_links (version_id, content, expires_on, expiry_days, allow_comments, allow_pdf, verify_email, proposal_name, intro, note, calc_only, calc_shared, calc_edit, calc_add_people, matrix_only, matrix_add_people, parts, deal_id, token, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id', args: [...args, dealId, newToken(), userId] });
    id = Number(r.rows[0].id);
  }
  // People: keep the ones still listed (and when they opened it), add the new ones, drop the rest.
  await db.execute(emails.length ? { sql: `DELETE FROM share_link_emails WHERE link_id = ? AND email NOT IN (${emails.map(() => '?').join(',')})`, args: [id, ...emails] } : { sql: 'DELETE FROM share_link_emails WHERE link_id = ?', args: [id] });
  for (const p of people) {
    await db.execute({ sql: 'INSERT OR IGNORE INTO share_link_emails (link_id, email) VALUES (?, ?)', args: [id, p.email] });
    await db.execute({ sql: 'UPDATE share_link_emails SET name = ? WHERE link_id = ? AND email = ?', args: [p.name, id, p.email] });
  }
  // The proposal is now on the link: any "Request a proposal" waiting is done.
  if (content === 'both' && live0?.content === 'room') await db.execute({ sql: "UPDATE proposal_requests SET sent_at = datetime('now'), sent_by = ? WHERE deal_id = ? AND sent_at IS NULL", args: [userId, dealId] });
  // A deal-room-only link needs the deal room on.
  if (ticked ? ticked.room : content === 'room' && !calcOnly && !matrixOnly) await db.execute({ sql: 'UPDATE deal_rooms SET enabled = 1 WHERE deal_id = ?', args: [dealId] });
  // The calculator: the deal room's calculator card is what it opens (added, or shown again, if need be).
  if (wantCalc) await ensureCalcCard(db, quoteId, dealId, userId, opt(input.calcTitle, 80)?.replace(/\s+/g, ' ') ?? null, input.calcComms === undefined ? undefined : { comms: Array.isArray(input.calcComms) ? input.calcComms : [], commsLine: input.calcCommsLine !== false, ...(input.calcOut !== undefined ? { prodOut: Array.isArray(input.calcOut) ? input.calcOut : [], prodSwitch: input.calcProdSwitch !== false } : {}) });
  // Decision matrix only: the deal room's matrix card is what it opens (added, or shown again), starting where the rep chose.
  if (wantMatrix) {
    const { ensureMatrixCard } = await import('./decisionMatrix');
    await ensureMatrixCard(db, quoteId, dealId, userId, input.matrixStart ?? null);
  }
  return (await linkRow(db, 'l.id = ?', [id]))!;
}

/**
 * The version a link points at. With the proposal: the saved version given. Deal room only: the version given (any,
 * drafts too), else the one it already shows, else the deal's draft (or its latest version).
 */
async function linkVersion(db: Client, quoteId: number, dealId: number, content: LinkContent, given: unknown, current: number | null): Promise<number> {
  const id = Number(given);
  if (id > 0) {
    const v = await db.execute({ sql: 'SELECT v.id, v.status, q.deal_id FROM quote_versions v JOIN quotes q ON q.id = v.quote_id WHERE v.id = ?', args: [id] });
    if (!v.rows.length || Number(v.rows[0].deal_id) !== dealId) throw httpError('That version isn’t part of this deal', 400);
    if (content === 'room' || v.rows[0].status !== 'draft') return id;
  }
  if (content === 'both') throw httpError('Save a version first: the proposal shows saved versions only', 400);
  if (current) return current;
  const d = await db.execute({ sql: "SELECT id FROM quote_versions WHERE quote_id = ? ORDER BY CASE WHEN status = 'draft' THEN 0 ELSE 1 END, id DESC LIMIT 1", args: [quoteId] });
  if (!d.rows.length) throw httpError('This deal has no versions yet', 400);
  return Number(d.rows[0].id);
}

/** Why the calculator can't run on this version (null: it can). */
async function calcBlocker(db: Client, versionId: number): Promise<string | null> {
  const { getVersion } = await import('./quotes');
  const { calcUnavailable } = await import('@/lib/roiCalc/calc');
  const v = await getVersion(db, versionId);
  return calcUnavailable(v?.inputs, !!v?.outputs);
}

/** The deal room's ROI calculator card: added if there isn't one, shown again if it was hidden. */
async function ensureCalcCard(db: Client, quoteId: number, dealId: number, userId: number, title: string | null, calc?: { comms: unknown[]; commsLine: boolean; prodOut?: unknown[]; prodSwitch?: boolean }) {
  const c = await db.execute({ sql: "SELECT id FROM deal_resources WHERE deal_id = ? AND kind = 'calculator' AND deleted_at IS NULL", args: [dealId] });
  const { addResource, updateResource } = await import('./dealRooms');
  if (c.rows.length) {
    await db.execute({ sql: 'UPDATE deal_resources SET hidden = 0, title = COALESCE(?, title) WHERE id = ?', args: [title, Number(c.rows[0].id)] });
    if (calc) await updateResource(db, quoteId, Number(c.rows[0].id), { calc });
    return;
  }
  await addResource(db, quoteId, { kind: 'calculator', ...(title ? { title } : {}), ...(calc ? { calc } : {}) }, userId);
}

/** The link's name for emails and pages: the proposal's, "{deal} deal room", or "{deal} ROI calculator". */
export const linkTitle = (l: Pick<ShareLink, 'proposalName' | 'content'> & { calcOnly?: boolean; matrixOnly?: boolean; parts?: ShareParts }, dealName: string) => (l.parts && l.content === 'room' && !l.parts.room && l.parts.calc && l.parts.matrix ? `${dealName} ROI calculator and decision matrix` : l.calcOnly ? `${dealName} ROI calculator` : l.matrixOnly ? `${dealName} vendor decision matrix` : l.content === 'room' ? `${dealName} deal room` : l.proposalName?.trim() || `${dealName} proposal`);

/** The first email: the link starts counting down from today. */
export async function startExpiry(db: Client, linkId: number, today = isoDay()): Promise<void> {
  await db.execute({ sql: 'UPDATE share_links SET expires_on = date(?, \'+\' || expiry_days || \' days\'), expiry_days = NULL WHERE id = ? AND expiry_days IS NOT NULL', args: [today, linkId] });
}

/**
 * The deal's link, made team-only (nobody on it) if there isn't one: for previewing and copying the deal room before
 * anyone is invited. With a saved version it carries the proposal too; otherwise the deal room only.
 */
export async function ensureTeamLink(db: Client, quoteId: number, userId: number): Promise<ShareLink> {
  const live = await getDealShareLink(db, quoteId);
  if (live) return live;
  const v = await db.execute({ sql: "SELECT id FROM quote_versions WHERE quote_id = ? AND status != 'draft' ORDER BY (SELECT active_version_id FROM quotes WHERE id = ?) = id DESC, id DESC LIMIT 1", args: [quoteId, quoteId] });
  return saveShareLink(db, quoteId, v.rows.length ? { content: 'both', versionId: Number(v.rows[0].id), emails: [], expiryDays: DEFAULT_LINK_DAYS } : { content: 'room', emails: [], expiryDays: DEFAULT_LINK_DAYS }, userId);
}

/** Turns the deal's link off: it stops opening (comments stay with the deal). */
export async function revokeShareLink(db: Client, quoteId: number): Promise<void> {
  await db.execute({ sql: "UPDATE share_links SET revoked_at = datetime('now') WHERE deal_id = ? AND revoked_at IS NULL", args: [await dealOfQuote(db, quoteId)] });
}

// ---------------------------------------------------------------- the prospect's side

export interface PublicLink extends ShareLink {
  revoked: boolean;
  dealName: string;
  ownerId: number | null;
  ownerName: string;
  ownerEmail: string;
  /** The deal's owner and collaborators (active users): they can open the link with their own email too. */
  team: Array<{ userId: number; email: string; name: string }>;
}

/** A link by its token (turned off ones too, to say so), with who it's from. */
export async function linkByToken(db: Client, token: string): Promise<PublicLink | null> {
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(token)) return null;
  const r = await db.execute({
    sql: `SELECT l.*, v.version_no, (SELECT COUNT(*) FROM deal_resources r WHERE r.deal_id = l.deal_id AND r.kind = 'calculator' AND r.deleted_at IS NULL AND r.hidden = 0) AS has_calc, (SELECT COUNT(*) FROM deal_resources r WHERE r.deal_id = l.deal_id AND r.kind = 'matrix' AND r.deleted_at IS NULL AND r.hidden = 0) AS has_matrix, d.customer_name, d.owner_id, u.name AS owner_name, u.email AS owner_email FROM share_links l JOIN quote_versions v ON v.id = l.version_id
          JOIN deals d ON d.id = l.deal_id LEFT JOIN users u ON u.id = d.owner_id WHERE l.token = ?`,
    args: [token],
  });
  if (!r.rows.length) return null;
  const x = r.rows[0];
  const people = await db.execute({ sql: 'SELECT * FROM share_link_emails WHERE link_id = ? ORDER BY id', args: [Number(x.id)] });
  const team = await db.execute({
    sql: `SELECT u.id, u.email, u.name FROM users u WHERE u.active = 1 AND (u.id = (SELECT owner_id FROM deals WHERE id = ?) OR u.id IN (SELECT user_id FROM deal_collaborators WHERE deal_id = ?))`,
    args: [Number(x.deal_id), Number(x.deal_id)],
  });
  return {
    ...toLink(x, people.rows),
    team: team.rows.map((t) => ({ userId: Number(t.id), email: String(t.email).toLowerCase(), name: String(t.name) })),
    revoked: x.revoked_at != null,
    dealName: String(x.customer_name ?? ''),
    ownerId: x.owner_id == null ? null : Number(x.owner_id),
    ownerName: String(x.owner_name ?? 'Teton'),
    ownerEmail: String(x.owner_email ?? ''),
  };
}

export type LinkState = 'ok' | 'revoked' | 'expired';
/** Turned off, expired, or open. A link nobody has been emailed yet isn't counting down, so it doesn't expire. */
export const linkState = (l: Pick<PublicLink, 'revoked' | 'expiresOn'> & { expiryDays?: number | null }, today = isoDay()): LinkState => (l.revoked ? 'revoked' : l.expiryDays == null && daysLeft(l.expiresOn, today) < 0 ? 'expired' : 'ok');

/** May this email open the link (before any emailed code)? Emails ignore case and spaces. */
export function checkAccess(l: PublicLink, email: string, today = isoDay()): 'ok' | 'revoked' | 'expired' | 'email' {
  const st = linkState(l, today);
  if (st !== 'ok') return st;
  const e = email.trim().toLowerCase();
  if (!l.people.some((p) => p.email === e) && !isTeamEmail(l, e)) return 'email';
  return 'ok';
}
/** The deal's owner or a collaborator (not a prospect): their visits aren't counted as the prospect's. */
export const isTeamEmail = (l: Pick<PublicLink, 'team' | 'people'>, email: string) => {
  const e = email.trim().toLowerCase();
  return !l.people.some((p) => p.email === e) && (l.team ?? []).some((t) => t.email === e);
};

/** Counts a visit; a person's first one tells the deal's owner. */
export async function recordOpen(db: Client, l: PublicLink, email: string): Promise<void> {
  const e = email.trim().toLowerCase();
  const r = await db.execute({ sql: 'SELECT id, first_opened_at FROM share_link_emails WHERE link_id = ? AND email = ?', args: [l.id, e] });
  if (!r.rows.length) return;
  const rowId = Number(r.rows[0].id);
  const first = r.rows[0].first_opened_at == null;
  await db.execute({ sql: "UPDATE share_link_emails SET views = views + 1, last_opened_at = datetime('now'), first_opened_at = COALESCE(first_opened_at, datetime('now')) WHERE id = ?", args: [rowId] });
  if (first && l.ownerId != null) await notifyOwner(db, l, 'prospect_open', rowId);
}

async function notifyOwner(db: Client, l: PublicLink, kind: 'prospect_open' | 'prospect_comment', ref: number) {
  await db.execute({ sql: 'INSERT OR IGNORE INTO user_notifications (user_id, deal_id, kind, task_id) VALUES (?, ?, ?, ?)', args: [l.ownerId!, l.dealId, kind, ref] });
}

export interface ProspectComment {
  parentId?: number | null;
  page?: string | null;
  block?: string | null;
  label?: string;
  body?: string;
}
const text = (v: unknown, max: number) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);

/** A prospect's new thread (on a page, a section, or general) or reply to a thread on their link. Tells the owner. */
export async function addProspectComment(db: Client, l: PublicLink, who: { email: string; name?: string | null }, input: ProspectComment, opts: { questionId?: number } = {}): Promise<number> {
  // Answers to the team's questions are comments too, even where the link doesn't take comments.
  if (!l.allowComments && opts.questionId == null) throw httpError('Comments are turned off for this link', 403);
  if (l.ownerId == null) throw httpError('This deal has no owner to reply', 400);
  const body = text(input.body, opts.questionId != null ? 6000 : 4000);
  if (!body) throw httpError('Write a comment first', 400);
  let page: string | null = input.page ? text(input.page, 80) : null;
  let block: string | null = input.block ? text(input.block, 60) : null;
  let label = text(input.label, 160) || (page ? 'Page' : 'General');
  const parentId = input.parentId == null ? null : Number(input.parentId);
  if (parentId != null) {
    // Replies only on this link's own threads.
    const p = await db.execute({ sql: "SELECT page, block, target_label FROM proposal_comments WHERE id = ? AND parent_id IS NULL AND share_link_id = ? AND area = 'deliverable'", args: [parentId, l.id] });
    if (!p.rows.length) throw httpError('Thread not found', 404);
    page = p.rows[0].page == null ? null : String(p.rows[0].page);
    block = p.rows[0].block == null ? null : String(p.rows[0].block);
    label = String(p.rows[0].target_label ?? label);
  }
  const r = await db.execute({
    sql: `INSERT INTO proposal_comments (deal_id, version_id, version_no, parent_id, page, block, target_label, body, mentions, author_id, area, prospect_email, prospect_name, share_link_id, question_id)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, 'deliverable', ?, ?, ?, ?) RETURNING id`,
    args: [l.dealId, l.versionId, l.versionNo, parentId, page, block, label, body, l.ownerId, who.email.trim().toLowerCase(), who.name ? text(who.name, 80) : null, l.id, opts.questionId ?? null],
  });
  const id = Number(r.rows[0].id);
  if (parentId != null) await db.execute({ sql: 'UPDATE proposal_comments SET resolved_at = NULL, resolved_by = NULL WHERE id = ?', args: [parentId] });
  await notifyOwner(db, l, 'prospect_comment', id);
  return id;
}

// ---------------------------------------------------------------- the owner's notifications

export interface ProspectNotification {
  id: number;
  kind: 'prospect_comment' | 'prospect_open' | 'prospect_agreement' | 'prospect_proposal' | 'prospect_calc' | 'prospect_calc_add' | 'prospect_matrix_add' | 'prospect_matrix_done' | 'prospect_plan' | 'prospect_bookmark';
  /** Who: the prospect's name, or their email. */
  who: string;
  email: string;
  createdAt: string;
  /** Comments: the comment, its thread, what it's on, and the version to open. */
  commentId: number | null;
  threadId: number | null;
  label: string | null;
  body: string | null;
  reply: boolean;
  versionId: number | null;
  /** Comments: where (a deal room section's thread is "sec:<id>"). */
  page?: string | null;
  /** Agreement requests: what they confirmed or changed. */
  agreement?: AgreementPayload | null;
  /** The ROI calculator: how many numbers they've changed. */
  changed?: number;
  /** Added to the calculator: who they added (name, email) and whether they started from the adder's numbers. */
  added?: { name: string | null; email: string; copy: boolean } | null;
  /** Decision matrix, finished scoring: how many scores (who is "Evaluator N", and email blank, for someone anonymized). */
  matrixDone?: number;
  /** Proposal requests: what they asked for. */
  proposal?: import('./proposalRequestModel').ProposalPayload | null;
  /** A plan step checked off in the deal room: the step and its plan's title. */
  plan?: { step: string; title: string } | null;
  /** Bookmarks in the deal room (one person's, gathered for an hour): what they saved, newest first. */
  marks?: Array<{ kind: 's' | 'c'; title: string; where: string | null }>;
}

/** Unread prospect notifications for a user on one deal (newest first). */
export async function prospectNotifications(db: Client, userId: number, quoteId: number): Promise<ProspectNotification[]> {
  const r = await db.execute({
    sql: `SELECT n.id, n.kind, n.created_at, c.id AS comment_id, c.parent_id, c.page AS c_page, c.target_label, c.body, c.prospect_email, c.prospect_name, c.version_id, e.email AS open_email,
                 a.email AS ag_email, a.name AS ag_name, a.payload AS ag_payload, pr.email AS pr_email, pr.name AS pr_name, pr.payload AS pr_payload, rc.email AS rc_email, rc.changed AS rc_changed,
                 ca.email AS ca_email, ca.name AS ca_name, ca.start_from AS ca_from, ca.added_by AS ca_by, md.email AS md_email, md.share AS md_share, md.deal_id AS md_deal, pc.step_id AS pc_step, pc.done_by AS pc_by, pc.done_email AS pc_email, ps.title AS ps_title, ps.body AS ps_body, (SELECT e3.name FROM share_link_emails e3 WHERE e3.link_id = ca.link_id AND e3.email = ca.added_by) AS ca_by_name,
                 (SELECT e2.name FROM share_link_emails e2 JOIN share_links l2 ON l2.id = e2.link_id WHERE l2.deal_id = rc.deal_id AND e2.email = rc.email AND e2.name IS NOT NULL ORDER BY e2.id DESC LIMIT 1) AS rc_name
          FROM user_notifications n
          LEFT JOIN proposal_comments c ON n.kind = 'prospect_comment' AND c.id = n.task_id
          LEFT JOIN share_link_emails e ON n.kind = 'prospect_open' AND e.id = n.task_id
          LEFT JOIN agreement_requests a ON n.kind = 'prospect_agreement' AND a.id = n.task_id
          LEFT JOIN proposal_requests pr ON n.kind = 'prospect_proposal' AND pr.id = n.task_id
          LEFT JOIN roi_calc_visits rc ON n.kind = 'prospect_calc' AND rc.id = n.task_id
          LEFT JOIN share_link_emails ca ON n.kind IN ('prospect_calc_add', 'prospect_matrix_add') AND ca.id = n.task_id
          LEFT JOIN decision_matrix_scores md ON n.kind = 'prospect_matrix_done' AND md.id = n.task_id
          LEFT JOIN room_plan_checks pc ON n.kind = 'prospect_plan' AND pc.rowid = n.task_id
          LEFT JOIN room_sections ps ON ps.id = pc.section_id AND ps.deleted_at IS NULL
          WHERE n.user_id = ? AND n.read_at IS NULL AND n.kind IN ('prospect_comment', 'prospect_open', 'prospect_agreement', 'prospect_proposal', 'prospect_calc', 'prospect_calc_add', 'prospect_matrix_add', 'prospect_matrix_done', 'prospect_plan') AND n.deal_id = (SELECT deal_id FROM quotes WHERE id = ?)
          ORDER BY n.created_at DESC, n.id DESC`,
    args: [userId, quoteId],
  });
  const marks = await bookmarkNotifications(db, userId, quoteId);
  // Finished scoring: named only for people who share full scores; "Evaluator N" for anonymized; nothing for private.
  const doneWho = new Map<string, { who: string; email: string; done: number } | null>();
  for (const x of r.rows.filter((y) => y.kind === 'prospect_matrix_done' && y.md_email != null)) {
    const { matrixDoneLabel } = await import('./decisionMatrix');
    doneWho.set(String(x.id), await matrixDoneLabel(db, Number(x.md_deal), String(x.md_email)));
  }
  const rest = r.rows
    .filter((x) => x.kind !== 'prospect_plan' || (x.pc_step != null && x.ps_title != null))
    .filter((x) => (x.kind === 'prospect_plan' ? true : x.kind === 'prospect_matrix_done' ? doneWho.get(String(x.id)) != null : x.kind === 'prospect_matrix_add' || x.kind === 'prospect_calc_add' ? x.ca_email != null && x.ca_by != null : x.kind === 'prospect_calc' ? x.rc_email != null : x.kind === 'prospect_comment' ? x.comment_id != null : x.kind === 'prospect_agreement' ? x.ag_payload != null : x.kind === 'prospect_proposal' ? x.pr_payload != null : x.open_email != null))
    .map((x): ProspectNotification => {
      if (x.kind === 'prospect_plan') {
        let step = '';
        try {
          const b = JSON.parse(String(x.ps_body)) as { phases?: Array<{ steps?: Array<{ id?: string; text?: string }> }> };
          step = (b.phases ?? []).flatMap((p) => p.steps ?? []).find((y) => y.id === String(x.pc_step))?.text ?? '';
        } catch {}
        return { id: Number(x.id), kind: 'prospect_plan', who: String(x.pc_by), email: String(x.pc_email ?? ''), createdAt: String(x.created_at), commentId: null, threadId: null, label: null, body: null, reply: false, versionId: null, plan: { step: step || 'A step', title: String(x.ps_title) } };
      }
      if (x.kind === 'prospect_matrix_done') {
        const d = doneWho.get(String(x.id))!;
        return { id: Number(x.id), kind: 'prospect_matrix_done', who: d.who, email: d.email, createdAt: String(x.created_at), commentId: null, threadId: null, label: null, body: null, reply: false, versionId: null, matrixDone: d.done };
      }
      if (x.kind === 'prospect_matrix_add') {
        const email = String(x.ca_by);
        return { id: Number(x.id), kind: 'prospect_matrix_add', who: x.ca_by_name ? String(x.ca_by_name) : email, email, createdAt: String(x.created_at), commentId: null, threadId: null, label: null, body: null, reply: false, versionId: null, added: { name: x.ca_name == null ? null : String(x.ca_name), email: String(x.ca_email), copy: false } };
      }
      if (x.kind === 'prospect_calc_add') {
        const email = String(x.ca_by);
        return { id: Number(x.id), kind: 'prospect_calc_add', who: x.ca_by_name ? String(x.ca_by_name) : email, email, createdAt: String(x.created_at), commentId: null, threadId: null, label: null, body: null, reply: false, versionId: null, added: { name: x.ca_name == null ? null : String(x.ca_name), email: String(x.ca_email), copy: x.ca_from === 'copy' } };
      }
      if (x.kind === 'prospect_calc') {
        const email = String(x.rc_email);
        return { id: Number(x.id), kind: 'prospect_calc', who: x.rc_name ? String(x.rc_name) : email, email, createdAt: String(x.created_at), commentId: null, threadId: null, label: null, body: null, reply: false, versionId: null, changed: Number(x.rc_changed) || 0 };
      }
      if (x.kind === 'prospect_proposal') {
        let proposal: import('./proposalRequestModel').ProposalPayload | null = null;
        try {
          proposal = JSON.parse(String(x.pr_payload)) as import('./proposalRequestModel').ProposalPayload;
        } catch {}
        const email = String(x.pr_email);
        return { id: Number(x.id), kind: 'prospect_proposal', who: x.pr_name ? String(x.pr_name) : email, email, createdAt: String(x.created_at), commentId: null, threadId: null, label: null, body: proposal?.note || null, reply: false, versionId: null, proposal };
      }
      if (x.kind === 'prospect_agreement') {
        let agreement: AgreementPayload | null = null;
        try {
          agreement = JSON.parse(String(x.ag_payload)) as AgreementPayload;
        } catch {}
        const email = String(x.ag_email);
        return { id: Number(x.id), kind: 'prospect_agreement', who: x.ag_name ? String(x.ag_name) : email, email, createdAt: String(x.created_at), commentId: null, threadId: null, label: null, body: agreement?.note || null, reply: false, versionId: null, agreement };
      }
      const comment = x.kind === 'prospect_comment';
      const email = String(comment ? x.prospect_email : x.open_email);
      return {
        id: Number(x.id),
        kind: comment ? ('prospect_comment' as const) : ('prospect_open' as const),
        who: comment && x.prospect_name ? String(x.prospect_name) : email,
        email,
        createdAt: String(x.created_at),
        commentId: comment ? Number(x.comment_id) : null,
        threadId: comment ? (x.parent_id == null ? Number(x.comment_id) : Number(x.parent_id)) : null,
        label: comment ? String(x.target_label ?? 'General') : null,
        body: comment ? String(x.body) : null,
        reply: comment && x.parent_id != null,
        versionId: comment && x.version_id != null ? Number(x.version_id) : null,
        page: comment && x.c_page != null ? String(x.c_page) : null,
      };
    });
  return [...rest, ...marks].sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : b.id - a.id));
}

/** Unread bookmark notifications: each gathers one person's bookmarks for an hour (left out once they're all taken off). */
async function bookmarkNotifications(db: Client, userId: number, quoteId: number): Promise<ProspectNotification[]> {
  const r = await db.execute({
    sql: "SELECT n.id, n.task_id, n.created_at FROM user_notifications n WHERE n.user_id = ? AND n.read_at IS NULL AND n.kind = 'prospect_bookmark' AND n.deal_id = (SELECT deal_id FROM quotes WHERE id = ?)",
    args: [userId, quoteId],
  });
  const { bookmarkBatch } = await import('./roomBookmarks');
  const out: ProspectNotification[] = [];
  for (const x of r.rows) {
    const b = await bookmarkBatch(db, Number(x.task_id));
    if (!b?.items.length) continue;
    out.push({ id: Number(x.id), kind: 'prospect_bookmark', who: b.name || b.email, email: b.email, createdAt: b.items[0].createdAt, commentId: null, threadId: null, label: null, body: null, reply: false, versionId: null, marks: b.items.map((m) => ({ kind: m.kind, title: m.title, where: m.kind === 'c' ? m.where : null })) });
  }
  return out;
}

export async function markProspectNotificationsRead(db: Client, userId: number, ids: number[]): Promise<void> {
  for (const id of ids.slice(0, 2000)) await db.execute({ sql: "UPDATE user_notifications SET read_at = datetime('now') WHERE id = ? AND user_id = ?", args: [Math.round(Number(id)), userId] });
}
