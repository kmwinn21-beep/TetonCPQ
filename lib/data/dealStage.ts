/**
 * The deal's stage (lib/quote/stages.ts) from what's in the database: floor plans, counts, scope approval, share
 * emails, the agreement and its signing. Also the actions behind it: approve scope (RevOps / admins), withdraw it,
 * and steps done outside the app (the proposal emailed directly).
 */
import type { Client, Row } from '@libsql/client';
import { normalizeDraft, type QuoteDraft } from '@/lib/quote/draft';
import { scopeByCommunity } from '@/lib/proposal/scopeByCommunity';
import { hasScopeCounts, scopeKey, type ScopeApproval } from '@/lib/quote/scopeStamp';
import { STAGES, stageView, type StageFacts, type StageId, type StageView } from '@/lib/quote/stages';

const httpError = (message: string, status = 400) => Object.assign(new Error(message), { status });
const str = (v: unknown) => (v == null ? null : String(v));
const line = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

export interface StageActivity {
  at: string;
  text: string;
}
export interface StageDetail {
  quote: { createdAt: string; owner: string | null; sharedAt: string | null; sharedContent: 'both' | 'room' | null };
  scoping: { plans: number; communities: number; beds: number; hasCounts: boolean; approval: (ScopeApproval & { stale: boolean }) | null };
  proposal: { sentAt: string | null; manual: boolean; people: Array<{ name: string; opened: boolean; views: number }>; versionNo: number | null };
  agreement: {
    requestedBy: string | null;
    docs: Array<{ id: number; name: string; status: string; prospectRounds: number; finalPdf: boolean }>;
    signing: StageFacts['agreement']['signing'];
    prospectRounds: number;
    turn: 'teton' | 'prospect' | null;
  };
}
export interface DealStage {
  view: StageView;
  detail: StageDetail;
  activity: Record<StageId, StageActivity[]>;
}

async function draftOf(db: Client, quoteId: number): Promise<QuoteDraft> {
  const v = (await db.execute({ sql: "SELECT inputs_json FROM quote_versions WHERE quote_id = ? AND status = 'draft'", args: [quoteId] })).rows[0];
  return normalizeDraft(JSON.parse(String(v?.inputs_json ?? '{}')) as QuoteDraft);
}

async function quoteOf(db: Client, dealId: number): Promise<number> {
  const q = (await db.execute({ sql: 'SELECT id FROM quotes WHERE deal_id = ? ORDER BY id LIMIT 1', args: [dealId] })).rows[0];
  if (!q) throw httpError('Deal not found', 404);
  return Number(q.id);
}

/** The deal's current scope approval (not withdrawn), whether or not it still matches the counts. */
export async function scopeApprovalOf(db: Client, dealId: number): Promise<ScopeApproval | null> {
  const r = (await db.execute({ sql: 'SELECT s.*, u.name AS uname FROM scope_approvals s LEFT JOIN users u ON u.id = s.approved_by WHERE s.deal_id = ? AND s.withdrawn_at IS NULL ORDER BY s.id DESC LIMIT 1', args: [dealId] })).rows[0];
  return r ? { id: Number(r.id), approvedAt: String(r.approved_at), approvedBy: String(r.uname ?? 'Teton'), note: str(r.note), scopeKey: String(r.scope_key) } : null;
}

/** The stamp to show for a deal, if its approval still covers the counts (prospect pages, PDFs). */
export async function liveScopeApproval(db: Client, dealId: number): Promise<ScopeApproval | null> {
  const a = await scopeApprovalOf(db, dealId);
  if (!a) return null;
  return a.scopeKey === scopeKey(await draftOf(db, await quoteOf(db, dealId))) ? a : null;
}

