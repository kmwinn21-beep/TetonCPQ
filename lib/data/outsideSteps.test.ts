import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from './quotes';
import { agreementActivity, correctOutsideStep, dealContacts, getAgreement, logProspectAcceptance, logProspectRound, outsideProof, prospectAccess, sendTetonRound, sendTetonRoundOutside, teamToday, uploadTetonRound, type Actor } from './agreementDocs';
import { h, makeDocx, p, r } from '@/lib/agreement/testDocx';

let db: Client;
let dir: string;
let dealId: number;
let owner: number;
const full = { view: true, upload: true, review: true, people: true, finish: true, sign: true, log: true };
let team: Extract<Actor, { kind: 'team' }>;
const signer: Extract<Actor, { kind: 'prospect' }> = { kind: 'prospect', email: 'jordan@maple.test', name: 'Jordan Ortiz', level: 'lead', signatory: true };
const draft = makeDocx([h('Master Services Agreement'), p(r('2. Term. The initial term is thirty-six (36) months.'))]);
const theirs = makeDocx([h('Master Services Agreement'), p(r('2. Term. The initial term is twenty-four (24) months.'))]);
const pdf = { name: 'Re MSA.pdf', mime: 'application/pdf', data: new TextEncoder().encode('%PDF-1.4 proof') };
const today = teamToday();
const day = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-outside-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  owner = Number((await db.execute("INSERT INTO users (email, name, role, role_key) VALUES ('k@x.test', 'Kevin Winn', 'rep', 'rep') RETURNING id")).rows[0].id);
  let quoteId: number;
  ({ dealId, quoteId } = await createDeal(db, 'Maple Grove', { userId: owner }));
  team = { kind: 'team', id: owner, name: 'Kevin Winn', caps: full };
  await db.execute({ sql: 'UPDATE deals SET details = ? WHERE id = ?', args: [JSON.stringify({ legalEntity: '', geography: '', geographyOther: '', hubspotUrl: '', signatories: [{ first: 'Jordan', last: 'Ortiz', title: 'COO', email: 'jordan@maple.test' }], closeDate: '' }), dealId] });
  const v = Number((await db.execute({ sql: 'SELECT id FROM quote_versions WHERE quote_id = ?', args: [quoteId] })).rows[0].id);
  const proposal = Number((await db.execute({ sql: "INSERT INTO share_links (deal_id, version_id, token, expires_on, created_by) VALUES (?, ?, 'tok', '2099-01-01', ?) RETURNING id", args: [dealId, v, owner] })).rows[0].id);
  const room = Number((await db.execute({ sql: "INSERT INTO share_links (deal_id, version_id, token, expires_on, created_by, content) VALUES (?, ?, 'tok2', '2099-01-01', ?, 'room') RETURNING id", args: [dealId, v, owner] })).rows[0].id);
  await db.execute({ sql: "INSERT INTO share_link_emails (link_id, email, name) VALUES (?, 'sam@maple.test', 'Sam Park'), (?, 'jordan@maple.test', 'Jordan Ortiz')", args: [proposal, proposal] });
  await db.execute({ sql: "INSERT INTO share_link_emails (link_id, email, name) VALUES (?, 'lee@maple.test', 'Lee Chen'), (?, 'sam@maple.test', 'Sam Park')", args: [room, room] });
  await uploadTetonRound(db, dealId, team, { name: 'MSA.docx', data: draft });
  await sendTetonRound(db, dealId, team);
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('who it can be from', () => {
  it('lists each person once, under the first list they are on: agreement access, proposal link, deal room', async () => {
    const c = await dealContacts(db, dealId);
    expect(c.map((x) => [x.email, x.source])).toEqual([
      ['jordan@maple.test', 'agreement'],
      ['sam@maple.test', 'proposal'],
      ['lee@maple.test', 'room'],
    ]);
    expect(c[0]).toMatchObject({ name: 'Jordan Ortiz', title: 'COO', signatory: true });
  });
});

