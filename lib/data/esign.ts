/**
 * E-signature (SignuDoc): once every needed document is final with its PDF, Teton sends one request to sign them all.
 * The prospect's signers sign in any order (in the deal room's Agreement tab; Teton emails them a "Ready to sign"
 * link), then Teton's countersigner (picked per deal among people with "Countersign for Teton") signs inside Teton.
 * SignuDoc's updates (webhooks; re-checked when someone looks and by the daily job) move each signer along; when
 * everyone has signed, Teton copies the signed package and the audit certificate into its own storage, marks the
 * agreement signed and the deal won, and emails everyone with agreement access.
 */
import { createHmac, randomBytes } from 'node:crypto';
import type { Client, Row } from '@libsql/client';
import { allowed } from '@/lib/auth/permissions';
import { grantsForRole } from './permissions';
import { getDealDetails, signorsOfDetails } from './dealDetails';
import { readBytes, saveBytes } from './storedFiles';
import { dealEntitySnapshot } from './entities';
import { agreementLog, agreementPeople, markSignedElectronically, type Actor } from './agreementDocs';
import { esignMode, signudoc, verifyWebhook, webhookEnvelopeId, type EnvelopeState, type EsignMode } from '@/lib/esign/client';
import { buildPackage, testCertificate, testSigned } from '@/lib/esign/package';
import { emailConfig } from '@/lib/email/registry';
import { noticeEmail } from '@/lib/email/agreementNotices';
import { countersignEmail } from '@/lib/email/templates';
import { mailer } from '@/lib/email/send';

const httpError = (message: string, status = 400) => Object.assign(new Error(message), { status });
const line = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isoDay = (d = new Date(), plus = 0) => new Date(d.getTime() + plus * 86400000).toISOString().slice(0, 10);
const sqlNow = (d = new Date()) => d.toISOString().replace('T', ' ').slice(0, 19);
const json = <T,>(v: unknown, fb: T): T => {
  try {
    return v == null ? fb : (JSON.parse(String(v)) as T);
  } catch {
    return fb;
  }
};
export const TETON_ENTITY = () => process.env.TETON_LEGAL_NAME || 'Teton';
export const MAX_PROSPECT_SIGNERS = 5;

export type RequestStatus = 'sent' | 'completed' | 'declined' | 'voided' | 'expired';
export interface SignerView {
  id: number;
  side: 'prospect' | 'teton';
  name: string;
  email: string;
  title: string | null;
  status: 'waiting' | 'viewed' | 'signed' | 'declined';
  viewedAt: string | null;
  signedAt: string | null;
}
export interface RequestView {
  id: number;
  status: RequestStatus;
  signers: SignerView[];
  countersigner: { id: number; name: string } | null;
  documents: Array<{ docId: number; name: string }>;
  note: string | null;
  expiresOn: string;
  reminderDays: number;
  nextReminder: string | null;
  reason: string | null;
  sentAt: string;
  sentBy: string | null;
  completedAt: string | null;
  signedFileId: number | null;
  certificateFileId: number | null;
  /** Every prospect signer has signed (Teton's turn). */
  prospectDone: boolean;
}
export interface SigningView {
  mode: EsignMode;
  docs: Array<{ id: number; name: string; kind: string; final: boolean; pdf: { id: number; name: string; size: number } | null }>;
  /** The agreement is marked signed (electronically or by hand). */
  signed: boolean;
  /** Every needed document is final with its PDF. */
  ready: boolean;
  blockers: string[];
  /** The latest request (an open one if there is). */
  request: RequestView | null;
  /** "Ready to sign" email switched on (Templates → Emails). */
  emailOn: boolean;
}

// ---------------------------------------------------------------- reading

async function requestRow(db: Client, dealId: number): Promise<Row | null> {
  const r = await db.execute({ sql: "SELECT * FROM signature_requests WHERE deal_id = ? ORDER BY CASE WHEN status = 'sent' THEN 0 ELSE 1 END, id DESC LIMIT 1", args: [dealId] });
  return r.rows[0] ?? null;
}
async function signerRows(db: Client, requestId: number) {
  return (await db.execute({ sql: 'SELECT * FROM signature_signers WHERE request_id = ? ORDER BY id', args: [requestId] })).rows;
}
const toSigner = (x: Row): SignerView => ({
  id: Number(x.id),
  side: x.side === 'teton' ? 'teton' : 'prospect',
  name: String(x.name),
  email: String(x.email),
  title: x.title == null ? null : String(x.title),
  status: (['waiting', 'viewed', 'signed', 'declined'].includes(String(x.status)) ? String(x.status) : 'waiting') as SignerView['status'],
  viewedAt: x.viewed_at == null ? null : String(x.viewed_at),
  signedAt: x.signed_at == null ? null : String(x.signed_at),
});

