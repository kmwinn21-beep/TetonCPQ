import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from './quotes';
import { approveScope, dealStage, liveScopeApproval, markProposalSent, scopeApprovalOf, withdrawScope } from './dealStage';
import { logProspectRound, markFinal, sendTetonRoundOutside, teamToday, type Actor } from './agreementDocs';
import { newCommunity, normalizeDraft, type QuoteDraft } from '@/lib/quote/draft';
import { scopeKey } from '@/lib/quote/scopeStamp';
import { stageView, type StageFacts } from '@/lib/quote/stages';
import { grantOf } from '@/lib/auth/permissions';
import { makeDocx, h, p, r } from '@/lib/agreement/testDocx';

let db: Client;
let dir: string;
let dealId: number;
let quoteId: number;
let owner: number;
let desk: number;
const team = (id: number): Extract<Actor, { kind: 'team' }> => ({ kind: 'team', id, name: 'Kevin Winn', caps: { view: true, upload: true, review: true, people: true, finish: true, sign: true, log: true } });
const docx = makeDocx([h('Master Services Agreement'), p(r('Net 30.'))]);

async function setDraft(f: (d: QuoteDraft) => void) {
  const v = (await db.execute({ sql: "SELECT id, inputs_json FROM quote_versions WHERE quote_id = ? AND status = 'draft'", args: [quoteId] })).rows[0];
  const d = normalizeDraft(JSON.parse(String(v.inputs_json)) as QuoteDraft);
  f(d);
  await db.execute({ sql: 'UPDATE quote_versions SET inputs_json = ? WHERE id = ?', args: [JSON.stringify(d), Number(v.id)] });
  return d;
}
const stage = async () => (await dealStage(db, dealId)).view;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-stage-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  owner = Number((await db.execute("INSERT INTO users (email, name, role, role_key) VALUES ('k@x.test', 'Kevin Winn', 'rep', 'rep') RETURNING id")).rows[0].id);
  desk = Number((await db.execute("INSERT INTO users (email, name, role, role_key) VALUES ('p@x.test', 'Priya Rao', 'deal_desk', 'deal_desk') RETURNING id")).rows[0].id);
  ({ dealId, quoteId } = await createDeal(db, 'ABC Senior Living', { userId: owner }));
  await setDraft((d) => {
    d.communities = [];
  });
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('permissions', () => {
  it('RevOps approves scope by default; reps log their own deals’ outside steps', () => {
    expect(grantOf('deal_desk', 'deal.approveScope')).toBe('on');
    expect(grantOf('rep', 'deal.approveScope')).toBe('off');
    expect(grantOf('vp_sales', 'deal.approveScope')).toBe('off');
    expect(grantOf('admin', 'deal.approveScope')).toBe('on');
    expect(grantOf('rep', 'deal.logSteps')).toBe('own');
    expect(grantOf('deal_desk', 'deal.logSteps')).toBe('all');
  });
});

