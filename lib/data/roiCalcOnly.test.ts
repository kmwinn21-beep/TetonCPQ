import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, getVersion, saveDraft, saveVersion } from './quotes';
import { getDealShareLink, linkByToken, linkTitle, prospectNotifications, saveShareLink, shareChoice } from './shareLinks';
import { listResources, roomForLink } from './dealRooms';
import { addCalcPerson, calcForLink, calcShareState, calcUsage, numbersFor, saveNumbers } from './roiCalc';
import { baseValues } from '@/lib/roiCalc/calc';

let db: Client;
let dir: string;
let quoteId: number;
let dealId: number;
let versionId: number;
let kw: number;
let token: string;
const dana = { email: 'dana@abc.com' };
const link = async () => (await linkByToken(db, token))!;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-calc-only-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  kw = Number((await db.execute("INSERT INTO users (email, name, role) VALUES ('kevin@teton.ai', 'Kevin Winn', 'rep') RETURNING id")).rows[0].id);
  const d = await createDeal(db, 'ABC Senior Living', { userId: kw });
  quoteId = d.quoteId;
  dealId = d.dealId;
  await db.execute({ sql: 'UPDATE deals SET owner_id = ? WHERE id = ?', args: [kw, dealId] });
  versionId = (await saveVersion(db, quoteId, 'one')).versionId;
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('ROI calculator only links', () => {
  it('needs a saved version, adds the calculator card, and hides the proposal', async () => {
    const draft = (await db.execute({ sql: "SELECT id FROM quote_versions WHERE quote_id = ? AND status = 'draft'", args: [quoteId] })).rows[0];
    if (draft) await expect(saveShareLink(db, quoteId, { content: 'calc', versionId: Number(draft.id), emails: [] }, kw)).rejects.toThrow(/saved versions/);
    const s = await saveShareLink(db, quoteId, { content: 'calc', versionId, emails: ['Dana Lee <dana@abc.com>'], calcEdit: true, calcAddPeople: true }, kw);
    token = s.token;
    expect(s).toMatchObject({ content: 'room', calcOnly: true, calcShared: true, calcEdit: true, calcAddPeople: true });
    expect(shareChoice(s)).toBe('calc');
    expect(linkTitle(s, 'ABC')).toBe('ABC ROI calculator');
    expect((await listResources(db, dealId)).filter((r) => r.kind === 'calculator')).toHaveLength(1);
    const c = (await calcForLink(db, await link(), dana))!;
    expect(c.canEdit).toBe(true);
    expect(c.card.kind).toBe('calculator');
  });

  it('read only when they may not change numbers', async () => {
    await saveShareLink(db, quoteId, { content: 'calc', versionId, emails: ['Dana Lee <dana@abc.com>'], calcEdit: false }, kw);
    const l = await link();
    expect((await calcForLink(db, l, dana))!.canEdit).toBe(false);
    await expect(saveNumbers(db, l, dana, { wage: 30 })).rejects.toThrow(/can’t be changed/);
    await saveShareLink(db, quoteId, { content: 'calc', versionId, emails: ['Dana Lee <dana@abc.com>'], calcEdit: true }, kw);
  });

  it('lets someone on the link add a colleague from Teton’s case or a copy of their numbers, and tells the owner', async () => {
    const l = await link();
    const base = baseValues((await getVersion(db, versionId))!.inputs);
    await saveNumbers(db, l, dana, { wage: base.wage + 3, occupancy: 0.8 });
    const st0 = await calcShareState(db, l, dana);
    expect(st0).toMatchObject({ canAdd: true, myChanges: 2 });
    await expect(addCalcPerson(db, l, dana, { name: '', email: 'x@abc.com' })).rejects.toThrow(/name/);
    await expect(addCalcPerson(db, l, dana, { name: 'Dana', email: 'dana@abc.com' })).rejects.toThrow(/already/);
    await expect(addCalcPerson(db, l, dana, { name: 'Boss', email: 'kevin@teton.ai' })).rejects.toThrow(/already/);
    const st = await addCalcPerson(db, l, dana, { name: 'Riley Chen', email: 'Riley@ABC.com', startFrom: 'copy' });
    expect(st.people.find((p) => p.email === 'riley@abc.com')).toMatchObject({ name: 'Riley Chen', addedBy: 'you' });
    expect(await numbersFor(db, dealId, 'riley@abc.com', false)).toEqual(await numbersFor(db, dealId, dana.email, false));
    await addCalcPerson(db, await link(), dana, { name: 'Jordan Park', email: 'jordan@abc.com', startFrom: 'teton' });
    expect(await numbersFor(db, dealId, 'jordan@abc.com', false)).toEqual({});
    // Riley sees who added them; the rep's list keeps the tag.
    const riley = await calcShareState(db, await link(), { email: 'riley@abc.com' });
    expect(riley.people.find((p) => p.email === 'jordan@abc.com')!.addedBy).toBe('Dana Lee');
    const rep = (await getDealShareLink(db, quoteId))!;
    expect(rep.people.find((p) => p.email === 'riley@abc.com')).toMatchObject({ addedBy: 'dana@abc.com', addedByName: 'Dana Lee', startFrom: 'copy' });
    const n = (await prospectNotifications(db, kw, quoteId)).filter((x) => x.kind === 'prospect_calc_add');
    expect(n.map((x) => [x.who, x.added?.name, x.added?.copy])).toEqual([
      ['Dana Lee', 'Jordan Park', false],
      ['Dana Lee', 'Riley Chen', true],
    ]);
    expect((await calcUsage(db, quoteId))!.people.find((p) => p.email === 'riley@abc.com')).toMatchObject({ addedBy: 'Dana Lee', startFrom: 'copy' });
  });

  it('the rep can turn adding off, and the team can’t add from the link', async () => {
    await saveShareLink(db, quoteId, { content: 'calc', versionId, emails: (await link()).people, calcAddPeople: false }, kw);
    await expect(addCalcPerson(db, await link(), dana, { name: 'Sam', email: 'sam@abc.com' })).rejects.toThrow(/can’t add/);
    await expect(addCalcPerson(db, await link(), { email: 'kevin@teton.ai', team: true }, { name: 'Sam', email: 'sam@abc.com' })).rejects.toThrow(/Share dialog/);
  });

  it('follows the deal’s active version: a new saved version updates the calculator', async () => {
    const l0 = await link();
    const pinned = l0.versionId;
    const d = (await db.execute({ sql: "SELECT id FROM quote_versions WHERE quote_id = ? AND status = 'draft'", args: [quoteId] })).rows[0];
    const draft = (await getVersion(db, Number(d.id)))!.inputs;
    const rc = draft.roiCase;
    const tech = draft.caseMetrics[rc].techReplacement === 0.2 ? 0.3 : 0.2;
    await saveDraft(db, quoteId, { ...draft, customizeCaseMetrics: true, caseMetrics: { ...draft.caseMetrics, [rc]: { ...draft.caseMetrics[rc], techReplacement: tech } } });
    const v2 = (await saveVersion(db, quoteId, 'two')).versionId;
    const l = await link();
    expect(l.versionId).toBe(pinned);
    expect((await getDealShareLink(db, quoteId))!.activeVersionNo).toBe((await getVersion(db, v2))!.versionNo);
    const c = (await calcForLink(db, l, dana))!;
    expect(c.draft.caseMetrics[rc].techReplacement).toBe(tech);
    expect((await calcUsage(db, quoteId))!.versionId).toBe(v2);
  });

  it('moving on to the deal room keeps the link, the people, their numbers and the calculator', async () => {
    const before = await link();
    const s = await saveShareLink(db, quoteId, { content: 'room', versionId: before.versionId, emails: before.people }, kw);
    expect(s.token).toBe(token);
    expect(s).toMatchObject({ content: 'room', calcOnly: false, calcShared: true });
    expect(s.people.map((p) => p.email)).toEqual(before.people.map((p) => p.email));
    const l = await link();
    expect(await calcForLink(db, l, dana)).not.toBeNull();
    expect((await roomForLink(db, l, null, { calc: true }))!.resources.some((r) => r.kind === 'calculator')).toBe(true);
    expect(Object.keys(await numbersFor(db, dealId, dana.email, false))).toHaveLength(2);
    // Adding people is for the calculator-only link.
    expect((await calcShareState(db, l, dana)).canAdd).toBe(false);
  });
});