async function toRequest(db: Client, x: Row): Promise<RequestView> {
  const signers = (await signerRows(db, Number(x.id))).map(toSigner);
  const users = await db.execute({ sql: 'SELECT id, name FROM users WHERE id IN (?, ?)', args: [x.countersigner_id == null ? -1 : Number(x.countersigner_id), x.created_by == null ? -1 : Number(x.created_by)] });
  const name = (id: unknown) => (id == null ? null : String(users.rows.find((u) => Number(u.id) === Number(id))?.name ?? '') || null);
  const prospectDone = signers.filter((s) => s.side === 'prospect').every((s) => s.status === 'signed');
  const days = Number(x.reminder_days);
  const lastAt = String(x.last_reminder_at ?? x.created_at);
  const next = String(x.status) === 'sent' && days > 0 && !prospectDone ? isoDay(new Date(`${lastAt.replace(' ', 'T')}Z`), days) : null;
  return {
    id: Number(x.id),
    status: String(x.status) as RequestStatus,
    signers,
    countersigner: x.countersigner_id == null ? null : { id: Number(x.countersigner_id), name: name(x.countersigner_id) ?? 'Teton' },
    documents: json<Array<{ docId: number; name: string }>>(x.documents, []),
    note: x.note == null ? null : String(x.note),
    expiresOn: String(x.expires_on),
    reminderDays: days,
    nextReminder: next,
    reason: x.reason == null ? null : String(x.reason),
    sentAt: String(x.created_at),
    sentBy: name(x.created_by),
    completedAt: x.completed_at == null ? null : String(x.completed_at),
    signedFileId: x.signed_file_id == null ? null : Number(x.signed_file_id),
    certificateFileId: x.certificate_file_id == null ? null : Number(x.certificate_file_id),
    prospectDone,
  };
}

async function neededDocs(db: Client, dealId: number) {
  return (
    await db.execute({
      sql: `SELECT d.id, d.name, d.kind, d.status, d.final_pdf_id, a.status AS agreement_status, f.name AS pdf_name, f.size AS pdf_size FROM agreement_documents d JOIN agreement_docs a ON a.id = d.agreement_id
            LEFT JOIN stored_files f ON f.id = d.final_pdf_id WHERE a.deal_id = ? AND d.skipped = 0 ORDER BY d.position, d.id`,
      args: [dealId],
    })
  ).rows;
}

export async function signingView(db: Client, dealId: number): Promise<SigningView> {
  const rows = await neededDocs(db, dealId);
  const docs = rows.map((d) => ({
    id: Number(d.id),
    name: String(d.name),
    kind: String(d.kind ?? 'other'),
    final: String(d.status) === 'final' || String(d.status) === 'signed',
    pdf: d.final_pdf_id == null ? null : { id: Number(d.final_pdf_id), name: String(d.pdf_name ?? 'final.pdf'), size: Number(d.pdf_size ?? 0) },
  }));
  const blockers = [
    ...(!docs.length ? ['There are no documents yet.'] : []),
    ...docs.filter((d) => !d.final).map((d) => `The ${d.name} isn’t final yet.`),
    ...docs.filter((d) => d.final && !d.pdf).map((d) => `Add the final PDF of the ${d.name}.`),
  ];
  const r = await requestRow(db, dealId);
  const signed = rows.length > 0 ? String(rows[0].agreement_status) === 'signed' : String((await db.execute({ sql: 'SELECT status FROM agreement_docs WHERE deal_id = ?', args: [dealId] })).rows[0]?.status ?? '') === 'signed';
  return { mode: esignMode(), docs, signed, ready: !blockers.length, blockers, request: r ? await toRequest(db, r) : null, emailOn: (await emailConfig(db, 'ag_sign_ready')).enabled };
}

/** Who can countersign for Teton: active users whose role has "Countersign for Teton". */
export async function countersigners(db: Client): Promise<Array<{ id: number; name: string; email: string }>> {
  const users = (await db.execute('SELECT id, name, email, role, role_key FROM users WHERE active = 1 ORDER BY name')).rows;
  const out: Array<{ id: number; name: string; email: string }> = [];
  const cache = new Map<string, Awaited<ReturnType<typeof grantsForRole>>>();
  for (const u of users) {
    const role = String(u.role_key ?? u.role);
    if (!cache.has(role)) cache.set(role, await grantsForRole(db, role));
    if (allowed({ role, grants: cache.get(role) }, 'agreement.countersign')) out.push({ id: Number(u.id), name: String(u.name), email: String(u.email) });
  }
  return out;
}

