/**
 * The deal room's vendor decision matrix, server side. The prospect's team shares one setup (vendors, categories,
 * criteria, weights, notes); each person's scores are their own, with their choice of what Teton sees of them (full,
 * anonymized or hidden; private until they choose otherwise). Teton only ever gets `repView`: hidden people's scores never leave the server, and once anyone
 * anonymizes, the vendor names don't either.
 */
import type { Client } from '@libsql/client';
import { listResources, dealOfQuote } from './dealRooms';
import { normalizePeople, type PublicLink } from './shareLinks';
import type { Resource } from '@/lib/resources/model';
import { PCOL, blankSetup, isShare, progress, repView, sanitizeScores, sanitizeSetup, startingSetup, type MxPerson, type MxScores, type MxSetup, type MxShare, type MxState } from '@/lib/matrix/model';

const httpError = (message: string, status: number) => Object.assign(new Error(message), { status });
const parse = (v: unknown): unknown => {
  try {
    return JSON.parse(String(v ?? '{}'));
  } catch {
    return {};
  }
};
const lc = (e: string) => e.trim().toLowerCase();

export const MATRIX_TITLE = 'Vendor decision matrix';
/** What Teton sees of someone until they choose: nothing (private). */
export const DEFAULT_SHARE: MxShare = 'hidden';

export async function matrixCard(db: Client, dealId: number): Promise<Resource | null> {
  return (await listResources(db, dealId)).find((r) => r.kind === 'matrix') ?? null;
}

async function dealName(db: Client, dealId: number) {
  const r = await db.execute({ sql: 'SELECT customer_name AS name FROM deals WHERE id = ?', args: [dealId] });
  return r.rows.length ? String(r.rows[0].name ?? '') : '';
}

/** The team's setup, or a fresh one (the workbook's criteria, the deal's name as the organization). */
export async function setupFor(db: Client, dealId: number): Promise<MxSetup> {
  const r = await db.execute({ sql: 'SELECT setup FROM decision_matrix WHERE deal_id = ?', args: [dealId] });
  const org = await dealName(db, dealId);
  return r.rows.length ? sanitizeSetup(parse(r.rows[0].setup), org) : blankSetup(org);
}

/** Teton's people on the deal (the owner and collaborators): their looks aren't the prospect's. */
async function teamEmails(db: Client, dealId: number) {
  const r = await db.execute({ sql: 'SELECT u.email FROM users u WHERE u.id = (SELECT owner_id FROM deals WHERE id = ?) OR u.id IN (SELECT user_id FROM deal_collaborators WHERE deal_id = ?)', args: [dealId, dealId] });
  return new Set(r.rows.map((x) => lc(String(x.email))));
}

/**
 * Everyone scoring: the people on the deal's links (in the order they were added) and anyone who has saved scores,
 * with their names, titles (from the deal's contacts), scores and sharing choice.
 */
export async function peopleFor(db: Client, dealId: number, setup: MxSetup): Promise<Array<MxPerson & { email: string }>> {
  const team = await teamEmails(db, dealId);
  const order: string[] = [];
  const names = new Map<string, string | null>();
  const roles = new Map<string, string>();
  const add = (email: string, name: string | null) => {
    const e = lc(email);
    if (!e || team.has(e)) return;
    if (!names.has(e)) order.push(e);
    if (name && !names.get(e)) names.set(e, name);
    else if (!names.has(e)) names.set(e, null);
  };
  for (const x of (await db.execute({ sql: 'SELECT e.email, e.name, e.role FROM share_link_emails e JOIN share_links l ON l.id = e.link_id WHERE l.deal_id = ? ORDER BY e.id', args: [dealId] })).rows) {
    add(String(x.email), x.name == null ? null : String(x.name));
    if (x.role != null && String(x.role).trim()) roles.set(lc(String(x.email)), String(x.role));
  }
  const rows = (await db.execute({ sql: 'SELECT email, scores, share FROM decision_matrix_scores WHERE deal_id = ? ORDER BY id', args: [dealId] })).rows;
  for (const x of rows) add(String(x.email), null);
  const titles = new Map<string, { name: string | null; title: string | null }>();
  for (const x of (await db.execute({ sql: 'SELECT email, name, title FROM deal_contacts WHERE deal_id = ?', args: [dealId] })).rows) titles.set(lc(String(x.email)), { name: x.name == null ? null : String(x.name), title: x.title == null ? null : String(x.title) });
  const saved = new Map(rows.map((x) => [lc(String(x.email)), x]));
  return order.map((email, i) => {
    const s = saved.get(email);
    const name = names.get(email) || titles.get(email)?.name || email;
    return {
      id: `p${i + 1}`,
      email,
      name,
      role: titles.get(email)?.title ?? roles.get(email) ?? null,
      c: PCOL[i % PCOL.length],
      share: s && isShare(s.share) ? (s.share as MxShare) : DEFAULT_SHARE,
      scores: s ? sanitizeScores(parse(s.scores), setup) : {},
    };
  });
}

