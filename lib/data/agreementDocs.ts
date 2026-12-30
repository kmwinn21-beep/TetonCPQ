/**
 * The agreement, worked out in rounds of Word files (V1: everyone edits in Word).
 *
 * Teton uploads a draft and sends it. The prospect's reviewers download it, redline it in Word and upload their round;
 * a lead reviewer sends it to Teton. Teton accepts or rejects each change (tracked in Word, or found by comparing with
 * the previous round), writes Teton-only notes and replies the prospect sees, downloads the round with its decisions
 * applied, writes counters in Word and uploads that as the next round. The prospect can accept Teton's round. Teton
 * marks the agreement final (a clean Word file; nothing open; the deal's active version confirmed to match), then
 * signed (the deal is won).
 *
 * Who can do what on Teton's side comes from the roles & permissions matrix (agreement.*); on the prospect's side from
 * each person's level (view, comment, redline, lead). Signatories are always lead reviewers.
 *
 * Several documents per deal (V1.1): every deal starts with the admin's default documents (MSA and Order Form). Each
 * document has its own rounds, whose turn, acceptance and final; people, settings and "signed" are deal-wide, and
 * signed waits until every needed document is final. A document can be marked "not needed" (e.g. an MSA already on
 * file): hidden from the prospect and not waited for.
 */
import type { Client } from '@libsql/client';
import { reaches, type Grantee } from '@/lib/auth/permissions';
import { applyDecisions, parseDocx, titleOf, untrackedChanges, type Change, type Decision, type ParsedDoc } from '@/lib/agreement/docx';
import { zipSync } from 'fflate';
import { readBytes, saveBytes } from './storedFiles';
import { getDealDetails, signorsOfDetails } from './dealDetails';
import type { DealAccess } from './access';

const httpError = (message: string, status = 400) => Object.assign(new Error(message), { status });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
export const MAX_DOCX_BYTES = 4 * 1024 * 1024;
const line = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const para = (v: unknown, max: number) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);

export type Status = 'draft' | 'with_prospect' | 'with_teton' | 'final' | 'signed';
export type Level = 'none' | 'view' | 'comment' | 'redline' | 'lead';
const LEVELS: Level[] = ['none', 'view', 'comment', 'redline', 'lead'];
const atLeast = (l: Level, min: Level) => LEVELS.indexOf(l) >= LEVELS.indexOf(min);

export interface Settings {
  /** The signatory can invite reviewers (default on). */
  signatoryCanInvite: boolean;
  /** People the signatory invites see the proposal / deal room too (default: agreement only). */
  inviteesSeeProposal: boolean;
  inviteesSeeResources: boolean;
  /** The signatory can give the people they invite the proposal and deal room. */
  signatoryCanGiveTabs: boolean;
}
const DEFAULT_SETTINGS: Settings = { signatoryCanInvite: true, inviteesSeeProposal: false, inviteesSeeResources: false, signatoryCanGiveTabs: true };
const settingsOf = (raw: unknown): Settings => {
  try {
    const s = JSON.parse(String(raw ?? '{}')) as Partial<Settings>;
    return { ...DEFAULT_SETTINGS, ...Object.fromEntries(Object.entries(s).filter(([k, v]) => k in DEFAULT_SETTINGS && typeof v === 'boolean')) };
  } catch {
    return DEFAULT_SETTINGS;
  }
};

/** Teton's abilities on one deal's agreement (from the permission matrix). */
export interface TeamCaps {
  view: boolean;
  upload: boolean;
  /** Accept / reject changes, reply to the prospect, send rounds. */
  review: boolean;
  /** The prospect's people and their access. */
  people: boolean;
  /** Mark final and signed. */
  finish: boolean;
  /** Send the final documents for e-signature (remind, cancel). */
  sign: boolean;
  /** Log steps done outside the app (a round emailed directly, the prospect's redlines received by email). */
  log: boolean;
}
export function teamCaps(u: Grantee, a: Pick<DealAccess, 'isOwner' | 'isCollaborator' | 'archived'>): TeamCaps {
  const on = (key: string) => reaches(u, key, { isOwner: a.isOwner, collaboratorSwitch: a.isCollaborator });
  const view = on('agreement.view');
  const live = !a.archived;
  return { view, upload: live && on('agreement.upload'), review: live && on('agreement.review'), people: live && on('agreement.people'), finish: live && on('agreement.finish'), sign: live && on('agreement.sign'), log: live && on('deal.logSteps') };
}

export type Actor = { kind: 'team'; id: number; name: string; caps: TeamCaps } | { kind: 'prospect'; email: string; name: string | null; level: Level; signatory: boolean };

export interface NoteView {
  id: number;
  roundId: number | null;
  changeId: number | null;
  visibility: 'internal' | 'shared';
  body: string;
  author: string;
  team: boolean;
  createdAt: string;
}
export interface ChangeView {
  id: number;
  cid: string;
  kind: Change['kind'];
  author: string;
  date: string | null;
  deleted: string;
  inserted: string;
  paragraph: number | null;
  before: string;
  after: string;
  /** Touches price, term, pilot or similar commercial wording: check it against the price book's rules. */
  commercial: boolean;
  decision: Decision | null;
  decidedBy: string | null;
}
export interface RoundView {
  id: number;
  no: number;
  side: 'teton' | 'prospect';
  fileName: string;
  createdAt: string;
  uploadedBy: string;
  sent: boolean;
  sentAt: string | null;
  note: string | null;
  /** Prospect rounds not sent yet (the prospect's side only): who uploaded it, the lead reviewer asked to look first, or the note it was sent back with. */
  uploadedEmail: string | null;
  review: { by: string; byName: string; note: string | null } | null;
  returned: { by: string; note: string } | null;
  /** Sent or received by email and logged by Teton: the day it happened. */
  byEmail: { on: string } | null;
  /** The text, Word comments, and which change each of Word's change marks belongs to. */
  doc: Pick<ParsedDoc, 'paragraphs' | 'comments'> & { partOf?: Record<string, string> };
  changes: ChangeView[];
}
export interface PersonView {
  email: string;
  name: string | null;
  organization: string | null;
  /** Job title (signatories: from Deal details). */
  title: string | null;
  level: Level;
  signatory: boolean;
  showProposal: boolean;
  showResources: boolean;
  invitedBy: string | null;
  /** On the shared link (the rep added them, or a signatory invited them). */
  onLink: boolean;
}
export interface EventView {
  id: number;
  kind: string;
  message: string;
  who: string;
  createdAt: string;
  /** The document it happened in (null: the whole agreement, e.g. people). */
  doc: string | null;
  docId: number | null;
  /** Done by someone on the prospect's side. */
  prospect: boolean;
  /** A step that happened by email and was logged: its audit record (Teton only). */
  outside?: OutsideView;
  /** Where it sits on the timeline when that isn't when it was recorded (a logged step: the day it happened). */
  at?: string;
}
/** One of the deal's documents, as the switcher shows it. */
export interface DocMeta {
  id: number;
  kind: string;
  name: string;
  position: number;
  skipped: boolean;
  skipNote: string | null;
  status: Status;
  /** Its state in a few words (the switcher's pill). */
  label: string;
  /** A round has been sent (it can no longer be removed). */
  started: boolean;
  /** The current version (1 until it's started over). */
  version: number;
  /** The prospect's side only: an upload not sent to Teton yet: a draft, waiting on a lead reviewer (for the viewer: "mine"), or sent back. */
  pending: 'draft' | 'review' | 'mine' | 'returned' | null;
  /** Teton's side only: Teton's latest round, uploaded but not sent to the prospect yet. */
  ready?: { no: number; fileName: string } | null;
}
export interface DefaultDoc {
  kind: string;
  name: string;
}
export const DEFAULT_DOCS: DefaultDoc[] = [
  { kind: 'msa', name: 'Master Services Agreement' },
  { kind: 'order_form', name: 'Order Form' },
];
export interface AgreementView {
  id: number | null;
  status: Status;
  title: string | null;
  settings: Settings;
  rounds: RoundView[];
  people: PersonView[];
  events: EventView[];
  prospectAccepted: { round: number; by: string; at: string; byEmail: { on: string } | null } | null;
  final: { fileId: number; at: string } | null;
  signedAt: string | null;
  /** Whose turn it is, in words. */
  turn: string;
  /** The document this view is of, and all of the deal's documents (the prospect doesn't see ones not needed). */
  doc: DocMeta | null;
  documents: DocMeta[];
  /** Mark signed (deal-wide): what stands in its way (empty: it can be signed). */
  signBlockers: string[];
  /** The version shown (the current one unless a previous one was asked for) and whether it's a read-only previous version. */
  version: number;
  readOnly: boolean;
  /** This document's previous versions (the prospect sees only those shared with them). */
  versions: VersionMeta[];
  /** The latest time this document was started over (the banner on a fresh start). */
  restart: { reason: string; at: string; by: string; version: number } | null;
}

/** A document's retired negotiation. */
export interface VersionMeta {
  version: number;
  reason: string;
  status: Status;
  rounds: number;
  final: boolean;
  retiredAt: string;
  retiredBy: string;
  prospectSees: boolean;
}

// ---------------------------------------------------------------- reading

async function agreementRow(db: Client, dealId: number) {
  const r = await db.execute({ sql: 'SELECT * FROM agreement_docs WHERE deal_id = ?', args: [dealId] });
  return r.rows[0] ?? null;
}

/** The default documents of a new deal's agreement (an admin setting; MSA and Order Form unless changed). */
export async function defaultDocs(db: Client): Promise<DefaultDoc[]> {
  try {
    const r = await db.execute({ sql: "SELECT value FROM app_settings WHERE key = 'agreement.defaultDocs'", args: [] });
    const v = r.rows[0] ? (JSON.parse(String(r.rows[0].value)) as unknown) : null;
    if (Array.isArray(v)) {
      const list = v.map((x) => ({ kind: line((x as DefaultDoc)?.kind, 30) || 'other', name: line((x as DefaultDoc)?.name, 80) })).filter((x) => x.name);
      if (list.length) return list.slice(0, 8);
    }
  } catch {
    /* fall through */
  }
  return DEFAULT_DOCS;
}

export async function saveDefaultDocs(db: Client, userId: number, input: unknown): Promise<DefaultDoc[]> {
  const list = (Array.isArray(input) ? input : [])
    .map((x) => ({ kind: line((x as DefaultDoc)?.kind, 30).toLowerCase().replace(/[^a-z0-9_]+/g, '_') || 'other', name: line((x as DefaultDoc)?.name, 80) }))
    .filter((x) => x.name)
    .slice(0, 8);
  if (!list.length) throw httpError('Keep at least one document');
  await db.execute({
    sql: "INSERT INTO app_settings (key, value, updated_by) VALUES ('agreement.defaultDocs', ?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = datetime('now')",
    args: [JSON.stringify(list), userId],
  });
  return list;
}

/** The deal's agreement record (created with the default documents the first time). */
async function ensure(db: Client, dealId: number): Promise<number> {
  await db.execute({ sql: 'INSERT OR IGNORE INTO agreement_docs (deal_id) VALUES (?)', args: [dealId] });
  const aid = Number((await agreementRow(db, dealId))!.id);
  const n = (await db.execute({ sql: 'SELECT COUNT(*) AS n FROM agreement_documents WHERE agreement_id = ?', args: [aid] })).rows[0].n;
  if (Number(n) === 0) {
    const defs = await defaultDocs(db);
    await db.batch(
      defs.map((d, i) => ({ sql: 'INSERT INTO agreement_documents (agreement_id, kind, name, position) VALUES (?, ?, ?, ?)', args: [aid, d.kind, d.name, i] })),
      'write',
    );
  }
  return aid;
}

async function documentRows(db: Client, aid: number) {
  return (await db.execute({ sql: 'SELECT * FROM agreement_documents WHERE agreement_id = ? ORDER BY position, id', args: [aid] })).rows;
}

/** One of the deal's documents: the one asked for, else the first one still needed. Prospects never get one not needed. */
async function docRow(db: Client, dealId: number, docId?: number | null, opts: { prospect?: boolean; create?: boolean } = {}) {
  const a = await agreementRow(db, dealId);
  if (!a && !opts.create) return null;
  const aid = a ? Number(a.id) : await ensure(db, dealId);
  if (a && opts.create) await ensure(db, dealId);
  const rows = (await documentRows(db, aid)).filter((d) => !opts.prospect || Number(d.skipped) !== 1);
  if (docId) {
    const d = rows.find((x) => Number(x.id) === Number(docId));
    if (!d) throw httpError('Document not found', 404);
    return d;
  }
  return rows.find((x) => Number(x.skipped) !== 1) ?? rows[0] ?? null;
}

const statusLabel = (status: Status, skipped: boolean, dealSigned: boolean) =>
  skipped ? 'Not needed' : dealSigned ? 'Signed' : status === 'final' ? 'Final' : status === 'with_prospect' ? 'Prospect Review' : status === 'with_teton' ? 'Teton Review' : 'Not sent';

async function docMetas(db: Client, aid: number, dealSigned: boolean, viewer?: string): Promise<DocMeta[]> {
  const rows = await documentRows(db, aid);
  const drafts = viewer
    ? (await db.execute({ sql: "SELECT r.document_id, r.review_by, r.returned_note FROM agreement_rounds r WHERE r.agreement_id = ? AND r.side = 'prospect' AND r.sent_at IS NULL AND r.version = (SELECT version FROM agreement_documents WHERE id = r.document_id)", args: [aid] })).rows
    : [];
  const pendingOf = (id: number): DocMeta['pending'] => {
    const r = drafts.find((x) => Number(x.document_id) === id);
    if (!r) return null;
    if (r.review_by != null) return String(r.review_by) === viewer ? 'mine' : 'review';
    return r.returned_note != null ? 'returned' : 'draft';
  };
  const sent = await db.execute({ sql: 'SELECT r.document_id, COUNT(*) AS n FROM agreement_rounds r WHERE r.agreement_id = ? AND r.sent_at IS NOT NULL AND r.version = (SELECT version FROM agreement_documents WHERE id = r.document_id) GROUP BY r.document_id', args: [aid] });
  const started = new Set(sent.rows.filter((r) => Number(r.n) > 0).map((r) => Number(r.document_id)));
  // Each document's latest round of its version: Teton's and not sent yet means it's ready to go (Teton's view only).
  const latest = viewer
    ? []
    : (await db.execute({ sql: 'SELECT r.document_id, r.side, r.no, r.file_name, r.sent_at FROM agreement_rounds r WHERE r.agreement_id = ? AND r.version = (SELECT version FROM agreement_documents WHERE id = r.document_id) AND r.no = (SELECT MAX(no) FROM agreement_rounds x WHERE x.document_id = r.document_id AND x.version = r.version)', args: [aid] })).rows;
  const readyOf = (id: number, skipped: boolean, status: Status): DocMeta['ready'] => {
    if (viewer || skipped || status === 'final' || status === 'signed') return null;
    const r = latest.find((x) => Number(x.document_id) === id);
    return r && String(r.side) === 'teton' && r.sent_at == null ? { no: Number(r.no), fileName: String(r.file_name ?? '') } : null;
  };
  return rows.map((d) => {
    const skipped = Number(d.skipped) === 1;
    const status = dealSigned && !skipped ? 'signed' : (String(d.status) as Status);
    return { id: Number(d.id), kind: String(d.kind), name: String(d.name), position: Number(d.position), skipped, skipNote: d.skip_note == null ? null : String(d.skip_note), status, label: statusLabel(String(d.status) as Status, skipped, dealSigned), started: started.has(Number(d.id)), pending: pendingOf(Number(d.id)), version: Number(d.version ?? 1), ...(viewer ? {} : { ready: readyOf(Number(d.id), skipped, status) }) };
  });
}

