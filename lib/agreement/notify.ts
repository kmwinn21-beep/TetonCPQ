/**
 * The agreement emails to the prospect, sent as things happen, each only while its switch in Templates → Emails is
 * on (they start off). Teton's actions go out under the rep's name (replies to the rep); what happens between the
 * prospect's own people (review requested, sent back, sent to Teton, a signatory's invite) goes out as "Teton
 * Agreements", with replies to the person who did it. Teton's replies are held a few minutes and grouped.
 */
import type { Client } from '@libsql/client';
import { mailer } from '@/lib/email/send';
import { emailConfig } from '@/lib/email/registry';
import { noticeEmail, type NoticeDoc, type NoticeKind } from '@/lib/email/agreementNotices';
import { renderAgreementEmail } from './emails';
import { clock } from '@/lib/resources/roomVideo';
import { agreementPeople, type Actor, type Level, type PersonView } from '@/lib/data/agreementDocs';

const SYSTEM = 'Teton Agreements';
const HOLD_MS = 3 * 60_000;
const MAX_HOLD_MS = 10 * 60_000;
const sqlTime = (d: Date) => d.toISOString().replace('T', ' ').slice(0, 19);
const parseTime = (s: string) => new Date(s.includes('T') ? s : `${s.replace(' ', 'T')}Z`);
const ACCESS: Record<Level, [string, string]> = {
  none: ['No access', ''],
  view: ['View', 'Read every document and round.'],
  comment: ['Comment', 'Read the documents and comment on changes.'],
  redline: ['Upload', 'Read the documents, comment, and upload redlined Word files (send them to Teton, or to a lead reviewer first).'],
  lead: ['Lead reviewer', 'Read, comment and upload, review what others upload, and accept Teton’s documents.'],
};
const RANK: Level[] = ['none', 'view', 'comment', 'redline', 'lead'];
const firstOf = (p: { name: string | null }) => p.name?.trim().split(/\s+/)[0] || null;

interface Ctx {
  token: string;
  dealName: string;
  verify: boolean;
  people: PersonView[];
}
async function ctx(db: Client, dealId: number): Promise<Ctx | null> {
  const l = (await db.execute({ sql: 'SELECT token, verify_email FROM share_links WHERE deal_id = ? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1', args: [dealId] })).rows[0];
  // No live link: there's nowhere to send them.
  if (!l) return null;
  const d = (await db.execute({ sql: 'SELECT customer_name FROM deals WHERE id = ?', args: [dealId] })).rows[0];
  return { token: String(l.token), dealName: String(d?.customer_name ?? 'Your organization'), verify: Number(l.verify_email) === 1, people: await agreementPeople(db, dealId) };
}
const urlOf = (baseUrl: string, c: Ctx, docId?: number | null) => `${baseUrl}/p/${c.token}?tab=agreement${docId ? `&doc=${docId}` : ''}`;
async function userEmail(db: Client, id: number) {
  const r = (await db.execute({ sql: 'SELECT name, email FROM users WHERE id = ?', args: [id] })).rows[0];
  return r ? { name: String(r.name), email: String(r.email) } : null;
}
async function docOf(db: Client, docId: number) {
  return (await db.execute({ sql: 'SELECT * FROM agreement_documents WHERE id = ?', args: [docId] })).rows[0] ?? null;
}
const withAccess = (c: Ctx, min: Level = 'view') => c.people.filter((p) => RANK.indexOf(p.level) >= RANK.indexOf(min));

async function sendNotice(db: Client, key: NoticeKind, to: PersonView[], build: (p: PersonView, t: Awaited<ReturnType<typeof emailConfig>>['text']) => Parameters<typeof noticeEmail>[0], from: { name: string; replyTo: string | null }) {
  const cfg = await emailConfig(db, key);
  if (!cfg.enabled || !to.length) return 0;
  for (const p of to) await mailer().send({ fromName: from.name, to: p.email, replyTo: from.replyTo, ...noticeEmail(build(p, cfg.text)) });
  return to.length;
}

