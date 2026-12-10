import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, saveVersion } from './quotes';
import { linkByToken, saveShareLink, type PublicLink } from './shareLinks';
import { addResource, roomForLink, updateResource } from './dealRooms';
import { matrixForLink, matrixForRep, saveMine, saveSetup } from './decisionMatrix';
import { blankSetup, totals, type MxSetup } from '@/lib/matrix/model';

let db: Client;
let dir: string;
let quoteId: number;
let kw: number;
let l: PublicLink;
const dana = { email: 'dana@abc.com' };
const maria = { email: 'maria@abc.com' };
const jordan = { email: 'jordan@abc.com' };

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-matrix-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  kw = Number((await db.execute("INSERT INTO users (email, name, role) VALUES ('rep@teton.ai', 'Riley Chen', 'rep') RETURNING id")).rows[0].id);
  const d = await createDeal(db, 'ABC Senior Living', { userId: kw });
  quoteId = d.quoteId;
  await db.execute({ sql: 'UPDATE deals SET owner_id = ? WHERE id = ?', args: [kw, d.dealId] });
  const v = await saveVersion(db, quoteId, 'one');
  const s = await saveShareLink(db, quoteId, { versionId: v.versionId, emails: ['Dana Lee <dana@abc.com>', 'Maria Santos <maria@abc.com>', 'Jordan Park <jordan@abc.com>'] }, kw);
  l = (await linkByToken(db, s.token))!;
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('vendor decision matrix', () => {
  let setup: MxSetup;

  it('is added from the menu, one a room, and shows on the link', async () => {
    expect(await matrixForLink(db, l, dana)).toBeNull();
    const c = await addResource(db, quoteId, { kind: 'matrix' }, kw);
    expect(c).toMatchObject({ kind: 'matrix', title: 'Vendor decision matrix' });
    await expect(addResource(db, quoteId, { kind: 'matrix' }, kw)).rejects.toThrow('already has a decision matrix');
    expect((await roomForLink(db, l, null))!.resources.some((r) => r.kind === 'matrix')).toBe(true);
  });

  it('starts from the workbook criteria, with everyone on the link scoring', async () => {
    const m = (await matrixForLink(db, l, dana))!;
    expect(m.rep).toBe(false);
    expect(m.setup.org).toBe('ABC Senior Living');
    expect(m.setup.cats).toHaveLength(7);
    expect(m.setup.cats.reduce((a, c) => a + c.rows.length, 0)).toBe(114);
    expect(m.people.map((p) => p.name)).toEqual(['Dana Lee', 'Maria Santos', 'Jordan Park']);
    expect(m.people.find((p) => p.me)?.name).toBe('Dana Lee');
    expect(JSON.stringify(m)).not.toContain('@abc.com');
  });

  it('saves the shared setup and each person’s scores (only real criteria and vendors, 0–5)', async () => {
    const s0 = blankSetup('ABC Senior Living');
    s0.vendors[1].name = 'Vendor Alpha';
    s0.vendors[2].name = 'Vendor Beta';
    setup = await saveSetup(db, l, maria, s0);
    expect(setup.vendors.map((v) => v.name)).toEqual(['Current state', 'Vendor Alpha', 'Vendor Beta', '']);
    const r0 = setup.cats[0].rows[0].id;
    const r1 = setup.cats[0].rows[1].id;
    const [cs, a, b] = setup.vendors.map((v) => v.id);
    const kept = await saveMine(db, l, dana, { scores: { [r0]: { [a]: 5, [b]: 1, [cs]: 7 }, [r1]: { [a]: 2.5 }, nope: { [a]: 3 } } });
    expect(kept.scores).toEqual({ [r0]: { [a]: 5, [b]: 1 } });
    // Nothing goes to Teton until they choose to share.
    expect(kept.share).toBe('hidden');
    // The retired "full scores" choice comes through as anonymized.
    await saveMine(db, l, dana, { share: 'full' });
    await saveMine(db, l, maria, { scores: { [r0]: { [a]: 2, [b]: 4 } }, share: 'anon' });
    await saveMine(db, l, jordan, { scores: { [r0]: { [a]: 4, [b]: 4 } }, share: 'hidden' });
    const m = (await matrixForLink(db, l, maria))!;
    expect(m.setup.vendors[1].name).toBe('Vendor Alpha');
    expect(m.people.map((p) => p.share)).toEqual(['anon', 'anon', 'hidden']);
    // The team sees everyone's scores, whatever they chose for Teton.
    expect(m.people[2].scores[r0]).toEqual({ [a]: 4, [b]: 4 });
  });

  it('Teton never gets hidden scores, names of anonymized people, vendor names once anyone anonymizes, or notes', async () => {
    const r0 = setup.cats[0].rows[0].id;
    await saveSetup(db, l, dana, { ...setup, cats: setup.cats.map((c, i) => (i ? c : { ...c, notes: 'Alpha demoed well' })) });
    const rep = (await matrixForRep(db, quoteId))!;
    expect(rep.rep).toBe(true);
    expect(rep.masked).toBe(true);
    const text = JSON.stringify(rep);
    for (const secret of ['Vendor Alpha', 'Vendor Beta', 'Dana', 'Maria', 'Jordan', 'Alpha demoed well', '@abc.com']) expect(text).not.toContain(secret);
    expect(rep.people.map((p) => p.name)).toEqual(['Evaluator 1', 'Evaluator 2', 'Private']);
    expect(rep.people[2]).toMatchObject({ hidden: true, scores: {} });
    expect(rep.people[1].scores[r0]).toBeTruthy();
    expect(rep.setup.vendors.filter((v) => !v.base).map((v) => v.name).sort()).toEqual(['Vendor 1', 'Vendor 2', 'Vendor 3']);
    // Same through the link for Teton's own people.
    expect((await matrixForLink(db, l, { email: 'rep@teton.ai', team: true }))!.masked).toBe(true);
    await expect(saveMine(db, l, { email: 'rep@teton.ai', team: true }, { scores: {} })).rejects.toThrow('Only the prospect');
  });

  it('with everyone private, Teton sees vendor names but no scores; the combined score leaves hidden people out', async () => {
    await saveMine(db, l, dana, { share: 'hidden' });
    await saveMine(db, l, maria, { share: 'hidden' });
    const priv = (await matrixForRep(db, quoteId))!;
    expect(priv.masked).toBe(false);
    expect(priv.setup.vendors[1].name).toBe('Vendor Alpha');
    expect(priv.setup.cats[0].notes).toBe('Alpha demoed well');
    expect(priv.people.every((p) => p.hidden)).toBe(true);
    await saveMine(db, l, dana, { share: 'anon' });
    await saveMine(db, l, maria, { share: 'anon' });
    const rep = (await matrixForRep(db, quoteId))!;
    const a = rep.setup.vendors.find((v) => v.id === priv.setup.vendors[1].id)!.id;
    const r0 = rep.setup.cats[0].rows[0];
    // Dana 5 and Maria 2 (Jordan's 4 is hidden): 3.5 average on a weight-5 criterion, category weight 10.
    const T = totals(rep.setup, rep.people, 'all');
    expect(T.cs[0].per[a].pts).toBeCloseTo(r0.w * 3.5);
  });

  it('a hidden card is gone from the link', async () => {
    const card = (await roomForLink(db, l, null))!.resources.find((r) => r.kind === 'matrix')!;
    await updateResource(db, quoteId, card.id, { hidden: true });
    expect(await matrixForLink(db, l, dana)).toBeNull();
    await expect(saveMine(db, l, dana, { scores: {} })).rejects.toThrow('isn’t available');
  });
});