export async function stageFacts(db: Client, dealId: number) {
  const deal = (await db.execute({ sql: 'SELECT d.created_at, d.status, u.name AS owner FROM deals d LEFT JOIN users u ON u.id = d.owner_id WHERE d.id = ?', args: [dealId] })).rows[0];
  if (!deal) throw httpError('Deal not found', 404);
  const quoteId = await quoteOf(db, dealId);
  const draft = await draftOf(db, quoteId);
  const plans = (await db.execute({ sql: 'SELECT COUNT(*) AS n, MIN(created_at) AS first FROM floor_plans WHERE quote_id = ? AND complete = 1', args: [quoteId] })).rows[0];
  const approval = await scopeApprovalOf(db, dealId);
  const stale = !!approval && approval.scopeKey !== scopeKey(draft);

  // Share emails: the first one (any link), and the proposal ones after scope was approved.
  const emails = (await db.execute({ sql: 'SELECT l.content, l.version_id, e.email, e.name, e.emailed_at, e.first_opened_at, e.views FROM share_link_emails e JOIN share_links l ON l.id = e.link_id WHERE l.deal_id = ? AND e.emailed_at IS NOT NULL ORDER BY e.emailed_at', args: [dealId] })).rows;
  const first = emails[0];
  const manual = (await db.execute({ sql: "SELECT created_at FROM deal_stage_events WHERE deal_id = ? AND kind = 'proposal_sent' ORDER BY id LIMIT 1", args: [dealId] })).rows[0];
  const shareAfter = approval ? emails.find((e) => String(e.content) !== 'room' && String(e.emailed_at) >= approval.approvedAt) : undefined;
  const proposalSentAt = approval ? ([str(shareAfter?.emailed_at), str(manual?.created_at)].filter((x): x is string => !!x).sort()[0] ?? null) : null;

  // The agreement: requests, documents, rounds, signing.
  const req = (await db.execute({ sql: 'SELECT MIN(created_at) AS first, MIN(sent_at) AS sent, (SELECT COALESCE(name, email) FROM agreement_requests WHERE deal_id = ? ORDER BY id LIMIT 1) AS who FROM agreement_requests WHERE deal_id = ?', args: [dealId, dealId] })).rows[0];
  const ag = (await db.execute({ sql: 'SELECT id, status, signed_at FROM agreement_docs WHERE deal_id = ?', args: [dealId] })).rows[0];
  let docs: Row[] = [];
  let rounds: Row[] = [];
  if (ag) {
    docs = (await db.execute({ sql: 'SELECT id, name, status, finalized_at, final_pdf_id, version FROM agreement_documents WHERE agreement_id = ? AND skipped = 0 ORDER BY position, id', args: [Number(ag.id)] })).rows;
    rounds = (await db.execute({ sql: 'SELECT r.document_id, r.side, r.created_at, r.sent_at FROM agreement_rounds r JOIN agreement_documents d ON d.id = r.document_id WHERE r.agreement_id = ? AND r.version = d.version', args: [Number(ag.id)] })).rows;
  }
  const tetonRounds = rounds.filter((r) => r.side === 'teton');
  const prospectSent = (id: number) => rounds.filter((r) => Number(r.document_id) === id && r.side === 'prospect' && r.sent_at != null).length;
  const docViews = docs.map((d) => ({ id: Number(d.id), name: String(d.name), status: String(d.status), prospectRounds: prospectSent(Number(d.id)), finalPdf: d.final_pdf_id != null }));
  const finals = docs.filter((d) => d.status === 'final');
  const sig = (await db.execute({ sql: "SELECT * FROM signature_requests WHERE deal_id = ? AND status IN ('sent', 'completed') ORDER BY id DESC LIMIT 1", args: [dealId] })).rows[0];
  let signing: StageFacts['agreement']['signing'] = null;
  if (sig) {
    const signers = (await db.execute({ sql: 'SELECT side, name, status, signed_at FROM signature_signers WHERE request_id = ? ORDER BY id', args: [Number(sig.id)] })).rows;
    const pros = signers.filter((s) => s.side === 'prospect');
    const done = pros.length > 0 && pros.every((s) => s.status === 'signed');
    signing = {
      sentAt: String(sig.created_at),
      prospectSigned: done,
      prospectSignedAt: done ? (pros.map((s) => String(s.signed_at ?? '')).sort().pop() ?? null) : null,
      countersigner: str(signers.find((s) => s.side === 'teton')?.name),
      signers: pros.map((s) => `${String(s.name)}${s.status === 'signed' ? ' ✓' : ''}`),
    };
  }
  const signedAt = ag && String(ag.status) === 'signed' ? String(ag.signed_at ?? sig?.completed_at ?? '') || null : null;
  const reached = Object.fromEntries((await db.execute({ sql: 'SELECT stage, reached_at FROM deal_stage_reached WHERE deal_id = ?', args: [dealId] })).rows.map((r) => [String(r.stage), String(r.reached_at)])) as StageFacts['reached'];
  const firstOf = (xs: Array<unknown>) => xs.map(str).filter((x): x is string => !!x).sort()[0] ?? null;

  const facts: StageFacts = {
    createdAt: String(deal.created_at),
    sharedAt: str(first?.emailed_at),
    sharedContent: first ? (String(first.content) === 'room' ? 'room' : 'both') : null,
    firstPlanAt: str(plans.first),
    hasPlans: Number(plans.n) > 0,
    hasCounts: hasScopeCounts(draft),
    scope: approval ? { approvedAt: approval.approvedAt, approvedBy: approval.approvedBy, stale } : null,
    proposalSentAt,
    proposalSentManual: !!manual,
    agreement: {
      requestedAt: str(req?.first),
      requestedBy: str(req?.who),
      draftedAt: firstOf(tetonRounds.map((r) => r.created_at)),
      sentAt: firstOf([...tetonRounds.map((r) => r.sent_at), req?.sent]),
      prospectRounds: Math.max(0, ...docViews.map((d) => d.prospectRounds)),
      turn: docs.some((d) => d.status === 'with_teton') ? 'teton' : docs.some((d) => d.status === 'with_prospect') ? 'prospect' : null,
      docs: docs.length,
      finals: finals.length,
      allFinalAt: docs.length && finals.length === docs.length ? firstOf([finals.map((d) => String(d.finalized_at ?? '')).sort().pop()]) : null,
      finalPdfs: docs.filter((d) => d.final_pdf_id != null).length,
      signing,
      signedAt,
    },
    reached,
  };
  return { facts, quoteId, draft, approval, stale, owner: str(deal.owner), plans: Number(plans.n), emails, docViews };
}

