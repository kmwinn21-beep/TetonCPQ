import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHmac } from 'node:crypto';
import { createClient, type Client } from '@libsql/client';
import { PDFDocument } from 'pdf-lib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from './quotes';
import { saveBytes, readBytes } from './storedFiles';
import { acceptTetonRound, getAgreement, markFinal, reopen, sendTetonRound, setFinalPdf, skipDocument, uploadTetonRound, type Actor } from './agreementDocs';
import { cancelRequest, countersigners, runSigningJob, sendForSignature, signingDefaults, signingLink, signingView, testAct, testKey } from './esign';
import { buildPackage } from '@/lib/esign/package';
import { envelopeStatus, readEnvelope, signudoc, verifyWebhook, webhookEnvelopeId } from '@/lib/esign/client';
import { makeDocx, h, p, r } from '@/lib/agreement/testDocx';

vi.mock('@/lib/email/send', async (orig) => {
  const real = (await orig()) as Record<string, unknown>;
  const sent: Array<{ to: string; subject: string }> = [];
  return { ...real, mailer: () => ({ send: async (e: { to: string; subject: string }) => (sent.push({ to: e.to, subject: e.subject }), { id: 'x' }) }), __sent: sent };
});

let db: Client;
let dir: string;
let dealId: number;
let quoteId: number;
let owner: number;
let ceo: number;
const full = { view: true, upload: true, review: true, people: true, finish: true, sign: true, log: true };
let team: Extract<Actor, { kind: 'team' }>;
const base = 'https://cpq.test';
const prospect: Extract<Actor, { kind: 'prospect' }> = { kind: 'prospect', email: 'jordan@maple.test', name: 'Jordan Ortiz', level: 'lead', signatory: true };

async function pdf(text: string, pages = 2) {
  const d = await PDFDocument.create();
  for (let i = 0; i < pages; i++) d.addPage().drawText(`${text} ${i + 1}`, { x: 50, y: 700 });
  return d.save();
}