/** The Send dialog's starting point: the signors from Deal details, the deal owner as countersigner, and who'd get copies. */
export async function signingDefaults(db: Client, dealId: number) {
  const details = await getDealDetails(db, dealId);
  const owner = (await db.execute({ sql: 'SELECT owner_id FROM deals WHERE id = ?', args: [dealId] })).rows[0];
  const can = await countersigners(db);
  const people = (await agreementPeople(db, dealId)).filter((p) => p.level !== 'none');
  return {
    signers: signorsOfDetails(details).filter((s) => s.email).map((s) => ({ name: `${s.first} ${s.last}`.trim(), email: s.email.toLowerCase(), title: s.title || '' })),
    countersigners: can,
    countersignerId: can.some((c) => c.id === Number(owner?.owner_id)) ? Number(owner?.owner_id) : can[0]?.id ?? null,
    copies: people.map((p) => ({ email: p.email, name: p.name })),
    entity: details?.legalEntity || '',
  };
}

// ---------------------------------------------------------------- sending

export interface SendInput {
  signers?: unknown;
  countersignerId?: unknown;
  expiresInDays?: unknown;
  reminderDays?: unknown;
  note?: unknown;
}

export async function sendForSignature(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, input: SendInput, baseUrl: string): Promise<SigningView> {
  const mode = esignMode();
  if (mode === 'off') throw httpError('E-signature isn’t set up yet (SIGNUDOC_URL and SIGNUDOC_API_KEY).');
  if (!actor.caps.sign) throw httpError('You don’t have permission to send for signature', 403);
  const view = await signingView(db, dealId);
  if (view.request?.status === 'sent') throw httpError('This agreement is already out for signature. Cancel that request first.');
  if (view.blockers.length) throw httpError(view.blockers[0]);
  const signers: Array<{ name: string; email: string; title: string }> = [];
  for (const s of (Array.isArray(input.signers) ? input.signers : []).slice(0, MAX_PROSPECT_SIGNERS) as Array<Record<string, unknown>>) {
    const email = line(s.email, 200).toLowerCase();
    const name = line(s.name, 120);
    if (!email && !name) continue;
    if (!EMAIL.test(email)) throw httpError(`Add a valid email for ${name || 'each signer'}`);
    if (!name) throw httpError(`Add the name of ${email}`);
    if (signers.some((x) => x.email === email)) throw httpError(`${email} is listed twice`);
    signers.push({ name, email, title: line(s.title, 120) });
  }
  if (!signers.length) throw httpError('Add who signs for the prospect.');
  const cs = (await countersigners(db)).find((c) => c.id === Number(input.countersignerId));
  if (!cs) throw httpError('Pick Teton’s countersigner (someone with “Countersign for Teton”).');
  if (signers.some((s) => s.email === cs.email.toLowerCase())) throw httpError('Teton’s countersigner can’t also sign for the prospect.');
  const days = Math.round(Number(input.expiresInDays ?? 30));
  if (!(days >= 1 && days <= 365)) throw httpError('Expiry has to be between 1 and 365 days.');
  const remind = Math.round(Number(input.reminderDays ?? 3));
  if (!(remind >= 0 && remind <= 30)) throw httpError('Reminders: every 1 to 30 days, or off.');
  const ctUser = (await db.execute({ sql: 'SELECT u.name FROM users u WHERE u.id = ?', args: [cs.id] })).rows[0];
  const csTitle = (await db.execute({ sql: 'SELECT title FROM user_profiles WHERE user_id = ?', args: [cs.id] }).catch(() => ({ rows: [] as Row[] }))).rows[0]?.title;

  // The package: each final PDF plus the signature page.
  const details = await getDealDetails(db, dealId);
  const deal = (await db.execute({ sql: 'SELECT customer_name FROM deals WHERE id = ?', args: [dealId] })).rows[0];
  const entity = details?.legalEntity || String(deal?.customer_name ?? 'The customer');
  const pdfs = [];
  for (const d of view.docs) pdfs.push({ name: d.name, pdf: (await readBytes(db, dealId, d.pdf!.id)).data });
  const prospect = signers.map((s, i) => ({ ref: `p${i + 1}`, name: s.name, title: s.title || null }));
  const teton = { ref: 't1', name: String(ctUser?.name ?? cs.name), title: csTitle == null ? null : String(csTitle) };
  // Teton's side signs as the deal's contracting entity, copied into the request as it stands now.
  const seller = await dealEntitySnapshot(db, dealId);
  const pkg = await buildPackage({ docs: pdfs, prospectEntity: entity, tetonEntity: seller?.legalName ?? TETON_ENTITY(), prospect, teton });
  const title = `${String(deal?.customer_name ?? 'Agreement')} · ${view.docs.map((d) => d.name).join(', ')}`;
  const fileName = `${String(deal?.customer_name ?? 'Agreement').replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60)} - for signature.pdf`;
  const packageId = await saveBytes(db, dealId, { name: fileName, mime: 'application/pdf', data: pkg.pdf }, actor.id);
  const note = line(input.note, 1000) || null;
  const req = await db.execute({
    sql: 'INSERT INTO signature_requests (deal_id, status, countersigner_id, documents, note, expires_on, reminder_days, package_file_id, created_by, entity_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id',
    args: [dealId, 'sent', cs.id, JSON.stringify(view.docs.map((d) => ({ docId: d.id, name: d.name }))), note, isoDay(new Date(), days), remind, packageId, actor.id, seller ? JSON.stringify(seller) : null],
  });
  const requestId = Number(req.rows[0].id);
  const all = [...signers.map((s, i) => ({ ...s, ref: `p${i + 1}`, side: 'prospect' as const, step: 1, userId: null as number | null })), { name: teton.name, email: cs.email.toLowerCase(), title: teton.title ?? '', ref: 't1', side: 'teton' as const, step: 2, userId: cs.id }];
  let envelopeId: string;
  let external: Array<{ id: string | null; ref: string | null; email: string }> = [];
  try {
    if (mode === 'test') envelopeId = `test-${randomBytes(6).toString('hex')}`;
    else {
      const e = await signudoc.create({ title, fileName, pdf: pkg.pdf, signers: all.map((s) => ({ ref: s.ref, name: s.name, email: s.email, step: s.step })), fields: pkg.fields, expiresInDays: days, metadata: { dealId: String(dealId), requestKey: `teton-${requestId}` } });
      envelopeId = e.id;
      external = e.signers;
    }
  } catch (e) {
    await db.execute({ sql: 'DELETE FROM signature_requests WHERE id = ?', args: [requestId] });
    throw e;
  }
  await db.execute({ sql: "UPDATE signature_requests SET envelope_id = ?, synced_at = datetime('now') WHERE id = ?", args: [envelopeId, requestId] });
  for (const s of all) {
    const ext = external.find((x) => x.ref === s.ref) ?? external.find((x) => x.email === s.email);
    await db.execute({ sql: 'INSERT INTO signature_signers (request_id, side, ref, external_id, email, name, title, user_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', args: [requestId, s.side, s.ref, ext?.id ?? s.ref, s.email, s.name, s.title || null, s.userId] });
  }
  // The prospect's signers can open the deal room (and see the agreement).
  const link = (await db.execute({ sql: 'SELECT id FROM share_links WHERE deal_id = ? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1', args: [dealId] })).rows[0];
  for (const s of signers) {
    if (link) await db.execute({ sql: 'INSERT OR IGNORE INTO share_link_emails (link_id, email, name) VALUES (?, ?, ?)', args: [Number(link.id), s.email, s.name] });
    await db.execute({ sql: "INSERT INTO agreement_people (deal_id, email, name, title, level) VALUES (?, ?, ?, ?, 'view') ON CONFLICT (deal_id, email) DO UPDATE SET level = CASE WHEN agreement_people.level = 'none' THEN 'view' ELSE agreement_people.level END", args: [dealId, s.email, s.name, s.title || null] });
  }
  await agreementLog(db, dealId, 'sign_sent', `sent the agreement for signature to ${signers.map((s) => s.name).join(', ')} (then ${teton.name} for Teton)`, actor);
  await emailSigners(db, dealId, requestId, baseUrl, false);
  return signingView(db, dealId);
}

