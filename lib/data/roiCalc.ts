/**
 * The deal room's ROI calculator, server side: each person's saved numbers (only what they changed), the owner's
 * notification (one a visit), and what the team sees of who used it.
 *
 * The numbers are worked out in the browser from the shared version's figures; the server only keeps the changes,
 * checked against the calculator's ranges. When the rep locks Teton's performance numbers, anyone's changes to them
 * quietly fall back to Teton's case (they're dropped when read, and not saved).
 */
import type { Client } from '@libsql/client';
import { getVersion } from './quotes';
import { listResources, dealOfQuote } from './dealRooms';
import { prospectAccess } from './agreementDocs';
import type { PublicLink } from './shareLinks';
import type { Resource } from '@/lib/resources/model';
import type { QuoteDraft } from '@/lib/quote/draft';
import type { StoredOutputs } from '@/lib/quote/outputs';
import { baseValues, calcUnavailable, changedKeys, sanitizeOverrides, trimOverrides, type Overrides } from '@/lib/roiCalc/calc';

const httpError = (message: string, status: number) => Object.assign(new Error(message), { status });
const parse = (v: unknown): unknown => {
  try {
    return JSON.parse(String(v ?? '{}'));
  } catch {
    return {};
  }
};
/** Saves this close together are one visit (one notification). */
const VISIT_MINUTES = 60;

async function calcCard(db: Client, dealId: number): Promise<Resource | null> {
  return (await listResources(db, dealId)).find((r) => r.kind === 'calculator') ?? null;
}

/** Whether this person on this link can use the calculator: the card, the version's figures, and a return. */
export async function calcForLink(db: Client, l: PublicLink, who: { email: string; team?: boolean | null }) {
  const card = await calcCard(db, l.dealId);
  if (!card || card.hidden) return null;
  if (l.content === 'room') return null;
  if (!who.team && !(await prospectAccess(db, l.dealId, who.email)).showProposal) return null;
  const v = await getVersion(db, l.versionId);
  if (!v || calcUnavailable(v.inputs, !!v.outputs)) return null;
  return { card, draft: v.inputs, lockPerf: card.calc?.lockPerf === true };
}

/** A person's saved changes, as they apply now (locked performance numbers dropped). */
export async function numbersFor(db: Client, dealId: number, email: string, lockPerf: boolean): Promise<Overrides> {
  const r = await db.execute({ sql: 'SELECT overrides FROM roi_calc_numbers WHERE deal_id = ? AND email = ?', args: [dealId, email.trim().toLowerCase()] });
  return r.rows.length ? sanitizeOverrides(parse(r.rows[0].overrides), { lockPerf }) : {};
}

/**
 * Save a person's numbers (everything they've changed, replacing what was saved). The team's own looks through the
 * link aren't saved. Returns what was kept.
 */
export async function saveNumbers(db: Client, l: PublicLink, who: { email: string; team?: boolean | null }, raw: unknown): Promise<Overrides> {
  const c = await calcForLink(db, l, who);
  if (!c) throw httpError('The calculator isn’t available on this link', 404);
  const kept = trimOverrides(baseValues(c.draft), sanitizeOverrides(raw, { lockPerf: c.lockPerf }));
  if (who.team) return kept;
  const email = who.email.trim().toLowerCase();
  const before = await numbersFor(db, l.dealId, email, c.lockPerf);
  await db.execute({
    sql: `INSERT INTO roi_calc_numbers (deal_id, email, overrides) VALUES (?, ?, ?)
          ON CONFLICT(deal_id, email) DO UPDATE SET overrides = excluded.overrides, updated_at = datetime('now')`,
    args: [l.dealId, email, JSON.stringify(kept)],
  });
  const changed = changedKeys(baseValues(c.draft), kept).length;
  const moved = JSON.stringify(before) !== JSON.stringify(kept);
  if (moved && changed > 0 && c.card.calc?.notify !== false && l.ownerId != null) await noteVisit(db, l, email, changed);
  return kept;
}

/** One notification a visit: a save within the hour joins the visit already told about. */
async function noteVisit(db: Client, l: PublicLink, email: string, changed: number) {
  const open = await db.execute({
    sql: `SELECT id FROM roi_calc_visits WHERE deal_id = ? AND email = ? AND updated_at >= datetime('now', ?) ORDER BY id DESC LIMIT 1`,
    args: [l.dealId, email, `-${VISIT_MINUTES} minutes`],
  });
  if (open.rows.length) {
    await db.execute({ sql: "UPDATE roi_calc_visits SET changed = ?, updated_at = datetime('now') WHERE id = ?", args: [changed, Number(open.rows[0].id)] });
    return;
  }
  const r = await db.execute({ sql: 'INSERT INTO roi_calc_visits (deal_id, email, changed) VALUES (?, ?, ?) RETURNING id', args: [l.dealId, email, changed] });
  await db.execute({ sql: "INSERT OR IGNORE INTO user_notifications (user_id, deal_id, kind, task_id) VALUES (?, ?, 'prospect_calc', ?)", args: [l.ownerId!, l.dealId, Number(r.rows[0].id)] });
}

