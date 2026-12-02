import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, getQuoteEditor, saveDraft, saveVersion } from './quotes';
import { linkByToken, prospectNotifications, saveShareLink, type PublicLink } from './shareLinks';
import { dealProposalRequest, fileSig, proposalFormInfo, proposalRequestAction, requestProposal, summarizeRequest } from './proposalRequests';
import { saveBytes } from './storedFiles';
import { sendShareEmails } from './prospectMail';
import { saveEmailSetting } from '@/lib/email/registry';
import { setMailer, type OutgoingEmail } from '@/lib/email/send';
import { proposalRequestEmail, roomEmail } from '@/lib/email/templates';

let db: Client;
let dir: string;
let quoteId: number;
let dealId: number;
let kw: number;
let l: PublicLink;
const sent: OutgoingEmail[] = [];

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-propreq-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  setMailer({ send: async (m: OutgoingEmail) => (sent.push(m), { id: `m${sent.length}` }), cancel: async () => {} } as never);
  kw = Number((await db.execute("INSERT INTO users (email, name, role) VALUES ('kevin@teton.ai', 'Kevin Winn', 'rep') RETURNING id")).rows[0].id);
  const d = await createDeal(db, 'ABC Senior Living', { userId: kw });
  quoteId = d.quoteId;
  dealId = d.dealId;
  await db.execute({ sql: 'UPDATE deals SET owner_id = ? WHERE id = ?', args: [kw, dealId] });
  const ed = (await getQuoteEditor(db, quoteId))!;
  const base = ed.draft.communities[0];
  await saveDraft(db, quoteId, { ...ed.draft, communities: [{ ...base, id: 'c1', name: 'Jackson Creek', city: 'Overland Park', market: 'KS', ilBeds: 0, alBeds: 96, mcBeds: 41, snfBeds: 0 }] });
});
afterAll(() => {
  setMailer(null);
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('deal room only links', () => {
  it('shares the deal room with no saved version (pointing at the draft)', async () => {
    const s = await saveShareLink(db, quoteId, { content: 'room', emails: ['Dana Lee <dana@abc.com>'] }, kw);
    expect(s.content).toBe('room');
    const v = await db.execute({ sql: 'SELECT status FROM quote_versions WHERE id = ?', args: [s.versionId] });
    expect(v.rows[0].status).toBe('draft');
    l = (await linkByToken(db, s.token))!;
    expect(l.content).toBe('room');
  });

  it('still needs a saved version for the proposal', async () => {
    await expect(saveShareLink(db, quoteId, { content: 'both', versionId: l.versionId, emails: ['dana@abc.com'] }, kw)).rejects.toThrow(/Save a version/);
  });

  it('sends "Your deal room is ready", which starts off', async () => {
    await expect(sendShareEmails(db, quoteId, 'https://x.test', { id: kw })).rejects.toThrow(/Your deal room is ready/);
    await saveEmailSetting(db, 'room', kw, { enabled: true });
    const to = await sendShareEmails(db, quoteId, 'https://x.test', { id: kw });
    expect(to).toEqual(['dana@abc.com']);
    const m = sent[sent.length - 1];
    expect(m.subject).toBe('Kevin Winn shared your Teton deal room');
    expect(m.html).toContain('Your Teton deal room is ready');
    expect(m.text).toContain('Hey Dana - here’s everything for ABC Senior Living in one place');
  });

  it('renders the room email with the rep’s own opening line', () => {
    const e = roomEmail({ baseUrl: 'https://x', url: 'https://x/p/t', email: 'a@b.com', first: 'Sam', repName: 'Kevin Winn', dealName: 'ABC', intro: 'Hi {first name}!', resources: 1, people: 2, allowComments: false, verify: false, expiresOn: '2027-01-01' });
    expect(e.text.startsWith('Hi Sam!')).toBe(true);
    expect(e.text).toContain('1 resource · 2 people from Teton');
  });

  it('room email card: "Collaboration Room" with the proposal icon, and the template can change the title', () => {
    const base = { baseUrl: 'https://x', url: 'https://x/p/t', email: 'a@b.com', first: 'Sam', repName: 'Kevin Winn', dealName: 'ABC', resources: 1, people: 2, allowComments: false, verify: false, expiresOn: '2027-01-01' };
    const e = roomEmail(base);
    expect(e.html).toContain('ABC · Collaboration Room');
    expect(e.html).toContain('https://x/email-proposal.png');
    expect(e.html).not.toContain('· deal room');
    const custom = roomEmail({ ...base, t: { card: '{deal} workspace' } });
    expect(custom.html).toContain('ABC workspace');
    expect(custom.text).toContain('ABC workspace (1 resource · 2 people from Teton)');
    // The label above the heading: "Collaboration Room" by default, and the template can change it.
    expect(e.html).toContain('>Collaboration Room</td>');
    expect(roomEmail({ ...base, t: { eyebrow: '{deal} room' } }).html).toContain('>ABC room</td>');
  });
});

describe('requesting a proposal', () => {
  it('starts from the deal’s communities', async () => {
    const i = await proposalFormInfo(db, l);
    expect(i.communities).toEqual([{ id: 'c1', name: 'Jackson Creek', place: 'Overland Park, KS', beds: { al: 96, mc: 41, snf: 0, il: 0 } }]);
    expect(i.latest).toBeNull();
  });

  it('needs a product, and floor plans uploaded through the link', async () => {
    await expect(requestProposal(db, l, { email: 'dana@abc.com' }, { products: [] })).rejects.toThrow(/at least one product/);
    const fid = await saveBytes(db, dealId, { name: 'x.pdf', mime: 'application/pdf', data: new Uint8Array([1]) }, null);
    await expect(requestProposal(db, l, { email: 'dana@abc.com' }, { products: ['rm'], communities: [{ name: 'X', files: [{ id: fid, sig: 'nope' }] }] })).rejects.toThrow(/didn’t upload/);
  });

  it('saves the request without touching the deal, adds copies to the link, and tells the owner', async () => {
    const before = (await getQuoteEditor(db, quoteId))!.draft;
    const fid = await saveBytes(db, dealId, { name: 'Jackson Creek.pdf', mime: 'application/pdf', data: new Uint8Array([1, 2, 3]) }, null);
    const { payload } = await requestProposal(db, l, { email: 'dana@abc.com', name: 'Dana Lee' }, {
      products: ['rm', 'ecall', 'bogus'],
      nurseCall: 'Inovonics, about 8 years old',
      communities: [
        { id: 'c1', name: 'Jackson Creek', place: 'Overland Park, KS', beds: { al: 96, mc: 41 }, files: [{ id: fid, sig: fileSig(l.id, fid) }] },
        { id: null, name: 'Meadow Ridge', place: 'Lenexa, KS', beds: { al: 48 } },
        { name: '', files: [] },
      ],
      pricing: 'both',
      copies: [{ name: 'Sam Ortiz', title: 'CFO', email: 'Sam@ABC.com' }, { name: '', title: '', email: '' }],
      note: 'Budget is set in January.',
    });
    expect(payload.products).toEqual(['rm', 'ecall']);
    expect(payload.communities).toHaveLength(2);
    expect(payload.communities[0]).toMatchObject({ id: 'c1', changed: false, files: [{ id: fid, name: 'Jackson Creek.pdf', size: 3 }] });
    expect(payload.communities[1]).toMatchObject({ id: null, name: 'Meadow Ridge' });
    expect(payload.copies).toEqual([{ name: 'Sam Ortiz', title: 'CFO', email: 'sam@abc.com' }]);
    expect(summarizeRequest(payload)).toBe('Teton Resident Monitoring + Teton Nurse / E-Call · 2 communities (185 beds) with 1 floor plan · wants to compare both pricing structures');
    // Nothing on the deal changed.
    expect((await getQuoteEditor(db, quoteId))!.draft).toEqual(before);
    // Sam can open the link now, with deal room access.
    const link = (await linkByToken(db, l.token))!;
    expect(link.people.map((p) => p.email)).toContain('sam@abc.com');
    const ap = await db.execute({ sql: 'SELECT title, level FROM agreement_people WHERE deal_id = ? AND email = ?', args: [dealId, 'sam@abc.com'] });
    expect(ap.rows[0]).toMatchObject({ title: 'CFO', level: 'none' });
    const n = await prospectNotifications(db, kw, quoteId);
    expect(n[0]).toMatchObject({ kind: 'prospect_proposal', who: 'Dana Lee', body: 'Budget is set in January.' });
    const st = await dealProposalRequest(db, dealId);
    expect(st.open?.who).toBe('Dana Lee');
    expect(st.late).toBe(false);
    const e = proposalRequestEmail({ baseUrl: 'https://x', url: 'https://x/quotes/1', who: 'Dana Lee', first: 'Dana', dealName: 'ABC Senior Living', payload, summary: summarizeRequest(payload) });
    expect(e.subject).toBe('Dana Lee requested a proposal: ABC Senior Living');
    expect(e.text).toContain('Products: Teton Resident Monitoring, Teton Nurse / E-Call (current: Inovonics, about 8 years old)');
  });

  it('snoozes, is late after two days, and can be marked sent and undone', async () => {
    await proposalRequestAction(db, dealId, kw, 'snooze');
    expect((await dealProposalRequest(db, dealId)).snoozedUntil).not.toBeNull();
    const later = new Date(Date.now() + 3 * 86_400_000);
    expect((await dealProposalRequest(db, dealId, later)).late).toBe(true);
    await proposalRequestAction(db, dealId, kw, 'sent');
    expect((await dealProposalRequest(db, dealId)).open).toBeNull();
    await proposalRequestAction(db, dealId, kw, 'undo');
    expect((await dealProposalRequest(db, dealId)).open).not.toBeNull();
  });

  it('is done when the proposal goes on the link, and can’t be asked again there', async () => {
    const v = await saveVersion(db, quoteId, 'v1');
    const s = await saveShareLink(db, quoteId, { content: 'both', versionId: v.versionId, emails: ['dana@abc.com', 'sam@abc.com'] }, kw);
    expect(s.token).toBe(l.token);
    expect(s.content).toBe('both');
    const st = await dealProposalRequest(db, dealId);
    expect(st.open).toBeNull();
    expect(st.lastSent?.sentAt).not.toBeNull();
    const l2 = (await linkByToken(db, l.token))!;
    await expect(requestProposal(db, l2, { email: 'dana@abc.com' }, { products: ['rm'] })).rejects.toThrow(/already shared/);
    // And the proposal email goes from here on.
    const to = await sendShareEmails(db, quoteId, 'https://x.test', { id: kw }, ['dana@abc.com']);
    expect(to).toEqual(['dana@abc.com']);
    expect(sent[sent.length - 1].subject).toMatch(/shared a proposal with you/);
  });
});

describe('building before sharing', () => {
  it('makes a team-only link with nobody on it, whose expiry waits for the first email', async () => {
    const { ensureTeamLink, getDealShareLink, linkState: state } = await import('./shareLinks');
    const d = await createDeal(db, 'Team Only Living', { userId: kw });
    await db.execute({ sql: 'UPDATE deals SET owner_id = ? WHERE id = ?', args: [kw, d.dealId] });
    const l = await ensureTeamLink(db, d.quoteId, kw);
    expect(l).toMatchObject({ content: 'room', people: [], expiryDays: 30 });
    expect((await ensureTeamLink(db, d.quoteId, kw)).token).toBe(l.token);
    // Not counting down: still open long after the day it was made.
    const pub = (await linkByToken(db, l.token))!;
    expect(state(pub, '2099-01-01')).toBe('ok');
    // No one to email yet.
    await expect(sendShareEmails(db, d.quoteId, 'https://x.test', { id: kw })).rejects.toThrow(/Add someone/);
    // Change the length while it waits, then add someone and email them: the countdown starts that day.
    await saveShareLink(db, d.quoteId, { content: 'room', emails: [], expiryDays: 14 }, kw);
    expect((await getDealShareLink(db, d.quoteId))!.expiryDays).toBe(14);
    await saveShareLink(db, d.quoteId, { content: 'room', emails: ['pat@teamonly.com'], expiryDays: 14 }, kw);
    await sendShareEmails(db, d.quoteId, 'https://x.test', { id: kw });
    const after = (await getDealShareLink(db, d.quoteId))!;
    expect(after.expiryDays).toBeNull();
    const want = new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10);
    expect(after.expiresOn).toBe(want);
    // From now on it's a date, as before.
    await saveShareLink(db, d.quoteId, { content: 'room', emails: ['pat@teamonly.com'], expiryDays: 60, expiresOn: want }, kw);
    expect((await getDealShareLink(db, d.quoteId))!).toMatchObject({ expiryDays: null, expiresOn: want });
  });
});
