import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from './quotes';
import { unzipSync } from 'fflate';
import { startOver, acceptTetonRound, askReview, returnProspectRound, trackDownload, trackView, agreementActivity, addDocument, addNote, agreementNotes, agreementNotifications, decideChange, finalBlockers, finalFile, finalsZip, getAgreement, invite, markFinal, markSigned, prospectAccess, removeDocument, removePerson, renameDocument, roundFile, sendRecipients, saveDefaultDocs, defaultDocs, sendProspectRound, sendTetonRound, setPerson, skipDocument, teamCaps, uploadProspectRound, uploadTetonRound, type Actor } from './agreementDocs';
import { acceptedText, parseDocx } from '@/lib/agreement/docx';
import { del, h, ins, makeDocx, p, r } from '@/lib/agreement/testDocx';

let db: Client;
let dir: string;
let dealId: number;
let quoteId: number;
let owner: number;
const full = { view: true, upload: true, review: true, people: true, finish: true, sign: true, log: true };
let team: Extract<Actor, { kind: 'team' }>;
const docs: { msa?: number; of?: number } = {};
const msaId = () => docs.msa!;
const signer: Extract<Actor, { kind: 'prospect' }> = { kind: 'prospect', email: 'jordan@maple.test', name: 'Jordan Ortiz', level: 'lead', signatory: true };

const draft = makeDocx([h('Master Services Agreement'), p(r('2. Term. The initial term is thirty-six (36) months.')), p(r('11. Governing law. Delaware.'))]);
const redlines = makeDocx([h('Master Services Agreement'), p(r('2. Term. The initial term is '), del(1, 'Alex Smith', 'thirty-six (36)'), ins(2, 'Alex Smith', 'twenty-four (24)'), r(' months.')), p(r('11. Governing law. Ohio.'))]);
const orderForm = makeDocx([h('Order Form'), p(r('Subscription: $36,000 per year.'))]);
const response = makeDocx([h('Master Services Agreement'), p(r('2. Term. The initial term is thirty-six (36) months'), ins(3, 'Kevin Winn', ', with Fees fixed for the Initial Term'), r('.')), p(r('11. Governing law. Delaware.'))]);

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-agr-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  owner = Number((await db.execute("INSERT INTO users (email, name, role, role_key) VALUES ('k@x.test', 'Kevin Winn', 'rep', 'rep') RETURNING id")).rows[0].id);
  ({ dealId, quoteId } = await createDeal(db, 'Maple Grove', { userId: owner }));
  team = { kind: 'team', id: owner, name: 'Kevin Winn', caps: full };
  await db.execute({ sql: 'UPDATE deals SET details = ? WHERE id = ?', args: [JSON.stringify({ legalEntity: '', geography: '', geographyOther: '', hubspotUrl: '', signatories: [{ first: 'Jordan', last: 'Ortiz', title: 'COO', email: 'jordan@maple.test' }], closeDate: '' }), dealId] });
  const v = Number((await db.execute({ sql: "SELECT id FROM quote_versions WHERE quote_id = ?", args: [quoteId] })).rows[0].id);
  await db.execute({ sql: "INSERT INTO share_links (deal_id, version_id, token, expires_on, created_by) VALUES (?, ?, 'tok', '2099-01-01', ?)", args: [dealId, v, owner] });
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('permissions', () => {
  it('come from the matrix: owner reviews; a collaborating rep only views; RevOps uploads and finishes', () => {
    const owned = { isOwner: true, isCollaborator: false, archived: null };
    const collab = { isOwner: false, isCollaborator: true, archived: null };
    expect(teamCaps({ role: 'rep' }, owned)).toEqual({ view: true, upload: false, review: true, people: true, finish: true, sign: true, log: true });
    expect(teamCaps({ role: 'rep' }, collab)).toEqual({ view: true, upload: false, review: false, people: false, finish: false, sign: false, log: false });
    expect(teamCaps({ role: 'deal_desk' }, { isOwner: false, isCollaborator: false, archived: null })).toMatchObject({ view: true, upload: true, review: false, finish: true });
    expect(teamCaps({ role: 'admin' }, { ...owned, isOwner: false })).toEqual(full);
  });
});