beforeAll(async () => {
  process.env.SIGNUDOC_URL = 'test';
  dir = mkdtempSync(path.join(tmpdir(), 'teton-esign-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  owner = Number((await db.execute("INSERT INTO users (email, name, role, role_key) VALUES ('k@x.test', 'Kevin Winn', 'rep', 'rep') RETURNING id")).rows[0].id);
  ceo = Number((await db.execute("INSERT INTO users (email, name, role, role_key) VALUES ('c@x.test', 'Casey Lee', 'ceo', 'ceo') RETURNING id")).rows[0].id);
  await db.execute("INSERT INTO users (email, name, role, role_key) VALUES ('d@x.test', 'Dana Desk', 'deal_desk', 'deal_desk')");
  ({ dealId, quoteId } = await createDeal(db, 'Maple Grove', { userId: owner }));
  team = { kind: 'team', id: owner, name: 'Kevin Winn', caps: full };
  await db.execute({ sql: 'UPDATE deals SET details = ? WHERE id = ?', args: [JSON.stringify({ legalEntity: 'Maple Grove Senior Living LLC', geography: '', geographyOther: '', hubspotUrl: '', signatories: [{ first: 'Jordan', last: 'Ortiz', title: 'COO', email: 'jordan@maple.test' }], closeDate: '' }), dealId] });
  const v = Number((await db.execute({ sql: 'SELECT id FROM quote_versions WHERE quote_id = ?', args: [quoteId] })).rows[0].id);
  await db.execute({ sql: "INSERT INTO share_links (deal_id, version_id, token, expires_on, created_by) VALUES (?, ?, 'tok', '2099-01-01', ?)", args: [dealId, v, owner] });
  await db.execute("INSERT INTO email_templates (key, enabled) VALUES ('ag_sign_ready', 1) ON CONFLICT DO NOTHING").catch(() => {});
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('the signature page', () => {
  it('follows each document, with a signature and a date box per signer', async () => {
    const pkg = await buildPackage({ docs: [{ name: 'MSA', pdf: await pdf('MSA', 3) }, { name: 'Order Form', pdf: await pdf('OF', 1) }], prospectEntity: 'Maple', tetonEntity: 'Teton', prospect: [{ ref: 'p1', name: 'A', title: 'COO' }, { ref: 'p2', name: 'B', title: null }], teton: { ref: 't1', name: 'K', title: 'CEO' } });
    expect(pkg.pages).toBe(3 + 1 + 1 + 1);
    expect(pkg.fields.filter((f) => f.page === 4).map((f) => `${f.signer}:${f.type}`)).toEqual(['p1:signature', 'p1:date', 'p2:signature', 'p2:date', 't1:signature', 't1:date']);
    expect(pkg.fields.filter((f) => f.page === 6)).toHaveLength(6);
    for (const f of pkg.fields) for (const n of [f.x, f.y, f.x + f.width, f.y + f.height]) expect(n).toBeGreaterThan(0), expect(n).toBeLessThan(1);
  });
});

describe('SignuDoc client', () => {
  it('checks webhook signatures (and the time window) and reads envelopes defensively', () => {
    const secret = `whsec_${Buffer.from('secret-key').toString('base64')}`;
    const body = JSON.stringify({ type: 'signer.signed', data: { envelopeId: 'env_1' } });
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = createHmac('sha256', Buffer.from('secret-key')).update(`msg_1.${ts}.${body}`).digest('base64');
    const hd = (s: string, t = ts) => new Headers({ 'webhook-id': 'msg_1', 'webhook-timestamp': t, 'webhook-signature': s });
    expect(verifyWebhook(body, hd(`v1,${sig}`), secret)).toBe(true);
    expect(verifyWebhook(body, hd(`v1,bad v1,${sig}`), secret)).toBe(true);
    expect(verifyWebhook(body + ' ', hd(`v1,${sig}`), secret)).toBe(false);
    expect(verifyWebhook(body, hd(`v1,${sig}`, String(Number(ts) - 600)), secret)).toBe(false);
    expect(webhookEnvelopeId(JSON.parse(body))).toBe('env_1');
    expect(webhookEnvelopeId({ type: 'envelope.completed', data: { id: 'env_2' } })).toBe('env_2');
    expect(envelopeStatus('COMPLETED')).toBe('completed');
    const e = readEnvelope({ envelope: { status: 'in_progress', signers: [{ id: 's1', email: 'A@x', status: 'signed', signedAt: '2026-01-01' }, { id: 's2', email: 'b@x', viewedAt: 'x' }] } });
    expect(e.signers.map((s) => s.status)).toEqual(['signed', 'viewed']);
    expect(e.signers[0].email).toBe('a@x');
  });
});

describe('signing frame link', () => {
  it('asks SignuDoc for a link for the exact origin of the page that shows the frame', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const real = globalThis.fetch;
    process.env.SIGNUDOC_URL = 'https://sign.test/';
    globalThis.fetch = (async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response(JSON.stringify({ object: 'embed_link', url: 'https://sign.test/embed/sign/x?origin=https%3A%2F%2Fproposals.test' }), { status: 200 }))) as typeof fetch;
    try {
      expect(await signudoc.embedLink('env1', 'sig1', 'https://proposals.test')).toContain('/embed/sign/');
    } finally {
      globalThis.fetch = real;
      process.env.SIGNUDOC_URL = 'test';
    }
    expect(calls[0].url).toBe('https://sign.test/api/v1/envelopes/env1/signers/sig1/embed-link');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ origin: 'https://proposals.test' });
    expect((calls[0].init.headers as Record<string, string>)['content-type']).toBe('application/json');
  });
});

