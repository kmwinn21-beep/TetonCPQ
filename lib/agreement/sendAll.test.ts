import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from '@/lib/data/quotes';
import { getAgreement, sendTetonRounds, uploadTetonRound, type Actor } from '@/lib/data/agreementDocs';
import { setMailer, type OutgoingEmail } from '@/lib/email/send';
import { saveEmailSetting } from '@/lib/email/registry';
import { notifyTetonSends } from './notify';
import { h, makeDocx, p, r } from '@/lib/agreement/testDocx';

let db: Client;
let dir: string;
let dealId: number;
let owner: number;
const sent: OutgoingEmail[] = [];
const full = { view: true, upload: true, review: true, people: true, finish: true, sign: true, log: true };
let team: Extract<Actor, { kind: 'team' }>;
const doc = (t: string) => makeDocx([h(t), p(r('1. Terms.'))]);

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-sendall-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  owner = Number((await db.execute("INSERT INTO users (email, name, role, role_key) VALUES ('dana@teton.test', 'Dana Lee', 'rep', 'rep') RETURNING id")).rows[0].id);
  const d = await createDeal(db, 'ABC Senior Living', { userId: owner });
  dealId = d.dealId;
  team = { kind: 'team', id: owner, name: 'Dana Lee', caps: full };
  await db.execute({ sql: 'UPDATE deals SET details = ? WHERE id = ?', args: [JSON.stringify({ legalEntity: '', geography: '', geographyOther: '', hubspotUrl: '', signatories: [{ first: 'Maria', last: 'Santos', title: 'COO', email: 'maria@abc.test' }], closeDate: '' }), dealId] });
  const v = Number((await db.execute({ sql: 'SELECT id FROM quote_versions WHERE quote_id = ?', args: [d.quoteId] })).rows[0].id);
  await db.execute({ sql: "INSERT INTO share_links (deal_id, version_id, token, expires_on, created_by) VALUES (?, ?, 'tokn', '2099-01-01', ?)", args: [dealId, v, owner] });
  setMailer({ async send(e) { sent.push(e); return { id: `m${sent.length}` }; }, async cancel() { return true; } });
  await saveEmailSetting(db, 'ag_sent', owner, { enabled: true });
});
afterAll(() => {
  setMailer(null);
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('send all agreements', () => {
  it('marks documents with a waiting Teton round as ready, sends them together, and emails each person once', async () => {
    const first = await getAgreement(db, dealId, team);
    const [msa, of] = first.documents;
    await uploadTetonRound(db, dealId, team, { name: 'msa.docx', data: doc('Master Services Agreement') }, null, msa.id);
    let v = await getAgreement(db, dealId, team);
    expect(v.documents.map((d) => !!d.ready)).toEqual([true, false]);
    await uploadTetonRound(db, dealId, team, { name: 'order.docx', data: doc('Order Form') }, null, of.id);
    v = await getAgreement(db, dealId, team);
    expect(v.documents.map((d) => d.ready)).toEqual([{ no: 1, fileName: 'msa.docx' }, { no: 1, fileName: 'order.docx' }]);

    const ids = await sendTetonRounds(db, dealId, team, [msa.id, of.id], { note: 'Both for your legal team.' });
    expect(ids).toEqual([msa.id, of.id]);
    v = await getAgreement(db, dealId, team);
    expect(v.documents.map((d) => [d.status, d.ready])).toEqual([['with_prospect', null], ['with_prospect', null]]);

    expect(await notifyTetonSends(db, dealId, 'https://app.test', team, ids)).toBe(1);
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe('maria@abc.test');
    expect(sent[0].subject).toBe('Your agreement with Teton is ready to review: MSA and Order Form');
    expect(sent[0].text).toContain('Master Services Agreement: Round 1 · first draft');
    expect(sent[0].text).toContain('Order Form: Round 1 · first draft');
    expect(sent[0].text).toContain('Both for your legal team.');
    expect(sent[0].html).toContain('Review the agreements');
  });

  it('checks every document before sending any', async () => {
    const v = await getAgreement(db, dealId, team);
    await expect(sendTetonRounds(db, dealId, team, [v.documents[0].id])).rejects.toThrow(/no Teton round waiting/);
    await expect(sendTetonRounds(db, dealId, team, [])).rejects.toThrow(/at least one/);
  });
});
