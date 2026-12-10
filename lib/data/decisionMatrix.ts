/**
 * The deal room's vendor decision matrix, server side. The prospect's team shares one setup (vendors, categories,
 * criteria, weights, notes); each person's scores are their own, with their choice of what Teton sees of them (full,
 * anonymized or hidden). Teton only ever gets `repView`: hidden people's scores never leave the server, and once anyone
 * anonymizes, the vendor names don't either.
 */
import type { Client } from '@libsql/client';
import { listResources, dealOfQuote } from './dealRooms';
import type { PublicLink } from './shareLinks';
import type { Resource } from '@/lib/resources/model';
import { PCOL, blankSetup, isShare, repView, sanitizeScores, sanitizeSetup, type MxPerson, type MxScores, type MxSetup, type MxShare, type MxState } from '@/lib/matrix/model';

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
  const add = (email: string, name: string | null) => {
    const e = lc(email);
    if (!e || team.has(e)) return;
    if (!names.has(e)) order.push(e);
    if (name && !names.get(e)) names.set(e, name);
    else if (!names.has(e)) names.set(e, null);
  };
  for (const x of (await db.execute({ sql: 'SELECT e.email, e.name FROM share_link_emails e JOIN share_links l ON l.id = e.link_id WHERE l.deal_id = ? ORDER BY e.id', args: [dealId] })).rows) add(String(x.email), x.name == null ? null : String(x.name));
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
      role: titles.get(email)?.title ?? null,
      c: PCOL[i % PCOL.length],
      share: s && isShare(s.share) ? (s.share as MxShare) : 'full',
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
  if (!people.some((p) => p.email === me)) people.push({ id: `p${people.length + 1}`, email: me, name: me, role: null, c: PCOL[people.length % PCOL.length], share: 'full', scores: {} });
  return { setup, people: people.map((p) => ({ ...strip(p), ...(p.email === me ? { me: true } : {}) })), rep: false, masked: false, canEdit: true, resourceId: card.id };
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
  const cur = (await db.execute({ sql: 'SELECT scores, share FROM decision_matrix_scores WHERE deal_id = ? AND email = ?', args: [l.dealId, email] })).rows[0];
  const setup = await setupFor(db, l.dealId);
  const scores = input.scores !== undefined ? sanitizeScores(input.scores, setup) : cur ? sanitizeScores(parse(cur.scores), setup) : {};
  const share: MxShare = isShare(input.share) ? input.share : cur && isShare(cur.share) ? (cur.share as MxShare) : 'full';
  await db.execute({
    sql: `INSERT INTO decision_matrix_scores (deal_id, email, scores, share) VALUES (?, ?, ?, ?)
          ON CONFLICT(deal_id, email) DO UPDATE SET scores = excluded.scores, share = excluded.share, updated_at = datetime('now')`,
    args: [l.dealId, email, JSON.stringify(scores), share],
  });
  return { scores, share };
}