/** Teton sent a round: "documents ready" for a first round, else "Teton responded", to the people it went to. */
export async function notifyTetonSend(db: Client, dealId: number, baseUrl: string, actor: Extract<Actor, { kind: 'team' }>, docId: number) {
  return notifyTetonSends(db, dealId, baseUrl, actor, [docId]);
}

/**
 * Teton sent rounds on one or more documents together: one email per person, listing every document. All answers to
 * their redlines: "Teton responded"; otherwise "documents ready" (which says which ones answer their redlines).
 */
export async function notifyTetonSends(db: Client, dealId: number, baseUrl: string, actor: Extract<Actor, { kind: 'team' }>, docIds: number[]) {
  const c = await ctx(db, dealId);
  if (!c || !docIds.length) return 0;
  const sent: Array<{ docId: number; name: string; round: Record<string, unknown>; answered: boolean; to: string[] }> = [];
  for (const docId of docIds) {
    const d = await docOf(db, docId);
    if (!d) continue;
    const r = (await db.execute({ sql: "SELECT * FROM agreement_rounds WHERE document_id = ? AND version = ? AND side = 'teton' AND sent_at IS NOT NULL ORDER BY no DESC LIMIT 1", args: [docId, Number(d.version ?? 1)] })).rows[0];
    if (!r) continue;
    const answered = (await db.execute({ sql: "SELECT 1 FROM agreement_rounds WHERE document_id = ? AND version = ? AND side = 'prospect' AND sent_at IS NOT NULL AND no < ? LIMIT 1", args: [docId, Number(d.version ?? 1), Number(r.no)] })).rows.length > 0;
    let to: string[] = [];
    try {
      to = r.sent_to ? (JSON.parse(String(r.sent_to)) as string[]) : [];
    } catch {
      to = [];
    }
    sent.push({ docId, name: String(d.name), round: r as Record<string, unknown>, answered, to });
  }
  if (!sent.length) return 0;
  const kind = sent.every((x) => x.answered) ? 'responded' : 'sent';
  const cfg = await emailConfig(db, kind === 'responded' ? 'ag_responded' : 'ag_sent');
  if (!cfg.enabled) return 0;
  const emails = new Set(sent.flatMap((x) => x.to));
  const to = c.people.filter((p) => emails.has(p.email));
  // The note is the same on every round of one send: take the first one's.
  const note = (await db.execute({ sql: "SELECT body FROM agreement_notes WHERE round_id = ? AND visibility = 'shared' AND author_id IS NOT NULL ORDER BY id DESC LIMIT 1", args: [Number(sent[0].round.id)] })).rows[0];
  const me = await userEmail(db, actor.id);
  // A walkthrough on a round (shared with them): the email says so.
  const walks: string[] = [];
  for (const x of sent) {
    const walk = (await db.execute({ sql: "SELECT v.kind, v.seconds, u.name FROM room_videos v LEFT JOIN users u ON u.id = v.created_by WHERE v.target = ? AND v.internal = 0", args: [`round:${Number(x.round.id)}`] })).rows[0];
    if (!walk) continue;
    const who = String(walk.name ?? actor.name ?? 'Teton').split(/\s+/)[0];
    const what = `a ${clock(Number(walk.seconds))} ${walk.kind === 'audio' ? 'audio' : 'video'} walkthrough`;
    walks.push(sent.length > 1 ? `${who} left ${what} of the ${x.name}.` : `${who} left ${what} of this round. Open the agreement to ${walk.kind === 'audio' ? 'listen' : 'watch'}.`);
  }
  if (walks.length && sent.length > 1) walks.push('Open the agreement to watch or listen.');
  const noteText = [note ? String(note.body) : null, walks.join(' ') || null].filter(Boolean).join('\n\n') || null;
  for (const p of to) {
    const m = await renderAgreementEmail(db, dealId, actor, baseUrl, { kind, docIds: sent.map((x) => x.docId), note: noteText }, { name: p.name, email: p.email });
    await mailer().send({ fromName: `${actor.name || 'Teton'} (Teton)`, to: p.email, replyTo: me?.email ?? null, subject: m.subject, html: m.html, text: m.text });
  }
  return to.length;
}

