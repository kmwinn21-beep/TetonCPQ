import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from './quotes';
import { getDealShareLink, linkByToken, linkTitle, prospectNotifications, saveShareLink, shareChoice } from './shareLinks';
import { listResources } from './dealRooms';
import { addMatrixPerson, matrixForLink, matrixForRep, matrixStartState, matrixTeam, saveMine, saveSetup, setupFor } from './decisionMatrix';
import { progress, startingSetup } from '@/lib/matrix/model';

let db: Client;
let dir: string;
let quoteId: number;
let dealId: number;
let kw: number;
let token: string;
const jamie = { email: 'jamie@abc.com' };
const link = async () => (await linkByToken(db, token))!;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-matrix-only-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  kw = Number((await db.execute("INSERT INTO users (email, name, role) VALUES ('dana@teton.ai', 'Dana Lee', 'rep') RETURNING id")).rows[0].id);
  const d = await createDeal(db, 'ABC Senior Living', { userId: kw });
  quoteId = d.quoteId;
  dealId = d.dealId;
  await db.execute({ sql: 'UPDATE deals SET owner_id = ? WHERE id = ?', args: [kw, dealId] });
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('starting setup', () => {
  it('lists the rep’s vendors after Current state, padded to three, standard or blank criteria', () => {
    const s = startingSetup('ABC', { vendors: [' Inspiren ', 'inspiren', 'Current state', '', 'SafelyYou'] });
    expect(s.vendors.map((v) => v.name)).toEqual(['Current state', 'Inspiren', 'SafelyYou', '']);
    expect(new Set(s.vendors.map((v) => v.id)).size).toBe(4);
    expect(s.cats.length).toBeGreaterThan(1);
    const b = startingSetup('ABC', { blank: true, vendors: 'nope' });
    expect(b.vendors).toHaveLength(4);
    expect(b.cats).toHaveLength(1);
    expect(b.cats[0].rows).toHaveLength(1);
  });
});