const strip = (p: MxPerson & { email?: string }): MxPerson => {
  const { email: _e, ...x } = p;
  return x;
};

/** Teton's read-only view of the deal's matrix (null: no matrix card). */
export async function matrixForRep(db: Client, quoteId: number): Promise<(MxState & { resourceId: number }) | null> {
  const d = await dealOfQuote(db, quoteId);
  const card = await matrixCard(db, d.dealId);
  if (!card) return null;
  const setup = await setupFor(db, d.dealId);
  const v = repView(setup, (await peopleFor(db, d.dealId, setup)).map(strip));
  return { ...v, rep: true, canEdit: false, resourceId: card.id };
}

/** The matrix for someone on a link: the whole team's scores, theirs marked (Teton's people get the rep view). */
export async function matrixForLink(db: Client, l: PublicLink, who: { email: string; team?: boolean | null }): Promise<(MxState & { resourceId: number }) | null> {
  const card = await matrixCard(db, l.dealId);
  if (!card || card.hidden) return null;
  const setup = await setupFor(db, l.dealId);
  const people = await peopleFor(db, l.dealId, setup);
  if (who.team) return { ...repView(setup, people.map(strip)), rep: true, canEdit: false, resourceId: card.id };
  const me = lc(who.email);
  const firstVisit = !(await db.execute({ sql: 'SELECT 1 FROM decision_matrix_scores WHERE deal_id = ? AND email = ?', args: [l.dealId, me] })).rows.length;
  if (!people.some((p) => p.email === me)) people.push({ id: `p${people.length + 1}`, email: me, name: me, role: null, c: PCOL[people.length % PCOL.length], share: DEFAULT_SHARE, scores: {} });
  return { setup, people: people.map((p) => ({ ...strip(p), ...(p.email === me ? { me: true } : {}) })), rep: false, masked: false, canEdit: true, firstVisit, resourceId: card.id };
}

async function editable(db: Client, l: PublicLink, who: { email: string; team?: boolean | null }) {
  const card = await matrixCard(db, l.dealId);
  if (!card || card.hidden) throw httpError('The decision matrix isn’t available on this link', 404);
  if (who.team) throw httpError('Only the prospect’s team can change the decision matrix', 403);
}

/** Save the shared setup (replaces it). Returns what was kept. */
export async function saveSetup(db: Client, l: PublicLink, who: { email: string; team?: boolean | null }, raw: unknown): Promise<MxSetup> {
  await editable(db, l, who);
  const setup = sanitizeSetup(raw, await dealName(db, l.dealId));
  if (setup.vendors.length < 2) throw httpError('Keep at least two to compare', 400);
  if (!setup.cats.length) throw httpError('Keep at least one category', 400);
  await db.execute({
    sql: `INSERT INTO decision_matrix (deal_id, setup, updated_by) VALUES (?, ?, ?)
          ON CONFLICT(deal_id) DO UPDATE SET setup = excluded.setup, updated_by = excluded.updated_by, updated_at = datetime('now')`,
    args: [l.dealId, JSON.stringify(setup), lc(who.email)],
  });
  return setup;
}