describe('a deal through its stages', () => {
  it('starts at Quote; sharing with no counts fills half a step', async () => {
    let v = await stage();
    expect(v.current).toBe(0);
    expect(v.subs).toEqual([]);
    const ver = Number((await db.execute({ sql: 'SELECT id FROM quote_versions WHERE quote_id = ?', args: [quoteId] })).rows[0].id);
    const link = Number((await db.execute({ sql: "INSERT INTO share_links (deal_id, version_id, token, expires_on, created_by, content) VALUES (?, ?, 'tok12345', '2099-01-01', ?, 'room') RETURNING id", args: [dealId, ver, owner] })).rows[0].id);
    await db.execute({ sql: "INSERT INTO share_link_emails (link_id, email, name, emailed_at) VALUES (?, 'dana@tc.test', 'Dana Lee', '2026-11-01 10:00:00')", args: [link] });
    v = await stage();
    expect(v.current).toBe(0);
    expect(v.fill).toBe(12.5);
    expect(v.subs[0]).toMatchObject({ label: 'Shared deal room', stage: 'quote' });
  });

  it('typed-in counts start Scoping', async () => {
    await setDraft((d) => {
      d.communities = [{ ...newCommunity(0), id: 'jc', name: 'Jackson Creek', alBeds: 113, mcBeds: 12 }];
    });
    const v = await stage();
    expect(v.current).toBe(1);
    expect(v.stages[1].state).toBe('now');
    expect(v.stages[0].state).toBe('done');
  });

  it('approving scope adds the pending sub-dot; changing the counts voids the approval', async () => {
    await expect(approveScope(db, dealId, desk, { key: 'stale' })).rejects.toThrow(/counts changed/);
    await approveScope(db, dealId, desk, { note: 'Floor 1 only' });
    let v = await stage();
    expect(v.current).toBe(1);
    expect(v.subs.find((s) => s.key === 'scope')).toMatchObject({ label: 'Pending · Finalize & Share Proposal', tone: 'pend' });
    expect(v.fill).toBeCloseTo(43.75);
    expect(await liveScopeApproval(db, dealId)).toMatchObject({ approvedBy: 'Priya Rao', note: 'Floor 1 only' });
    const d = await setDraft((x) => {
      x.communities[0].alBeds = 114;
    });
    expect(await liveScopeApproval(db, dealId)).toBeNull();
    v = await stage();
    expect(v.subs.find((s) => s.key === 'scope')?.label).toMatch(/re-approve/);
    await approveScope(db, dealId, desk, { key: scopeKey(d) });
    expect((await liveScopeApproval(db, dealId))?.scopeKey).toBe(scopeKey(d));
  });

  it('withdrawn approvals stop counting; re-approval brings it back', async () => {
    await withdrawScope(db, dealId, desk);
    expect(await scopeApprovalOf(db, dealId)).toBeNull();
    await expect(withdrawScope(db, dealId, desk)).rejects.toThrow(/no scope approval/);
    await approveScope(db, dealId, desk, {});
  });

  it('the proposal shared after approval (or marked sent) moves it to Proposal', async () => {
    // The deal room email before approval doesn't count.
    expect((await stage()).current).toBe(1);
    await markProposalSent(db, dealId, owner, 'Emailed from Outlook');
    const s = await dealStage(db, dealId);
    expect(s.view.current).toBe(2);
    expect(s.view.subs.find((x) => x.key === 'scope')).toMatchObject({ tone: 'done' });
    expect(s.activity.proposal[0].text).toMatch(/marked the proposal sent/);
    expect(s.activity.scoping.some((a) => /Priya Rao approved scope/.test(a.text))).toBe(true);
  });

  it('agreement rounds logged outside the app walk the agreement sub-steps, with Teton / Prospect Review', async () => {
    await sendTetonRoundOutside(db, dealId, team(owner), null, { file: { name: 'MSA.docx', data: docx }, to: 'Dana Lee' });
    let s = await dealStage(db, dealId);
    expect(s.view.current).toBe(3);
    expect(s.view.agreementStep).toBe('sent');
    expect(s.view.subs.find((x) => x.key === 'agreement')).toMatchObject({ label: 'Prospect Review', tone: 'prospect' });
    expect(s.view.agreementSteps.find((x) => x.id === 'requested')?.state).toBe('skipped');
    // No email went to anyone: the round was sent to nobody in the app.
    expect(String((await db.execute("SELECT sent_to FROM agreement_rounds WHERE side = 'teton'")).rows[0].sent_to)).toBe('[]');
    await logProspectRound(db, dealId, team(owner), { name: 'MSA - TC redlines.docx', data: docx }, null, { on: teamToday(), email: 'dana@abc.test', name: 'Dana Lee', title: 'COO', newPerson: true });
    s = await dealStage(db, dealId);
    expect(s.view.agreementStep).toBe('redlines');
    expect(s.view.subs.find((x) => x.key === 'agreement')).toMatchObject({ label: 'Teton Review · round 1', tone: 'teton' });
    expect(s.activity.agreement[0].text).toMatch(/logged Dana Lee’s Master Services Agreement redlines/);
    await expect(logProspectRound(db, dealId, team(owner), { name: 'x.docx', data: docx }, null, {})).rejects.toThrow(/isn’t with the prospect/);
    await expect(sendTetonRoundOutside(db, dealId, { ...team(owner), caps: { ...team(owner).caps, log: false } }, null)).rejects.toThrow(/permission/);
  });

  it('stages never move back', async () => {
    await withdrawScope(db, dealId, desk);
    expect((await stage()).current).toBe(3);
  });

  it('every needed document final: execution copy; signed: Closed Won', async () => {
    const docs = (await db.execute("SELECT d.id, d.kind FROM agreement_documents d JOIN agreement_docs a ON a.id = d.agreement_id WHERE a.deal_id = " + dealId)).rows;
    for (const d of docs) if (String(d.kind) !== 'msa') await db.execute({ sql: 'UPDATE agreement_documents SET skipped = 1 WHERE id = ?', args: [Number(d.id)] });
    await markFinal(db, dealId, team(owner), {}, Number(docs.find((d) => d.kind === 'msa')!.id));
    let v = await stage();
    expect(v.agreementStep).toBe('execution');
    await db.execute({ sql: "UPDATE agreement_docs SET status = 'signed', signed_at = datetime('now') WHERE deal_id = ?", args: [dealId] });
    v = await stage();
    expect(v.current).toBe(4);
    expect(v.won).toBe(true);
    expect(v.stages.every((x) => x.state === 'done')).toBe(true);
  });
});

describe('the stage model', () => {
  const base: StageFacts = {
    createdAt: '2026-11-01 00:00:00',
    sharedAt: null,
    sharedContent: null,
    firstPlanAt: null,
    hasPlans: false,
    hasCounts: false,
    scope: null,
    proposalSentAt: null,
    proposalSentManual: false,
    agreement: { requestedAt: null, requestedBy: null, draftedAt: null, sentAt: null, prospectRounds: 0, turn: null, docs: 0, finals: 0, allFinalAt: null, finalPdfs: 0, signing: null, signedAt: null },
    reached: {},
  };
  it('skips Proposal when agreements go out first', () => {
    const v = stageView({ ...base, hasCounts: true, agreement: { ...base.agreement, requestedAt: '2026-11-03 00:00:00' } });
    expect(v.current).toBe(3);
    expect(v.stages[2].state).toBe('skipped');
    expect(v.agreementStep).toBe('drafting');
  });
  it('signature out: their signature, then the countersignature', () => {
    const a = { ...base.agreement, sentAt: 'x', docs: 2, finals: 2, allFinalAt: 'y', signing: { sentAt: 'z', prospectSigned: false, prospectSignedAt: null, countersigner: 'Kevin Winn', signers: [] } };
    expect(stageView({ ...base, agreement: a }).agreementStep).toBe('theirs');
    expect(stageView({ ...base, agreement: { ...a, signing: { ...a.signing, prospectSigned: true, prospectSignedAt: 'w' } } }).agreementStep).toBe('counter');
  });
  it('a shared proposal link is a shared estimate', () => {
    expect(stageView({ ...base, sharedAt: 'x', sharedContent: 'both' }).subs[0].label).toBe('Shared estimate');
  });
});