describe('redlines received by email', () => {
  it('needs the day (not in the future, not before Teton sent), who it was from, and their title', async () => {
    const file = { name: 'MSA - redlines.docx', data: theirs };
    await expect(logProspectRound(db, dealId, team, file, null, { email: 'sam@maple.test', title: 'CFO' })).rejects.toThrow(/date it was received/);
    await expect(logProspectRound(db, dealId, team, file, null, { on: day(3), email: 'sam@maple.test', title: 'CFO' })).rejects.toThrow(/future/);
    await expect(logProspectRound(db, dealId, team, file, null, { on: day(-10), email: 'sam@maple.test', title: 'CFO' })).rejects.toThrow(/before Teton sent round 1/);
    await expect(logProspectRound(db, dealId, team, file, null, { on: today, email: 'sam@maple.test' })).rejects.toThrow(/title/);
    await expect(logProspectRound(db, dealId, team, file, null, { on: today, email: 'new@maple.test', name: 'Ana Ruiz', title: 'GC' })).rejects.toThrow(/Someone else/);
    await expect(logProspectRound(db, dealId, { ...team, caps: { ...full, log: false } }, file, null, { on: today, email: 'sam@maple.test', title: 'CFO' })).rejects.toThrow(/permission/);
    // Nothing was stored by the refused attempts.
    expect((await getAgreement(db, dealId, team)).rounds).toHaveLength(1);
  });

  it('stores the round and a write-once audit record; a missing title is saved back', async () => {
    await logProspectRound(db, dealId, team, { name: 'MSA - redlines.docx', data: theirs }, null, { on: today, email: 'sam@maple.test', title: 'CFO', note: 'Sent from Sam’s phone', proof: pdf });
    const v = await getAgreement(db, dealId, team);
    expect(v.status).toBe('with_teton');
    expect(v.rounds[1]).toMatchObject({ side: 'prospect', uploadedBy: 'Sam Park', sent: true, byEmail: { on: today } });
    expect((await dealContacts(db, dealId)).find((c) => c.email === 'sam@maple.test')?.title).toBe('CFO');
    const s = (await db.execute('SELECT * FROM agreement_outside_steps')).rows[0];
    expect(s).toMatchObject({ kind: 'redlines_received', happened_on: today, person_email: 'sam@maple.test', person_name: 'Sam Park', person_title: 'CFO', person_source: 'proposal', proof_name: 'Re MSA.pdf' });
    await expect(db.execute("UPDATE agreement_outside_steps SET person_title = 'CEO'")).rejects.toThrow(/write-once/);
    expect(new TextDecoder().decode((await outsideProof(db, dealId, Number(s.id))).data)).toMatch(/%PDF/);
    // The prospect sees when Teton received it, not the proof or the note.
    const theirView = await getAgreement(db, dealId, signer);
    expect(theirView.rounds[1].byEmail).toEqual({ on: today });
    expect(JSON.stringify(theirView)).not.toMatch(/Sam’s phone|Re MSA\.pdf/);
  });

  it('the timeline carries the record, placed on the day it was received', async () => {
    const { events } = await agreementActivity(db, dealId);
    const e = events.find((x) => x.kind === 'prospect_logged')!;
    expect(e.message).toMatch(/logged Sam Park’s Master Services Agreement redlines received by email \(round 2\)/);
    expect(e.outside).toMatchObject({ kind: 'redlines_received', on: today, roundNo: 2, person: { name: 'Sam Park', title: 'CFO', source: 'proposal' }, proof: { name: 'Re MSA.pdf' }, note: 'Sent from Sam’s phone', loggedBy: 'Kevin Winn' });
  });
});