const nowSql = () => new Date().toISOString().replace('T', ' ').slice(0, 19);

/** Where the deal stands, with each stage's detail and recent activity. Records stages reached for the first time. */
export async function dealStage(db: Client, dealId: number): Promise<DealStage> {
  const f = await stageFacts(db, dealId);
  const view = stageView(f.facts);
  // Keep the first time each stage was reached (so they never move back).
  for (const s of view.stages.slice(0, view.current + 1)) {
    if (f.facts.reached[s.id]) continue;
    const at = s.at ?? nowSql();
    await db.execute({ sql: 'INSERT OR IGNORE INTO deal_stage_reached (deal_id, stage, reached_at) VALUES (?, ?, ?)', args: [dealId, s.id, at] });
    s.at = at;
  }
  const scope = scopeByCommunity(f.draft);
  const people = new Map<string, { name: string; opened: boolean; views: number }>();
  for (const e of f.emails) if (String(e.content) !== 'room') people.set(String(e.email), { name: String(e.name ?? e.email), opened: e.first_opened_at != null, views: Number(e.views ?? 0) });
  const proposalVersion = f.emails.filter((e) => String(e.content) !== 'room').pop()?.version_id;
  const versionNo = proposalVersion != null ? Number((await db.execute({ sql: 'SELECT version_no FROM quote_versions WHERE id = ?', args: [Number(proposalVersion)] })).rows[0]?.version_no ?? 0) || null : null;
  const detail: StageDetail = {
    quote: { createdAt: f.facts.createdAt, owner: f.owner, sharedAt: f.facts.sharedAt, sharedContent: f.facts.sharedContent },
    scoping: { plans: f.plans, communities: scope.rows.length, beds: scope.total.beds, hasCounts: f.facts.hasCounts, approval: f.approval ? { ...f.approval, stale: f.stale } : null },
    proposal: { sentAt: f.facts.proposalSentAt, manual: f.facts.proposalSentManual, people: [...people.values()], versionNo },
    agreement: { requestedBy: f.facts.agreement.requestedBy, docs: f.docViews, signing: f.facts.agreement.signing, prospectRounds: f.facts.agreement.prospectRounds, turn: f.facts.agreement.turn },
  };
  return { view, detail, activity: await activityOf(db, dealId, f.quoteId) };
}