/** Someone was given agreement access (by Teton, or invited by their signatory). */
export async function notifyAccess(db: Client, dealId: number, baseUrl: string, email: string, by: { name: string; email: string | null; team: boolean }) {
  const c = await ctx(db, dealId);
  const p = c?.people.find((x) => x.email === email.toLowerCase());
  if (!c || !p || p.level === 'none') return 0;
  const [label, body] = ACCESS[p.level];
  return sendNotice(
    db,
    'ag_access',
    [p],
    (x, t) => ({ kind: 'ag_access', baseUrl, url: urlOf(baseUrl, c), first: firstOf(x), email: x.email, repName: by.name, dealName: c.dealName, t, vars: { 'added by': by.name, access: label }, access: { label: `What you can do: ${label}`, body, verify: c.verify } }),
    by.team ? { name: `${by.name} (Teton)`, replyTo: by.email } : { name: SYSTEM, replyTo: by.email },
  );
}

/** An uploader asked a lead reviewer to look first (to that reviewer). */
export async function notifyReview(db: Client, dealId: number, baseUrl: string, actor: Extract<Actor, { kind: 'prospect' }>, docId: number) {
  const c = await ctx(db, dealId);
  const d = await docOf(db, docId);
  if (!c || !d) return 0;
  const r = (await db.execute({ sql: "SELECT review_by, review_note FROM agreement_rounds WHERE document_id = ? AND version = ? AND side = 'prospect' AND sent_at IS NULL AND review_by IS NOT NULL LIMIT 1", args: [docId, Number(d.version ?? 1)] })).rows[0];
  const lead = r ? c.people.find((x) => x.email === String(r.review_by)) : undefined;
  if (!r || !lead) return 0;
  const who = actor.name || actor.email;
  return sendNotice(
    db,
    'ag_review',
    [lead],
    (x, t) => ({ kind: 'ag_review', baseUrl, url: urlOf(baseUrl, c, docId), first: firstOf(x), email: x.email, repName: SYSTEM, dealName: c.dealName, t, vars: { uploader: who, document: String(d.name) }, quote: r.review_note ? { label: `A note from ${who.split(' ')[0]}`, body: String(r.review_note) } : null }),
    { name: SYSTEM, replyTo: actor.email },
  );
}

/** A lead reviewer sent redlines back (to the uploader). */
export async function notifyReturned(db: Client, dealId: number, baseUrl: string, actor: Extract<Actor, { kind: 'prospect' }>, docId: number) {
  const c = await ctx(db, dealId);
  const d = await docOf(db, docId);
  if (!c || !d) return 0;
  const r = (await db.execute({ sql: "SELECT uploaded_email, returned_note FROM agreement_rounds WHERE document_id = ? AND version = ? AND side = 'prospect' AND sent_at IS NULL AND returned_note IS NOT NULL LIMIT 1", args: [docId, Number(d.version ?? 1)] })).rows[0];
  const up = r ? c.people.find((x) => x.email === String(r.uploaded_email)) : undefined;
  if (!r || !up) return 0;
  const who = actor.name || actor.email;
  return sendNotice(
    db,
    'ag_returned',
    [up],
    (x, t) => ({ kind: 'ag_returned', baseUrl, url: urlOf(baseUrl, c, docId), first: firstOf(x), email: x.email, repName: SYSTEM, dealName: c.dealName, t, vars: { lead: who, document: String(d.name) }, quote: { label: `A note from ${who.split(' ')[0]}`, body: String(r.returned_note) } }),
    { name: SYSTEM, replyTo: actor.email },
  );
}

/** Someone on their side sent redlines to Teton (to their other lead reviewers and uploaders). */
export async function notifySentToTeton(db: Client, dealId: number, baseUrl: string, actor: Extract<Actor, { kind: 'prospect' }>, docId: number) {
  const c = await ctx(db, dealId);
  const d = await docOf(db, docId);
  if (!c || !d) return 0;
  const r = (await db.execute({ sql: "SELECT no FROM agreement_rounds WHERE document_id = ? AND version = ? AND side = 'prospect' AND sent_at IS NOT NULL ORDER BY no DESC LIMIT 1", args: [docId, Number(d.version ?? 1)] })).rows[0];
  const to = withAccess(c, 'redline').filter((p) => p.email !== actor.email);
  return sendNotice(
    db,
    'ag_sent_to_teton',
    to,
    (x, t) => ({ kind: 'ag_sent_to_teton', baseUrl, url: urlOf(baseUrl, c, docId), first: firstOf(x), email: x.email, repName: SYSTEM, dealName: c.dealName, t, vars: { sender: actor.name || actor.email, document: String(d.name), round: r ? String(r.no) : '' } }),
    { name: SYSTEM, replyTo: actor.email },
  );
}