export interface CalcPerson {
  email: string;
  name: string | null;
  /** Their changes, as they apply now. */
  overrides: Overrides;
  changedAt: string | null;
  opens: number;
  /** Seconds on the calculator. */
  time: number;
  firstAt: string | null;
  lastAt: string | null;
  /** When they last downloaded the PDF. */
  downloadedAt: string | null;
}
export interface CalcUsage {
  resourceId: number;
  lockPerf: boolean;
  /** The shared version the prospects' numbers are compared against (null: nothing to calculate on the link). */
  versionId: number | null;
  draft: QuoteDraft | null;
  outputs: StoredOutputs | null;
  /** Why it can't run on the shared version, if it can't. */
  unavailable: string | null;
  people: CalcPerson[];
}

/** For the team: everyone who opened or changed the calculator, with their numbers. */
export async function calcUsage(db: Client, quoteId: number): Promise<CalcUsage | null> {
  const d = await dealOfQuote(db, quoteId);
  const card = await calcCard(db, d.dealId);
  if (!card) return null;
  const lockPerf = card.calc?.lockPerf === true;
  const link = await db.execute({ sql: 'SELECT id, version_id, content FROM share_links WHERE deal_id = ? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1', args: [d.dealId] });
  const lk = link.rows[0];
  const v = lk && String(lk.content) !== 'room' ? await getVersion(db, Number(lk.version_id)) : null;
  const unavailable = calcUnavailable(v?.inputs, !!v?.outputs);
  const names = new Map<string, string | null>();
  if (lk) for (const x of (await db.execute({ sql: 'SELECT email, name FROM share_link_emails WHERE link_id = ?', args: [Number(lk.id)] })).rows) names.set(String(x.email), x.name == null ? null : String(x.name));
  const people = new Map<string, CalcPerson>();
  const get = (email: string) => {
    let p = people.get(email);
    if (!p) people.set(email, (p = { email, name: names.get(email) ?? null, overrides: {}, changedAt: null, opens: 0, time: 0, firstAt: null, lastAt: null, downloadedAt: null }));
    return p;
  };
  const ev = await db.execute({ sql: "SELECT email, kind, value, created_at FROM resource_events WHERE deal_id = ? AND resource_id = ? AND kind IN ('open', 'time', 'download') ORDER BY id", args: [d.dealId, card.id] });
  for (const x of ev.rows) {
    const p = get(String(x.email));
    if (x.kind === 'open') p.opens += 1;
    else if (x.kind === 'download') p.downloadedAt = String(x.created_at);
    else p.time += Number(x.value) || 0;
    p.firstAt ??= String(x.created_at);
    p.lastAt = String(x.created_at);
  }
  const nums = await db.execute({ sql: 'SELECT email, overrides, updated_at FROM roi_calc_numbers WHERE deal_id = ? ORDER BY updated_at DESC', args: [d.dealId] });
  for (const x of nums.rows) {
    const p = get(String(x.email));
    const o = sanitizeOverrides(parse(x.overrides), { lockPerf });
    p.overrides = v?.inputs ? trimOverrides(baseValues(v.inputs), o) : o;
    p.changedAt = Object.keys(p.overrides).length ? String(x.updated_at) : null;
    if (!p.lastAt || String(x.updated_at) > p.lastAt) p.lastAt = String(x.updated_at);
  }
  // The team's own looks aren't the prospect's.
  const team = new Set((await db.execute({ sql: 'SELECT u.email FROM users u WHERE u.id = (SELECT owner_id FROM deals WHERE id = ?) OR u.id IN (SELECT user_id FROM deal_collaborators WHERE deal_id = ?)', args: [d.dealId, d.dealId] })).rows.map((x) => String(x.email).toLowerCase()));
  return {
    resourceId: card.id,
    lockPerf,
    versionId: v && !unavailable ? v.id : null,
    draft: v && !unavailable ? v.inputs : null,
    outputs: v && !unavailable ? (v.outputs as StoredOutputs) : null,
    unavailable,
    people: [...people.values()].filter((p) => !team.has(p.email) || names.has(p.email)).sort((a, b) => String(b.lastAt ?? '').localeCompare(String(a.lastAt ?? ''))),
  };
}

/** The deal room editor's Add menu: why the calculator can't be added yet (null: it can). */
export async function calcAddBlocker(db: Client, quoteId: number): Promise<string | null> {
  const d = await dealOfQuote(db, quoteId);
  if (await calcCard(db, d.dealId)) return 'This deal room already has an ROI calculator.';
  const link = await db.execute({ sql: 'SELECT version_id, content FROM share_links WHERE deal_id = ? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1', args: [d.dealId] });
  // Not shared yet: the active version is what will be.
  const lk = link.rows[0];
  if (lk && String(lk.content) === 'room') return calcUnavailable(null, false);
  const vid = lk ? Number(lk.version_id) : d.activeVersionId;
  const v = vid ? await getVersion(db, vid) : null;
  return calcUnavailable(v?.inputs, !!v?.outputs);
}