/** Save this person's scores and/or sharing choice. */
export async function saveMine(db: Client, l: PublicLink, who: { email: string; team?: boolean | null }, input: { scores?: unknown; share?: unknown }): Promise<{ scores: MxScores; share: MxShare }> {
  await editable(db, l, who);
  const email = lc(who.email);
  const cur = (await db.execute({ sql: 'SELECT scores, share, done_at FROM decision_matrix_scores WHERE deal_id = ? AND email = ?', args: [l.dealId, email] })).rows[0];
  const setup = await setupFor(db, l.dealId);
  const scores = input.scores !== undefined ? sanitizeScores(input.scores, setup) : cur ? sanitizeScores(parse(cur.scores), setup) : {};
  const share: MxShare = isShare(input.share) ? input.share : cur && isShare(cur.share) ? (cur.share as MxShare) : DEFAULT_SHARE;
  const r = await db.execute({
    sql: `INSERT INTO decision_matrix_scores (deal_id, email, scores, share) VALUES (?, ?, ?, ?)
          ON CONFLICT(deal_id, email) DO UPDATE SET scores = excluded.scores, share = excluded.share, updated_at = datetime('now') RETURNING id`,
    args: [l.dealId, email, JSON.stringify(scores), share],
  });
  // Scored everything for the first time: tell the deal's owner (unless they keep it private), once.
  const p = progress(setup, { id: '', name: '', role: null, c: '', share, scores });
  if (p.need > 0 && p.done >= p.need && !cur?.done_at) {
    const id = Number(r.rows[0].id);
    await db.execute({ sql: "UPDATE decision_matrix_scores SET done_at = datetime('now') WHERE id = ?", args: [id] });
    if (share !== 'hidden' && l.ownerId != null) await db.execute({ sql: "INSERT OR IGNORE INTO user_notifications (user_id, deal_id, kind, task_id) VALUES (?, ?, 'prospect_matrix_done', ?)", args: [l.ownerId, l.dealId, id] });
  }
  return { scores, share };
}

/**
 * How the "finished scoring" notification names someone, as of now: their name if they share full scores,
 * "Evaluator N" (no email) if anonymized, null (no notification) if private.
 */
export async function matrixDoneLabel(db: Client, dealId: number, email: string): Promise<{ who: string; email: string; done: number } | null> {
  const setup = await setupFor(db, dealId);
  const people = await peopleFor(db, dealId, setup);
  const i = people.findIndex((p) => p.email === lc(email));
  if (i < 0) return null;
  const p = people[i];
  if (p.share === 'hidden') return null;
  const done = progress(setup, p).done;
  return p.share === 'anon' ? { who: `Evaluator ${i + 1}`, email: '', done } : { who: p.name, email: p.email, done };
}

/**
 * Sharing the matrix on its own: the deal room's matrix card (added, or shown again), and, if the prospect's team
 * hasn't saved a setup yet, the starting point the rep chose (Teton's standard criteria or blank, and their vendors).
 */
export async function ensureMatrixCard(db: Client, quoteId: number, dealId: number, userId: number, start: { blank?: unknown; vendors?: unknown } | null): Promise<void> {
  const card = await matrixCard(db, dealId);
  if (card) await db.execute({ sql: 'UPDATE deal_resources SET hidden = 0 WHERE id = ?', args: [card.id] });
  else {
    const { addResource } = await import('./dealRooms');
    await addResource(db, quoteId, { kind: 'matrix' }, userId);
  }
  if (!start) return;
  const has = await db.execute({ sql: 'SELECT 1 FROM decision_matrix WHERE deal_id = ?', args: [dealId] });
  if (has.rows.length) return;
  const setup = startingSetup(await dealName(db, dealId), { blank: start.blank === true, vendors: start.vendors });
  await db.execute({ sql: 'INSERT INTO decision_matrix (deal_id, setup, updated_by) VALUES (?, ?, NULL)', args: [dealId, JSON.stringify(setup)] });
}