/** The deal's documents as a final / signed email lists them. */
async function docRows(db: Client, dealId: number): Promise<NoticeDoc[]> {
  const r = await db.execute({ sql: 'SELECT d.name, d.status, d.skipped, a.status AS deal FROM agreement_documents d JOIN agreement_docs a ON a.id = d.agreement_id WHERE a.deal_id = ? ORDER BY d.position, d.id', args: [dealId] });
  return r.rows
    .filter((x) => Number(x.skipped) !== 1)
    .map((x) => {
      const s = String(x.status);
      if (String(x.deal) === 'signed') return { name: String(x.name), detail: 'Signed', tone: 'final' as const };
      return s === 'final' ? { name: String(x.name), detail: 'Final · clean Word file', tone: 'final' as const } : s === 'with_prospect' ? { name: String(x.name), detail: 'Prospect Review', tone: 'turn' as const } : s === 'with_teton' ? { name: String(x.name), detail: 'Teton Review', tone: 'teton' as const } : { name: String(x.name), detail: 'Coming', tone: 'idle' as const };
    });
}

/** Teton marked a document final (to everyone with access). */
export async function notifyFinal(db: Client, dealId: number, baseUrl: string, actor: Extract<Actor, { kind: 'team' }>, docId: number) {
  const c = await ctx(db, dealId);
  const d = await docOf(db, docId);
  if (!c || !d) return 0;
  const docs = await docRows(db, dealId);
  const me = await userEmail(db, actor.id);
  return sendNotice(db, 'ag_final', withAccess(c), (x, t) => ({ kind: 'ag_final', baseUrl, url: urlOf(baseUrl, c, docId), first: firstOf(x), email: x.email, repName: actor.name, dealName: c.dealName, t, vars: { document: String(d.name) }, docs }), { name: `${actor.name} (Teton)`, replyTo: me?.email ?? null });
}

/** Teton marked the agreement signed (to everyone with access). */
export async function notifySigned(db: Client, dealId: number, baseUrl: string, actor: Extract<Actor, { kind: 'team' }>) {
  const c = await ctx(db, dealId);
  if (!c) return 0;
  const docs = await docRows(db, dealId);
  const me = await userEmail(db, actor.id);
  return sendNotice(db, 'ag_signed', withAccess(c), (x, t) => ({ kind: 'ag_signed', baseUrl, url: urlOf(baseUrl, c), first: firstOf(x), email: x.email, repName: actor.name, dealName: c.dealName, t, docs }), { name: `${actor.name} (Teton)`, replyTo: me?.email ?? null });
}

/** Teton started documents over (to everyone with access). */
export async function notifyRestart(db: Client, dealId: number, baseUrl: string, actor: Extract<Actor, { kind: 'team' }>, names: string[], reason: string, shared: boolean) {
  const c = await ctx(db, dealId);
  if (!c || !names.length) return 0;
  const me = await userEmail(db, actor.id);
  const list = names.length === 1 ? `the ${names[0]}` : `the ${names.slice(0, -1).join(', the ')} and the ${names[names.length - 1]}`;
  const short = names.map((n) => (/^master services agreement$/i.test(n) ? 'MSA' : n)).join(' and ');
  return sendNotice(db, 'ag_restart', withAccess(c), (x, t) => ({ kind: 'ag_restart', baseUrl, url: urlOf(baseUrl, c), first: firstOf(x), email: x.email, repName: actor.name, dealName: c.dealName, t, vars: { documents: short, 'document list': list }, quote: { label: 'Why', body: reason }, previousShared: shared }), { name: `${actor.name} (Teton)`, replyTo: me?.email ?? null });
}