describe('an agreement, round by round', () => {
  it('Teton uploads and sends a draft; the prospect sees nothing before it is sent', async () => {
    await uploadTetonRound(db, dealId, team, { name: 'MSA.docx', data: draft });
    docs.msa = (await getAgreement(db, dealId, team)).documents[0].id;
    expect((await getAgreement(db, dealId, signer)).rounds).toEqual([]);
    await expect(uploadProspectRound(db, dealId, signer, { name: 'x.docx', data: redlines })).rejects.toThrow(/isn’t with you/);
    await sendTetonRound(db, dealId, team);
    const v = await getAgreement(db, dealId, signer);
    expect(v).toMatchObject({ status: 'with_prospect', title: 'Master Services Agreement', turn: 'Prospect Review' });
    expect(v.rounds.map((x) => [x.no, x.side, x.sent])).toEqual([[1, 'teton', true]]);
  });

  it('people: the signatory is a lead reviewer; they invite counsel, who joins the link; viewers can’t upload', async () => {
    expect((await prospectAccess(db, dealId, 'jordan@maple.test')).level).toBe('lead');
    await invite(db, dealId, signer, { email: 'alex@smithlee.test', name: 'Alex Smith', organization: 'Smith & Lee LLP', level: 'redline' });
    const alex = await prospectAccess(db, dealId, 'alex@smithlee.test');
    expect(alex).toMatchObject({ level: 'redline', invitedBy: 'jordan@maple.test', onLink: true, showProposal: false, showResources: false });
    const viewer: Extract<Actor, { kind: 'prospect' }> = { kind: 'prospect', email: 'cfo@maple.test', name: null, level: 'view', signatory: false };
    await expect(uploadProspectRound(db, dealId, viewer, { name: 'x.docx', data: redlines })).rejects.toThrow(/not upload/);
    await expect(invite(db, dealId, { ...viewer, level: 'lead' }, { email: 'z@z.test' })).rejects.toThrow(/Only a signatory/);
    const n = await agreementNotifications(db, owner, quoteId);
    expect(n[0].message).toMatch(/invited Alex Smith \(Smith & Lee LLP\) as redline/);
  });

  it('the prospect uploads redlines (a redline reviewer) and a lead sends them; Word and untracked edits are read', async () => {
    const alex: Extract<Actor, { kind: 'prospect' }> = { kind: 'prospect', email: 'alex@smithlee.test', name: 'Alex Smith', level: 'redline', signatory: false };
    // Alex (Upload) asks the lead reviewer to look first: Teton sees nothing of it.
    await expect(uploadProspectRound(db, dealId, alex, { name: 'x.docx', data: redlines }, null, null, { mode: 'review', reviewer: 'alex@smithlee.test' })).rejects.toThrow(/lead reviewer/);
    await uploadProspectRound(db, dealId, alex, { name: 'MSA - SL redline.docx', data: redlines }, 'Please check the term change.', null, { mode: 'review', reviewer: 'jordan@maple.test' });
    expect((await getAgreement(db, dealId, team)).rounds.map((x) => x.no)).toEqual([1]);
    expect((await getAgreement(db, dealId, team)).events.some((e) => /review/.test(e.message))).toBe(false);
    const asJordan = await getAgreement(db, dealId, signer);
    expect(asJordan.rounds[1].review).toMatchObject({ by: 'jordan@maple.test', note: 'Please check the term change.' });
    expect(asJordan.doc?.pending).toBe('mine');
    // Jordan sends it back with a note, Alex asks again, Jordan sends it on.
    await returnProspectRound(db, dealId, signer, null, 'Keep the term change, drop nothing else.');
    expect((await getAgreement(db, dealId, alex)).rounds[1].returned).toMatchObject({ note: 'Keep the term change, drop nothing else.' });
    await askReview(db, dealId, alex, null, { reviewer: 'jordan@maple.test' });
    await sendProspectRound(db, dealId, signer);
    expect((await getAgreement(db, dealId, team)).events[0].message).toMatch(/reviewed and sent their Master Services Agreement redlines to Teton \(round 2\) \(uploaded by Alex Smith\)/);
    const v = await getAgreement(db, dealId, team);
    expect(v.status).toBe('with_teton');
    const r2 = v.rounds[1];
    expect(r2.changes.map((c) => [c.cid, c.kind, c.deleted, c.inserted, c.commercial])).toEqual([
      ['c1', 'replace', 'thirty-six (36)', 'twenty-four (24)', true],
      ['u1', 'untracked', 'Delaware.', 'Ohio.', false],
    ]);
  });

  it('Teton decides, notes (Teton-only and shared), and downloads its response with decisions applied', async () => {
    const r2 = (await getAgreement(db, dealId, team)).rounds[1];
    await decideChange(db, dealId, team, r2.changes[0].id, 'rejected');
    await decideChange(db, dealId, team, r2.changes[1].id, 'rejected');
    await addNote(db, dealId, team, { changeId: r2.changes[0].id, visibility: 'internal', body: 'Counter with 36 + price lock' });
    await addNote(db, dealId, team, { changeId: r2.changes[0].id, visibility: 'shared', body: 'We can’t do 24, but we’ll lock your price.' });
    expect((await agreementNotes(db, dealId, signer)).map((n) => n.body)).toEqual(['We can’t do 24, but we’ll lock your price.']);
    // Decisions stay Teton's until it answers.
    expect((await getAgreement(db, dealId, signer)).rounds[1].changes[0].decision).toBeNull();
    expect(await finalBlockers(db, dealId)).toEqual(expect.arrayContaining([expect.stringMatching(/without Track Changes/)]));
    const f = await roundFile(db, dealId, team, r2.id, true);
    expect(f.name).toBe('MSA - SL redline - Teton response.docx');
    expect(acceptedText(parseDocx(f.data).paragraphs[1])).toBe('2. Term. The initial term is thirty-six (36) months.');
  });

  it('Teton uploads its response, sends it; the prospect accepts; the MSA is marked final (clean file, no version check)', async () => {
    await uploadTetonRound(db, dealId, team, { name: 'MSA - Teton response.docx', data: response });
    await sendTetonRound(db, dealId, team);
    expect((await getAgreement(db, dealId, signer)).rounds[1].changes[0].decision).toBe('rejected'); // now visible
    expect(await finalBlockers(db, dealId)).toEqual(['The prospect hasn’t accepted Teton’s latest round.']);
    await acceptTetonRound(db, dealId, signer);
    expect(await finalBlockers(db, dealId)).toEqual([]);
    await markFinal(db, dealId, team, {});
    const fin = parseDocx((await finalFile(db, dealId, msaId())).data);
    expect(fin.changes).toEqual([]);
    expect(acceptedText(fin.paragraphs[1])).toBe('2. Term. The initial term is thirty-six (36) months, with Fees fixed for the Initial Term.');
    // Signed waits for the Order Form.
    await expect(markSigned(db, dealId, team)).rejects.toThrow(/Order Form isn’t final/);
  });

  it('documents: the Order Form has its own rounds; documents can be added, renamed, removed, skipped', async () => {
    const v = await getAgreement(db, dealId, team);
    expect(v.documents.map((d) => [d.name, d.label])).toEqual([['Master Services Agreement', 'Final'], ['Order Form', 'Not sent']]);
    const of = v.documents[1].id;
    docs.of = of;
    await uploadTetonRound(db, dealId, team, { name: 'Order Form.docx', data: orderForm }, null, of);
    const ofView = await getAgreement(db, dealId, team, of);
    expect(ofView.rounds.map((r) => r.no)).toEqual([1]);
    expect(ofView.doc).toMatchObject({ name: 'Order Form', kind: 'order_form' });
    const baa = await addDocument(db, dealId, team, { name: 'BAA' });
    await expect(addDocument(db, dealId, team, { name: 'baa' })).rejects.toThrow(/already/);
    await renameDocument(db, dealId, team, baa, 'Business Associate Agreement');
    await removeDocument(db, dealId, team, baa);
    const pa = await addDocument(db, dealId, team, { name: 'Pilot addendum' });
    await skipDocument(db, dealId, team, pa, true, 'Covered in the Order Form');
    expect((await getAgreement(db, dealId, signer)).documents.map((d) => d.name)).toEqual(['Master Services Agreement', 'Order Form']);
    await sendTetonRound(db, dealId, team, of);
    await expect(removeDocument(db, dealId, team, of)).rejects.toThrow(/not needed/);
    await acceptTetonRound(db, dealId, signer, of);
    await expect(markFinal(db, dealId, team, {}, of)).rejects.toThrow(/active version/);
    await markFinal(db, dealId, team, { versionMatches: true }, of);
    const zip = unzipSync((await finalsZip(db, dealId)).data);
    expect(Object.keys(zip).sort()).toEqual(['Master Services Agreement - final.docx', 'Order Form - final.docx']);
    await markSigned(db, dealId, team);
    expect((await db.execute({ sql: 'SELECT status FROM deals WHERE id = ?', args: [dealId] })).rows[0].status).toBe('won');
    expect((await getAgreement(db, dealId, signer, of)).turn).toBe('Signed');
    expect((await getAgreement(db, dealId, team)).signBlockers).toEqual(['The agreement is already signed.']);
  });

  it('default documents are a setting', async () => {
    expect((await defaultDocs(db)).map((d) => d.name)).toEqual(['Master Services Agreement', 'Order Form']);
    await saveDefaultDocs(db, owner, [{ kind: 'order_form', name: 'Order Form' }]);
    expect((await defaultDocs(db)).map((d) => d.kind)).toEqual(['order_form']);
  });

  it('Teton manages people: levels, tabs; signatories stay lead; the signatory removes only people they invited', async () => {
    await setPerson(db, dealId, team, { email: 'cfo@maple.test', level: 'comment', showProposal: true, showResources: false });
    expect(await prospectAccess(db, dealId, 'cfo@maple.test')).toMatchObject({ level: 'comment', showResources: false });
    await expect(setPerson(db, dealId, team, { email: 'jordan@maple.test', level: 'view' })).rejects.toThrow(/always lead/);
    await expect(removePerson(db, dealId, signer, 'cfo@maple.test')).rejects.toThrow(/can’t remove/);
    await removePerson(db, dealId, signer, 'alex@smithlee.test');
    expect((await prospectAccess(db, dealId, 'alex@smithlee.test')).onLink).toBe(false);
  });
});