describe('decision matrix only links', () => {
  it('needs no version, adds the matrix card, and starts where the rep chose', async () => {
    expect((await matrixStartState(db, quoteId)).started).toBe(false);
    const s = await saveShareLink(db, quoteId, { content: 'matrix', emails: ['Jamie Kim <jamie@abc.com>'], matrixAddPeople: true, matrixStart: { vendors: ['Teton', 'Inspiren'] } }, kw);
    token = s.token;
    expect(s).toMatchObject({ content: 'room', matrixOnly: true, matrixAddPeople: true });
    expect(shareChoice(s)).toBe('matrix');
    expect(linkTitle(s, 'ABC')).toBe('ABC vendor decision matrix');
    expect((await listResources(db, dealId)).filter((r) => r.kind === 'matrix')).toHaveLength(1);
    const setup = await setupFor(db, dealId);
    expect(setup.vendors.map((v) => v.name)).toEqual(['Current state', 'Teton', 'Inspiren', '']);
    // Not yet the prospect's: the rep can still change where it starts.
    expect(await matrixStartState(db, quoteId)).toMatchObject({ started: false, vendors: 2, names: ['Teton', 'Inspiren'], blank: false });
    await saveShareLink(db, quoteId, { content: 'matrix', emails: ['Jamie Kim <jamie@abc.com>'], matrixStart: { vendors: ['SafelyYou'] } }, kw);
    expect((await matrixForLink(db, await link(), jamie))!.setup.vendors.map((v) => v.name)).toEqual(['Current state', 'Teton', 'Inspiren', '']);
  });

  it('once their team saves the setup, the rep’s starting point no longer applies', async () => {
    const l = await link();
    const s = await setupFor(db, dealId);
    await saveSetup(db, l, jamie, { ...s, vendors: s.vendors.map((v, i) => (i === 3 ? { ...v, name: 'Vayyar' } : v)) });
    expect(await matrixStartState(db, quoteId)).toMatchObject({ started: true, vendors: 3 });
  });

  it('lets the team add teammates with a role, tells the owner, and keeps progress from Teton', async () => {
    const l = await link();
    const t0 = await matrixTeam(db, l, jamie);
    expect(t0).toMatchObject({ canAdd: true, ownerName: 'Dana Lee' });
    await expect(addMatrixPerson(db, l, jamie, { name: '', email: 'x@abc.com' })).rejects.toThrow(/name/);
    await expect(addMatrixPerson(db, l, jamie, { name: 'Jamie', email: 'JAMIE@abc.com' })).rejects.toThrow(/already/);
    await expect(addMatrixPerson(db, l, jamie, { name: 'Dana', email: 'dana@teton.ai' })).rejects.toThrow(/already/);
    const t = await addMatrixPerson(db, l, jamie, { name: 'Jordan Park', email: 'jordan@abc.com', role: 'Director of Nursing' });
    expect(t.people.find((p) => p.email === 'jordan@abc.com')).toMatchObject({ role: 'Director of Nursing', addedBy: 'you', done: 0 });
    expect((await matrixTeam(db, await link(), { email: 'jordan@abc.com' })).people.find((p) => p.email === 'jordan@abc.com')!.addedBy).toBe('Jamie Kim');
    const rep = await matrixTeam(db, await link(), { email: 'dana@teton.ai', team: true });
    expect(rep.canAdd).toBe(false);
    expect(rep.people.every((p) => p.done == null)).toBe(true);
    await expect(addMatrixPerson(db, await link(), { email: 'dana@teton.ai', team: true }, { name: 'X', email: 'x@abc.com' })).rejects.toThrow(/Share dialog/);
    const n = await prospectNotifications(db, kw, quoteId);
    expect(n.find((x) => x.kind === 'prospect_matrix_add')).toMatchObject({ who: 'Jamie Kim', added: { name: 'Jordan Park', email: 'jordan@abc.com' } });
    // The rep's list shows who added them.
    expect((await getDealShareLink(db, quoteId))!.people.find((p) => p.email === 'jordan@abc.com')).toMatchObject({ addedBy: 'jamie@abc.com', role: 'Director of Nursing' });
  });

  it('can be shut off for adding people', async () => {
    await saveShareLink(db, quoteId, { content: 'matrix', emails: ['Jamie Kim <jamie@abc.com>', 'Jordan Park <jordan@abc.com>'], matrixAddPeople: false }, kw);
    const l = await link();
    expect(l.matrixAddPeople).toBe(false);
    expect((await matrixTeam(db, l, jamie)).canAdd).toBe(false);
    await expect(addMatrixPerson(db, l, jamie, { name: 'Maria Santos', email: 'maria@abc.com' })).rejects.toThrow(/can’t add/);
  });

  it('“finished scoring” follows each person’s privacy, and private is the default', async () => {
    const l = await link();
    const setup = await setupFor(db, dealId);
    const all = () => {
      const sc: Record<string, Record<string, number>> = {};
      for (const c of setup.cats) for (const r of c.rows) sc[r.id] = Object.fromEntries(setup.vendors.filter((v) => v.base || v.name).map((v) => [v.id, 3]));
      return sc;
    };
    const mine = await saveMine(db, l, jamie, { scores: all() });
    expect(mine.share).toBe('hidden');
    const p = (await matrixForLink(db, l, jamie))!.people.find((x) => x.me)!;
    expect(progress(setup, p).done).toBe(progress(setup, p).need);
    // Private: no notification, and nothing for the rep.
    const done = async () => (await prospectNotifications(db, kw, quoteId)).filter((x) => x.kind === 'prospect_matrix_done');
    expect(await done()).toHaveLength(0);
    expect((await matrixForRep(db, quoteId))!.people.find((x) => x.hidden)).toBeTruthy();
    // Jordan finishes anonymized: "Evaluator 2", no email.
    await saveMine(db, l, { email: 'jordan@abc.com' }, { scores: all(), share: 'anon' });
    expect(await done()).toEqual([expect.objectContaining({ who: 'Evaluator 2', email: '' })]);
    // Even the retired "full scores" choice never names them.
    await saveMine(db, l, { email: 'jordan@abc.com' }, { share: 'full' });
    expect((await done())[0]).toMatchObject({ who: 'Evaluator 2', email: '' });
  });
});