/**
 * Where the agreement stands, for a deal room's Agreement section: its documents the prospect can see (not those
 * skipped), each with its state in the prospect's words. Null: Teton hasn't started it.
 */
export async function agreementSummary(db: Client, dealId: number): Promise<{ signedAt: string | null; docs: Array<{ name: string; status: Status; label: string }> } | null> {
  const a = (await db.execute({ sql: 'SELECT id, status, signed_at FROM agreement_docs WHERE deal_id = ?', args: [dealId] })).rows[0];
  if (!a) return null;
  const signed = String(a.status) === 'signed';
  const docs = (await docMetas(db, Number(a.id), signed)).filter((d) => !d.skipped);
  if (!docs.length) return null;
  const words: Record<Status, string> = { draft: 'Being prepared', with_prospect: 'Waiting on your review', with_teton: 'With Teton', final: 'Final, ready to sign', signed: 'Signed' };
  return { signedAt: signed && a.signed_at != null ? String(a.signed_at) : null, docs: docs.map((d) => ({ name: d.name, status: d.status, label: words[d.status] ?? d.label })) };
}

/** What stands in the way of "signed": every needed document final. */
function signBlockersOf(docs: DocMeta[], dealSigned: boolean): string[] {
  if (dealSigned) return ['The agreement is already signed.'];
  const needed = docs.filter((d) => !d.skipped);
  if (!needed.length) return ['There’s no document to sign.'];
  return needed.filter((d) => d.status !== 'final').map((d) => `The ${d.name} isn’t final yet.`);
}

const turnOf = (status: Status, rounds: RoundView[], accepted: boolean): string => {
  if (status === 'signed') return 'Signed';
  if (status === 'final') return 'Final: ready to sign';
  if (!rounds.some((r) => r.side === 'teton' && r.sent)) return 'Teton is preparing the draft';
  if (status === 'with_prospect') return 'Prospect Review';
  return accepted ? 'The prospect accepted Teton’s changes: ready to mark final' : 'Teton Review';
};

/** Everyone on the prospect's side: signors, people on the shared link, and people a signor invited. Names and titles come from Deal details' stakeholders. */
export async function agreementPeople(db: Client, dealId: number): Promise<PersonView[]> {
  const det = await getDealDetails(db, dealId);
  const sig = new Set(signorsOfDetails(det).map((s) => s.email.trim().toLowerCase()).filter(Boolean));
  const sigName = new Map((det?.signatories ?? []).map((s) => [s.email.trim().toLowerCase(), `${s.first} ${s.last}`.trim() || null]));
  const sigTitle = new Map((det?.signatories ?? []).map((s) => [s.email.trim().toLowerCase(), s.title?.trim() || null]));
  const link = await db.execute({
    sql: `SELECT e.email, e.name FROM share_link_emails e JOIN share_links l ON l.id = e.link_id WHERE l.deal_id = ? AND l.revoked_at IS NULL`,
    args: [dealId],
  });
  const onLink = new Map(link.rows.map((x) => [String(x.email).toLowerCase(), x.name == null ? null : String(x.name)]));
  const rows = await db.execute({ sql: 'SELECT * FROM agreement_people WHERE deal_id = ? ORDER BY created_at, id', args: [dealId] });
  const byEmail = new Map(rows.rows.map((x) => [String(x.email).toLowerCase(), x]));
  const emails = [...new Set([...sig, ...onLink.keys(), ...byEmail.keys()])];
  return emails
    .map((email) => {
      const r = byEmail.get(email);
      const signatory = sig.has(email);
      return {
        email,
        name: (r?.name as string | null) ?? onLink.get(email) ?? sigName.get(email) ?? null,
        organization: r?.organization == null ? null : String(r.organization),
        title: (r?.title == null ? null : String(r.title)) ?? sigTitle.get(email) ?? null,
        level: signatory ? 'lead' : r ? (String(r.level) as Level) : 'none',
        signatory,
        showProposal: r ? Number(r.show_proposal) === 1 : true,
        showResources: r ? Number(r.show_resources) === 1 : true,
        invitedBy: r?.invited_by_email == null ? null : String(r.invited_by_email),
        onLink: onLink.has(email),
      } satisfies PersonView;
    })
    .sort((a, b) => Number(b.signatory) - Number(a.signatory) || LEVELS.indexOf(b.level) - LEVELS.indexOf(a.level) || a.email.localeCompare(b.email));
}

/** One prospect's access (a person not listed has none for the agreement and sees the proposal and deal room). */
export async function prospectAccess(db: Client, dealId: number, email: string): Promise<PersonView> {
  const e = email.trim().toLowerCase();
  return (await agreementPeople(db, dealId)).find((p) => p.email === e) ?? { email: e, name: null, organization: null, title: null, level: 'none', signatory: false, showProposal: true, showResources: true, invitedBy: null, onLink: false };
}

export async function getAgreement(db: Client, dealId: number, actor: Actor, docId?: number | null, versionIn?: number | null): Promise<AgreementView> {
  const team = actor.kind === 'team';
  // Teton opening the agreement sets up the deal's documents; the prospect only sees what Teton has started.
  const d = await docRow(db, dealId, docId, { prospect: !team, create: team });
  const a = await agreementRow(db, dealId);
  const people = await agreementPeople(db, dealId);
  if (!a || !d) return { id: null, status: 'draft', title: null, settings: DEFAULT_SETTINGS, rounds: [], people: team ? people : [], events: [], prospectAccepted: null, final: null, signedAt: null, turn: 'No agreement yet', doc: null, documents: [], signBlockers: ['There’s no agreement yet.'], version: 1, readOnly: false, versions: [], restart: null };
  const aid = Number(a.id);
  const did = Number(d.id);
  const dealSigned = String(a.status) === 'signed';
  const documents = (await docMetas(db, aid, dealSigned, actor.kind === 'prospect' ? actor.email : undefined)).filter((x) => team || !x.skipped);
  // Previous versions (the prospect sees the ones shared with them); a previous one can be opened, read-only.
  const versions = (await versionMetas(db, did)).filter((x) => team || x.prospectSees);
  const current = Number(d.version ?? 1);
  const old = versionIn && versionIn !== current ? versions.find((x) => x.version === Number(versionIn)) : undefined;
  if (versionIn && versionIn !== current && !old) throw httpError('Version not found', 404);
  const ver = old ? old.version : current;
  const rs = await db.execute({
    sql: `SELECT r.*, u.name AS uploader FROM agreement_rounds r LEFT JOIN users u ON u.id = r.uploaded_by WHERE r.document_id = ? AND r.version = ? ORDER BY r.no`,
    args: [did, ver],
  });
  const cs = await db.execute({
    sql: `SELECT c.*, u.name AS decider FROM agreement_changes c LEFT JOIN users u ON u.id = c.decided_by WHERE c.round_id IN (SELECT id FROM agreement_rounds WHERE document_id = ? AND version = ?) ORDER BY c.round_id, c.id`,
    args: [did, ver],
  });
  // Teton sees its own rounds and what the prospect has sent (never their drafts or reviews); the prospect sees sent
  // rounds and their own side's round still waiting to be sent.
  const visible = rs.rows.filter((r) => (team ? r.side === 'teton' || r.sent_at != null : r.sent_at != null || r.side === 'prospect'));
  // Steps logged by email: the day each round was sent or received, and the day an acceptance came (latest entry).
  const logged = new Map<number, string>();
  let acceptedOn: string | null = null;
  for (const x of (await db.execute({ sql: 'SELECT id, kind, round_id, happened_on FROM agreement_outside_steps WHERE document_id = ? ORDER BY id', args: [did] })).rows) {
    if (String(x.kind) === 'acceptance_received') {
      if (Number(x.id) === Number(d.prospect_accepted_step ?? 0)) acceptedOn = String(x.happened_on);
    } else if (x.round_id != null) logged.set(Number(x.round_id), String(x.happened_on));
  }
  const nameOf = (email: string) => people.find((p) => p.email === email)?.name || email;
  const docs = new Map<number, RoundView['doc']>();
  for (const r of visible) {
    let doc: RoundView['doc'] = { paragraphs: [], comments: [] };
    try {
      doc = JSON.parse(String(r.doc_json)) as RoundView['doc'];
    } catch {
      /* ignore */
    }
    docs.set(Number(r.id), await withCells(db, dealId, r, doc));
  }
  const rounds: RoundView[] = visible.map((r) => {
    const doc = docs.get(Number(r.id))!;
    return {
      id: Number(r.id),
      no: Number(r.no),
      side: String(r.side) as 'teton' | 'prospect',
      fileName: String(r.file_name),
      createdAt: String(r.created_at),
      uploadedBy: r.side === 'teton' ? String(r.uploader ?? 'Teton') : String(r.uploaded_name || r.uploaded_email || 'Prospect'),
      sent: r.sent_at != null,
      sentAt: r.sent_at == null ? null : String(r.sent_at),
      note: r.note == null ? null : String(r.note),
      uploadedEmail: r.uploaded_email == null ? null : String(r.uploaded_email),
      review: !team && r.sent_at == null && r.review_by != null ? { by: String(r.review_by), byName: nameOf(String(r.review_by)), note: r.review_note == null ? null : String(r.review_note) } : null,
      returned: !team && r.sent_at == null && r.review_by == null && r.returned_note != null ? { by: nameOf(String(r.returned_by ?? '')), note: String(r.returned_note) } : null,
      byEmail: logged.has(Number(r.id)) ? { on: logged.get(Number(r.id))! } : null,
      doc,
      changes: cs.rows
        .filter((c) => Number(c.round_id) === Number(r.id))
        .map((c) => ({
          id: Number(c.id),
          cid: String(c.cid),
          kind: String(c.kind) as Change['kind'],
          author: String(c.author ?? ''),
          date: c.changed_at == null ? null : String(c.changed_at),
          deleted: String(c.deleted),
          inserted: String(c.inserted),
          paragraph: c.paragraph == null ? null : Number(c.paragraph),
          before: String(c.before_text),
          after: String(c.after_text),
          commercial: Number(c.commercial) === 1,
          // A Teton decision on a prospect round is shown to the prospect once Teton has sent its next round.
          decision: c.decision == null ? null : (String(c.decision) as Decision),
          decidedBy: c.decided_by != null ? String(c.decider ?? 'Teton') : c.decided_email != null ? String(c.decided_email) : null,
        })),
    };
  });
  if (!team) {
    // Decisions on a prospect round stay Teton's until Teton answers with its next round.
    const lastTetonSent = Math.max(0, ...rounds.filter((r) => r.side === 'teton' && r.sent).map((r) => r.no));
    for (const r of rounds) if (r.side === 'prospect' && r.no > lastTetonSent) for (const c of r.changes) (c.decision = null), (c.decidedBy = null);
  }
  const accepted = old || d.prospect_accepted_round == null ? null : { round: Number(d.prospect_accepted_round), by: String(d.prospect_accepted_by ?? ''), at: String(d.prospect_accepted_at ?? ''), byEmail: acceptedOn ? { on: acceptedOn } : null };
  const status: Status = old ? old.status : dealSigned ? 'signed' : (String(d.status) as Status);
  const restart = versions.length ? (() => { const v = versions[versions.length - 1]; return { reason: v.reason, at: v.retiredAt, by: v.retiredBy, version: v.version }; })() : null;
  const lastSent = [...rounds].reverse().find((r) => r.sent);
  return {
    id: aid,
    status,
    title: d.title == null ? null : String(d.title),
    settings: settingsOf(a.settings),
    rounds,
    people: team || (actor.kind === 'prospect' && atLeast(actor.level, 'view')) ? people.filter((p) => team || p.level !== 'none') : [],
    events: team ? await events(db, aid) : [],
    prospectAccepted: accepted,
    final: old ? null : d.final_file_id == null ? null : { fileId: Number(d.final_file_id), at: String(d.finalized_at ?? '') },
    signedAt: a.signed_at == null ? null : String(a.signed_at),
    turn: old ? `Previous version ${old.version} (read-only)` : Number(d.skipped) === 1 ? 'Not needed for this deal' : turnOf(status, rounds, !!accepted && !!lastSent && accepted.round === lastSent.no),
    doc: documents.find((x) => x.id === did) ?? null,
    documents,
    signBlockers: signBlockersOf(await docMetas(db, aid, dealSigned), dealSigned),
    version: ver,
    readOnly: !!old,
    versions,
    restart,
  };
}

async function versionMetas(db: Client, docId: number): Promise<VersionMeta[]> {
  const r = await db.execute({ sql: 'SELECT v.*, u.name AS uname FROM agreement_versions v LEFT JOIN users u ON u.id = v.retired_by WHERE v.document_id = ? ORDER BY v.version', args: [docId] });
  return r.rows.map((x) => ({ version: Number(x.version), reason: String(x.reason), status: String(x.status) as Status, rounds: Number(x.rounds), final: x.final_file_id != null, retiredAt: String(x.retired_at), retiredBy: String(x.uname ?? 'Teton'), prospectSees: Number(x.prospect_sees) === 1 }));
}

/** Kinds that only record looking (the Activity panel shows them; Recent and notifications don't). */
const LOOKS = ['prospect_view', 'prospect_download'];