// ---------------------------------------------------------------- emails

async function linkCtx(db: Client, dealId: number) {
  const l = (await db.execute({ sql: 'SELECT token FROM share_links WHERE deal_id = ? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1', args: [dealId] })).rows[0];
  const d = (await db.execute({ sql: 'SELECT customer_name FROM deals WHERE id = ?', args: [dealId] })).rows[0];
  return { token: l ? String(l.token) : null, dealName: String(d?.customer_name ?? 'Your organization') };
}
const firstOf = (name: string) => name.trim().split(/\s+/)[0] || null;
const listOf = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);

/** "Ready to sign" (or a reminder) to the prospect's signers who haven't signed. Returns how many went. */
async function emailSigners(db: Client, dealId: number, requestId: number, baseUrl: string, reminder: boolean): Promise<number> {
  const cfg = await emailConfig(db, 'ag_sign_ready');
  const c = await linkCtx(db, dealId);
  if (!cfg.enabled || !c.token) return 0;
  const r = (await db.execute({ sql: 'SELECT r.*, u.name AS rep, u.email AS rep_email FROM signature_requests r LEFT JOIN users u ON u.id = r.created_by WHERE r.id = ?', args: [requestId] })).rows[0];
  const docs = json<Array<{ name: string }>>(r.documents, []).map((d) => d.name);
  const to = (await signerRows(db, requestId)).filter((s) => s.side === 'prospect' && s.status !== 'signed' && s.status !== 'declined');
  for (const s of to) {
    const e = noticeEmail({
      kind: 'ag_sign_ready',
      baseUrl,
      url: `${baseUrl}/p/${c.token}?tab=agreement&sign=1`,
      first: firstOf(String(s.name)),
      email: String(s.email),
      repName: String(r.rep ?? 'Teton'),
      dealName: c.dealName,
      t: cfg.text,
      vars: { documents: docs.join(', '), 'document list': listOf(docs.map((d) => `the ${d}`)) },
      quote: r.note ? { label: `A note from ${firstOf(String(r.rep ?? 'Teton')) ?? 'Teton'}`, body: String(r.note) } : reminder ? { label: 'Reminder', body: `This request is open until ${String(r.expires_on)}.` } : null,
    });
    await mailer('esign').send({ fromName: `${String(r.rep ?? 'Teton')} (Teton)`, to: String(s.email), replyTo: r.rep_email == null ? null : String(r.rep_email), ...e, subject: reminder ? `Reminder: ${e.subject}` : e.subject });
  }
  return to.length;
}