describe('sending for signature (test stand-in)', () => {
  let docId: number;
  it('waits for every needed document to be final with its PDF', async () => {
    await uploadTetonRound(db, dealId, team, { name: 'MSA.docx', data: makeDocx([h('MSA'), p(r('Terms.'))]) });
    const ds = (await getAgreement(db, dealId, team)).documents;
    docId = ds[0].id;
    for (const d of ds.slice(1)) await skipDocument(db, dealId, team, d.id, true, 'Not needed');
    let v = await signingView(db, dealId);
    expect(v.ready).toBe(false);
    expect(v.blockers[0]).toMatch(/isn’t final/);
    await sendTetonRound(db, dealId, team, docId);
    await acceptTetonRound(db, dealId, prospect, docId);
    await markFinal(db, dealId, team, {}, docId);
    v = await signingView(db, dealId);
    expect(v.blockers).toEqual([`Add the final PDF of the ${v.docs[0].name}.`]);
    const wrong = await saveBytes(db, dealId, { name: 'x.docx', mime: 'application/msword', data: new Uint8Array([1]) }, owner);
    await expect(setFinalPdf(db, dealId, team, docId, wrong)).rejects.toThrow(/PDF/);
    const fid = await saveBytes(db, dealId, { name: 'MSA final.pdf', mime: 'application/pdf', data: await pdf('MSA') }, owner);
    await setFinalPdf(db, dealId, team, docId, fid);
    v = await signingView(db, dealId);
    expect(v.ready).toBe(true);
  });

  it('countersigners are people with “Countersign for Teton”; the deal owner is the default', async () => {
    const cs = await countersigners(db);
    expect(cs.map((c) => c.name)).toEqual(['Casey Lee', 'Kevin Winn']);
    const d = await signingDefaults(db, dealId);
    expect(d.countersignerId).toBe(owner);
    expect(d.signers).toEqual([{ name: 'Jordan Ortiz', email: 'jordan@maple.test', title: 'COO' }]);
  });

  it('checks the request before sending', async () => {
    await expect(sendForSignature(db, dealId, team, { signers: [], countersignerId: owner }, base)).rejects.toThrow(/who signs/);
    await expect(sendForSignature(db, dealId, team, { signers: [{ name: 'J', email: 'bad' }], countersignerId: owner }, base)).rejects.toThrow(/valid email/);
    const dana = Number((await db.execute("SELECT id FROM users WHERE name = 'Dana Desk'")).rows[0].id);
    await expect(sendForSignature(db, dealId, team, { signers: [{ name: 'J', email: 'j@x.test' }], countersignerId: dana }, base)).rejects.toThrow(/countersigner/);
    await expect(sendForSignature(db, dealId, { ...team, caps: { ...full, sign: false } }, { signers: [{ name: 'J', email: 'j@x.test' }], countersignerId: owner }, base)).rejects.toThrow(/permission/);
  });

  it('two prospect signers in any order, then Teton; when all have signed the deal is won with signed copies', async () => {
    const v = await sendForSignature(db, dealId, team, { signers: [{ name: 'Jordan Ortiz', email: 'Jordan@maple.test', title: 'COO' }, { name: 'Sam Park', email: 'sam@maple.test', title: 'CFO' }], countersignerId: ceo, note: 'Thanks!' }, base);
    const req = v.request!;
    expect(req.status).toBe('sent');
    expect(req.signers.map((s) => `${s.side}:${s.email}`)).toEqual(['prospect:jordan@maple.test', 'prospect:sam@maple.test', 'teton:c@x.test']);
    expect(req.countersigner?.name).toBe('Casey Lee');
    // Sam joins the deal room.
    expect((await db.execute("SELECT COUNT(*) AS n FROM share_link_emails WHERE email = 'sam@maple.test'")).rows[0].n).toBe(1);
    await expect(sendForSignature(db, dealId, team, { signers: [{ name: 'J', email: 'j@x.test' }], countersignerId: owner }, base)).rejects.toThrow(/already out/);
    // Teton waits for the prospect.
    await expect(signingLink(db, dealId, { userId: ceo }, base)).rejects.toThrow(/after/);
    await expect(signingLink(db, dealId, { email: 'nobody@maple.test' }, base)).rejects.toThrow(/aren’t one/);
    const keyOf = (id: number) => testKey(req.id, id);
    // Sam signs first.
    const samLink = await signingLink(db, dealId, { email: 'sam@maple.test' }, base);
    expect(samLink).toBe(`${base}/esign/test?k=${keyOf(req.signers[1].id)}`);
    await testAct(db, keyOf(req.signers[1].id), 'view', null, base);
    await testAct(db, keyOf(req.signers[1].id), 'sign', null, base);
    let now = (await signingView(db, dealId)).request!;
    expect(now.signers.map((s) => s.status)).toEqual(['waiting', 'signed', 'waiting']);
    expect(now.prospectDone).toBe(false);
    await testAct(db, keyOf(req.signers[0].id), 'sign', null, base);
    now = (await signingView(db, dealId)).request!;
    expect(now.prospectDone).toBe(true);
    expect((await db.execute({ sql: "SELECT COUNT(*) AS n FROM user_notifications WHERE user_id = ? AND kind = 'agreement_event'", args: [ceo] })).rows[0].n).toBe(1);
    expect(await signingLink(db, dealId, { userId: ceo }, base)).toContain('/esign/test?k=');
    await testAct(db, keyOf(req.signers[2].id), 'sign', null, base);
    const done = (await signingView(db, dealId)).request!;
    expect(done.status).toBe('completed');
    expect(done.signedFileId).toBeTruthy();
    expect(done.certificateFileId).toBeTruthy();
    const signed = await PDFDocument.load((await readBytes(db, dealId, done.signedFileId!)).data);
    expect(signed.getPageCount()).toBe(3);
    expect(String((await db.execute({ sql: 'SELECT status FROM deals WHERE id = ?', args: [dealId] })).rows[0].status)).toBe('won');
    const ag = await getAgreement(db, dealId, team);
    expect(ag.status).toBe('signed');
    const msgs = ag.events.map((e) => e.message).join('\n');
    for (const m of [/sent the agreement for signature to Jordan Ortiz, Sam Park/, /countersigns next/, /countersigned the agreement for Teton/, /signed electronically by/]) expect(msgs).toMatch(m);
    // The test driver can't act twice.
    await expect(testAct(db, keyOf(req.signers[2].id), 'sign', null, base)).rejects.toThrow(/closed/);
  });
});