async function events(db: Client, aid: number): Promise<EventView[]> {
  const r = await db.execute({ sql: `SELECT e.*, u.name AS uname, d.name AS dname FROM agreement_events e LEFT JOIN users u ON u.id = e.actor_id LEFT JOIN agreement_documents d ON d.id = e.document_id WHERE e.agreement_id = ? AND e.prospect_only = 0 AND e.kind NOT IN ('prospect_view', 'prospect_download') ORDER BY e.id DESC LIMIT 30`, args: [aid] });
  return withOutside(db, aid, r.rows.map(eventView));
}

const eventView = (x: Record<string, unknown>): EventView => ({ id: Number(x.id), kind: String(x.kind), message: String(x.message), who: String(x.uname ?? x.actor_name ?? x.actor_email ?? 'Someone'), createdAt: String(x.created_at), doc: x.dname == null ? null : String(x.dname), docId: x.document_id == null ? null : Number(x.document_id), prospect: x.actor_id == null && x.actor_email != null });

/** Someone on the prospect's side opened a document on the Agreement tab (counted once per half hour). */
export async function trackView(db: Client, dealId: number, actor: Extract<Actor, { kind: 'prospect' }>, docId: number) {
  const d = await docRow(db, dealId, docId, { prospect: true });
  if (!d) return;
  const recent = await db.execute({ sql: "SELECT 1 FROM agreement_events WHERE document_id = ? AND kind = 'prospect_view' AND actor_email = ? AND created_at >= datetime('now', '-30 minutes') LIMIT 1", args: [Number(d.id), actor.email] });
  if (recent.rows.length) return;
  await log(db, dealId, Number(d.agreement_id), 'prospect_view', `opened the ${docName(d)}`, actor, Number(d.id));
}

/** Someone on the prospect's side downloaded a Word file (a round, a final, or every final). */
export async function trackDownload(db: Client, dealId: number, actor: Extract<Actor, { kind: 'prospect' }>, what: { roundId?: number; docId?: number | null; zip?: boolean }) {
  const a = await agreementRow(db, dealId);
  if (!a) return;
  if (what.zip) return log(db, dealId, Number(a.id), 'prospect_download', 'downloaded every final document (.zip)', actor);
  if (what.roundId) {
    const r = (await db.execute({ sql: 'SELECT r.no, r.side, r.sent_at, r.document_id, d.name FROM agreement_rounds r JOIN agreement_documents d ON d.id = r.document_id WHERE r.id = ? AND r.agreement_id = ?', args: [what.roundId, Number(a.id)] })).rows[0];
    // Their own unsent draft stays on their side.
    if (!r || (r.side === 'prospect' && r.sent_at == null)) return;
    return log(db, dealId, Number(a.id), 'prospect_download', `downloaded ${String(r.name)} round ${Number(r.no)}`, actor, Number(r.document_id));
  }
  const d = await docRow(db, dealId, what.docId, { prospect: true });
  if (d) await log(db, dealId, Number(a.id), 'prospect_download', `downloaded the final ${docName(d)}`, actor, Number(d.id));
}

export interface ActivityPerson extends PersonView {
  visits: number;
  firstOpened: string | null;
  lastOpened: string | null;
}

/** Teton's Activity panel: the prospect's people (access, shared-link visits) and everything that happened, newest first. */
export async function agreementActivity(db: Client, dealId: number): Promise<{ people: ActivityPerson[]; events: EventView[]; documents: Array<{ id: number; name: string }> }> {
  const a = await agreementRow(db, dealId);
  const people = await agreementPeople(db, dealId);
  const visits = await db.execute({
    sql: 'SELECT lower(e.email) AS email, SUM(e.views) AS views, MIN(e.first_opened_at) AS first, MAX(e.last_opened_at) AS last FROM share_link_emails e JOIN share_links l ON l.id = e.link_id WHERE l.deal_id = ? GROUP BY lower(e.email)',
    args: [dealId],
  });
  const v = new Map(visits.rows.map((x) => [String(x.email), x]));
  const withVisits: ActivityPerson[] = people
    .filter((p) => p.level !== 'none' || v.has(p.email))
    .map((p) => {
      const x = v.get(p.email);
      return { ...p, visits: Number(x?.views ?? 0), firstOpened: x?.first == null ? null : String(x.first), lastOpened: x?.last == null ? null : String(x.last) };
    });
  if (!a) return { people: withVisits, events: [], documents: [] };
  const r = await db.execute({
    sql: 'SELECT e.*, u.name AS uname, d.name AS dname FROM agreement_events e LEFT JOIN users u ON u.id = e.actor_id LEFT JOIN agreement_documents d ON d.id = e.document_id WHERE e.agreement_id = ? AND e.prospect_only = 0 ORDER BY e.id DESC LIMIT 400',
    args: [Number(a.id)],
  });
  const documents = (await documentRows(db, Number(a.id))).map((d) => ({ id: Number(d.id), name: String(d.name) }));
  return { people: withVisits, events: await withOutside(db, Number(a.id), r.rows.map(eventView)), documents };
}

/** Notes the actor can see: everything for Teton, shared ones for the prospect. */
export async function agreementNotes(db: Client, dealId: number, actor: Actor, docId?: number | null, versionIn?: number | null): Promise<NoteView[]> {
  const d = await docRow(db, dealId, docId, { prospect: actor.kind !== 'team' });
  if (!d) return [];
  const ver = versionIn ?? Number(d.version ?? 1);
  const r = await db.execute({
    sql: `SELECT n.*, u.name AS uname FROM agreement_notes n LEFT JOIN users u ON u.id = n.author_id WHERE n.document_id = ? AND (n.round_id IS NULL OR n.round_id IN (SELECT id FROM agreement_rounds WHERE document_id = n.document_id AND version = ?)) ${actor.kind === 'team' ? "AND NOT EXISTS (SELECT 1 FROM agreement_rounds r WHERE r.id = n.round_id AND r.side = 'prospect' AND r.sent_at IS NULL)" : "AND n.visibility = 'shared'"} ORDER BY n.id`,
    args: [Number(d.id), ver],
  });
  return r.rows.map((x) => ({
    id: Number(x.id),
    roundId: x.round_id == null ? null : Number(x.round_id),
    changeId: x.change_id == null ? null : Number(x.change_id),
    visibility: String(x.visibility) as 'internal' | 'shared',
    body: String(x.body),
    author: String(x.uname ?? x.author_name ?? x.author_email ?? 'Someone'),
    team: x.author_id != null,
    createdAt: String(x.created_at),
  }));
}

// ---------------------------------------------------------------- events and notifications

const who = (actor: Actor) => (actor.kind === 'team' ? actor.name : actor.name || actor.email);

/** Record what happened. `prospectOnly`: the prospect's side sees it, Teton doesn't (drafts and reviews). */
async function log(db: Client, dealId: number, aid: number, kind: string, message: string, actor: Actor, docId: number | null = null, opts: { prospectOnly?: boolean } = {}): Promise<number> {
  const r = await db.execute({
    sql: 'INSERT INTO agreement_events (agreement_id, document_id, kind, message, actor_id, actor_email, actor_name, prospect_only) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
    args: [aid, docId, kind, message, actor.kind === 'team' ? actor.id : null, actor.kind === 'prospect' ? actor.email : null, actor.kind === 'prospect' ? actor.name : null, opts.prospectOnly ? 1 : 0],
  });
  // What the prospect does reaches the deal's owner (in Notifications), except their side's drafts and just looking.
  if (actor.kind === 'prospect' && !opts.prospectOnly && !LOOKS.includes(kind)) {
    await db.execute({
      sql: `INSERT OR IGNORE INTO user_notifications (user_id, deal_id, kind, task_id, step) SELECT owner_id, id, 'agreement_event', ?, 0 FROM deals WHERE id = ? AND owner_id IS NOT NULL`,
      args: [Number(r.rows[0].id), dealId],
    });
  }
  return Number(r.rows[0].id);
}

/** Record something on the deal's agreement from outside this module (e-signature); returns the event's id. */
export async function agreementLog(db: Client, dealId: number, kind: string, message: string, actor: Actor): Promise<number | null> {
  const a = await agreementRow(db, dealId);
  return a ? log(db, dealId, Number(a.id), kind, message, actor) : null;
}

/** The PDF a final document is signed as (uploaded by the rep). */
export async function setFinalPdf(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, docId: number, fileId: number | null) {
  if (!actor.caps.finish && !actor.caps.sign) throw httpError('You don’t have permission to change the final PDF', 403);
  const d = await needDoc(db, dealId, docId);
  if (String(d.status) !== 'final') throw httpError('Mark the document final first.');
  if (fileId != null) {
    const f = await db.execute({ sql: 'SELECT mime FROM stored_files WHERE id = ? AND deal_id = ? AND complete = 1', args: [fileId, dealId] });
    if (!f.rows.length) throw httpError('Upload the PDF first.');
    if (String(f.rows[0].mime) !== 'application/pdf') throw httpError('The final file has to be a PDF.');
  }
  await db.execute({ sql: "UPDATE agreement_documents SET final_pdf_id = ?, updated_at = datetime('now') WHERE id = ?", args: [fileId, Number(d.id)] });
  await log(db, dealId, Number(d.agreement_id), 'final_pdf', fileId ? `added the final PDF of the ${docName(d)}` : `removed the final PDF of the ${docName(d)}`, actor, Number(d.id));
}

/** Signed electronically by everyone (e-signature completed): the agreement is signed and the deal won. */
export async function markSignedElectronically(db: Client, dealId: number, userId: number | null, message: string) {
  const a = await agreementRow(db, dealId);
  if (!a || String(a.status) === 'signed') return;
  await db.batch(
    [
      { sql: "UPDATE agreement_docs SET status = 'signed', signed_by = ?, signed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?", args: [userId, Number(a.id)] },
      { sql: "UPDATE deals SET status = 'won', updated_at = datetime('now') WHERE id = ?", args: [dealId] },
    ],
    'write',
  );
  await db.execute({ sql: 'INSERT INTO agreement_events (agreement_id, kind, message, actor_id, actor_name) VALUES (?, ?, ?, ?, ?)', args: [Number(a.id), 'signed', message, userId, userId ? null : 'Teton Agreements'] });
}

// ---------------------------------------------------------------- rounds

// Commercial terms: money words anywhere near the change, or a number/duration change in a term, pilot, renewal or
// termination clause. ("Five (5) years" in a confidentiality clause isn't commercial.)
const MONEY = /\$|\d\s*%|\bpric|\bfees?\b|\bdiscount|\bcredit|\bpayment|\binvoice|\brate\b|\bminimum\b|\bcost\b/i;
const TERM = /\bterm\b|\bpilot\b|\brenew|\bterminat/i;
const isCommercial = (c: Pick<Change, 'deleted' | 'inserted' | 'before'> & { after?: string }) => {
  const text = `${c.deleted} ${c.inserted}`;
  const ctx = `${c.before.slice(-60)} ${(c.after ?? '').slice(0, 30)}`;
  return MONEY.test(`${text} ${ctx}`) || (TERM.test(`${text} ${ctx}`) && /\d|\bmonths?\b|\byears?\b|\bdays?\b/i.test(text));
};

/**
 * Rounds uploaded before tables were read as tables: their paragraphs lack cell positions. Read them once more from
 * the stored Word file (same reader, same paragraph order) and save them back.
 */
async function withCells(db: Client, dealId: number, r: Record<string, unknown>, doc: RoundView['doc']): Promise<RoundView['doc']> {
  if (!doc.paragraphs.some((p) => p.table && !p.cell)) return doc;
  try {
    const fresh = parseDocx(await roundBytes(db, dealId, Number(r.file_id))).paragraphs;
    if (fresh.length !== doc.paragraphs.length) return doc;
    const next = { ...doc, paragraphs: doc.paragraphs.map((p, i) => (fresh[i].cell ? { ...p, table: true, cell: fresh[i].cell } : p)) };
    await db.execute({ sql: 'UPDATE agreement_rounds SET doc_json = ? WHERE id = ?', args: [JSON.stringify(next), Number(r.id)] });
    return next;
  } catch {
    return doc;
  }
}

async function latestRound(db: Client, docId: number) {
  return (await db.execute({ sql: 'SELECT r.* FROM agreement_rounds r WHERE r.document_id = ? AND r.version = (SELECT version FROM agreement_documents WHERE id = r.document_id) ORDER BY r.no DESC LIMIT 1', args: [docId] })).rows[0] ?? null;
}

async function roundBytes(db: Client, dealId: number, fileId: number) {
  return (await readBytes(db, dealId, fileId)).data;
}

type DocRow = NonNullable<Awaited<ReturnType<typeof docRow>>>;
const docName = (d: DocRow) => String(d.name);
const dealSignedOf = async (db: Client, dealId: number) => String((await agreementRow(db, dealId))?.status ?? '') === 'signed';

/** Store a round: the file, what Word says changed, and edits made without Track Changes (vs the previous round). */
async function addRound(db: Client, dealId: number, d: DocRow, side: 'teton' | 'prospect', file: { name: string; data: Uint8Array }, actor: Actor, note: string | null) {
  if (!/\.docx$/i.test(file.name)) throw httpError('Upload a Word document (.docx).');
  if (file.data.byteLength > MAX_DOCX_BYTES) throw httpError('That file is over 4 MB. Save a smaller copy (e.g. without embedded images) and try again.');
  const did = Number(d.id);
  const aid = Number(d.agreement_id);
  const doc = parseDocx(file.data);
  const prev = await latestRound(db, did);
  // An unsent round of the same side is replaced by the new upload.
  if (prev && prev.sent_at == null) {
    if (String(prev.side) !== side) throw httpError('The other side’s round is waiting to be sent.');
    await removeRound(db, dealId, Number(prev.id));
  }
  const base = (await latestRound(db, did)) ?? null;
  let untracked: Change[] = [];
  if (base) {
    try {
      untracked = untrackedChanges(parseDocx(await roundBytes(db, dealId, Number(base.file_id))), doc);
    } catch {
      untracked = [];
    }
  }
  const fileId = await saveBytes(db, dealId, { name: file.name, mime: DOCX, data: file.data }, actor.kind === 'team' ? actor.id : null);
  const no = (base ? Number(base.no) : 0) + 1;
  const r = await db.execute({
    sql: `INSERT INTO agreement_rounds (agreement_id, document_id, version, no, side, file_id, file_name, doc_json, note, uploaded_by, uploaded_email, uploaded_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    args: [aid, did, Number(d.version ?? 1), no, side, fileId, line(file.name, 200), JSON.stringify({ paragraphs: doc.paragraphs, comments: doc.comments, partOf: Object.fromEntries(doc.changes.flatMap((c) => c.parts.map((k) => [k, c.id]))) }), note, actor.kind === 'team' ? actor.id : null, actor.kind === 'prospect' ? actor.email : null, actor.kind === 'prospect' ? actor.name : null],
  });
  const roundId = Number(r.rows[0].id);
  const all = [...doc.changes, ...untracked.map((c, i) => ({ ...c, id: `u${i + 1}` }))];
  for (const c of all) {
    await db.execute({
      sql: `INSERT INTO agreement_changes (round_id, cid, kind, author, changed_at, deleted, inserted, paragraph, before_text, after_text, commercial) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [roundId, c.id, c.kind, line(c.author, 120), c.date, para(c.deleted, 4000), para(c.inserted, 4000), c.paragraph, para(c.before, 200), para(c.after, 200), isCommercial(c) ? 1 : 0],
    });
  }
  await db.execute({ sql: "UPDATE agreement_documents SET title = COALESCE(title, ?), updated_at = datetime('now') WHERE id = ?", args: [titleOf(doc), did] });
  await db.execute({ sql: "UPDATE agreement_docs SET updated_at = datetime('now') WHERE id = ?", args: [aid] });
  return { roundId, no, changes: all.length };
}