// ---------------------------------------------------------------- Teton's replies, held and grouped

/**
 * A Teton note the prospect sees: emailed to everyone who can comment, held 3 minutes so more replies join it (never
 * more than 10 minutes from the first). Not for notes on the prospect's round Teton is answering: those go with
 * Teton's response ("Teton responded").
 */
export async function queueTetonReply(db: Client, dealId: number, baseUrl: string, noteId: number, now = new Date()) {
  const cfg = await emailConfig(db, 'ag_replied');
  if (!cfg.enabled) return 0;
  const n = (await db.execute({ sql: "SELECT n.*, d.status AS doc_status, r.side, r.sent_at, r.no, r.version, d.version AS cur FROM agreement_notes n JOIN agreement_documents d ON d.id = n.document_id LEFT JOIN agreement_rounds r ON r.id = n.round_id WHERE n.id = ? AND n.visibility = 'shared' AND n.author_id IS NOT NULL", args: [noteId] })).rows[0];
  if (!n) return 0;
  if (String(n.doc_status) === 'with_teton' && n.side === 'prospect') return 0;
  const c = await ctx(db, dealId);
  if (!c) return 0;
  const to = withAccess(c, 'comment');
  for (const p of to) {
    await db.execute({ sql: 'INSERT INTO agreement_mail (deal_id, email, note_id, created_at) VALUES (?, ?, ?, ?)', args: [dealId, p.email, noteId, sqlTime(now)] });
    await reschedule(db, dealId, c, p, baseUrl, now);
  }
  return to.length;
}

async function reschedule(db: Client, dealId: number, c: Ctx, p: PersonView, baseUrl: string, now: Date) {
  let rows = (await db.execute({ sql: "SELECT * FROM agreement_mail WHERE deal_id = ? AND email = ? AND status = 'scheduled' ORDER BY id", args: [dealId, p.email] })).rows.filter((x) => x.send_at == null || parseTime(String(x.send_at)).getTime() > now.getTime() + 15_000);
  for (const id of [...new Set(rows.map((x) => x.email_id).filter((x) => x != null).map(String))]) {
    if (!(await mailer().cancel(id))) rows = rows.filter((x) => String(x.email_id) !== id);
  }
  if (!rows.length) return;
  const notes = await db.execute({
    sql: `SELECT n.body, n.round_id, n.change_id, u.name AS author, u.email AS author_email, d.name AS doc, r.no FROM agreement_notes n JOIN users u ON u.id = n.author_id JOIN agreement_documents d ON d.id = n.document_id LEFT JOIN agreement_rounds r ON r.id = n.round_id WHERE n.id IN (${rows.map(() => '?').join(',')}) ORDER BY n.id`,
    args: rows.map((x) => Number(x.note_id)),
  });
  if (!notes.rows.length) return;
  const first = Math.min(...rows.map((x) => parseTime(String(x.created_at)).getTime()));
  const sendAt = new Date(Math.min(now.getTime() + HOLD_MS, first + MAX_HOLD_MS));
  const rep = String(notes.rows[0].author);
  const t = (await emailConfig(db, 'ag_replied')).text;
  const mail = noticeEmail({
    kind: 'ag_replied',
    baseUrl,
    url: urlOf(baseUrl, c),
    first: firstOf(p),
    email: p.email,
    repName: rep,
    dealName: c.dealName,
    t,
    replies: notes.rows.map((x) => ({ label: `${/^master services agreement$/i.test(String(x.doc)) ? 'MSA' : String(x.doc)}${x.no != null ? ` · round ${Number(x.no)}` : ''}${x.change_id != null ? ' · a change' : ''}`, body: String(x.body), author: String(x.author) })),
  });
  const { id } = await mailer().send({ fromName: `${rep} (Teton)`, to: p.email, replyTo: String(notes.rows[0].author_email), ...mail, scheduledAt: sendAt });
  for (const x of rows) await db.execute({ sql: 'UPDATE agreement_mail SET email_id = ?, send_at = ? WHERE id = ?', args: [id, sqlTime(sendAt), Number(x.id)] });
}