describe('declines, cancels, expiry and reminders', () => {
  let d2: number;
  let link: string;
  beforeAll(async () => {
    const q = await createDeal(db, 'Oak Hill', { userId: owner });
    d2 = q.dealId;
    const v = Number((await db.execute({ sql: 'SELECT id FROM quote_versions WHERE quote_id = ?', args: [q.quoteId] })).rows[0].id);
    await db.execute({ sql: "INSERT INTO share_links (deal_id, version_id, token, expires_on, created_by) VALUES (?, ?, 'tok2', '2099-01-01', ?)", args: [d2, v, owner] });
    await uploadTetonRound(db, d2, team, { name: 'MSA.docx', data: makeDocx([h('MSA'), p(r('Terms.'))]) });
    const ds = (await getAgreement(db, d2, team)).documents;
    const doc = ds[0].id;
    for (const d of ds.slice(1)) await skipDocument(db, d2, team, d.id, true, 'Not needed');
    await db.execute({ sql: "INSERT INTO agreement_people (deal_id, email, name, level) VALUES (?, 'pat@oak.test', 'Pat', 'lead')", args: [d2] });
    await db.execute({ sql: "INSERT INTO share_link_emails (link_id, email, name) SELECT id, 'pat@oak.test', 'Pat' FROM share_links WHERE token = 'tok2'", args: [] });
    await sendTetonRound(db, d2, team, doc);
    await acceptTetonRound(db, d2, { kind: 'prospect', email: 'pat@oak.test', name: 'Pat', level: 'lead', signatory: false }, doc);
    await markFinal(db, d2, team, {}, doc);
    await setFinalPdf(db, d2, team, doc, await saveBytes(db, d2, { name: 'f.pdf', mime: 'application/pdf', data: await pdf('X', 1) }, owner));
    link = 'ok';
  });

  it('a decline closes the request with the reason; a new one can go out after', async () => {
    expect(link).toBe('ok');
    const r = (await sendForSignature(db, d2, team, { signers: [{ name: 'Pat', email: 'pat@oak.test' }], countersignerId: owner }, base)).request!;
    await testAct(db, testKey(r.id, r.signers[0].id), 'decline', 'Wrong entity name', base);
    const v = (await signingView(db, d2)).request!;
    expect(v.status).toBe('declined');
    expect(v.reason).toBe('Wrong entity name');
    expect(v.signers[0].status).toBe('declined');
  });

  it('cancel, then reminders on schedule, then expiry', async () => {
    await sendForSignature(db, d2, team, { signers: [{ name: 'Pat', email: 'pat@oak.test' }], countersignerId: owner, reminderDays: 2 }, base);
    await cancelRequest(db, d2, team, 'Changing signer');
    expect((await signingView(db, d2)).request!.status).toBe('voided');
    const r = (await sendForSignature(db, d2, team, { signers: [{ name: 'Pat', email: 'pat@oak.test' }], countersignerId: owner, reminderDays: 2, expiresInDays: 5 }, base)).request!;
    expect((await runSigningJob(db, base)).reminded).toBe(0);
    expect((await runSigningJob(db, base, new Date(Date.now() + 2 * 86400000))).reminded).toBe(1);
    await db.execute({ sql: "UPDATE signature_requests SET expires_on = '2000-01-01' WHERE id = ?", args: [r.id] });
    await runSigningJob(db, base);
    expect((await signingView(db, d2)).request!.status).toBe('expired');
  });

  it('reopening a document clears its final PDF', async () => {
    const doc = (await getAgreement(db, d2, team)).documents[0].id;
    await reopen(db, d2, team, doc);
    expect((await signingView(db, d2)).docs[0].pdf).toBeNull();
  });
});