describe('sending a round', () => {
  it('picks recipients, adds new people (all four fields required), records who it went to and the note', async () => {
    const { dealId: d2, quoteId: q2 } = await createDeal(db, 'Cedar Ridge', { userId: owner });
    await db.execute({ sql: 'UPDATE deals SET details = ? WHERE id = ?', args: [JSON.stringify({ legalEntity: '', geography: '', geographyOther: '', hubspotUrl: '', signatories: [{ first: 'Jordan', last: 'Ortiz', title: 'COO', email: 'jordan@cedar.test' }], closeDate: '' }), d2] });
    const v2 = Number((await db.execute({ sql: 'SELECT id FROM quote_versions WHERE quote_id = ?', args: [q2] })).rows[0].id);
    await db.execute({ sql: "INSERT INTO share_links (deal_id, version_id, token, expires_on, created_by) VALUES (?, ?, 'tok2', '2099-01-01', ?)", args: [d2, v2, owner] });
    await uploadTetonRound(db, d2, team, { name: 'MSA.docx', data: draft });
    const before = await sendRecipients(db, d2);
    expect(before.picked).toEqual(['jordan@cedar.test']);
    expect(before.people[0].title).toBe('COO');
    await expect(sendTetonRound(db, d2, team, null, { add: [{ first: 'Priya', last: 'Rao', email: 'priya@cedar.test' }] })).rejects.toThrow(/first name, last name, title and email/);
    await expect(sendTetonRound(db, d2, team, null, { to: [] })).rejects.toThrow(/at least one/);
    await sendTetonRound(db, d2, team, null, { to: ['jordan@cedar.test'], add: [{ first: 'Priya', last: 'Rao', title: 'VP Operations', email: 'Priya@Cedar.test', level: 'redline' }], note: 'Here it is.' });
    expect(await prospectAccess(db, d2, 'priya@cedar.test')).toMatchObject({ name: 'Priya Rao', title: 'VP Operations', level: 'redline', onLink: true });
    const jordan: Extract<Actor, { kind: 'prospect' }> = { kind: 'prospect', email: 'jordan@cedar.test', name: 'Jordan Ortiz', level: 'lead', signatory: true };
    const v = await getAgreement(db, d2, jordan);
    expect(v.status).toBe('with_prospect');
    expect((await agreementNotes(db, d2, jordan)).map((n) => n.body)).toEqual(['Here it is.']);
    expect((await getAgreement(db, d2, team)).events[0].message).toMatch(/sent .+ round 1 to Jordan Ortiz, Priya Rao$/);
    // The next send starts from the same people.
    expect((await sendRecipients(db, d2)).picked.sort()).toEqual(['jordan@cedar.test', 'priya@cedar.test']);
  });
});

