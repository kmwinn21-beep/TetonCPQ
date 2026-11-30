import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from '@/lib/data/quotes';
import { addNote, getAgreement, markFinal, markSigned, returnProspectRound, sendTetonRound, setPerson, startOver, uploadProspectRound, uploadTetonRound, acceptTetonRound, type Actor } from '@/lib/data/agreementDocs';
import { setMailer, type OutgoingEmail } from '@/lib/email/send';
import { EMAILS, emailSettings, saveEmailSetting } from '@/lib/email/registry';
import { notifyAccess, notifyFinal, notifyRestart, notifyReturned, notifyReview, notifySigned, notifyTetonSend, queueTetonReply } from './notify';
import { del, h, ins, makeDocx, p, r } from '@/lib/agreement/testDocx';

let db: Client;
let dir: string;
let dealId: number;
let owner: number;
const sent: OutgoingEmail[] = [];
const canceled: string[] = [];
const full = { view: true, upload: true, review: true, people: true, finish: true, sign: true, log: true };
let team: Extract<Actor, { kind: 'team' }>;
const dana: Extract<Actor, { kind: 'prospect' }> = { kind: 'prospect', email: 'dana@abc.test', name: 'Dana Lee', level: 'lead', signatory: true };
const alex: Extract<Actor, { kind: 'prospect' }> = { kind: 'prospect', email: 'alex@law.test', name: 'Alex Smith', level: 'redline', signatory: false };
const draft = makeDocx([h('Master Services Agreement'), p(r('2. Term. The initial term is thirty-six (36) months.'))]);
const redlines = makeDocx([h('Master Services Agreement'), p(r('2. Term. The initial term is '), del(1, 'Alex', 'thirty-six (36)'), ins(2, 'Alex', 'twenty-four (24)'), r(' months.'))]);
const BASE = 'https://app.test';
const take = () => sent.splice(0, sent.length);

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-notify-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  owner = Number((await db.execute("INSERT INTO users (email, name, role, role_key) VALUES ('kevin@teton.test', 'Kevin Winn', 'rep', 'rep') RETURNING id")).rows[0].id);
  const d = await createDeal(db, 'ABC Senior Living', { userId: owner });
  dealId = d.dealId;
  team = { kind: 'team', id: owner, name: 'Kevin Winn', caps: full };
  await db.execute({ sql: 'UPDATE deals SET details = ? WHERE id = ?', args: [JSON.stringify({ legalEntity: '', geography: '', geographyOther: '', hubspotUrl: '', signatories: [{ first: 'Dana', last: 'Lee', title: 'COO', email: 'dana@abc.test' }], closeDate: '' }), dealId] });
  const v = Number((await db.execute({ sql: 'SELECT id FROM quote_versions WHERE quote_id = ?', args: [d.quoteId] })).rows[0].id);
  const l = Number((await db.execute({ sql: "INSERT INTO share_links (deal_id, version_id, token, expires_on, created_by) VALUES (?, ?, 'tokn', '2099-01-01', ?) RETURNING id", args: [dealId, v, owner] })).rows[0].id);
  await db.execute({ sql: "INSERT INTO share_link_emails (link_id, email, name) VALUES (?, 'alex@law.test', 'Alex Smith')", args: [l] });
  let n = 0;
  setMailer({ async send(e) { sent.push(e); return { id: `m${++n}` }; }, async cancel(id) { canceled.push(id); return true; } });
});
afterAll(() => {
  setMailer(null);
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('agreement emails', () => {
  it('start switched off (proposal emails stay on); nothing is sent while off', async () => {
    const s = await emailSettings(db);
    for (const e of EMAILS) expect([e.key, s[e.key].enabled]).toEqual([e.key, e.defaultOn]);
    await uploadTetonRound(db, dealId, team, { name: 'MSA.docx', data: draft });
    const doc = (await getAgreement(db, dealId, team)).doc!.id;
    await sendTetonRound(db, dealId, team, doc);
    expect(await notifyTetonSend(db, dealId, BASE, team, doc)).toBe(0);
    expect(take()).toEqual([]);
  });

  it('once on: documents ready, Teton responded, access, review, sent back, final, signed, start over', async () => {
    for (const e of EMAILS) if (e.group === 'agreement') await saveEmailSetting(db, e.key, owner, { enabled: true });
    await saveEmailSetting(db, 'ag_responded', owner, { text: { subject: 'Kevin answered your {documents} redlines' } });
    const doc = (await getAgreement(db, dealId, team)).doc!.id;
    // Round 1 again to the signatory: documents ready.
    expect(await notifyTetonSend(db, dealId, BASE, team, doc)).toBe(1);
    let m = take();
    expect(m[0]).toMatchObject({ to: 'dana@abc.test', fromName: 'Kevin Winn (Teton)', replyTo: 'kevin@teton.test' });
    expect(m[0].subject).toMatch(/ready to review: MSA/);
    expect(m[0].text).toMatch(/^Hi Dana, Kevin sent the Master Services Agreement for your review\./);
    expect(m[0].html).toContain('https://app.test/p/tokn?tab=agreement&amp;doc=');
    // Access for Alex (Upload).
    await setPerson(db, dealId, team, { email: 'alex@law.test', level: 'redline' });
    expect(await notifyAccess(db, dealId, BASE, 'alex@law.test', { name: 'Kevin Winn', email: 'kevin@teton.test', team: true })).toBe(1);
    m = take();
    expect(m[0].text).toMatch(/Hi Alex, Kevin Winn added you to the agreement between ABC Senior Living and Teton/);
    expect(m[0].text).toMatch(/What you can do: Upload/);
    // Alex asks Dana to review: from Teton Agreements, replies to Alex.
    await uploadProspectRound(db, dealId, alex, { name: 'r2.docx', data: redlines }, 'Please check the term.', doc, { mode: 'review', reviewer: 'dana@abc.test' });
    await notifyReview(db, dealId, BASE, alex, doc);
    m = take();
    expect(m[0]).toMatchObject({ to: 'dana@abc.test', fromName: 'Teton Agreements', replyTo: 'alex@law.test' });
    expect(m[0].subject).toBe('Alex Smith asked you to review the Master Services Agreement redlines');
    expect(m[0].text).toContain('Please check the term.');
    // Dana sends it back.
    await returnProspectRound(db, dealId, dana, doc, 'Keep the term only.');
    await notifyReturned(db, dealId, BASE, dana, doc);
    m = take();
    expect(m[0]).toMatchObject({ to: 'alex@law.test', fromName: 'Teton Agreements', replyTo: 'dana@abc.test' });
    expect(m[0].text).toContain('Keep the term only.');
    // Dana sends it on; Teton responds: the admin's subject is used.
    const { sendProspectRound } = await import('@/lib/data/agreementDocs');
    await sendProspectRound(db, dealId, dana, doc);
    await uploadTetonRound(db, dealId, team, { name: 'r3.docx', data: draft }, null, doc);
    await sendTetonRound(db, dealId, team, doc, { to: ['dana@abc.test', 'alex@law.test'] });
    expect(await notifyTetonSend(db, dealId, BASE, team, doc)).toBe(2);
    m = take();
    expect(m.map((x) => x.subject)).toEqual(['Kevin answered your MSA redlines', 'Kevin answered your MSA redlines']);
    // Final, signed.
    await acceptTetonRound(db, dealId, dana, doc);
    await markFinal(db, dealId, team, {}, doc);
    const others = (await getAgreement(db, dealId, team)).documents.filter((d) => d.id !== doc);
    for (const o of others) {
      const { skipDocument } = await import('@/lib/data/agreementDocs');
      await skipDocument(db, dealId, team, o.id, true);
    }
    expect(await notifyFinal(db, dealId, BASE, team, doc)).toBe(2);
    m = take();
    expect(m[0].subject).toBe('The Master Services Agreement is final');
    await markSigned(db, dealId, team);
    expect(await notifySigned(db, dealId, BASE, team)).toBe(2);
    expect(take()[0].subject).toBe('Your agreement with Teton is signed');
    expect(await notifyRestart(db, dealId, BASE, team, ['Master Services Agreement'], 'New template', true)).toBe(2);
    expect(take()[0].text).toContain('New template');
    void startOver;
  });

  it('Teton’s replies are held and grouped into one email per person', async () => {
    const { dealId: d2, quoteId } = await createDeal(db, 'Birch Lane', { userId: owner });
    await db.execute({ sql: 'UPDATE deals SET details = ? WHERE id = ?', args: [JSON.stringify({ legalEntity: '', geography: '', geographyOther: '', hubspotUrl: '', signatories: [{ first: 'Lee', last: 'Park', title: 'CEO', email: 'lee@birch.test' }], closeDate: '' }), d2] });
    const v = Number((await db.execute({ sql: 'SELECT id FROM quote_versions WHERE quote_id = ?', args: [quoteId] })).rows[0].id);
    await db.execute({ sql: "INSERT INTO share_links (deal_id, version_id, token, expires_on, created_by) VALUES (?, ?, 'tok2', '2099-01-01', ?)", args: [d2, v, owner] });
    await uploadTetonRound(db, d2, team, { name: 'MSA.docx', data: draft });
    await sendTetonRound(db, d2, team);
    const round = (await getAgreement(db, d2, team)).rounds[0].id;
    const a = await addNote(db, d2, team, { roundId: round, visibility: 'shared', body: 'Happy to walk through it.' });
    const t0 = new Date('2026-12-01T10:00:00Z');
    await queueTetonReply(db, d2, BASE, a!.id, t0);
    const b = await addNote(db, d2, team, { roundId: round, visibility: 'shared', body: 'Also: pilot pricing is fixed.' });
    await queueTetonReply(db, d2, BASE, b!.id, new Date(t0.getTime() + 60_000));
    const m = take();
    expect(m).toHaveLength(2);
    // The first email was canceled and replaced by one with both replies.
    expect(canceled).toHaveLength(1);
    expect(m[1].text).toContain('Happy to walk through it.');
    expect(m[1].text).toContain('Also: pilot pricing is fixed.');
    expect(m[1].scheduledAt?.toISOString()).toBe(new Date(t0.getTime() + 60_000 + 3 * 60_000).toISOString());
    // Internal notes never go.
    const c = await addNote(db, d2, team, { roundId: round, visibility: 'internal', body: 'secret' });
    expect(c?.visibility).toBe('internal');
  });
});