// ---------------------------------------------------------------- signing

/**
 * Opens signing for a prospect signer (by email) or Teton's countersigner (by user id): the frame's address.
 * frameOrigin: the origin of the page showing the frame (SignuDoc only opens it there); defaults to baseUrl's.
 */
export async function signingLink(db: Client, dealId: number, who: { email?: string; userId?: number }, baseUrl: string, frameOrigin: string = new URL(baseUrl).origin): Promise<string> {
  const r = await requestRow(db, dealId);
  if (!r || String(r.status) !== 'sent') throw httpError('There’s nothing to sign right now.', 404);
  await syncRequest(db, Number(r.id), baseUrl).catch(() => {});
  const fresh = (await db.execute({ sql: 'SELECT * FROM signature_requests WHERE id = ?', args: [Number(r.id)] })).rows[0];
  if (String(fresh.status) !== 'sent') throw httpError('This request is closed.', 409);
  const signers = await signerRows(db, Number(r.id));
  const me = who.userId != null ? signers.find((s) => s.side === 'teton' && Number(s.user_id) === who.userId) : signers.find((s) => s.side === 'prospect' && String(s.email) === String(who.email ?? '').toLowerCase());
  if (!me) throw httpError('You aren’t one of the signers.', 403);
  if (me.status === 'signed') throw httpError('You’ve already signed.', 409);
  if (me.side === 'teton' && signers.some((s) => s.side === 'prospect' && s.status !== 'signed')) throw httpError('Teton countersigns after the prospect’s signers.', 409);
  if (esignMode() === 'test') return `${baseUrl}/esign/test?k=${testKey(Number(r.id), Number(me.id))}`;
  return signudoc.embedLink(String(r.envelope_id), String(me.external_id), frameOrigin);
}

// ---------------------------------------------------------------- where it stands

/** Re-reads a request from SignuDoc and applies what changed. */
export async function syncRequest(db: Client, requestId: number, baseUrl: string): Promise<void> {
  const r = (await db.execute({ sql: 'SELECT * FROM signature_requests WHERE id = ?', args: [requestId] })).rows[0];
  if (!r || String(r.status) !== 'sent' || !r.envelope_id) return;
  const mode = esignMode();
  if (mode === 'off') return;
  let state: EnvelopeState;
  if (mode === 'test') {
    const s = await signerRows(db, requestId);
    const expired = String(r.expires_on) < isoDay();
    state = {
      status: s.some((x) => x.status === 'declined') ? 'declined' : s.every((x) => x.status === 'signed') ? 'completed' : expired ? 'expired' : 'sent',
      reason: r.reason == null ? null : String(r.reason),
      signers: s.map((x) => ({ id: String(x.external_id), email: String(x.email), status: String(x.status) as 'waiting', viewedAt: x.viewed_at == null ? null : String(x.viewed_at), signedAt: x.signed_at == null ? null : String(x.signed_at) })),
    };
  } else state = await signudoc.state(String(r.envelope_id));
  await applyState(db, r, state, baseUrl);
}