describe('tracking and activity', () => {
  it('opens (once per half hour) and downloads are recorded; drafts stay off Teton’s activity', async () => {
    const { dealId: d3, quoteId: q3 } = await createDeal(db, 'Birch Lane', { userId: owner });
    await db.execute({ sql: 'UPDATE deals SET details = ? WHERE id = ?', args: [JSON.stringify({ legalEntity: '', geography: '', geographyOther: '', hubspotUrl: '', signatories: [{ first: 'Lee', last: 'Park', title: 'CEO', email: 'lee@birch.test' }], closeDate: '' }), d3] });
    const v3 = Number((await db.execute({ sql: 'SELECT id FROM quote_versions WHERE quote_id = ?', args: [q3] })).rows[0].id);
    await db.execute({ sql: "INSERT INTO share_links (deal_id, version_id, token, expires_on, created_by) VALUES (?, ?, 'tok3', '2099-01-01', ?)", args: [d3, v3, owner] });
    await uploadTetonRound(db, d3, team, { name: 'MSA.docx', data: draft });
    await sendTetonRound(db, d3, team);
    const lee: Extract<Actor, { kind: 'prospect' }> = { kind: 'prospect', email: 'lee@birch.test', name: 'Lee Park', level: 'lead', signatory: true };
    const doc = (await getAgreement(db, d3, lee)).doc!.id;
    await trackView(db, d3, lee, doc);
    await trackView(db, d3, lee, doc);
    const r1 = (await getAgreement(db, d3, lee)).rounds[0].id;
    await trackDownload(db, d3, lee, { roundId: r1 });
    await uploadProspectRound(db, d3, lee, { name: 'mine.docx', data: redlines }, null, null, { mode: 'draft' });
    const act = await agreementActivity(db, d3);
    const msgs = act.events.map((e) => e.message);
    expect(msgs.filter((m) => /^opened the/.test(m))).toHaveLength(1);
    expect(msgs.some((m) => /^downloaded .+ round 1$/.test(m))).toBe(true);
    expect(msgs.some((m) => /draft/.test(m))).toBe(false);
    expect(act.events.find((e) => /^opened/.test(e.message))?.prospect).toBe(true);
    expect(act.people.find((p) => p.email === 'lee@birch.test')).toMatchObject({ level: 'lead', visits: 0 });
    // Looks don't crowd Recent, and don't notify the owner.
    expect((await getAgreement(db, d3, team)).events.some((e) => /^opened|^downloaded/.test(e.message))).toBe(false);
    expect((await agreementNotifications(db, owner, q3)).some((n) => /opened|downloaded|draft/.test(n.message))).toBe(false);
  });
});

