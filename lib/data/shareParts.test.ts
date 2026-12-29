import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, saveVersion } from './quotes';
import { choiceParts, linkByToken, linkTitle, parseParts, partsList, saveShareLink } from './shareLinks';
import { listResources, roomForLink } from './dealRooms';
import { calcForLink } from './roiCalc';
import { matrixForLink } from './decisionMatrix';

let db: Client;
let dir: string;
let quoteId: number;
let dealId: number;
let versionId: number;
let rep: number;
let token: string;
const riley = { email: 'riley@abc.com' };
const link = async () => (await linkByToken(db, token))!;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-share-parts-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  rep = Number((await db.execute("INSERT INTO users (email, name, role) VALUES ('dana@example.com', 'Dana Lee', 'rep') RETURNING id")).rows[0].id);
  const d = await createDeal(db, 'Maple Grove', { userId: rep });
  quoteId = d.quoteId;
  dealId = d.dealId;
  await db.execute({ sql: 'UPDATE deals SET owner_id = ? WHERE id = ?', args: [rep, dealId] });
  versionId = (await saveVersion(db, quoteId, 'one')).versionId;
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('parts', () => {
  it('parses ticks from a list or a string, and an older choice', () => {
    expect(parseParts(['proposal', 'calc', 'nope'])).toEqual({ proposal: true, room: false, calc: true, matrix: false });
    expect(parseParts('room,matrix')).toEqual({ proposal: false, room: true, calc: false, matrix: true });
    expect(parseParts([])).toBeNull();
    expect(parseParts('x')).toBeNull();
    expect(partsList(choiceParts('both'))).toEqual(['proposal', 'room']);
    expect(partsList(choiceParts('calc'))).toEqual(['calc']);
  });
});

describe('ticked share links', () => {
  it('needs at least one tick', async () => {
    await expect(saveShareLink(db, quoteId, { parts: [], versionId, emails: [] }, rep)).rejects.toThrow(/at least one/);
  });

  it('shares the proposal, calculator and matrix, without the deal room', async () => {
    const s = await saveShareLink(db, quoteId, { parts: ['proposal', 'calc', 'matrix'], versionId, emails: ['Riley Chen <riley@abc.com>'] }, rep);
    token = s.token;
    expect(s).toMatchObject({ content: 'both', calcOnly: false, matrixOnly: false, calcShared: true, partsSet: true, parts: { proposal: true, room: false, calc: true, matrix: true } });
    // Both cards exist now (the calculator and the matrix are what their tabs open).
    const kinds = (await listResources(db, dealId)).map((r) => r.kind);
    expect(kinds).toContain('calculator');
    expect(kinds).toContain('matrix');
    const l = await link();
    expect(await calcForLink(db, l, riley)).not.toBeNull();
    expect(await matrixForLink(db, l, riley)).not.toBeNull();
    // A link with the proposal still emails (it counts down from the first one).
    expect(l.expiryDays).not.toBeNull();
  });

  it('keeps an unticked calculator and matrix off the link, even with their cards in the deal room', async () => {
    const s = await saveShareLink(db, quoteId, { parts: ['proposal', 'room'], versionId, emails: ['riley@abc.com'] }, rep);
    expect(s.parts).toEqual({ proposal: true, room: true, calc: false, matrix: false });
    expect(s.calcShared).toBe(false);
    const l = await link();
    expect(await calcForLink(db, l, riley)).toBeNull();
    expect(await matrixForLink(db, l, riley)).toBeNull();
    const room = await roomForLink(db, l, null, { calc: false });
    expect(room?.resources.some((r) => r.kind === 'matrix' || r.kind === 'calculator')).toBe(false);
  });

  it('opens straight on one ticked card, and treats the calculator and matrix together as no-email', async () => {
    const one = await saveShareLink(db, quoteId, { parts: ['matrix'], versionId, emails: ['riley@abc.com'] }, rep);
    expect(one).toMatchObject({ content: 'room', matrixOnly: true, calcOnly: false });
    expect(linkTitle(one, 'Maple Grove')).toBe('Maple Grove vendor decision matrix');
    const two = await saveShareLink(db, quoteId, { parts: ['calc', 'matrix'], versionId, emails: ['riley@abc.com'] }, rep);
    expect(two).toMatchObject({ content: 'room', matrixOnly: false, calcOnly: false, parts: { proposal: false, room: false, calc: true, matrix: true } });
    expect(linkTitle(two, 'Maple Grove')).toBe('Maple Grove ROI calculator and decision matrix');
    const l = await link();
    expect(await calcForLink(db, l, riley)).not.toBeNull();
    expect(await matrixForLink(db, l, riley)).not.toBeNull();
  });

  it('an older choice goes back to the old rules (no ticks stored)', async () => {
    const s = await saveShareLink(db, quoteId, { content: 'both', versionId, emails: ['riley@abc.com'] }, rep);
    expect(s.partsSet).toBe(false);
    // Its parts are worked out from the deal room's cards: both cards are there and visible.
    expect(s.parts).toEqual({ proposal: true, room: true, calc: true, matrix: true });
  });
});