async function applyState(db: Client, r: Row, state: EnvelopeState, baseUrl: string) {
  const requestId = Number(r.id);
  const dealId = Number(r.deal_id);
  const before = await signerRows(db, requestId);
  const prospectWasDone = before.filter((s) => s.side === 'prospect').every((s) => s.status === 'signed');
  for (const s of before) {
    const st = state.signers.find((x) => (x.id && x.id === String(s.external_id)) || x.email === String(s.email));
    if (!st) continue;
    const was = String(s.status);
    const next = was === 'signed' || was === 'declined' ? was : st.status;
    if (next === was && !(st.viewedAt && s.viewed_at == null)) continue;
    await db.execute({
      sql: 'UPDATE signature_signers SET status = ?, viewed_at = COALESCE(viewed_at, ?), signed_at = COALESCE(signed_at, ?) WHERE id = ?',
      args: [next, st.viewedAt ?? (next !== 'waiting' ? sqlNow() : null), next === 'signed' ? st.signedAt ?? sqlNow() : null, Number(s.id)],
    });
    const actor: Actor = s.side === 'teton' && s.user_id != null ? { kind: 'team', id: Number(s.user_id), name: String(s.name), caps: { view: true, upload: false, review: false, people: false, finish: false, sign: false, log: false } } : { kind: 'prospect', email: String(s.email), name: String(s.name), level: 'view', signatory: true };
    if (next === 'viewed' && was === 'waiting') await agreementLog(db, dealId, 'prospect_view', 'opened the documents to sign', actor);
    if (next === 'signed' && was !== 'signed') await agreementLog(db, dealId, 'sign_signed', s.side === 'teton' ? 'countersigned the agreement for Teton' : 'signed the agreement', actor);
    if (next === 'declined' && was !== 'declined') await agreementLog(db, dealId, 'sign_declined', `declined to sign${state.reason ? `: “${state.reason}”` : ''}`, actor);
  }
  const after = await signerRows(db, requestId);
  const prospectDone = after.filter((s) => s.side === 'prospect').every((s) => s.status === 'signed');
  if (prospectDone && !prospectWasDone && state.status === 'sent') await tellCountersigner(db, r, after, baseUrl);
  if (state.status === 'completed') await complete(db, r, baseUrl);
  else if (state.status !== 'sent') {
    await db.execute({ sql: "UPDATE signature_requests SET status = ?, reason = COALESCE(?, reason), synced_at = datetime('now') WHERE id = ?", args: [state.status, state.reason, requestId] });
    if (state.status === 'expired') await agreementLog(db, dealId, 'sign_expired', 'The signing request expired', { kind: 'team', id: Number(r.created_by ?? 0), name: 'Teton Agreements', caps: { view: true, upload: false, review: false, people: false, finish: false, sign: false, log: false } });
  } else await db.execute({ sql: "UPDATE signature_requests SET synced_at = datetime('now') WHERE id = ?", args: [requestId] });
}

async function tellCountersigner(db: Client, r: Row, signers: Row[], baseUrl: string) {
  const dealId = Number(r.deal_id);
  const t = signers.find((s) => s.side === 'teton');
  if (!t || t.user_id == null) return;
  const ev = await agreementLog(db, dealId, 'sign_turn', `${listOf(signers.filter((s) => s.side === 'prospect').map((s) => String(s.name)))} signed: Teton countersigns next`, { kind: 'team', id: Number(t.user_id), name: 'Teton Agreements', caps: { view: true, upload: false, review: false, people: false, finish: false, sign: false, log: false } });
  if (ev) await db.execute({ sql: "INSERT OR IGNORE INTO user_notifications (user_id, deal_id, kind, task_id, step) VALUES (?, ?, 'agreement_event', ?, 0)", args: [Number(t.user_id), dealId, ev] });
  const q = (await db.execute({ sql: 'SELECT id FROM quotes WHERE deal_id = ? ORDER BY id LIMIT 1', args: [dealId] })).rows[0];
  const c = await linkCtx(db, dealId);
  const docs = json<Array<{ name: string }>>(r.documents, []).map((d) => d.name);
  const e = countersignEmail({ baseUrl, url: `${baseUrl}/quotes/${q ? Number(q.id) : ''}?sign=1`, first: firstOf(String(t.name)), dealName: c.dealName, signers: signers.filter((s) => s.side === 'prospect').map((s) => String(s.name)), documents: docs });
  await mailer('esign').send({ fromName: 'Teton Agreements', to: String(t.email), replyTo: null, ...e }).catch((err) => console.error('[esign] countersign email', err));
}

