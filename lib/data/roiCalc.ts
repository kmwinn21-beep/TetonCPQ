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
import { roiProductsOf, withCalcChoice } from '@/lib/proposal/roiProducts';
import { listResources, dealOfQuote } from './dealRooms';
import { prospectAccess } from './agreementDocs';
import { normalizePeople, type PublicLink, type ShareLinkPerson } from './shareLinks';
import type { Resource } from '@/lib/resources/model';
import type { QuoteDraft } from '@/lib/quote/draft';
import type { StoredOutputs } from '@/lib/quote/outputs';
import { baseValues, calcUnavailable, changedKeys, sanitizeOverrides, trimOverrides, type Overrides } from '@/lib/roiCalc/calc';
import { changeCount } from '@/lib/roiCalc/page';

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

/** The calculator's draft: the communities and products its own settings cover (separate from the proposal's choice). */
const calcDraft = (card: Resource, draft: QuoteDraft): QuoteDraft => withCalcChoice(draft, card.calc);

/**
 * Whether this person on this link can use the calculator: the card, the version's figures, and a return. A
 * deal-room link carries it only once the calculator was shared on it (calculator only, now or before); then everyone
 * on the link may use it, whatever their access to the proposal.
 */
export async function calcForLink(db: Client, l: PublicLink, who: { email: string; team?: boolean | null }) {
  const card = await calcCard(db, l.dealId);
  if (!card || card.hidden) return null;
  // Ticked in Share: on the link exactly while it's ticked. An older link keeps its rules.
  if (l.partsSet ? !l.parts.calc : l.content === 'room' && !l.calcShared) return null;
  if (!l.partsSet && !who.team && !l.calcShared && !(await prospectAccess(db, l.dealId, who.email)).showProposal) return null;
  const v = await getVersion(db, await calcVersionId(db, l.dealId, l.content, l.versionId));
  if (!v || !v.outputs || calcUnavailable(v.inputs, !!v.outputs)) return null;
  return { card, draft: calcDraft(card, v.inputs), outputs: v.outputs as StoredOutputs, lockPerf: card.calc?.lockPerf === true, canEdit: l.calcEdit };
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
  if (!c.canEdit) throw httpError('The numbers can’t be changed on this link', 403);
  const kept = trimOverrides(baseValues(c.draft), sanitizeOverrides(raw, { lockPerf: c.lockPerf }));
  if (who.team) return kept;
  const email = who.email.trim().toLowerCase();
  const before = await numbersFor(db, l.dealId, email, c.lockPerf);
  await db.execute({
    sql: `INSERT INTO roi_calc_numbers (deal_id, email, overrides) VALUES (?, ?, ?)
          ON CONFLICT(deal_id, email) DO UPDATE SET overrides = excluded.overrides, updated_at = datetime('now')`,
    args: [l.dealId, email, JSON.stringify(kept)],
  });
  const changed = changeCount(c.draft, kept);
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
  /** Added by someone on the prospect's side (their name, or email), and what they started from. */
  addedBy?: string | null;
  startFrom?: 'teton' | 'copy' | null;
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

/** The draft of the active version, else the latest. */
async function latestDraft(db: Client, quoteId: number): Promise<QuoteDraft | null> {
  const r = await db.execute({ sql: 'SELECT id FROM quote_versions WHERE quote_id = ? ORDER BY (SELECT active_version_id FROM quotes WHERE id = ?) = id DESC, id DESC LIMIT 1', args: [quoteId, quoteId] });
  return r.rows.length ? ((await getVersion(db, Number(r.rows[0].id)))?.inputs ?? null) : null;
}

/** The deal's communities, for picking the ones the calculator covers (from the active version, else the latest). */
export async function calcCommunities(db: Client, quoteId: number): Promise<Array<{ id: string; name: string }>> {
  return ((await latestDraft(db, quoteId))?.communities ?? []).map((c, i) => ({ id: c.id, name: c.name || `Community ${i + 1}` }));
}

/** The products the calculator's return can leave out, and their names (from the active version, else the latest). */
export async function calcProducts(db: Client, quoteId: number) {
  const d = await latestDraft(db, quoteId);
  return d ? roiProductsOf(d) : { optional: [], names: { monitoring: 'Resident Monitoring', ecall: 'E-Call', commonArea: 'Common area sensors' } };
}

/** The calculator card's choice of communities and products (none yet: every one, named; the prospect can choose products). */
export async function calcChoice(db: Client, quoteId: number): Promise<{ comms: string[] | null; line: boolean; out: Array<'ecall' | 'commonArea'>; prodSwitch: boolean }> {
  const card = await calcCard(db, (await dealOfQuote(db, quoteId)).dealId);
  return { comms: card?.calc?.comms ?? null, line: card?.calc?.commsLine !== false, out: card?.calc?.prodOut ?? [], prodSwitch: card?.calc?.prodSwitch !== false };
}

/** For the team: everyone who opened or changed the calculator, with their numbers. */
export async function calcUsage(db: Client, quoteId: number): Promise<CalcUsage | null> {
  const d = await dealOfQuote(db, quoteId);
  const card = await calcCard(db, d.dealId);
  if (!card) return null;
  const lockPerf = card.calc?.lockPerf === true;
  const link = await db.execute({ sql: 'SELECT id, version_id, content, calc_only, calc_shared FROM share_links WHERE deal_id = ? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1', args: [d.dealId] });
  const lk = link.rows[0];
  const v = lk && linkHasCalc(lk) ? await getVersion(db, await calcVersionId(db, d.dealId, String(lk.content), Number(lk.version_id))) : null;
  const unavailable = calcUnavailable(v?.inputs, !!v?.outputs);
  const names = new Map<string, string | null>();
  const added = new Map<string, { by: string; from: 'teton' | 'copy' | null }>();
  if (lk)
    for (const x of (await db.execute({ sql: 'SELECT email, name, added_by, start_from FROM share_link_emails WHERE link_id = ?', args: [Number(lk.id)] })).rows) {
      names.set(String(x.email), x.name == null ? null : String(x.name));
      if (x.added_by != null) added.set(String(x.email), { by: String(x.added_by), from: x.start_from === 'copy' ? 'copy' : x.start_from === 'teton' ? 'teton' : null });
    }
  const people = new Map<string, CalcPerson>();
  const get = (email: string) => {
    let p = people.get(email);
    if (!p) {
      const a = added.get(email);
      people.set(email, (p = { email, name: names.get(email) ?? null, overrides: {}, changedAt: null, opens: 0, time: 0, firstAt: null, lastAt: null, downloadedAt: null, addedBy: a ? names.get(a.by) ?? a.by : null, startFrom: a?.from ?? null }));
    }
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
    draft: v && !unavailable ? calcDraft(card, v.inputs) : null,
    outputs: v && !unavailable ? (v.outputs as StoredOutputs) : null,
    unavailable,
    people: [...people.values()].filter((p) => !team.has(p.email) || names.has(p.email)).sort((a, b) => String(b.lastAt ?? '').localeCompare(String(a.lastAt ?? ''))),
  };
}

/** The deal room editor's Add menu: why the calculator can't be added yet (null: it can). */
export async function calcAddBlocker(db: Client, quoteId: number): Promise<string | null> {
  const d = await dealOfQuote(db, quoteId);
  if (await calcCard(db, d.dealId)) return 'This deal room already has an ROI calculator.';
  const link = await db.execute({ sql: 'SELECT version_id, content, calc_only, calc_shared FROM share_links WHERE deal_id = ? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1', args: [d.dealId] });
  // Not shared yet: the active version is what will be.
  const lk = link.rows[0];
  if (lk && !linkHasCalc(lk)) return calcUnavailable(null, false);
  const vid = lk ? await calcVersionId(db, d.dealId, String(lk.content), Number(lk.version_id)) : d.activeVersionId;
  const v = vid ? await getVersion(db, vid) : null;
  return calcUnavailable(v?.inputs, !!v?.outputs);
}

/**
 * The version the calculator reads on a link. With the proposal: the proposal's version, so the numbers match it.
 * Calculator only or deal room only: the deal's active version, so saving a new version updates it (falling back to
 * the link's version when the active one has nothing to calculate on).
 */
export async function calcVersionId(db: Client, dealId: number, content: string, linkVersionId: number): Promise<number> {
  if (content !== 'room') return linkVersionId;
  const r = await db.execute({ sql: "SELECT v.id FROM quotes q JOIN quote_versions v ON v.id = q.active_version_id WHERE q.deal_id = ? AND v.status <> 'draft' AND v.outputs_json IS NOT NULL ORDER BY q.id DESC LIMIT 1", args: [dealId] });
  return r.rows.length ? Number(r.rows[0].id) : linkVersionId;
}

/** A link row carries the calculator: it shows the proposal, or the calculator was shared on it. */
const linkHasCalc = (lk: Record<string, unknown>) => String(lk.content) !== 'room' || Number(lk.calc_only) === 1 || Number(lk.calc_shared) === 1;

export interface CalcSharePerson {
  email: string;
  name: string | null;
  /** Who added them: "you", someone on their side (name), or null for the rep. */
  addedBy: string | null;
  you: boolean;
}
export interface CalcShareState {
  people: CalcSharePerson[];
  /** Whether this person may add people. */
  canAdd: boolean;
  /** How many numbers this person changed (for "a copy of my numbers"). */
  myChanges: number;
}

/** Calculator only: who can open the link, for the prospect's Share dialog. */
export async function calcShareState(db: Client, l: PublicLink, who: { email: string; team?: boolean | null }): Promise<CalcShareState> {
  const me = who.email.trim().toLowerCase();
  const c = await calcForLink(db, l, who);
  const mine = c && !who.team ? changeCount(c.draft, await numbersFor(db, l.dealId, me, c.lockPerf)) : 0;
  const nameOf = (e: string) => l.people.find((p) => p.email === e)?.name ?? e;
  return {
    people: l.people.map((p: ShareLinkPerson) => ({ email: p.email, name: p.name, addedBy: p.addedBy == null ? null : p.addedBy === me ? 'you' : nameOf(p.addedBy), you: p.email === me })),
    canAdd: !!c && l.calcOnly && l.calcAddPeople && !who.team && l.people.some((p) => p.email === me),
    myChanges: mine,
  };
}

/**
 * Someone on a calculator-only link gives a colleague access: they're added to the link (the prospect sends the link
 * themselves; Teton emails nothing), starting from Teton's case or a copy of the adder's numbers. Tells the deal's owner.
 */
export async function addCalcPerson(db: Client, l: PublicLink, who: { email: string; team?: boolean | null }, input: { email?: unknown; name?: unknown; startFrom?: unknown }): Promise<CalcShareState> {
  const st = await calcShareState(db, l, who);
  if (!st.canAdd) throw httpError(who.team ? 'Use the Share dialog on the deal to add people' : 'You can’t add people to this link', 403);
  const name = String(input.name ?? '').trim();
  if (!name) throw httpError('Add their name', 400);
  const [p] = normalizePeople([{ email: input.email, name }]);
  if (!p) throw httpError('Add their work email', 400);
  if (l.people.some((x) => x.email === p.email) || l.team.some((t) => t.email === p.email)) throw httpError(`${p.email} can already open it`, 400);
  if (l.people.length >= 50) throw httpError('This link has as many people as it can take', 400);
  const me = who.email.trim().toLowerCase();
  const copy = input.startFrom === 'copy';
  const r = await db.execute({ sql: 'INSERT INTO share_link_emails (link_id, email, name, added_by, start_from) VALUES (?, ?, ?, ?, ?) RETURNING id', args: [l.id, p.email, p.name, me, copy ? 'copy' : 'teton'] });
  // Their own numbers from here on: a copy of the adder's (Teton's case otherwise).
  const c = await calcForLink(db, l, who);
  const mine = c ? await numbersFor(db, l.dealId, me, c.lockPerf) : {};
  await db.execute(
    copy && Object.keys(mine).length
      ? { sql: `INSERT INTO roi_calc_numbers (deal_id, email, overrides) VALUES (?, ?, ?) ON CONFLICT(deal_id, email) DO UPDATE SET overrides = excluded.overrides, updated_at = datetime('now')`, args: [l.dealId, p.email, JSON.stringify(mine)] }
      : { sql: 'DELETE FROM roi_calc_numbers WHERE deal_id = ? AND email = ?', args: [l.dealId, p.email] },
  );
  if (l.ownerId != null) await db.execute({ sql: "INSERT OR IGNORE INTO user_notifications (user_id, deal_id, kind, task_id) VALUES (?, ?, 'prospect_calc_add', ?)", args: [l.ownerId, l.dealId, Number(r.rows[0].id)] });
  const { linkByToken } = await import('./shareLinks');
  return calcShareState(db, (await linkByToken(db, l.token))!, who);
}
