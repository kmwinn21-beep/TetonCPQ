import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, getVersion, saveVersion } from './quotes';
import { linkByToken, prospectNotifications, saveShareLink, type PublicLink } from './shareLinks';
import { addResource, deleteResource, logEvent, roomForLink, updateResource } from './dealRooms';
import { calcAddBlocker, calcChoice, calcCommunities, calcForLink, calcUsage, numbersFor, saveNumbers } from './roiCalc';
import { baseValues } from '@/lib/roiCalc/calc';

let db: Client;
let dir: string;
let quoteId: number;
let dealId: number;
let kw: number;
let l: PublicLink;
const dana = { email: 'dana@abc.com' };

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-calc-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  kw = Number((await db.execute("INSERT INTO users (email, name, role) VALUES ('kevin@teton.ai', 'Kevin Winn', 'rep') RETURNING id")).rows[0].id);
  const d = await createDeal(db, 'ABC Senior Living', { userId: kw });
  quoteId = d.quoteId;
  dealId = d.dealId;
  await db.execute({ sql: 'UPDATE deals SET owner_id = ? WHERE id = ?', args: [kw, dealId] });
  const v = await saveVersion(db, quoteId, 'one');
  const s = await saveShareLink(db, quoteId, { versionId: v.versionId, emails: ['Dana Lee <dana@abc.com>', 'Maria Santos <maria@abc.com>'] }, kw);
  l = (await linkByToken(db, s.token))!;
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('ROI calculator in the deal room', () => {
  let cardId: number;

  it('is added from the menu, one a room, with settings off-lock and notify on', async () => {
    expect(await calcAddBlocker(db, quoteId)).toBeNull();
    expect(await calcForLink(db, l, dana)).toBeNull();
    const c = await addResource(db, quoteId, { kind: 'calculator' }, kw);
    cardId = c.id;
    expect(c).toMatchObject({ kind: 'calculator', title: 'Your numbers', sectionId: 'docs', calc: { lockPerf: false, notify: true } });
    await expect(addResource(db, quoteId, { kind: 'calculator' }, kw)).rejects.toThrow('already has an ROI calculator');
    expect(await calcAddBlocker(db, quoteId)).toMatch(/already has/);
    expect((await roomForLink(db, l, null, { calc: true }))!.resources.some((r) => r.kind === 'calculator')).toBe(true);
    expect((await roomForLink(db, l, null))!.resources.some((r) => r.kind === 'calculator')).toBe(false);
  });

  it('saves each person’s changes only, in range, and tells the owner once a visit', async () => {
    const v = (await getVersion(db, l.versionId))!;
    const base = baseValues(v.inputs);
    const kept = await saveNumbers(db, l, dana, { wage: base.wage + 2, shift: base.shift, occupancy: 5, bogus: 1 });
    expect(kept).toEqual({ wage: base.wage + 2, occupancy: 1 });
    expect(await numbersFor(db, dealId, 'Dana@ABC.com', false)).toEqual(kept);
    // Another save in the same visit: still one notification, with the new count.
    await saveNumbers(db, l, dana, { wage: base.wage + 2, occupancy: 0.8, fallRed: 0.1 });
    const n = (await prospectNotifications(db, kw, quoteId)).filter((x) => x.kind === 'prospect_calc');
    expect(n).toHaveLength(1);
    expect(n[0]).toMatchObject({ who: 'Dana Lee', email: 'dana@abc.com', changed: 3 });
    // Maria hasn't changed anything: nothing for her.
    await saveNumbers(db, l, { email: 'maria@abc.com' }, {});
    expect((await prospectNotifications(db, kw, quoteId)).filter((x) => x.kind === 'prospect_calc')).toHaveLength(1);
  });

  it('locking Teton’s numbers puts theirs back to Teton’s case', async () => {
    await updateResource(db, quoteId, cardId, { calc: { lockPerf: true } });
    const c = (await calcForLink(db, l, dana))!;
    expect(c.lockPerf).toBe(true);
    expect(await numbersFor(db, dealId, dana.email, true)).not.toHaveProperty('fallRed');
    const kept = await saveNumbers(db, l, dana, { fallRed: 0.2, wage: 30 });
    expect(kept).toEqual({ wage: 30 });
    await updateResource(db, quoteId, cardId, { calc: { lockPerf: false, notify: false } });
  });

  it('keeps its own community choice, separate from the proposal', async () => {
    expect(await calcChoice(db, quoteId)).toEqual({ comms: null, line: true, out: [], prodSwitch: true });
    const ids = (await calcCommunities(db, quoteId)).map((c) => c.id);
    expect(ids.length).toBeGreaterThan(0);
    const r = await updateResource(db, quoteId, cardId, { calc: { comms: [ids[0], ids[0], 'bad id!', 7], commsLine: false } });
    expect(r.calc).toMatchObject({ lockPerf: false, notify: false, comms: [ids[0]], commsLine: false });
    expect(await calcChoice(db, quoteId)).toEqual({ comms: [ids[0]], line: false, out: [], prodSwitch: true });
    // Other settings leave it alone; [] and a true line put it back to every community, named.
    expect((await updateResource(db, quoteId, cardId, { calc: { notify: false } })).calc?.comms).toEqual([ids[0]]);
    const back = await updateResource(db, quoteId, cardId, { calc: { comms: [], commsLine: true } });
    expect(back.calc).toEqual({ lockPerf: false, notify: false });
    expect(await calcChoice(db, quoteId)).toEqual({ comms: null, line: true, out: [], prodSwitch: true });
  });

  it('keeps its own product choice: products left out and whether the prospect can turn them on and off', async () => {
    const r = await updateResource(db, quoteId, cardId, { calc: { prodOut: ['ecall', 'ecall', 'monitoring', 'x'], prodSwitch: false } });
    expect(r.calc).toMatchObject({ prodOut: ['ecall'], prodSwitch: false });
    expect(await calcChoice(db, quoteId)).toMatchObject({ out: ['ecall'], prodSwitch: false });
    // Other settings leave it alone; [] and true put it back.
    expect((await updateResource(db, quoteId, cardId, { calc: { notify: false } })).calc?.prodOut).toEqual(['ecall']);
    const back = await updateResource(db, quoteId, cardId, { calc: { prodOut: [], prodSwitch: true } });
    expect(back.calc).toEqual({ lockPerf: false, notify: false });
  });

  it('shows the team who opened it and their numbers; the team’s own looks aren’t saved', async () => {
    await logEvent(db, l, 'maria@abc.com', { target: 'item', resourceId: cardId, kind: 'open' });
    await logEvent(db, l, 'maria@abc.com', { target: 'item', resourceId: cardId, kind: 'time', value: 40 });
    expect(await saveNumbers(db, l, { email: 'kevin@teton.ai', team: true }, { wage: 31 })).toEqual({ wage: 31 });
    const u = (await calcUsage(db, quoteId))!;
    expect(u.unavailable).toBeNull();
    expect(u.draft).not.toBeNull();
    expect(u.people.map((p) => p.email).sort()).toEqual(['dana@abc.com', 'maria@abc.com']);
    const m = u.people.find((p) => p.email === 'maria@abc.com')!;
    expect(m).toMatchObject({ name: 'Maria Santos', opens: 1, time: 40, changedAt: null, overrides: {} });
    expect(u.people.find((p) => p.email === 'dana@abc.com')!.overrides).toEqual({ wage: 30 });
  });

  it('isn’t on a deal-room-only link, and goes once the card is deleted', async () => {
    expect(await calcForLink(db, { ...l, content: 'room' }, dana)).toBeNull();
    await deleteResource(db, quoteId, cardId);
    expect(await calcForLink(db, l, dana)).toBeNull();
    expect(await calcUsage(db, quoteId)).toBeNull();
    expect(await calcAddBlocker(db, quoteId)).toBeNull();
  });
});