/** Recent activity per stage (newest first, a handful each). */
async function activityOf(db: Client, dealId: number, quoteId: number): Promise<Record<StageId, StageActivity[]>> {
  const out = Object.fromEntries(STAGES.map((s) => [s.id, [] as StageActivity[]])) as Record<StageId, StageActivity[]>;
  const push = (k: StageId, at: unknown, text: string) => at && out[k].push({ at: String(at), text });
  const d = (await db.execute({ sql: 'SELECT d.created_at, u.name FROM deals d LEFT JOIN users u ON u.id = d.owner_id WHERE d.id = ?', args: [dealId] })).rows[0];
  push('quote', d?.created_at, `${String(d?.name ?? 'Someone')} created the deal`);
  for (const e of (await db.execute({ sql: 'SELECT l.content, e.name, e.email, e.emailed_at, e.first_opened_at FROM share_link_emails e JOIN share_links l ON l.id = e.link_id WHERE l.deal_id = ? AND e.emailed_at IS NOT NULL ORDER BY e.emailed_at DESC LIMIT 12', args: [dealId] })).rows) {
    const who = String(e.name ?? e.email);
    const room = String(e.content) === 'room';
    push(room ? 'quote' : 'proposal', e.emailed_at, room ? `Deal room shared with ${who}` : `Proposal shared with ${who}`);
    if (e.first_opened_at) push(room ? 'quote' : 'proposal', e.first_opened_at, `${who} opened the ${room ? 'deal room' : 'proposal'}`);
  }
  for (const p of (await db.execute({ sql: 'SELECT f.name, f.created_at, u.name AS uname FROM floor_plans f LEFT JOIN users u ON u.id = f.uploaded_by WHERE f.quote_id = ? AND f.complete = 1 ORDER BY f.id DESC LIMIT 6', args: [quoteId] })).rows)
    push('scoping', p.created_at, `${String(p.uname ?? 'The prospect')} uploaded ${String(p.name)}`);
  for (const s of (await db.execute({ sql: 'SELECT s.approved_at, s.note, s.withdrawn_at, a.name AS aname, w.name AS wname FROM scope_approvals s LEFT JOIN users a ON a.id = s.approved_by LEFT JOIN users w ON w.id = s.withdrawn_by WHERE s.deal_id = ? ORDER BY s.id DESC LIMIT 4', args: [dealId] })).rows) {
    push('scoping', s.approved_at, `${String(s.aname ?? 'Someone')} approved scope${s.note ? ` (“${String(s.note)}”)` : ''}`);
    if (s.withdrawn_at) push('scoping', s.withdrawn_at, `${String(s.wname ?? 'Someone')} withdrew the scope approval`);
  }
  for (const e of (await db.execute({ sql: 'SELECT e.kind, e.note, e.created_at, u.name FROM deal_stage_events e LEFT JOIN users u ON u.id = e.created_by WHERE e.deal_id = ? ORDER BY e.id DESC LIMIT 6', args: [dealId] })).rows)
    if (e.kind === 'proposal_sent') push('proposal', e.created_at, `${String(e.name ?? 'Someone')} marked the proposal sent${e.note ? ` (“${String(e.note)}”)` : ''}`);
  for (const r of (await db.execute({ sql: 'SELECT COALESCE(name, email) AS who, created_at FROM agreement_requests WHERE deal_id = ? ORDER BY id DESC LIMIT 3', args: [dealId] })).rows)
    push('agreement', r.created_at, `${String(r.who)} requested an agreement`);
  for (const e of (await db.execute({ sql: "SELECT e.kind, e.message, e.created_at, COALESCE(u.name, e.actor_name, e.actor_email) AS who FROM agreement_events e JOIN agreement_docs a ON a.id = e.agreement_id LEFT JOIN users u ON u.id = e.actor_id WHERE a.deal_id = ? AND e.prospect_only = 0 AND e.kind NOT IN ('prospect_view', 'prospect_download') ORDER BY e.id DESC LIMIT 8", args: [dealId] })).rows)
    push(e.kind === 'signed' || e.kind === 'esign_completed' ? 'won' : 'agreement', e.created_at, `${String(e.who ?? 'Someone')} ${String(e.message)}`);
  for (const k of Object.keys(out) as StageId[]) out[k] = out[k].sort((a, b) => b.at.localeCompare(a.at)).slice(0, 5);
  return out;
}