async function removeRound(db: Client, dealId: number, roundId: number) {
  const r = (await db.execute({ sql: 'SELECT file_id FROM agreement_rounds WHERE id = ?', args: [roundId] })).rows[0];
  await db.batch(
    [
      { sql: 'DELETE FROM agreement_notes WHERE change_id IN (SELECT id FROM agreement_changes WHERE round_id = ?)', args: [roundId] },
      { sql: 'DELETE FROM agreement_notes WHERE round_id = ?', args: [roundId] },
      { sql: 'DELETE FROM agreement_changes WHERE round_id = ?', args: [roundId] },
      { sql: 'DELETE FROM agreement_rounds WHERE id = ?', args: [roundId] },
      ...(r ? [{ sql: 'DELETE FROM stored_file_chunks WHERE file_id = ?', args: [Number(r.file_id)] }, { sql: 'DELETE FROM stored_files WHERE id = ? AND deal_id = ?', args: [Number(r.file_id), dealId] }] : []),
    ],
    'write',
  );
}

const live = (s: Status) => s !== 'final' && s !== 'signed';
const needDoc = async (db: Client, dealId: number, docId: number | null | undefined, prospect = false, create = false) => {
  const d = await docRow(db, dealId, docId, { prospect, create });
  if (!d) throw httpError('There’s no agreement yet');
  return d;
};
const skippedCheck = (d: DocRow) => {
  if (Number(d.skipped) === 1) throw httpError(`The ${docName(d)} is marked “not needed”. Mark it needed first.`);
};

/** Teton uploads a round (its draft, or its response with counters). It waits until someone sends it. */
export async function uploadTetonRound(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, file: { name: string; data: Uint8Array }, note?: unknown, docId?: number | null) {
  if (!actor.caps.upload) throw httpError('You don’t have permission to upload agreement rounds', 403);
  const d = await needDoc(db, dealId, docId, false, true);
  skippedCheck(d);
  if (await dealSignedOf(db, dealId)) throw httpError('The agreement is signed.');
  if (!live(String(d.status) as Status)) throw httpError(`The ${docName(d)} is final. Reopen it to add a round.`);
  if (String(d.status) === 'with_prospect') throw httpError('The prospect has it: wait for their round (or their acceptance) before uploading Teton’s.');
  const r = await addRound(db, dealId, d, 'teton', file, actor, line(note, 500) || null);
  await log(db, dealId, Number(d.agreement_id), 'teton_upload', `uploaded ${docName(d)} round ${r.no} (${line(file.name, 80)})`, actor, Number(d.id));
  return r;
}

/** Who a Teton round would go to: the people with agreement access, ticked as on the document's last send (else all). */
export async function sendRecipients(db: Client, dealId: number, docId?: number | null): Promise<{ people: PersonView[]; picked: string[] }> {
  const people = (await agreementPeople(db, dealId)).filter((p) => p.level !== 'none');
  const d = await docRow(db, dealId, docId);
  let last: string[] | null = null;
  if (d) {
    const r = (await db.execute({ sql: "SELECT sent_to FROM agreement_rounds WHERE document_id = ? AND side = 'teton' AND sent_to IS NOT NULL ORDER BY id DESC LIMIT 1", args: [Number(d.id)] })).rows[0];
    try {
      last = r ? (JSON.parse(String(r.sent_to)) as string[]) : null;
    } catch {
      last = null;
    }
  }
  const all = people.map((p) => p.email);
  const picked = last ? all.filter((e) => last!.includes(e)) : all;
  return { people, picked: picked.length ? picked : all };
}

export interface NewRecipient {
  first?: unknown;
  last?: unknown;
  title?: unknown;
  email?: unknown;
  level?: unknown;
}

/**
 * Teton sends its waiting round to the prospect: to the people ticked (who keep or get agreement access), adding new
 * people first (first name, last name, title and email required; they join the shared link). An optional note is
 * shared with them on the round. No email goes out yet.
 */
export async function sendTetonRound(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, docId?: number | null, opts: { to?: unknown; add?: unknown; note?: unknown } = {}) {
  if (!actor.caps.review) throw httpError('You don’t have permission to send agreement rounds', 403);
  const d = await needDoc(db, dealId, docId);
  const last = await latestRound(db, Number(d.id));
  if (!last || last.side !== 'teton' || last.sent_at != null) throw httpError('Upload Teton’s round first.');
  // New people: checked before anything changes.
  const adds = (Array.isArray(opts.add) ? opts.add : []).slice(0, 20).map((x: NewRecipient) => ({
    first: line(x?.first, 60),
    last: line(x?.last, 60),
    title: line(x?.title, 100),
    email: line(x?.email, 200).toLowerCase(),
    level: (['view', 'comment', 'redline', 'lead'] as Level[]).includes(x?.level as Level) ? (x!.level as Level) : ('comment' as Level),
  }));
  for (const x of adds) {
    if (!x.first || !x.last || !x.title || !x.email) throw httpError('Each new recipient needs a first name, last name, title and email.');
    if (!EMAIL_RE.test(x.email)) throw httpError(`${x.email} isn’t a valid email.`);
  }
  if (adds.length && !actor.caps.people) throw httpError('You don’t have permission to add people to the agreement', 403);
  if (adds.length) {
    const l = await db.execute({ sql: 'SELECT id FROM share_links WHERE deal_id = ? AND revoked_at IS NULL LIMIT 1', args: [dealId] });
    if (!l.rows.length) throw httpError('Share the proposal first, so new people can open the Agreement tab.');
  }
  for (const x of adds) {
    const cur = await prospectAccess(db, dealId, x.email);
    const name = `${x.first} ${x.last}`;
    await upsertPerson(db, dealId, { email: x.email, name, organization: cur.organization, level: cur.signatory ? 'lead' : x.level, showProposal: cur.showProposal, showResources: cur.showResources, invitedBy: cur.invitedBy });
    await db.execute({ sql: 'UPDATE agreement_people SET title = ? WHERE deal_id = ? AND email = ?', args: [x.title, dealId, x.email] });
    await addToLink(db, dealId, x.email, name);
    await log(db, dealId, Number(d.agreement_id), 'person_set', `added ${name} (${x.title}) as ${x.level === 'lead' ? 'lead reviewer' : x.level}`, actor);
  }
  const people = (await agreementPeople(db, dealId)).filter((p) => p.level !== 'none');
  const wanted = Array.isArray(opts.to) ? new Set([...(opts.to as unknown[]).map((e) => String(e).toLowerCase()), ...adds.map((x) => x.email)]) : null;
  const to = wanted ? people.filter((p) => wanted.has(p.email)) : people;
  if (!to.length) throw httpError('Pick at least one person with agreement access to send it to.');
  const note = para(opts.note, 2000);
  await db.batch(
    [
      { sql: "UPDATE agreement_rounds SET sent_at = datetime('now'), sent_to = ? WHERE id = ?", args: [JSON.stringify(to.map((p) => p.email)), Number(last.id)] },
      { sql: "UPDATE agreement_documents SET status = 'with_prospect', updated_at = datetime('now') WHERE id = ?", args: [Number(d.id)] },
      ...(note ? [{ sql: "INSERT INTO agreement_notes (agreement_id, document_id, round_id, visibility, body, author_id) VALUES (?, ?, ?, 'shared', ?, ?)", args: [Number(d.agreement_id), Number(d.id), Number(last.id), note, actor.id] }] : []),
    ],
    'write',
  );
  const names = to.map((p) => p.name || p.email);
  await log(db, dealId, Number(d.agreement_id), 'teton_send', `sent ${docName(d)} round ${Number(last.no)} to ${names.length > 3 ? `${names.slice(0, 3).join(', ')} and ${names.length - 3} more` : names.join(', ')}`, actor, Number(d.id));
}

/**
 * Send several documents' waiting Teton rounds at once: each goes as its own round (as if sent one by one), to the
 * same people with the same note. Everything is checked before anything is sent.
 */
export async function sendTetonRounds(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, docIds: unknown, opts: { to?: unknown; add?: unknown; note?: unknown } = {}) {
  if (!actor.caps.review) throw httpError('You don’t have permission to send agreement rounds', 403);
  const ids = [...new Set((Array.isArray(docIds) ? docIds : []).map(Number).filter((n) => n > 0))].slice(0, 20);
  if (!ids.length) throw httpError('Pick at least one document to send.');
  for (const id of ids) {
    const d = await needDoc(db, dealId, id);
    const last = await latestRound(db, Number(d.id));
    if (!last || last.side !== 'teton' || last.sent_at != null) throw httpError(`The ${docName(d)} has no Teton round waiting to send.`);
  }
  const added = (Array.isArray(opts.add) ? opts.add : []).map((x: NewRecipient) => String(x?.email ?? '').trim().toLowerCase()).filter(Boolean);
  const to = Array.isArray(opts.to) ? [...(opts.to as unknown[]).map(String), ...added] : undefined;
  // New people join on the first send; the rest go to the same people.
  for (const [k, id] of ids.entries()) await sendTetonRound(db, dealId, actor, id, { to, add: k === 0 ? opts.add : [], note: opts.note });
  return ids;
}

// ---------------------------------------------------------------- steps done by email (logged, with an audit record)

export type OutsideKind = 'sent_outside' | 'redlines_received' | 'acceptance_received';
/** Where a person on the prospect's side is known from, in the order the "Received from" menu groups them. */
export type ContactSource = 'agreement' | 'proposal' | 'room' | 'teton';
export const CONTACT_SOURCES: Array<[ContactSource, string]> = [
  ['agreement', 'Agreement access'],
  ['proposal', 'Proposal link'],
  ['room', 'Deal room'],
  ['teton', 'Added by Teton'],
];
export interface DealContact {
  email: string;
  name: string | null;
  title: string | null;
  organization: string | null;
  source: ContactSource;
  level: Level;
  signatory: boolean;
}
/** What Teton enters when logging a step that happened by email. */
export interface OutsideInput {
  /** The day it happened (YYYY-MM-DD): received, or sent. */
  on?: unknown;
  email?: unknown;
  name?: unknown;
  title?: unknown;
  organization?: unknown;
  /** "Someone else": a person not on any of the deal's lists (saved as a deal contact). */
  newPerson?: unknown;
  /** Also give the new person Comment access to the agreement (no email is sent). */
  grantAccess?: unknown;
  proof?: { name: string; mime?: string; data: Uint8Array } | null;
  note?: unknown;
  /** Acceptance: the box confirming what they accepted. */
  confirm?: unknown;
  /** Acceptance: the Teton round number shown when the dialog opened (refused if a newer round went out since). */
  round?: unknown;
}
/** The audit record of a logged step, as Teton's timeline shows it. */
export interface OutsideView {
  id: number;
  kind: OutsideKind;
  on: string;
  roundNo: number | null;
  person: { email: string; name: string; title: string | null; source: ContactSource | null } | null;
  proof: { id: number; name: string } | null;
  confirmation: string | null;
  note: string | null;
  loggedBy: string;
  loggedAt: string;
  /** This entry corrects an earlier one (its logged time). */
  corrects: { id: number; loggedAt: string } | null;
  /** A later entry corrects this one. */
  correctedBy: { id: number; loggedAt: string; by: string } | null;
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const MAX_PROOF_BYTES = 2 * 1024 * 1024;
const PROOF_RE = /\.(pdf|eml|msg|png|jpe?g)$/i;
const PROOF_MIME: Record<string, string> = { pdf: 'application/pdf', eml: 'message/rfc822', msg: 'application/vnd.ms-outlook', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg' };
const SOURCE_LABEL = new Map(CONTACT_SOURCES);

/** Today in Teton's time zone (YYYY-MM-DD). */
export function teamToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
/** "Dec 6, 2026" */
export const dayLabel = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });

/**
 * Everyone Teton could have heard from on the deal, each once, under the first list they're on: agreement access
 * (signatories included), the proposal link, the deal room link, then people Teton added by hand. Titles Teton filled
 * in for people who had none come from the deal's contacts.
 */
export async function dealContacts(db: Client, dealId: number): Promise<DealContact[]> {
  const people = await agreementPeople(db, dealId);
  const links = await db.execute({ sql: 'SELECT lower(e.email) AS email, e.name, l.content FROM share_link_emails e JOIN share_links l ON l.id = e.link_id WHERE l.deal_id = ? ORDER BY l.id DESC, e.email', args: [dealId] });
  const added = await db.execute({ sql: 'SELECT * FROM deal_contacts WHERE deal_id = ? ORDER BY id', args: [dealId] });
  const extra = new Map(added.rows.map((x) => [String(x.email), x]));
  const str = (v: unknown) => (v == null || v === '' ? null : String(v));
  const access = new Map(people.map((p) => [p.email, p]));
  const out = new Map<string, DealContact>();
  const put = (email: string, source: ContactSource, name: string | null) => {
    if (out.has(email)) return;
    const p = access.get(email);
    const x = extra.get(email);
    out.set(email, { email, name: p?.name ?? name ?? str(x?.name), title: p?.title ?? str(x?.title), organization: p?.organization ?? str(x?.organization), source, level: p?.level ?? 'none', signatory: p?.signatory ?? false });
  };
  for (const p of people) if (p.level !== 'none') put(p.email, 'agreement', p.name);
  for (const l of links.rows) if (String(l.content) !== 'room') put(String(l.email), 'proposal', str(l.name));
  for (const l of links.rows) if (String(l.content) === 'room') put(String(l.email), 'room', str(l.name));
  for (const x of added.rows) put(String(x.email), 'teton', str(x.name));
  return [...out.values()];
}