describe('acceptance received by email', () => {
  it('Teton’s next round goes out by email, logged with the day it was sent', async () => {
    await sendTetonRoundOutside(db, dealId, team, null, { file: { name: 'MSA r3.docx', data: draft }, audit: { on: today } });
    const v = await getAgreement(db, dealId, team);
    expect(v.status).toBe('with_prospect');
    expect(v.rounds[2]).toMatchObject({ side: 'teton', no: 3, byEmail: { on: today } });
  });

  it('needs proof, the latest round, and the confirmation', async () => {
    const base = { on: today, email: 'new@counsel.test', name: 'Ana Ruiz', title: 'General Counsel', organization: 'Ruiz Law', newPerson: true, grantAccess: true };
    await expect(logProspectAcceptance(db, dealId, team, null, { ...base, confirm: true })).rejects.toThrow(/proof/);
    await expect(logProspectAcceptance(db, dealId, team, null, { ...base, proof: pdf })).rejects.toThrow(/confirm/);
    await expect(logProspectAcceptance(db, dealId, team, null, { ...base, proof: pdf, confirm: true, round: 1 })).rejects.toThrow(/round 3 since/);
    expect(await dealContacts(db, dealId)).toHaveLength(3);
  });

  it('works like an in-app accept; someone new is saved as a contact and (if asked) given Comment access', async () => {
    await logProspectAcceptance(db, dealId, team, null, { on: today, email: 'Ana@Counsel.test', name: 'Ana Ruiz', title: 'General Counsel', organization: 'Ruiz Law', newPerson: true, grantAccess: true, proof: pdf, confirm: true, round: 3 });
    const v = await getAgreement(db, dealId, team);
    expect(v.status).toBe('with_teton');
    expect(v.prospectAccepted).toMatchObject({ round: 3, by: 'Ana Ruiz', byEmail: { on: today } });
    expect(v.turn).toMatch(/accepted Teton’s changes/);
    const c = (await dealContacts(db, dealId)).find((x) => x.email === 'ana@counsel.test');
    expect(c).toMatchObject({ source: 'agreement', title: 'General Counsel', organization: 'Ruiz Law' });
    expect((await prospectAccess(db, dealId, 'ana@counsel.test')).level).toBe('comment');
    const s = (await db.execute("SELECT * FROM agreement_outside_steps WHERE kind = 'acceptance_received'")).rows[0];
    expect(String(s.confirmation)).toMatch(/^I confirm Ana Ruiz accepted round 3 of the Master Services Agreement as it is, with no other changes, in writing on /);
  });

  it('a correction is a new entry; the original stays and points at it', async () => {
    const first = Number((await db.execute("SELECT id FROM agreement_outside_steps WHERE kind = 'acceptance_received'")).rows[0].id);
    await expect(correctOutsideStep(db, dealId, team, first, { on: today, email: 'jordan@maple.test', title: 'COO' })).rejects.toThrow(/confirm/);
    await correctOutsideStep(db, dealId, team, first, { on: today, email: 'jordan@maple.test', title: 'COO', confirm: true, note: 'Ana forwarded Jordan’s email' });
    await expect(correctOutsideStep(db, dealId, team, first, { on: today, email: 'jordan@maple.test', title: 'COO', confirm: true })).rejects.toThrow(/corrected already/);
    const rows = (await db.execute("SELECT * FROM agreement_outside_steps WHERE kind = 'acceptance_received' ORDER BY id")).rows;
    expect(rows.map((x) => x.person_name)).toEqual(['Ana Ruiz', 'Jordan Ortiz']);
    expect(Number(rows[1].corrects_id)).toBe(first);
    // The proof carries over to the correction.
    expect(rows[1].proof_name).toBe('Re MSA.pdf');
    expect((await getAgreement(db, dealId, team)).prospectAccepted).toMatchObject({ by: 'Jordan Ortiz', byEmail: { on: today } });
    const { events } = await agreementActivity(db, dealId);
    expect(events.find((e) => e.kind === 'prospect_accept_logged')?.outside?.correctedBy).toMatchObject({ by: 'Kevin Winn' });
    expect(events.find((e) => e.kind === 'outside_corrected')?.outside?.corrects?.id).toBe(first);
  });
});