/** RevOps / admins approve the deal's counts. `key` is the counts the approver saw (must match what's saved). */
export async function approveScope(db: Client, dealId: number, userId: number, input: { key?: unknown; note?: unknown }): Promise<ScopeApproval> {
  const quoteId = await quoteOf(db, dealId);
  const draft = await draftOf(db, quoteId);
  if (!hasScopeCounts(draft)) throw httpError('Add room types or bed counts first.');
  const key = scopeKey(draft);
  if (typeof input.key === 'string' && input.key !== key) throw httpError('The counts changed while you were looking. Check them again and approve.', 409);
  const summary = scopeByCommunity(draft);
  await db.execute({ sql: "UPDATE scope_approvals SET withdrawn_at = datetime('now'), withdrawn_by = ? WHERE deal_id = ? AND withdrawn_at IS NULL", args: [userId, dealId] });
  await db.execute({ sql: 'INSERT INTO scope_approvals (deal_id, approved_by, note, scope_key, summary) VALUES (?, ?, ?, ?, ?)', args: [dealId, userId, line(input.note, 300) || null, key, JSON.stringify({ rows: summary.rows, total: summary.total })] });
  return (await scopeApprovalOf(db, dealId))!;
}

export async function withdrawScope(db: Client, dealId: number, userId: number): Promise<void> {
  const r = await db.execute({ sql: "UPDATE scope_approvals SET withdrawn_at = datetime('now'), withdrawn_by = ? WHERE deal_id = ? AND withdrawn_at IS NULL", args: [userId, dealId] });
  if (!r.rowsAffected) throw httpError('There’s no scope approval to withdraw.');
}

/** The proposal went out some other way (emailed directly): it counts as shared. */
export async function markProposalSent(db: Client, dealId: number, userId: number, note: unknown): Promise<void> {
  if (!(await scopeApprovalOf(db, dealId))) throw httpError('Scope needs approving before the proposal counts as sent.');
  await db.execute({ sql: "INSERT INTO deal_stage_events (deal_id, kind, note, created_by) VALUES (?, 'proposal_sent', ?, ?)", args: [dealId, line(note, 300) || null, userId] });
}

/** The stamp for a version's counts (proposal, deal room): the approval date, if the approval covers them. */
export async function stampForDraft(db: Client, dealId: number, draft: QuoteDraft): Promise<{ approvedAt: string } | null> {
  const a = await scopeApprovalOf(db, dealId);
  return a && a.scopeKey === scopeKey(draft) ? { approvedAt: a.approvedAt } : null;
}