interface Audit {
  on: string;
  person: { email: string; name: string; title: string; organization: string | null; source: ContactSource } | null;
  proof: { name: string; mime: string; data: Uint8Array } | null;
  note: string | null;
  /** Saves the contact (and access) once everything else checks out. */
  save: () => Promise<void>;
}

/**
 * Check what Teton entered for a step done by email: the day (not in the future, not before `earliest`), who it was
 * from (a known person, or someone new with a name, title and email), the proof and a note. Nothing is saved here.
 */
async function checkAudit(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, input: OutsideInput, opts: { person: boolean; proof: boolean; earliest?: { day: string; what: string } | null; dayWord: string }): Promise<Audit> {
  const on = line(input.on, 10);
  if (!DAY_RE.test(on) || Number.isNaN(Date.parse(`${on}T00:00:00Z`)) || new Date(`${on}T00:00:00Z`).toISOString().slice(0, 10) !== on) throw httpError(`Enter the date it was ${opts.dayWord}.`);
  // A day of slack for someone logging from a time zone ahead of Teton's.
  if (on > addDays(teamToday(), 1)) throw httpError('The date can’t be in the future.');
  if (opts.earliest && on < addDays(opts.earliest.day, -1)) throw httpError(`The date can’t be before ${opts.earliest.what} (${dayLabel(opts.earliest.day)}).`);
  const email = line(input.email, 200).toLowerCase();
  let person: Audit['person'] = null;
  let save = async () => {};
  if (email || opts.person) {
    if (!EMAIL_RE.test(email)) throw httpError('Enter their email address.');
    const known = (await dealContacts(db, dealId)).find((c) => c.email === email);
    const newPerson = input.newPerson === true || input.newPerson === 'true' || input.newPerson === '1';
    if (!known && !newPerson) throw httpError('Pick who it was from, or choose “Someone else”.');
    const name = line(input.name, 120) || known?.name || '';
    if (!name) throw httpError('Enter their name.');
    const title = line(input.title, 120);
    if (!title) throw httpError('Enter their title.');
    const organization = line(input.organization, 160) || known?.organization || null;
    person = { email, name, title, organization, source: known?.source ?? 'teton' };
    const grant = !known && (input.grantAccess === true || input.grantAccess === 'true' || input.grantAccess === '1');
    save = async () => {
      // Someone new is kept as a deal contact; a known person missing a title gets the one entered.
      if (!known || !known.title || !known.name) {
        await db.execute({
          sql: `INSERT INTO deal_contacts (deal_id, email, name, title, organization, added_by) VALUES (?, ?, ?, ?, ?, ?)
                ON CONFLICT (deal_id, email) DO UPDATE SET name = COALESCE(deal_contacts.name, excluded.name), title = COALESCE(deal_contacts.title, excluded.title), organization = COALESCE(deal_contacts.organization, excluded.organization)`,
          args: [dealId, email, name, title, organization, actor.id],
        });
      }
      if (grant) {
        if (!actor.caps.people) throw httpError('You don’t have permission to give people agreement access', 403);
        await upsertPerson(db, dealId, { email, name, organization, level: 'comment', showProposal: true, showResources: true, invitedBy: null });
      }
    };
  }
  let proof: Audit['proof'] = null;
  if (input.proof && input.proof.data.byteLength) {
    const ext = (/\.([a-z0-9]+)$/i.exec(input.proof.name)?.[1] ?? '').toLowerCase();
    if (!PROOF_RE.test(input.proof.name)) throw httpError('Attach the email as a PDF or .eml file (or a screenshot).');
    if (input.proof.data.byteLength > MAX_DOCX_BYTES) throw httpError('The proof file is over 4 MB.');
    proof = { name: line(input.proof.name, 200), mime: PROOF_MIME[ext] ?? 'application/octet-stream', data: input.proof.data };
  }
  if (opts.proof && !proof) throw httpError('Attach their email (PDF or .eml) as proof.');
  return { on, person, proof, note: para(input.note, 10000) || null, save };
}