/** Everyone signed: Teton's own copies of the signed package and the certificate, the agreement signed, the deal won. */
async function complete(db: Client, r: Row, baseUrl: string) {
  const requestId = Number(r.id);
  const dealId = Number(r.deal_id);
  // Only once (webhooks and checks can arrive together).
  const claim = await db.execute({ sql: "UPDATE signature_requests SET status = 'completed', completed_at = datetime('now'), synced_at = datetime('now') WHERE id = ? AND status = 'sent'", args: [requestId] });
  if (!claim.rowsAffected) return;
  const c = await linkCtx(db, dealId);
  let signed: Uint8Array;
  let cert: Uint8Array;
  const signers = await signerRows(db, requestId);
  if (esignMode() === 'test') {
    const pkg = (await readBytes(db, dealId, Number(r.package_file_id))).data;
    signed = await testSigned(pkg, signers.map((s) => ({ name: String(s.name), at: String(s.signed_at ?? sqlNow()) })));
    cert = await testCertificate([`Request ${String(r.envelope_id)} · ${c.dealName}`, ...signers.map((s) => `${String(s.name)} <${String(s.email)}> · ${s.side === 'teton' ? 'Teton' : 'Customer'} · signed ${String(s.signed_at ?? '')}`)]);
  } else {
    signed = await signudoc.file(String(r.envelope_id), 'signed');
    cert = await signudoc.file(String(r.envelope_id), 'certificate');
  }
  const base = c.dealName.replace(/[\\/:*?"<>|]+/g, ' ').slice(0, 60);
  const signedId = await saveBytes(db, dealId, { name: `${base} - signed agreement.pdf`, mime: 'application/pdf', data: signed }, null);
  const certId = await saveBytes(db, dealId, { name: `${base} - audit certificate.pdf`, mime: 'application/pdf', data: cert }, null);
  await db.execute({ sql: 'UPDATE signature_requests SET signed_file_id = ?, certificate_file_id = ? WHERE id = ?', args: [signedId, certId, requestId] });
  await markSignedElectronically(db, dealId, r.countersigner_id == null ? null : Number(r.countersigner_id), `signed electronically by ${listOf(signers.map((s) => String(s.name)))} (deal won)`);
  // Everyone with agreement access (and the signers) hears it's signed.
  const { notifySigned } = await import('@/lib/agreement/notify');
  const cs = signers.find((s) => s.side === 'teton');
  await notifySigned(db, dealId, baseUrl, { kind: 'team', id: Number(cs?.user_id ?? r.created_by ?? 0), name: String(cs?.name ?? 'Teton'), caps: { view: true, upload: false, review: false, people: false, finish: false, sign: false, log: false } }).catch((e) => console.error('[esign] signed email', e));
}

// ---------------------------------------------------------------- the rep's actions

export async function remindSigners(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }> | null, baseUrl: string): Promise<number> {
  if (actor && !actor.caps.sign) throw httpError('You don’t have permission to send reminders', 403);
  const r = await requestRow(db, dealId);
  if (!r || String(r.status) !== 'sent') throw httpError('Nothing is out for signature.');
  const n = await emailSigners(db, dealId, Number(r.id), baseUrl, true);
  await db.execute({ sql: "UPDATE signature_requests SET last_reminder_at = datetime('now') WHERE id = ?", args: [Number(r.id)] });
  if (actor) await agreementLog(db, dealId, 'sign_reminded', n ? `sent a signing reminder to ${n} ${n === 1 ? 'person' : 'people'}` : 'tried to send a signing reminder (the “Ready to sign” email is off)', actor);
  return n;
}

export async function cancelRequest(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, reasonIn: unknown): Promise<void> {
  if (!actor.caps.sign) throw httpError('You don’t have permission to cancel the signing request', 403);
  const r = await requestRow(db, dealId);
  if (!r || String(r.status) !== 'sent') throw httpError('Nothing is out for signature.');
  const reason = line(reasonIn, 300) || 'Cancelled by Teton';
  if (esignMode() === 'signudoc') await signudoc.void(String(r.envelope_id), reason);
  await db.execute({ sql: "UPDATE signature_requests SET status = 'voided', reason = ? WHERE id = ?", args: [reason, Number(r.id)] });
  await agreementLog(db, dealId, 'sign_cancelled', `cancelled the signing request: ${reason}`, actor);
}

// ---------------------------------------------------------------- SignuDoc's updates, and the daily job

export async function handleWebhook(db: Client, body: string, headers: Headers, baseUrl: string): Promise<'ok' | 'ignored' | 'unauthorized'> {
  if (!verifyWebhook(body, headers)) return 'unauthorized';
  const id = webhookEnvelopeId(json<Record<string, unknown>>(body, {}));
  if (!id) return 'ignored';
  const r = (await db.execute({ sql: 'SELECT id FROM signature_requests WHERE envelope_id = ?', args: [id] })).rows[0];
  if (!r) return 'ignored';
  await syncRequest(db, Number(r.id), baseUrl);
  return 'ok';
}

/** Daily: re-check every open request (missed webhooks, expiry) and send reminders that are due. */
export async function runSigningJob(db: Client, baseUrl: string, now = new Date()): Promise<{ checked: number; reminded: number }> {
  const open = (await db.execute("SELECT * FROM signature_requests WHERE status = 'sent'")).rows;
  let reminded = 0;
  for (const r of open) {
    await syncRequest(db, Number(r.id), baseUrl).catch((e) => console.error('[esign] sync', e));
    const fresh = (await db.execute({ sql: 'SELECT * FROM signature_requests WHERE id = ?', args: [Number(r.id)] })).rows[0];
    if (String(fresh.status) !== 'sent' || !Number(fresh.reminder_days)) continue;
    const prospectsLeft = (await signerRows(db, Number(r.id))).some((s) => s.side === 'prospect' && s.status !== 'signed');
    const last = new Date(`${String(fresh.last_reminder_at ?? fresh.created_at).replace(' ', 'T')}Z`);
    if (prospectsLeft && now.getTime() - last.getTime() >= Number(fresh.reminder_days) * 86400000 - 3600000) {
      reminded += await remindSigners(db, Number(r.deal_id), null, baseUrl);
    }
  }
  return { checked: open.length, reminded };
}

// ---------------------------------------------------------------- the test stand-in (SIGNUDOC_URL=test)

const testSig = (requestId: number, signerId: number) => createHmac('sha256', process.env.JWT_SECRET ?? 'teton').update(`esign-test|${requestId}|${signerId}`).digest('base64url').slice(0, 22);
export const testKey = (requestId: number, signerId: number) => `${requestId}.${signerId}.${testSig(requestId, signerId)}`;
export async function testSigner(db: Client, key: string) {
  if (esignMode() !== 'test') throw httpError('Test signing is off.', 404);
  const [rid, sid, sig] = String(key).split('.');
  if (!rid || !sid || sig !== testSig(Number(rid), Number(sid))) throw httpError('This signing link isn’t valid.', 404);
  const r = (await db.execute({ sql: 'SELECT * FROM signature_requests WHERE id = ?', args: [Number(rid)] })).rows[0];
  const s = (await db.execute({ sql: 'SELECT * FROM signature_signers WHERE id = ? AND request_id = ?', args: [Number(sid), Number(rid)] })).rows[0];
  if (!r || !s) throw httpError('This signing link isn’t valid.', 404);
  return { r, s };
}
/** The stand-in's "Sign" / "Decline" / first look: reported to applyState the way SignuDoc would report it. */
export async function testAct(db: Client, key: string, action: 'view' | 'sign' | 'decline', reason: unknown, baseUrl: string): Promise<void> {
  const { r, s } = await testSigner(db, key);
  if (String(r.status) !== 'sent') throw httpError('This request is closed.', 409);
  if (action === 'decline') await db.execute({ sql: 'UPDATE signature_requests SET reason = ? WHERE id = ?', args: [line(reason, 300) || 'No reason given', Number(r.id)] });
  const now = sqlNow();
  const signers = (await signerRows(db, Number(r.id))).map((x) => {
    const mine = Number(x.id) === Number(s.id);
    const was = String(x.status) as EnvelopeState['signers'][number]['status'];
    const status = !mine || was === 'signed' || was === 'declined' ? was : action === 'sign' ? 'signed' : action === 'decline' ? 'declined' : 'viewed';
    return { id: String(x.external_id), email: String(x.email), status, viewedAt: x.viewed_at == null ? (mine ? now : null) : String(x.viewed_at), signedAt: x.signed_at == null ? (mine && status === 'signed' ? now : null) : String(x.signed_at) };
  });
  const fresh = (await db.execute({ sql: 'SELECT * FROM signature_requests WHERE id = ?', args: [Number(r.id)] })).rows[0];
  await applyState(db, fresh, {
    status: signers.some((x) => x.status === 'declined') ? 'declined' : signers.every((x) => x.status === 'signed') ? 'completed' : 'sent',
    reason: fresh.reason == null ? null : String(fresh.reason),
    signers,
  }, baseUrl);
}

/** A needed document's final PDF (to view it). */
export async function finalPdfFile(db: Client, dealId: number, docId: number) {
  const d = (await neededDocs(db, dealId)).find((x) => Number(x.id) === docId);
  if (!d || d.final_pdf_id == null) throw httpError('Not found', 404);
  return readBytes(db, dealId, Number(d.final_pdf_id));
}

/** For the deal page: a file of a request (the signed package, the certificate, or the package being signed). */
export async function requestFile(db: Client, dealId: number, which: 'signed' | 'certificate' | 'package') {
  const r = await requestRow(db, dealId);
  const id = r && (which === 'signed' ? r.signed_file_id : which === 'certificate' ? r.certificate_file_id : r.package_file_id);
  if (!r || id == null) throw httpError('Not found', 404);
  return readBytes(db, dealId, Number(id));
}