describe('starting over', () => {
  it('keeps the negotiation as a read-only previous version and starts again at round 1; one document or all', async () => {
    const { dealId: d4, quoteId: q4 } = await createDeal(db, 'Aspen Court', { userId: owner });
    await db.execute({ sql: 'UPDATE deals SET details = ? WHERE id = ?', args: [JSON.stringify({ legalEntity: '', geography: '', geographyOther: '', hubspotUrl: '', signatories: [{ first: 'Ana', last: 'Ruiz', title: 'COO', email: 'ana@aspen.test' }], closeDate: '' }), d4] });
    const v4 = Number((await db.execute({ sql: 'SELECT id FROM quote_versions WHERE quote_id = ?', args: [q4] })).rows[0].id);
    await db.execute({ sql: "INSERT INTO share_links (deal_id, version_id, token, expires_on, created_by) VALUES (?, ?, 'tok4', '2099-01-01', ?)", args: [d4, v4, owner] });
    const ana: Extract<Actor, { kind: 'prospect' }> = { kind: 'prospect', email: 'ana@aspen.test', name: 'Ana Ruiz', level: 'lead', signatory: true };
    await uploadTetonRound(db, d4, team, { name: 'v1.docx', data: draft });
    const doc = (await getAgreement(db, d4, team)).doc!.id;
    await expect(startOver(db, d4, team, { docId: doc, reason: 'New template' })).rejects.toThrow(/hasn’t been sent/);
    await sendTetonRound(db, d4, team, doc);
    await uploadProspectRound(db, d4, ana, { name: 'r2.docx', data: redlines }, null, doc, { mode: 'send' });
    const r2 = (await getAgreement(db, d4, team, doc)).rounds[1];
    await expect(startOver(db, d4, { ...team, caps: { ...team.caps, finish: false } }, { docId: doc, reason: 'x' })).rejects.toThrow(/deal owner or RevOps/);
    await expect(startOver(db, d4, team, { docId: doc, reason: '' })).rejects.toThrow(/Say why/);
    await startOver(db, d4, team, { docId: doc, reason: 'They want their own template' });
    let v = await getAgreement(db, d4, team, doc);
    expect(v).toMatchObject({ version: 2, readOnly: false, status: 'draft', rounds: [] });
    expect(v.versions).toMatchObject([{ version: 1, rounds: 2, reason: 'They want their own template', prospectSees: true }]);
    expect(v.restart?.reason).toBe('They want their own template');
    // The old version opens read-only, and can't be decided on.
    const old = await getAgreement(db, d4, ana, doc, 1);
    expect(old).toMatchObject({ readOnly: true, version: 1 });
    expect(old.rounds.map((r) => r.no)).toEqual([1, 2]);
    await expect(decideChange(db, d4, team, r2.changes[0].id, 'accepted')).rejects.toThrow(/previous version/);
    expect((await roundFile(db, d4, ana, r2.id)).name).toBe('r2.docx');
    // Round 1 again.
    await uploadTetonRound(db, d4, team, { name: 'v2.docx', data: draft }, null, doc);
    await sendTetonRound(db, d4, team, doc);
    v = await getAgreement(db, d4, ana, doc);
    expect(v.rounds.map((r) => [r.no, r.fileName])).toEqual([[1, 'v2.docx']]);
    expect((await getAgreement(db, d4, team)).events.find((e) => e.kind === 'restarted')?.message).toMatch(/started the .+ over: “They want their own template”. Rounds 1–2 kept as version 1\./);
    // All documents at once; Teton-only history stays hidden from the prospect.
    await expect(startOver(db, d4, team, { all: true, reason: 'Switching to one combined agreement', prospectSees: false })).resolves.toEqual([expect.any(String)]);
    expect((await getAgreement(db, d4, ana, doc)).versions.map((x) => x.version)).toEqual([1]);
    expect((await getAgreement(db, d4, team, doc)).versions.map((x) => x.version)).toEqual([1, 2]);
    await expect(getAgreement(db, d4, ana, doc, 2)).rejects.toThrow(/Version not found/);
  });
});