/** Save the audit record (write-once) and return its id. */
async function recordStep(db: Client, dealId: number, d: DocRow, kind: OutsideKind, roundId: number | null, a: Audit, actor: Extract<Actor, { kind: 'team' }>, eventId: number, extra: { confirmation?: string | null; corrects?: number | null; proofFileId?: number | null; proofName?: string | null } = {}) {
  const proofId = a.proof ? await saveBytes(db, dealId, a.proof, actor.id) : (extra.proofFileId ?? null);
  const r = await db.execute({
    sql: `INSERT INTO agreement_outside_steps (deal_id, agreement_id, document_id, round_id, kind, happened_on, person_email, person_name, person_title, person_source, proof_file_id, proof_name, confirmation, note, event_id, corrects_id, logged_by)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    args: [dealId, Number(d.agreement_id), Number(d.id), roundId, kind, a.on, a.person?.email ?? null, a.person?.name ?? null, a.person?.title ?? null, a.person?.source ?? null, proofId, a.proof ? a.proof.name : (extra.proofName ?? null), extra.confirmation ?? null, a.note, eventId, extra.corrects ?? null, actor.id],
  });
  return Number(r.rows[0].id);
}

const sentDay = (r: Record<string, unknown> | null | undefined) => (r?.sent_at == null ? null : String(r.sent_at).slice(0, 10));

/**
 * Teton's round went to the prospect outside the app (emailed directly): marked sent without emailing anyone. With a
 * file, it's uploaded first as Teton's round; without one, the round waiting to be sent is used. The day it was sent
 * is required; who it went to and proof are optional.
 */
export async function sendTetonRoundOutside(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, docId: number | null | undefined, opts: { file?: { name: string; data: Uint8Array } | null; note?: unknown; to?: unknown; audit?: OutsideInput } = {}) {
  if (!actor.caps.log) throw httpError('You don’t have permission to log steps done outside the app', 403);
  let d = await needDoc(db, dealId, docId, false, true);
  skippedCheck(d);
  if (await dealSignedOf(db, dealId)) throw httpError('The agreement is signed.');
  if (!live(String(d.status) as Status)) throw httpError(`The ${docName(d)} is final.`);
  if (String(d.status) === 'with_prospect') throw httpError('The prospect already has it: log their redlines instead.');
  const audit = await checkAudit(db, dealId, actor, { ...opts.audit, on: opts.audit?.on || teamToday() }, { person: false, proof: false, dayWord: 'sent' });
  if (!opts.file) {
    const waiting = await latestRound(db, Number(d.id));
    if (!waiting || waiting.side !== 'teton' || waiting.sent_at != null) throw httpError('Upload the Word file you sent.');
  }
  if (opts.file) {
    await addRound(db, dealId, d, 'teton', opts.file, actor, line(opts.note, 500) || null);
    d = await needDoc(db, dealId, Number(d.id));
  }
  const last = await latestRound(db, Number(d.id));
  if (!last || last.side !== 'teton' || last.sent_at != null) throw httpError('Upload the Word file you sent.');
  const to = audit.person?.name || line(opts.to, 200);
  await audit.save();
  await db.batch(
    [
      { sql: "UPDATE agreement_rounds SET sent_at = datetime('now'), sent_to = ? WHERE id = ?", args: [JSON.stringify(audit.person ? [audit.person.email] : []), Number(last.id)] },
      { sql: "UPDATE agreement_documents SET status = 'with_prospect', updated_at = datetime('now') WHERE id = ?", args: [Number(d.id)] },
    ],
    'write',
  );
  const eventId = await log(db, dealId, Number(d.agreement_id), 'teton_send_outside', `sent ${docName(d)} round ${Number(last.no)} outside the app${to ? ` to ${to}` : ''} (logged)`, actor, Number(d.id));
  await recordStep(db, dealId, d, 'sent_outside', Number(last.id), audit, actor, eventId);
}

/**
 * The prospect's redlines came back by email: Teton uploads their Word file as their round (sent to Teton), with the
 * audit record: the day it was received, who it came from (name, title, email), optional proof and a note.
 */
export async function logProspectRound(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, file: { name: string; data: Uint8Array }, docId: number | null | undefined, audit: OutsideInput) {
  if (!actor.caps.log) throw httpError('You don’t have permission to log steps done outside the app', 403);
  const d = await needDoc(db, dealId, docId);
  skippedCheck(d);
  if (String(d.status) !== 'with_prospect') throw httpError(`The ${docName(d)} isn’t with the prospect: mark Teton’s round sent first.`);
  if (await prospectDraft(db, Number(d.id))) throw httpError('The prospect has redlines waiting on their side in the app.');
  const sent = await latestRound(db, Number(d.id));
  const a = await checkAudit(db, dealId, actor, audit, { person: true, proof: false, dayWord: 'received', earliest: sentDay(sent) ? { day: sentDay(sent)!, what: `Teton sent round ${Number(sent!.no)}` } : null });
  const r = await addRound(db, dealId, d, 'prospect', file, actor, null);
  await a.save();
  await db.batch(
    [
      { sql: "UPDATE agreement_rounds SET sent_at = datetime('now'), uploaded_name = ?, uploaded_email = ? WHERE id = ?", args: [a.person!.name, a.person!.email, r.roundId] },
      { sql: "UPDATE agreement_documents SET status = 'with_teton', updated_at = datetime('now') WHERE id = ?", args: [Number(d.id)] },
    ],
    'write',
  );
  const eventId = await log(db, dealId, Number(d.agreement_id), 'prospect_logged', `logged ${a.person!.name}’s ${docName(d)} redlines received by email (round ${r.no})`, actor, Number(d.id));
  await recordStep(db, dealId, d, 'redlines_received', r.roundId, a, actor, eventId);
  return r;
}

/** The words Teton confirms when logging an acceptance received by email. */
export const acceptanceWords = (name: string, roundNo: number, doc: string, on: string) => `I confirm ${name} accepted round ${roundNo} of the ${doc} as it is, with no other changes, in writing on ${dayLabel(on)}.`;

/**
 * The prospect accepted Teton's latest round by email (not in the app). The same effect as their accepting it in the
 * app (back to Teton, ready to mark final), with an audit record: the day, who accepted (name, title, email), the
 * email as proof (required) and Teton's confirmation that they accepted that round as it is.
 */
export async function logProspectAcceptance(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, docId: number | null | undefined, input: OutsideInput) {
  if (!actor.caps.log) throw httpError('You don’t have permission to log steps done outside the app', 403);
  const d = await needDoc(db, dealId, docId);
  skippedCheck(d);
  const last = await latestRound(db, Number(d.id));
  if (String(d.status) !== 'with_prospect' || !last || last.side !== 'teton' || last.sent_at == null) throw httpError(`There’s no Teton round of the ${docName(d)} with the prospect to accept.`);
  if (input.round != null && input.round !== '' && Number(input.round) !== Number(last.no)) throw httpError(`Teton has sent round ${Number(last.no)} since: check which round they accepted.`);
  if (await prospectDraft(db, Number(d.id))) throw httpError('The prospect has redlines waiting on their side in the app.');
  const a = await checkAudit(db, dealId, actor, input, { person: true, proof: true, dayWord: 'accepted', earliest: { day: sentDay(last)!, what: `Teton sent round ${Number(last.no)}` } });
  if (!(input.confirm === true || input.confirm === 'true' || input.confirm === '1')) throw httpError('Tick the box to confirm what they accepted.');
  const confirmation = acceptanceWords(a.person!.name, Number(last.no), docName(d), a.on);
  await a.save();
  const eventId = await log(db, dealId, Number(d.agreement_id), 'prospect_accept_logged', `logged ${a.person!.name}’s acceptance of Teton’s ${docName(d)} (round ${Number(last.no)}), received by email`, actor, Number(d.id));
  const stepId = await recordStep(db, dealId, d, 'acceptance_received', Number(last.id), a, actor, eventId, { confirmation });
  await db.execute({
    sql: "UPDATE agreement_documents SET status = 'with_teton', prospect_accepted_round = ?, prospect_accepted_by = ?, prospect_accepted_at = datetime('now'), prospect_accepted_step = ?, updated_at = datetime('now') WHERE id = ?",
    args: [Number(last.no), a.person!.name, stepId, Number(d.id)],
  });
  return { stepId };
}

/**
 * Correct a logged step's record (the date, who, their title, the proof or the note). The original stays as it was;
 * the correction is a new entry pointing at it, and the round or acceptance shows the corrected person.
 */
export async function correctOutsideStep(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, stepId: number, input: OutsideInput) {
  if (!actor.caps.log) throw httpError('You don’t have permission to log steps done outside the app', 403);
  const s = (await db.execute({ sql: 'SELECT * FROM agreement_outside_steps WHERE id = ? AND deal_id = ?', args: [stepId, dealId] })).rows[0];
  if (!s) throw httpError('Entry not found', 404);
  const later = await db.execute({ sql: 'SELECT 1 FROM agreement_outside_steps WHERE corrects_id = ? LIMIT 1', args: [stepId] });
  if (later.rows.length) throw httpError('That entry has been corrected already: correct the latest entry.');
  const d = await needDoc(db, dealId, Number(s.document_id));
  const kind = String(s.kind) as OutsideKind;
  const round = s.round_id == null ? null : (await db.execute({ sql: 'SELECT * FROM agreement_rounds WHERE id = ?', args: [Number(s.round_id)] })).rows[0];
  const earliest = kind === 'sent_outside' || !round ? null : await (async () => {
    const prev = (await db.execute({ sql: "SELECT no, sent_at FROM agreement_rounds WHERE document_id = ? AND version = ? AND side = 'teton' AND no <= ? AND sent_at IS NOT NULL ORDER BY no DESC LIMIT 1", args: [Number(round.document_id), Number(round.version), Number(round.no)] })).rows[0];
    return prev ? { day: String(prev.sent_at).slice(0, 10), what: `Teton sent round ${Number(prev.no)}` } : null;
  })();
  const a = await checkAudit(db, dealId, actor, input, { person: kind !== 'sent_outside', proof: false, dayWord: kind === 'sent_outside' ? 'sent' : 'received', earliest });
  let confirmation: string | null = null;
  if (kind === 'acceptance_received') {
    if (!(input.confirm === true || input.confirm === 'true' || input.confirm === '1')) throw httpError('Tick the box to confirm what they accepted.');
    confirmation = acceptanceWords(a.person!.name, Number(round?.no ?? 0), docName(d), a.on);
  }
  await a.save();
  const what = kind === 'sent_outside' ? `sending ${docName(d)} round ${Number(round?.no ?? 0)}` : kind === 'redlines_received' ? `${docName(d)} redlines (round ${Number(round?.no ?? 0)})` : `acceptance of the ${docName(d)} (round ${Number(round?.no ?? 0)})`;
  const eventId = await log(db, dealId, Number(d.agreement_id), 'outside_corrected', `corrected the record of the ${what} logged by email`, actor, Number(d.id));
  const id = await recordStep(db, dealId, d, kind, s.round_id == null ? null : Number(s.round_id), a, actor, eventId, { confirmation, corrects: stepId, proofFileId: s.proof_file_id == null ? null : Number(s.proof_file_id), proofName: s.proof_name == null ? null : String(s.proof_name) });
  if (round && a.person && kind === 'redlines_received') await db.execute({ sql: 'UPDATE agreement_rounds SET uploaded_name = ?, uploaded_email = ? WHERE id = ?', args: [a.person.name, a.person.email, Number(round.id)] });
  if (kind === 'acceptance_received' && a.person && Number(d.prospect_accepted_step ?? 0) === stepId) await db.execute({ sql: 'UPDATE agreement_documents SET prospect_accepted_by = ?, prospect_accepted_step = ? WHERE id = ?', args: [a.person.name, id, Number(d.id)] });
  return { id };
}

/** The deal's needed documents for the log dialogs: where each stands and its latest round. */
export async function outsideDocs(db: Client, dealId: number): Promise<Array<{ id: number; name: string; status: Status; last: { no: number; side: 'teton' | 'prospect'; sent: boolean; sentAt: string | null } | null }>> {
  const a = await agreementRow(db, dealId);
  if (!a) return [];
  const out = [];
  for (const d of await documentRows(db, Number(a.id))) {
    if (Number(d.skipped) === 1) continue;
    const r = await latestRound(db, Number(d.id));
    out.push({ id: Number(d.id), name: String(d.name), status: String(d.status) as Status, last: r ? { no: Number(r.no), side: String(r.side) as 'teton' | 'prospect', sent: r.sent_at != null, sentAt: r.sent_at == null ? null : String(r.sent_at) } : null });
  }
  return out;
}

/** The audit records of an agreement's logged steps, by the event they belong to. */
async function outsideByEvent(db: Client, aid: number): Promise<Map<number, OutsideView>> {
  const r = await db.execute({ sql: 'SELECT s.*, u.name AS lname, r.no AS round_no FROM agreement_outside_steps s LEFT JOIN users u ON u.id = s.logged_by LEFT JOIN agreement_rounds r ON r.id = s.round_id WHERE s.agreement_id = ? ORDER BY s.id', args: [aid] });
  const byId = new Map(r.rows.map((x) => [Number(x.id), x]));
  const correctedBy = new Map(r.rows.filter((x) => x.corrects_id != null).map((x) => [Number(x.corrects_id), x]));
  const out = new Map<number, OutsideView>();
  for (const x of r.rows) {
    if (x.event_id == null) continue;
    const c = correctedBy.get(Number(x.id));
    const prev = x.corrects_id == null ? null : byId.get(Number(x.corrects_id));
    out.set(Number(x.event_id), {
      id: Number(x.id),
      kind: String(x.kind) as OutsideKind,
      on: String(x.happened_on),
      roundNo: x.round_no == null ? null : Number(x.round_no),
      person: x.person_email == null ? null : { email: String(x.person_email), name: String(x.person_name ?? x.person_email), title: x.person_title == null ? null : String(x.person_title), source: x.person_source == null ? null : (String(x.person_source) as ContactSource) },
      proof: x.proof_file_id == null ? null : { id: Number(x.proof_file_id), name: String(x.proof_name ?? 'proof') },
      confirmation: x.confirmation == null ? null : String(x.confirmation),
      note: x.note == null ? null : String(x.note),
      loggedBy: String(x.lname ?? 'Teton'),
      loggedAt: String(x.logged_at),
      corrects: prev ? { id: Number(prev.id), loggedAt: String(prev.logged_at) } : null,
      correctedBy: c ? { id: Number(c.id), loggedAt: String(c.logged_at), by: String(c.lname ?? 'Teton') } : null,
    });
  }
  return out;
}

/** A logged step's place on the timeline: the day it happened (at the time it was logged, if logged that same day). */
function timelineAt(o: OutsideView, createdAt: string) {
  const loggedDay = teamToday(new Date(createdAt.replace(' ', 'T') + 'Z'));
  return loggedDay === o.on ? createdAt : `${o.on} 18:00:00`;
}

/** Attach audit records to events and order them by when things happened (newest first). */
async function withOutside(db: Client, aid: number, list: EventView[]): Promise<EventView[]> {
  const steps = await outsideByEvent(db, aid);
  if (!steps.size) return list;
  return list
    .map((e) => {
      const o = steps.get(e.id);
      return o ? { ...e, outside: o, at: timelineAt(o, e.createdAt) } : e;
    })
    .sort((a, b) => (b.at ?? b.createdAt).localeCompare(a.at ?? a.createdAt) || b.id - a.id);
}

/** A proof file of a logged step (Teton only). */
export async function outsideProof(db: Client, dealId: number, stepId: number) {
  const s = (await db.execute({ sql: 'SELECT proof_file_id, proof_name FROM agreement_outside_steps WHERE id = ? AND deal_id = ?', args: [stepId, dealId] })).rows[0];
  if (!s || s.proof_file_id == null) throw httpError('No proof attached', 404);
  const f = await readBytes(db, dealId, Number(s.proof_file_id));
  return { ...f, name: String(s.proof_name ?? f.name) };
}

/** Take back a round that hasn't been sent. */
export async function deleteUnsentRound(db: Client, dealId: number, actor: Actor, docId?: number | null) {
  const d = await needDoc(db, dealId, docId, actor.kind !== 'team');
  const last = await latestRound(db, Number(d.id));
  if (!last || last.sent_at != null) throw httpError('There’s no round waiting to be sent.');
  if (actor.kind === 'team' ? last.side !== 'teton' || !(actor.caps.upload || actor.caps.review) : last.side !== 'prospect' || !atLeast(actor.level, 'redline')) throw httpError('You can’t remove that round', 403);
  await removeRound(db, dealId, Number(last.id));
  if (actor.kind === 'prospect') await log(db, dealId, Number(d.agreement_id), 'round_removed', `withdrew their unsent ${docName(d)} redlines`, actor, Number(d.id), { prospectOnly: true });
  else await log(db, dealId, Number(d.agreement_id), 'round_removed', `removed ${docName(d)} round ${Number(last.no)} before it was sent`, actor, Number(d.id));
}

export type UploadMode = 'send' | 'review' | 'draft';

/** The prospect's round waiting on their side for this document (uploaded, not sent to Teton), or null. */
async function prospectDraft(db: Client, docId: number) {
  const last = await latestRound(db, docId);
  return last && last.side === 'prospect' && last.sent_at == null ? last : null;
}

/** A lead reviewer on the prospect's side (not `except`), by email. */
async function leadReviewer(db: Client, dealId: number, email: unknown, except: string) {
  const e = line(email, 200).toLowerCase();
  const p = (await agreementPeople(db, dealId)).find((x) => x.email === e && x.level === 'lead');
  if (!p) throw httpError('Pick a lead reviewer to ask.');
  if (p.email === except) throw httpError('You’re a lead reviewer yourself: send it to Teton instead.');
  return p;
}

/**
 * The prospect uploads their redlined Word file (Upload or Lead reviewer access), and says where it goes: straight to
 * Teton ("send"), to a lead reviewer first ("review"), or (lead reviewers) kept as a draft. Teton sees nothing until
 * it's sent. A new upload replaces the one waiting on their side.
 */
export async function uploadProspectRound(db: Client, dealId: number, actor: Extract<Actor, { kind: 'prospect' }>, file: { name: string; data: Uint8Array }, note?: unknown, docId?: number | null, opts: { mode?: unknown; reviewer?: unknown } = {}) {
  if (!atLeast(actor.level, 'redline')) throw httpError('You can read the agreement but not upload redlines. Ask the person who invited you.', 403);
  const d = await needDoc(db, dealId, docId, true);
  if (String(d.status) !== 'with_prospect') throw httpError(`The ${docName(d)} isn’t with you right now.`);
  const mode: UploadMode = opts.mode === 'review' ? 'review' : opts.mode === 'draft' ? 'draft' : opts.mode === 'send' ? 'send' : actor.level === 'lead' ? 'send' : 'draft';
  const reviewer = mode === 'review' ? await leadReviewer(db, dealId, opts.reviewer, actor.email) : null;
  const text = line(note, 500) || null;
  const r = await addRound(db, dealId, d, 'prospect', file, actor, mode === 'review' ? null : text);
  const did = Number(d.id);
  const aid = Number(d.agreement_id);
  if (mode === 'send') {
    await sendProspectRound(db, dealId, actor, did, { uploaded: file.name });
  } else if (reviewer) {
    await db.execute({ sql: 'UPDATE agreement_rounds SET review_by = ?, review_note = ? WHERE id = ?', args: [reviewer.email, text, r.roundId] });
    await log(db, dealId, aid, 'review_requested', `uploaded redlines to the ${docName(d)} and asked ${reviewer.name || reviewer.email} to review them`, actor, did, { prospectOnly: true });
  } else {
    await log(db, dealId, aid, 'prospect_upload', `uploaded a draft of their ${docName(d)} redlines (${line(file.name, 80)})`, actor, did, { prospectOnly: true });
  }
  return { ...r, mode };
}

/** Send the prospect's waiting round to Teton (Upload or Lead reviewer access), with an optional note Teton sees on it. */
export async function sendProspectRound(db: Client, dealId: number, actor: Extract<Actor, { kind: 'prospect' }>, docId?: number | null, opts: { note?: unknown; uploaded?: string } = {}) {
  if (!atLeast(actor.level, 'redline')) throw httpError('You can read the agreement but not send redlines.', 403);
  const d = await needDoc(db, dealId, docId, true);
  const last = await prospectDraft(db, Number(d.id));
  if (!last) throw httpError('Upload your redlined Word file first.');
  const note = para(opts.note, 2000) || (last.note == null ? '' : String(last.note));
  const reviewed = last.review_by != null && String(last.review_by) === actor.email;
  await db.batch(
    [
      { sql: "UPDATE agreement_rounds SET sent_at = datetime('now'), sent_by_email = ?, review_by = NULL, review_note = NULL, returned_by = NULL, returned_note = NULL WHERE id = ?", args: [actor.email, Number(last.id)] },
      { sql: "UPDATE agreement_documents SET status = 'with_teton', updated_at = datetime('now') WHERE id = ?", args: [Number(d.id)] },
      ...(note ? [{ sql: "INSERT INTO agreement_notes (agreement_id, document_id, round_id, visibility, body, author_email, author_name) VALUES (?, ?, ?, 'shared', ?, ?, ?)", args: [Number(d.agreement_id), Number(d.id), Number(last.id), note, actor.email, actor.name] }] : []),
    ],
    'write',
  );
  const by = String(last.uploaded_email ?? '') !== actor.email && last.uploaded_name ? ` (uploaded by ${String(last.uploaded_name)})` : '';
  await log(db, dealId, Number(d.agreement_id), 'prospect_send', `${opts.uploaded ? 'uploaded and sent' : reviewed ? 'reviewed and sent' : 'sent'} their ${docName(d)} redlines to Teton (round ${Number(last.no)})${by}`, actor, Number(d.id));
}

/** Ask a lead reviewer to look at the waiting round first (again, or after keeping it as a draft). */
export async function askReview(db: Client, dealId: number, actor: Extract<Actor, { kind: 'prospect' }>, docId: number | null | undefined, input: { reviewer?: unknown; note?: unknown }) {
  if (!atLeast(actor.level, 'redline')) throw httpError('You can read the agreement but not upload redlines.', 403);
  const d = await needDoc(db, dealId, docId, true);
  const last = await prospectDraft(db, Number(d.id));
  if (!last) throw httpError('Upload your redlined Word file first.');
  const reviewer = await leadReviewer(db, dealId, input.reviewer, actor.email);
  await db.execute({ sql: 'UPDATE agreement_rounds SET review_by = ?, review_note = ?, returned_by = NULL, returned_note = NULL WHERE id = ?', args: [reviewer.email, line(input.note, 500) || null, Number(last.id)] });
  await log(db, dealId, Number(d.agreement_id), 'review_requested', `asked ${reviewer.name || reviewer.email} to review their ${docName(d)} redlines`, actor, Number(d.id), { prospectOnly: true });
}

/** A lead reviewer sends the redlines they were asked to review back to the uploader, with a note (Teton never sees it). */
export async function returnProspectRound(db: Client, dealId: number, actor: Extract<Actor, { kind: 'prospect' }>, docId: number | null | undefined, noteIn: unknown) {
  if (actor.level !== 'lead') throw httpError('Only a lead reviewer can send redlines back.', 403);
  const d = await needDoc(db, dealId, docId, true);
  const last = await prospectDraft(db, Number(d.id));
  if (!last || last.review_by == null) throw httpError('There’s nothing waiting for your review.');
  const note = para(noteIn, 2000);
  if (!note) throw httpError('Say what should change before sending it back.');
  await db.execute({ sql: 'UPDATE agreement_rounds SET review_by = NULL, review_note = NULL, returned_by = ?, returned_note = ? WHERE id = ?', args: [actor.email, note, Number(last.id)] });
  await log(db, dealId, Number(d.agreement_id), 'review_returned', `sent the ${docName(d)} redlines back to ${String(last.uploaded_name || last.uploaded_email || 'the uploader')}`, actor, Number(d.id), { prospectOnly: true });
}

/** The prospect accepts Teton's latest round as it stands (lead). */
export async function acceptTetonRound(db: Client, dealId: number, actor: Extract<Actor, { kind: 'prospect' }>, docId?: number | null) {
  if (actor.level !== 'lead') throw httpError('Only a lead reviewer can accept Teton’s changes.', 403);
  const d = await needDoc(db, dealId, docId, true);
  const last = await latestRound(db, Number(d.id));
  if (String(d.status) !== 'with_prospect' || !last || last.side !== 'teton' || last.sent_at == null) throw httpError('There’s no Teton round to accept right now.');
  await db.execute({
    sql: "UPDATE agreement_documents SET status = 'with_teton', prospect_accepted_round = ?, prospect_accepted_by = ?, prospect_accepted_at = datetime('now'), prospect_accepted_step = NULL, updated_at = datetime('now') WHERE id = ?",
    args: [Number(last.no), actor.name || actor.email, Number(d.id)],
  });
  await log(db, dealId, Number(d.agreement_id), 'prospect_accept', `accepted Teton’s ${docName(d)} (round ${Number(last.no)})`, actor, Number(d.id));
}

// ---------------------------------------------------------------- decisions and notes

/** Teton accepts or rejects (or clears) a change in a prospect round. */
export async function decideChange(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, changeId: number, decision: unknown) {
  if (!actor.caps.review) throw httpError('You don’t have permission to accept or reject changes', 403);
  const d = decision === 'accepted' || decision === 'rejected' ? decision : decision === null ? null : undefined;
  if (d === undefined) throw httpError('Bad decision');
  const r = await db.execute({
    sql: `SELECT c.id, r.side, r.sent_at, r.no, r.document_id, r.version, doc.version AS cur_version, doc.status, a.status AS deal_status FROM agreement_changes c JOIN agreement_rounds r ON r.id = c.round_id JOIN agreement_documents doc ON doc.id = r.document_id JOIN agreement_docs a ON a.id = r.agreement_id WHERE c.id = ? AND a.deal_id = ?`,
    args: [changeId, dealId],
  });
  const x = r.rows[0];
  if (!x) throw httpError('Change not found', 404);
  if (x.side !== 'prospect') throw httpError('Teton’s own changes are accepted by the prospect.');
  if (x.sent_at == null) throw httpError('Change not found', 404);
  if (Number(x.version) !== Number(x.cur_version)) throw httpError('That’s a previous version: it’s read-only.');
  if (!live(String(x.status) as Status) || String(x.deal_status) === 'signed') throw httpError('This document is final.');
  const later = (await db.execute({ sql: 'SELECT COUNT(*) AS n FROM agreement_rounds WHERE document_id = ? AND version = ? AND no > ? AND sent_at IS NOT NULL', args: [Number(x.document_id), Number(x.version), Number(x.no)] })).rows[0].n;
  if (Number(later) > 0) throw httpError('A later round has been sent: decide changes in the latest round.');
  await db.execute({ sql: "UPDATE agreement_changes SET decision = ?, decided_by = ?, decided_email = NULL, decided_at = CASE WHEN ? IS NULL THEN NULL ELSE datetime('now') END WHERE id = ?", args: [d, d ? actor.id : null, d, changeId] });
}

/** Accept or reject every open change in a round at once. */
export async function decideAll(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, roundId: number, decision: Decision) {
  const r = await db.execute({ sql: 'SELECT c.id FROM agreement_changes c JOIN agreement_rounds r ON r.id = c.round_id JOIN agreement_docs a ON a.id = r.agreement_id WHERE r.id = ? AND a.deal_id = ? AND c.decision IS NULL', args: [roundId, dealId] });
  for (const c of r.rows) await decideChange(db, dealId, actor, Number(c.id), decision);
  return r.rows.length;
}

/** A note: Teton-only, or shared with the prospect (Teton replies need review; prospect comments need comment). */
export async function addNote(db: Client, dealId: number, actor: Actor, input: { roundId?: unknown; changeId?: unknown; visibility?: unknown; body?: unknown; docId?: unknown }) {
  const d = await needDoc(db, dealId, Number(input.docId) > 0 ? Number(input.docId) : null, actor.kind !== 'team');
  const did = Number(d.id);
  const body = para(input.body, 2000);
  if (!body) throw httpError('Write something first');
  const visibility = actor.kind === 'prospect' ? 'shared' : input.visibility === 'shared' ? 'shared' : 'internal';
  if (actor.kind === 'team' && (visibility === 'shared' ? !actor.caps.review : !actor.caps.view)) throw httpError(visibility === 'shared' ? 'You don’t have permission to reply to the prospect' : 'You can’t see this agreement', 403);
  if (actor.kind === 'prospect' && !atLeast(actor.level, 'comment')) throw httpError('You can read the agreement but not comment on it.', 403);
  const changeId = Number(input.changeId) > 0 ? Number(input.changeId) : null;
  let roundId = Number(input.roundId) > 0 ? Number(input.roundId) : null;
  const hidden = (actor.kind === 'team' ? " AND NOT (r.side = 'prospect' AND r.sent_at IS NULL)" : '') + " AND r.version = (SELECT version FROM agreement_documents WHERE id = r.document_id)";
  if (changeId) {
    const c = await db.execute({ sql: `SELECT c.round_id FROM agreement_changes c JOIN agreement_rounds r ON r.id = c.round_id WHERE c.id = ? AND r.document_id = ?${hidden}`, args: [changeId, did] });
    if (!c.rows.length) throw httpError('Change not found', 404);
    roundId = Number(c.rows[0].round_id);
  } else if (roundId) {
    const c = await db.execute({ sql: `SELECT r.id FROM agreement_rounds r WHERE r.id = ? AND r.document_id = ?${hidden}`, args: [roundId, did] });
    if (!c.rows.length) throw httpError('Round not found', 404);
  }
  const ins = await db.execute({
    sql: 'INSERT INTO agreement_notes (agreement_id, document_id, round_id, change_id, visibility, body, author_id, author_email, author_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
    args: [Number(d.agreement_id), did, roundId, changeId, visibility, body, actor.kind === 'team' ? actor.id : null, actor.kind === 'prospect' ? actor.email : null, actor.kind === 'prospect' ? actor.name : null],
  });
  if (actor.kind === 'prospect') {
    // A comment on their own unsent round stays on their side until it's sent.
    const draft = roundId ? (await db.execute({ sql: "SELECT 1 FROM agreement_rounds WHERE id = ? AND side = 'prospect' AND sent_at IS NULL", args: [roundId] })).rows.length > 0 : false;
    await log(db, dealId, Number(d.agreement_id), 'prospect_comment', `commented on the ${docName(d)}: “${body.slice(0, 120)}”`, actor, did, { prospectOnly: draft });
  }
  return { id: Number(ins.rows[0].id), visibility };
}

// ---------------------------------------------------------------- files

/** A round's Word file: as uploaded, or (a prospect round, for Teton) with Teton's decisions applied. */
export async function roundFile(db: Client, dealId: number, actor: Actor, roundId: number, withDecisions = false): Promise<{ name: string; data: Uint8Array }> {
  const row = (await db.execute({ sql: 'SELECT r.file_id, r.document_id, r.version FROM agreement_rounds r JOIN agreement_docs a ON a.id = r.agreement_id WHERE r.id = ? AND a.deal_id = ?', args: [roundId, dealId] })).rows[0];
  if (!row) throw httpError('Round not found', 404);
  const view = await getAgreement(db, dealId, actor, Number(row.document_id), Number(row.version));
  const r = view.rounds.find((x) => x.id === roundId);
  if (!r) throw httpError('Round not found', 404);
  const data = await roundBytes(db, dealId, Number(row.file_id));
  if (!withDecisions || actor.kind !== 'team' || r.side !== 'prospect') return { name: r.fileName, data };
  const decisions = Object.fromEntries(r.changes.filter((c) => c.decision && c.kind !== 'untracked').map((c) => [c.cid, c.decision!]));
  return { name: r.fileName.replace(/\.docx$/i, '') + ' - Teton response.docx', data: applyDecisions(data, decisions, { counterAs: { author: actor.name ? `${actor.name} (Teton)` : 'Teton' } }) };
}

export async function finalFile(db: Client, dealId: number, docId?: number | null, prospect = false): Promise<{ name: string; data: Uint8Array }> {
  const d = await docRow(db, dealId, docId, { prospect });
  if (!d?.final_file_id) throw httpError('This document isn’t final yet', 404);
  const f = await readBytes(db, dealId, Number(d.final_file_id));
  return { name: f.name, data: f.data };
}

/** Every needed document's final file in one zip (for DocuSign). */
export async function finalsZip(db: Client, dealId: number, prospect = false): Promise<{ name: string; data: Uint8Array }> {
  const a = await agreementRow(db, dealId);
  if (!a) throw httpError('There’s no agreement yet', 404);
  const files: Record<string, Uint8Array> = {};
  for (const d of await documentRows(db, Number(a.id))) {
    if (Number(d.skipped) === 1 || d.final_file_id == null) continue;
    const f = await readBytes(db, dealId, Number(d.final_file_id));
    let name = f.name;
    for (let n = 2; files[name]; n++) name = f.name.replace(/\.docx$/i, ` (${n}).docx`);
    files[name] = f.data;
  }
  if (!Object.keys(files).length) throw httpError('No document is final yet', 404);
  void prospect;
  return { name: 'Agreement - final documents.zip', data: zipSync(files) };
}

// ---------------------------------------------------------------- final and signed

/** What stands between a document and "final" (empty: it can be marked final). */
export async function finalBlockers(db: Client, dealId: number, docId?: number | null): Promise<string[]> {
  const view = await getAgreement(db, dealId, { kind: 'team', id: 0, name: '', caps: { view: true, upload: false, review: false, people: false, finish: false, sign: false, log: false } }, docId);
  if (view.doc?.skipped) return ['This document is marked “not needed”.'];
  if (!live(view.status)) return [`The ${view.doc?.name ?? 'document'} is already final.`];
  const last = [...view.rounds].reverse().find((r) => r.sent || r.side === 'prospect');
  if (!last || !last.sent) return ['Send the latest round first.'];
  const out: string[] = [];
  if (last.side === 'teton') {
    if (view.prospectAccepted?.round !== last.no) out.push('The prospect hasn’t accepted Teton’s latest round.');
  } else {
    const open = last.changes.filter((c) => !c.decision).length;
    if (open) out.push(`${open} change${open === 1 ? ' is' : 's are'} still open in round ${last.no}.`);
    const reverts = last.changes.filter((c) => c.kind === 'untracked' && c.decision === 'rejected').length;
    if (reverts) out.push(`${reverts} rejected edit${reverts === 1 ? ' was' : 's were'} made without Track Changes: undo ${reverts === 1 ? 'it' : 'them'} in Word and send Teton’s response as a new round.`);
    if (last.changes.some((c) => c.decision === 'rejected' && c.kind !== 'untracked')) out.push('Some changes were rejected: send Teton’s response so the prospect sees it before marking final.');
  }
  return out;
}

/** Whether finishing this document asks to confirm the deal's active version matches (the Order Form carries price and term). */
export const asksVersionMatch = (kind: string) => kind === 'order_form';

export async function markFinal(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, confirm: { versionMatches?: unknown }, docId?: number | null) {
  if (!actor.caps.finish) throw httpError('You don’t have permission to mark a document final', 403);
  const d = await needDoc(db, dealId, docId);
  const blockers = await finalBlockers(db, dealId, Number(d.id));
  if (blockers.length) throw httpError(blockers[0]);
  if (asksVersionMatch(String(d.kind)) && confirm.versionMatches !== true) throw httpError('Confirm the deal’s active version matches the agreed price, term, pilot and rooms.');
  const view = await getAgreement(db, dealId, actor, Number(d.id));
  const last = [...view.rounds].reverse().find((r) => r.sent)!;
  const row = (await db.execute({ sql: 'SELECT file_id FROM agreement_rounds WHERE id = ?', args: [last.id] })).rows[0];
  const bytes = await roundBytes(db, dealId, Number(row.file_id));
  // Teton's round accepted by the prospect: all its changes accepted. A prospect round: Teton's decisions.
  const decisions: Record<string, Decision> = Object.fromEntries(last.changes.filter((c) => c.kind !== 'untracked').map((c) => [c.cid, last.side === 'teton' ? 'accepted' : c.decision!]));
  const clean = applyDecisions(bytes, decisions, { clean: true });
  const name = `${docName(d).replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 80)} - final.docx`;
  const fileId = await saveBytes(db, dealId, { name, mime: DOCX, data: clean }, actor.id);
  await db.execute({ sql: "UPDATE agreement_documents SET status = 'final', final_file_id = ?, finalized_by = ?, finalized_at = datetime('now'), updated_at = datetime('now') WHERE id = ?", args: [fileId, actor.id, Number(d.id)] });
  await log(db, dealId, Number(d.agreement_id), 'final', `marked the ${docName(d)} final`, actor, Number(d.id));
}

export async function reopen(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, docId?: number | null) {
  if (!actor.caps.finish) throw httpError('You don’t have permission to reopen a document', 403);
  const d = await needDoc(db, dealId, docId);
  if (await dealSignedOf(db, dealId)) throw httpError('The agreement is signed.');
  if (String(d.status) !== 'final') throw httpError('Only a final document can be reopened.');
  await db.execute({ sql: "UPDATE agreement_documents SET status = 'with_teton', final_file_id = NULL, final_pdf_id = NULL, finalized_by = NULL, finalized_at = NULL, prospect_accepted_round = NULL, prospect_accepted_step = NULL, updated_at = datetime('now') WHERE id = ?", args: [Number(d.id)] });
  await log(db, dealId, Number(d.agreement_id), 'reopened', `reopened the ${docName(d)}`, actor, Number(d.id));
}

/** Signed (deal-wide): every needed document is final. The deal is won. */
export async function markSigned(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>) {
  if (!actor.caps.finish) throw httpError('You don’t have permission to mark the agreement signed', 403);
  const a = await agreementRow(db, dealId);
  if (!a) throw httpError('There’s no agreement yet.');
  const blockers = signBlockersOf(await docMetas(db, Number(a.id), String(a.status) === 'signed'), String(a.status) === 'signed');
  if (blockers.length) throw httpError(blockers[0]);
  await db.batch(
    [
      { sql: "UPDATE agreement_docs SET status = 'signed', signed_by = ?, signed_at = datetime('now'), updated_at = datetime('now') WHERE id = ?", args: [actor.id, Number(a.id)] },
      { sql: "UPDATE deals SET status = 'won', updated_at = datetime('now') WHERE id = ?", args: [dealId] },
    ],
    'write',
  );
  await log(db, dealId, Number(a.id), 'signed', 'marked the agreement signed (deal won)', actor);
}

// ---------------------------------------------------------------- starting over

/**
 * Start documents over (one, or every document still needed): each one's negotiation so far is kept as a numbered
 * previous version (read-only; shared with the prospect unless `prospectSees` is false), anything unsent is dropped,
 * and the document starts again at round 1 with Teton's draft. Deal owner and RevOps (finish permission). Not once
 * the agreement is signed.
 */
export async function startOver(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, input: { docId?: unknown; all?: unknown; reason?: unknown; prospectSees?: unknown }) {
  if (!actor.caps.finish) throw httpError('Only the deal owner or RevOps can start the agreement over', 403);
  if (await dealSignedOf(db, dealId)) throw httpError('The agreement is signed: it can’t be started over.');
  const reason = line(input.reason, 300);
  if (!reason) throw httpError('Say why you’re starting over (the prospect sees it).');
  const a = await agreementRow(db, dealId);
  if (!a) throw httpError('There’s no agreement yet.');
  const aid = Number(a.id);
  const all = input.all === true;
  const docs = all ? (await documentRows(db, aid)).filter((d) => Number(d.skipped) !== 1) : [await needDoc(db, dealId, Number(input.docId) || null)];
  const restarted: string[] = [];
  for (const d of docs) {
    const did = Number(d.id);
    const ver = Number(d.version ?? 1);
    // Nothing sent yet: nothing to start over (its unsent draft is left alone).
    const n = Number((await db.execute({ sql: 'SELECT COUNT(*) AS n FROM agreement_rounds WHERE document_id = ? AND version = ? AND sent_at IS NOT NULL', args: [did, ver] })).rows[0].n);
    if (!n) {
      if (!all) throw httpError(`The ${docName(d)} hasn’t been sent yet: there’s nothing to start over. Replace its draft instead.`);
      continue;
    }
    // Unsent work goes: Teton's round waiting to be sent, the prospect's draft or review.
    for (const r of (await db.execute({ sql: 'SELECT id FROM agreement_rounds WHERE document_id = ? AND version = ? AND sent_at IS NULL', args: [did, ver] })).rows) await removeRound(db, dealId, Number(r.id));
    await db.batch(
      [
        {
          sql: 'INSERT INTO agreement_versions (document_id, version, reason, status, title, rounds, final_file_id, prospect_sees, retired_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
          args: [did, ver, reason, String(d.status), d.title == null ? null : String(d.title), n, d.final_file_id == null ? null : Number(d.final_file_id), input.prospectSees === false ? 0 : 1, actor.id],
        },
        {
          sql: "UPDATE agreement_documents SET version = ?, status = 'draft', title = NULL, final_file_id = NULL, finalized_by = NULL, finalized_at = NULL, prospect_accepted_round = NULL, prospect_accepted_by = NULL, prospect_accepted_at = NULL, prospect_accepted_step = NULL, updated_at = datetime('now') WHERE id = ?",
          args: [ver + 1, did],
        },
      ],
      'write',
    );
    await log(db, dealId, aid, 'restarted', `started the ${docName(d)} over: “${reason}”. Rounds 1–${n} kept as version ${ver}.`, actor, did);
    restarted.push(docName(d));
  }
  if (!restarted.length) throw httpError('Nothing has been sent yet: there’s nothing to start over.');
  return restarted;
}

// ---------------------------------------------------------------- documents

const KINDS = ['msa', 'order_form', 'baa', 'pilot_addendum', 'sow', 'other'];

/** Teton adds a document to the deal (any name). It has its own rounds; signed waits for it too. */
export async function addDocument(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, input: { name?: unknown; kind?: unknown }) {
  if (!actor.caps.upload) throw httpError('You don’t have permission to add documents', 403);
  if (await dealSignedOf(db, dealId)) throw httpError('The agreement is signed.');
  const name = line(input.name, 80);
  if (!name) throw httpError('Name the document');
  const aid = await ensure(db, dealId);
  const rows = await documentRows(db, aid);
  if (rows.length >= 8) throw httpError('A deal can have up to 8 documents.');
  if (rows.some((r) => String(r.name).toLowerCase() === name.toLowerCase())) throw httpError('There’s already a document with that name.');
  const kind = KINDS.includes(String(input.kind)) ? String(input.kind) : 'other';
  const r = await db.execute({ sql: 'INSERT INTO agreement_documents (agreement_id, kind, name, position) VALUES (?, ?, ?, ?) RETURNING id', args: [aid, kind, name, rows.length ? Math.max(...rows.map((x) => Number(x.position))) + 1 : 0] });
  const id = Number(r.rows[0].id);
  await log(db, dealId, aid, 'doc_added', `added the ${name}`, actor, id);
  return id;
}

export async function renameDocument(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, docId: number, nameIn: unknown) {
  if (!actor.caps.upload) throw httpError('You don’t have permission to rename documents', 403);
  const d = await needDoc(db, dealId, docId);
  const name = line(nameIn, 80);
  if (!name) throw httpError('Name the document');
  const others = (await documentRows(db, Number(d.agreement_id))).filter((x) => Number(x.id) !== Number(d.id));
  if (others.some((r) => String(r.name).toLowerCase() === name.toLowerCase())) throw httpError('There’s already a document with that name.');
  await db.execute({ sql: "UPDATE agreement_documents SET name = ?, updated_at = datetime('now') WHERE id = ?", args: [name, Number(d.id)] });
  await log(db, dealId, Number(d.agreement_id), 'doc_renamed', `renamed the ${docName(d)} to ${name}`, actor, Number(d.id));
}

/** "Not needed for this deal" (e.g. an MSA already signed): hidden from the prospect, not waited for at signing. */
export async function skipDocument(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, docId: number, skip: boolean, noteIn?: unknown) {
  if (!actor.caps.upload) throw httpError('You don’t have permission to change documents', 403);
  if (await dealSignedOf(db, dealId)) throw httpError('The agreement is signed.');
  const d = await needDoc(db, dealId, docId);
  if (skip) {
    const needed = (await documentRows(db, Number(d.agreement_id))).filter((x) => Number(x.skipped) !== 1 && Number(x.id) !== Number(d.id));
    if (!needed.length) throw httpError('At least one document has to stay needed.');
  }
  const note = line(noteIn, 200) || null;
  await db.execute({ sql: "UPDATE agreement_documents SET skipped = ?, skip_note = ?, updated_at = datetime('now') WHERE id = ?", args: [skip ? 1 : 0, skip ? note : null, Number(d.id)] });
  await log(db, dealId, Number(d.agreement_id), skip ? 'doc_skipped' : 'doc_needed', skip ? `marked the ${docName(d)} not needed${note ? ` (${note})` : ''}` : `marked the ${docName(d)} needed again`, actor, Number(d.id));
}

/** Remove a document that hasn't been sent to the prospect yet (its unsent round goes with it). */
export async function removeDocument(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, docId: number) {
  if (!actor.caps.upload) throw httpError('You don’t have permission to remove documents', 403);
  const d = await needDoc(db, dealId, docId);
  const did = Number(d.id);
  const sent = (await db.execute({ sql: 'SELECT COUNT(*) AS n FROM agreement_rounds WHERE document_id = ? AND sent_at IS NOT NULL', args: [did] })).rows[0].n;
  if (Number(sent) > 0) throw httpError('This document has been sent to the prospect. Mark it “not needed” instead.');
  const rows = await documentRows(db, Number(d.agreement_id));
  if (rows.length <= 1) throw httpError('The agreement needs at least one document.');
  for (const r of (await db.execute({ sql: 'SELECT id FROM agreement_rounds WHERE document_id = ?', args: [did] })).rows) await removeRound(db, dealId, Number(r.id));
  await db.batch(
    [
      { sql: 'DELETE FROM agreement_notes WHERE document_id = ?', args: [did] },
      { sql: 'DELETE FROM agreement_versions WHERE document_id = ?', args: [did] },
      { sql: 'UPDATE agreement_events SET document_id = NULL WHERE document_id = ?', args: [did] },
      { sql: 'DELETE FROM agreement_documents WHERE id = ?', args: [did] },
    ],
    'write',
  );
  await log(db, dealId, Number(d.agreement_id), 'doc_removed', `removed the ${docName(d)}`, actor);
}

// ---------------------------------------------------------------- people

/** Teton sets a person's access: agreement level and which other tabs they see. */
export async function setPerson(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, input: { email?: unknown; level?: unknown; showProposal?: unknown; showResources?: unknown; name?: unknown }) {
  if (!actor.caps.people) throw httpError('You don’t have permission to manage the prospect’s people', 403);
  const email = line(input.email, 200).toLowerCase();
  if (!EMAIL.test(email)) throw httpError('Enter a valid email');
  const cur = await prospectAccess(db, dealId, email);
  const level = LEVELS.includes(input.level as Level) ? (input.level as Level) : cur.level;
  if (cur.signatory && level !== 'lead') throw httpError('Signatories are always lead reviewers. Change the signatory in Deal details.');
  await upsertPerson(db, dealId, { email, name: input.name === undefined ? cur.name : line(input.name, 120) || null, organization: cur.organization, level, showProposal: input.showProposal === undefined ? cur.showProposal : input.showProposal === true, showResources: input.showResources === undefined ? cur.showResources : input.showResources === true, invitedBy: cur.invitedBy });
  const aid = await ensure(db, dealId);
  await log(db, dealId, aid, 'person_set', `set ${email}: ${level === 'none' ? 'no agreement access' : level}`, actor);
}

async function upsertPerson(db: Client, dealId: number, p: { email: string; name: string | null; organization: string | null; level: Level; showProposal: boolean; showResources: boolean; invitedBy: string | null }) {
  await db.execute({
    sql: `INSERT INTO agreement_people (deal_id, email, name, organization, level, show_proposal, show_resources, invited_by_email) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT (deal_id, email) DO UPDATE SET name = excluded.name, organization = excluded.organization, level = excluded.level, show_proposal = excluded.show_proposal, show_resources = excluded.show_resources`,
    args: [dealId, p.email, p.name, p.organization, p.level, p.showProposal ? 1 : 0, p.showResources ? 1 : 0, p.invitedBy],
  });
}

/** Add someone to the deal's live shared link (so they can sign in). */
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function addToLink(db: Client, dealId: number, email: string, name: string | null) {
  const l = await db.execute({ sql: 'SELECT id FROM share_links WHERE deal_id = ? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1', args: [dealId] });
  if (!l.rows.length) throw httpError('The proposal isn’t shared right now.');
  await db.execute({ sql: 'INSERT OR IGNORE INTO share_link_emails (link_id, email, name) VALUES (?, ?, ?)', args: [Number(l.rows[0].id), email, name] });
}

/** Teton removes a person: their agreement access, and (if a signatory invited them) their place on the link. */
export async function removePerson(db: Client, dealId: number, actor: Actor, emailIn: unknown) {
  const email = line(emailIn, 200).toLowerCase();
  const cur = await prospectAccess(db, dealId, email);
  if (cur.signatory) throw httpError('Signatories can’t be removed here. Change the signatory in Deal details.');
  if (actor.kind === 'team' ? !actor.caps.people : !(actor.signatory && cur.invitedBy === actor.email)) throw httpError('You can’t remove that person', 403);
  await db.execute({ sql: 'DELETE FROM agreement_people WHERE deal_id = ? AND email = ?', args: [dealId, email] });
  if (cur.invitedBy) await db.execute({ sql: 'DELETE FROM share_link_emails WHERE email = ? AND link_id IN (SELECT id FROM share_links WHERE deal_id = ?)', args: [email, dealId] });
  const aid = await ensure(db, dealId);
  await log(db, dealId, aid, 'person_removed', `removed ${email}`, actor);
}

/** A signatory invites a reviewer (if Teton allows it). The deal's owner is notified. */
export async function invite(db: Client, dealId: number, actor: Extract<Actor, { kind: 'prospect' }>, input: { email?: unknown; name?: unknown; organization?: unknown; level?: unknown; showProposal?: unknown; showResources?: unknown }) {
  const aid = await ensure(db, dealId);
  const a = (await agreementRow(db, dealId))!;
  const s = settingsOf(a.settings);
  if (!actor.signatory) throw httpError('Only a signatory can invite reviewers.', 403);
  if (!s.signatoryCanInvite) throw httpError('Ask Teton to add reviewers for you.', 403);
  const email = line(input.email, 200).toLowerCase();
  if (!EMAIL.test(email)) throw httpError('Enter a valid email');
  const level: Level = (['view', 'comment', 'redline', 'lead'] as Level[]).includes(input.level as Level) ? (input.level as Level) : 'comment';
  const cur = await prospectAccess(db, dealId, email);
  if (cur.onLink && !cur.invitedBy) throw httpError('They’re already on the proposal link. Ask Teton to change their access.');
  const give = s.signatoryCanGiveTabs;
  await upsertPerson(db, dealId, {
    email,
    name: line(input.name, 120) || null,
    organization: line(input.organization, 120) || null,
    level,
    showProposal: give && input.showProposal !== undefined ? input.showProposal === true : s.inviteesSeeProposal,
    showResources: give && input.showResources !== undefined ? input.showResources === true : s.inviteesSeeResources,
    invitedBy: actor.email,
  });
  await addToLink(db, dealId, email, line(input.name, 120) || null);
  await log(db, dealId, aid, 'invite', `invited ${line(input.name, 80) || email}${line(input.organization, 80) ? ` (${line(input.organization, 80)})` : ''} as ${level === 'lead' ? 'lead reviewer' : level}`, actor);
}

export async function saveSettings(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, input: Partial<Record<keyof Settings, unknown>>) {
  if (!actor.caps.people) throw httpError('You don’t have permission to change who can invite', 403);
  const aid = await ensure(db, dealId);
  const cur = settingsOf((await agreementRow(db, dealId))!.settings);
  const next: Settings = { ...cur, ...Object.fromEntries(Object.entries(input).filter(([k, v]) => k in DEFAULT_SETTINGS && typeof v === 'boolean')) };
  await db.execute({ sql: 'UPDATE agreement_docs SET settings = ? WHERE id = ?', args: [JSON.stringify(next), aid] });
  return next;
}

/** Unread agreement activity for the owner's notifications. */
export async function agreementNotifications(db: Client, userId: number, quoteId: number) {
  const r = await db.execute({
    sql: `SELECT n.id, n.created_at, e.message, COALESCE(e.actor_name, e.actor_email) AS who, e.actor_email
          FROM user_notifications n JOIN agreement_events e ON e.id = n.task_id
          WHERE n.user_id = ? AND n.read_at IS NULL AND n.kind = 'agreement_event' AND n.deal_id = (SELECT deal_id FROM quotes WHERE id = ?)
          ORDER BY n.created_at DESC, n.id DESC`,
    args: [userId, quoteId],
  });
  return r.rows.map((x) => ({ id: Number(x.id), createdAt: String(x.created_at), who: String(x.who ?? 'Someone'), email: String(x.actor_email ?? ''), message: String(x.message) }));
}