/** The rep's Share dialog: whether the prospect's team has set the matrix up yet (then the starting point is theirs). */
export async function matrixStartState(db: Client, quoteId: number): Promise<{ started: boolean; vendors: number; cats: number; names: string[] | null; blank: boolean }> {
  const d = await dealOfQuote(db, quoteId);
  const r = await db.execute({ sql: 'SELECT setup, updated_by FROM decision_matrix WHERE deal_id = ?', args: [d.dealId] });
  if (!r.rows.length) return { started: false, vendors: 0, cats: 0, names: null, blank: false };
  const s = sanitizeSetup(parse(r.rows[0].setup), '');
  const scored = await db.execute({ sql: "SELECT 1 FROM decision_matrix_scores WHERE deal_id = ? AND scores <> '{}' LIMIT 1", args: [d.dealId] });
  const names = s.vendors.filter((v) => !v.base && v.name.trim()).map((v) => v.name.trim());
  return { started: r.rows[0].updated_by != null || scored.rows.length > 0, vendors: names.length, cats: s.cats.length, names, blank: s.cats.length === 1 && !s.cats[0].name.trim() };
}

export interface MatrixTeamPerson {
  name: string;
  email: string;
  role: string | null;
  /** Scores entered of the most there could be (null for Teton's people looking: progress is the team's business). */
  done: number | null;
  need: number | null;
  you: boolean;
  /** Who added them: "you", a teammate's name, or null (Teton). */
  addedBy: string | null;
}
export interface MatrixTeam {
  people: MatrixTeamPerson[];
  /** This person may add teammates. */
  canAdd: boolean;
  /** Teton's owner, for "Ask Kevin at Teton". */
  ownerName: string;
}

/** Matrix only: the evaluation team, for the Team dialog. */
export async function matrixTeam(db: Client, l: PublicLink, who: { email: string; team?: boolean | null }): Promise<MatrixTeam> {
  const card = await matrixCard(db, l.dealId);
  if (!card || card.hidden) throw httpError('The decision matrix isn’t available on this link', 404);
  const me = lc(who.email);
  const setup = await setupFor(db, l.dealId);
  const people = await peopleFor(db, l.dealId, setup);
  const byEmail = new Map(people.map((p) => [p.email, p]));
  const nameOf = (e: string) => l.people.find((p) => p.email === e)?.name ?? byEmail.get(e)?.name ?? e;
  return {
    people: l.people.map((x) => {
      const p = byEmail.get(x.email);
      const pr = who.team ? null : progress(setup, p);
      return { name: x.name || p?.name || x.email, email: x.email, role: p?.role ?? x.role ?? null, done: pr ? pr.done : null, need: pr ? pr.need : null, you: x.email === me, addedBy: x.addedBy == null ? null : x.addedBy === me ? 'you' : nameOf(x.addedBy) };
    }),
    canAdd: l.matrixOnly && l.matrixAddPeople && !who.team && l.people.some((p) => p.email === me),
    ownerName: l.ownerName,
  };
}

/**
 * Someone on a matrix-only link brings in a teammate: they're added to the link (the prospect sends the link
 * themselves; Teton emails nothing). Tells the deal's owner.
 */
export async function addMatrixPerson(db: Client, l: PublicLink, who: { email: string; team?: boolean | null }, input: { email?: unknown; name?: unknown; role?: unknown }): Promise<MatrixTeam> {
  const st = await matrixTeam(db, l, who);
  if (!st.canAdd) throw httpError(who.team ? 'Use the Share dialog on the deal to add people' : 'You can’t add people to this link', 403);
  const name = String(input.name ?? '').trim();
  if (!name) throw httpError('Add their name', 400);
  const [p] = normalizePeople([{ email: input.email, name }]);
  if (!p) throw httpError('Add their work email', 400);
  if (l.people.some((x) => x.email === p.email) || l.team.some((t) => t.email === p.email)) throw httpError(`${p.email} can already open it`, 400);
  if (l.people.length >= 50) throw httpError('This link has as many people as it can take', 400);
  const role = String(input.role ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || null;
  const r = await db.execute({ sql: 'INSERT INTO share_link_emails (link_id, email, name, added_by, role) VALUES (?, ?, ?, ?, ?) RETURNING id', args: [l.id, p.email, p.name, lc(who.email), role] });
  if (l.ownerId != null) await db.execute({ sql: "INSERT OR IGNORE INTO user_notifications (user_id, deal_id, kind, task_id) VALUES (?, ?, 'prospect_matrix_add', ?)", args: [l.ownerId, l.dealId, Number(r.rows[0].id)] });
  const { linkByToken } = await import('./shareLinks');
  return matrixTeam(db, (await linkByToken(db, l.token))!, who);
}
