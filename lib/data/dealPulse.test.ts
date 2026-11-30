import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal, listDeals, saveVersion } from './quotes';
import { addProspectComment, linkByToken, recordOpen, saveShareLink, type PublicLink } from './shareLinks';
import { logEvent } from './dealRooms';
import { dealsPulse, initialsOf, shortName } from './dealPulse';

let db: Client;
let dir: string;
let kw: number;
let quoteId: number;
let l: PublicLink;

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-pulse-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  kw = Number((await db.execute("INSERT INTO users (email, name, role) VALUES ('kevin@teton.ai', 'Kevin Winn', 'rep') RETURNING id")).rows[0].id);
  const d = await createDeal(db, 'Maple Grove', { userId: kw });
  quoteId = d.quoteId;
  await createDeal(db, 'Quiet Deal', { userId: kw });
  const v = await saveVersion(db, quoteId, 'one');
  const s = await saveShareLink(db, quoteId, { versionId: v.versionId, emails: ['Jane Rivera <jane@mg.com>'] }, kw);
  l = (await linkByToken(db, s.token))!;
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('deals pulse', () => {
  it('names people short', () => {
    expect(shortName('Jane Rivera')).toBe('J. Rivera');
    expect(shortName('cfo@abc.com')).toBe('Cfo');
    expect(initialsOf('Jane Rivera')).toBe('JR');
  });

  it('shows what is shared, the latest prospect activity, the feed, and live viewers', async () => {
    await recordOpen(db, l, 'jane@mg.com');
    for (const p of ['sitescope', 'scope']) await logEvent(db, l, 'jane@mg.com', { target: 'proposal', kind: 'page', detail: p });
    await logEvent(db, l, 'jane@mg.com', { target: 'proposal', kind: 'download' });
    await addProspectComment(db, l, { email: 'jane@mg.com', name: 'Jane Rivera' }, { page: 'scope', label: 'Scope', body: 'Memory care rooms need two wearables' });
    await logEvent(db, l, 'jane@mg.com', { target: 'proposal', kind: 'time', value: 15, detail: 'scope' });

    const deals = (await listDeals(db, kw)).filter((d) => !d.archived);
    const p = await dealsPulse(db, deals);
    const mg = p.deals.find((d) => d.quoteId === quoteId)!;
    expect(mg.shared.map((b) => b.short)).toEqual(['P1']);
    expect(mg.shared[0]!.label).toBe('Proposal v1');
    expect(mg.stage?.label).toBeTruthy();
    expect(mg.live).toEqual({ who: 'J. Rivera', where: 'The investment' });
    expect(mg.last?.who).toBe('J. Rivera');
    // The quiet deal: nothing shared, no activity.
    const quiet = p.deals.find((d) => d.quoteId !== quoteId)!;
    expect([quiet.shared.length, quiet.last, quiet.live]).toEqual([0, null, null]);
    // Feed: live first, then the comment (with Reply), the download, the visit (pages grouped), the first open.
    expect(p.feed[0]).toMatchObject({ live: true, text: 'is viewing now', detail: 'The investment' });
    const texts = p.feed.map((e) => e.text);
    expect(texts).toEqual(expect.arrayContaining(['commented on Scope', 'downloaded the proposal PDF', 'viewed the proposal', 'opened the proposal']));
    expect(p.feed.find((e) => e.kind === 'comments')?.action?.label).toBe('Reply');
    expect(p.feed.find((e) => e.text === 'viewed the proposal')?.detail).toBe('2 pages · last: The investment');
    // Active rooms: the deals with a live link (the quiet one has none), with the owner, who's on it and when.
    expect(p.rooms.map((r) => r.dealName)).toEqual(['Maple Grove']);
    const room = p.rooms[0]!;
    expect(room.live).toEqual({ who: 'J. Rivera', where: 'The investment' });
    expect(room.ownerName).toBe('Kevin Winn');
    expect(room.people).toEqual([{ name: 'J. Rivera', full: 'Jane Rivera', initials: 'JR', opened: true }]);
    expect(room.lastVisit?.who).toBe('J. Rivera');
    expect(room.visitsWeek).toBe(1);
    expect(room.token).toBe(l.token);
    expect(room.expiringSoon).toBe(false);
  });

  it('lists a room nobody has opened, and drops revoked links', async () => {
    const d = await createDeal(db, 'Unopened SL', { userId: kw });
    const v = await saveVersion(db, d.quoteId, 'one');
    await saveShareLink(db, d.quoteId, { versionId: v.versionId, emails: ['Sam Reed <sam@u.com>'] }, kw);
    await db.execute({ sql: "UPDATE share_link_emails SET emailed_at = datetime('now', '-3 days') WHERE email = 'sam@u.com'", args: [] });
    let p = await dealsPulse(db, (await listDeals(db, kw)).filter((x) => !x.archived));
    const r = p.rooms.find((x) => x.dealName === 'Unopened SL')!;
    expect([r.live, r.lastVisit, r.people[0]!.opened, !!r.sentAt]).toEqual([null, null, false, true]);
    // Live first, so the unopened room comes after Maple Grove.
    expect(p.rooms.map((x) => x.dealName)).toEqual(['Maple Grove', 'Unopened SL']);
    await db.execute({ sql: "UPDATE share_links SET revoked_at = datetime('now') WHERE deal_id = ?", args: [d.dealId] });
    p = await dealsPulse(db, (await listDeals(db, kw)).filter((x) => !x.archived));
    expect(p.rooms.some((x) => x.dealName === 'Unopened SL')).toBe(false);
  });

  it('skips the stage on the light refresh', async () => {
    const p = await dealsPulse(db, (await listDeals(db, kw)).filter((d) => !d.archived), { withStage: false });
    expect(p.deals.every((d) => d.stage === null)).toBe(true);
  });
});

describe('times in other formats', () => {
  it('reads ISO times with a zone, bare dates and SQLite times alike', async () => {
    const { normTime } = await import('./dealPulse');
    expect(normTime('2026-11-30 14:05:00')).toBe('2026-11-30 14:05:00');
    expect(normTime('2026-11-30T14:05:00.123Z')).toBe('2026-11-30 14:05:00');
    expect(normTime('2026-11-30T09:05:00-05:00')).toBe('2026-11-30 14:05:00');
    expect(normTime('2026-11-30')).toBe('2026-11-30 00:00:00');
    expect(normTime('garbage')).toBe('garbage');
    const { ago, ms } = await import('@/components/deals/DealActivity');
    expect(ms('2026-11-30T14:05:00Z')).toBe(ms('2026-11-30 14:05:00'));
    expect(ago('2026-11-30T14:00:00Z', '2026-11-30 14:05:00')).toBe('5 min');
    expect(ago('not a time', '2026-11-30 14:05:00')).toBe('');
  });
});
