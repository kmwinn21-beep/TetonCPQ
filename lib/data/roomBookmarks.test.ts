import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from './quotes';
import { addResource, saveRoom } from './dealRooms';
import { insertSection } from './roomSite';
import { linkByToken, prospectNotifications, saveShareLink, type PublicLink } from './shareLinks';
import { bookmarkBatch, listBookmarks, namedBookmarks, setBookmark } from './roomBookmarks';
import { setMailer, type OutgoingEmail } from '@/lib/email/send';
import { roomInsights } from '@/lib/insights/rooms';

let db: Client;
let dir: string;
let dana = 0;
let deal: { quoteId: number; dealId: number };
let l: PublicLink;
let car = 0;
let cardA = 0;
let cardB = 0;
const sent: Array<OutgoingEmail & { id: string }> = [];
const canceled: string[] = [];
const maria = { email: 'maria@abc.example', name: null, team: false };
const base = { baseUrl: 'https://app.example' };

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-marks-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  dana = Number((await db.execute({ sql: "INSERT INTO users (email, name, role) VALUES ('dana@example.com', 'Dana Lee', 'rep') RETURNING id", args: [] })).rows[0].id);
  deal = await createDeal(db, 'Maple Grove', { userId: dana });
  await saveRoom(db, deal.quoteId, { style: 'website', enabled: true });
  cardA = (await addResource(db, deal.quoteId, { kind: 'link', url: 'https://example.com/a', title: 'Care app: alerts' }, dana)).id;
  cardB = (await addResource(db, deal.quoteId, { kind: 'link', url: 'https://example.com/b', title: 'Floor plan' }, dana)).id;
  car = (await insertSection(db, deal.quoteId, { pageId: 'overview', type: 'carousel', title: 'A closer look', body: { resourceIds: [cardA] } }, dana)).id;
  const made = await saveShareLink(db, deal.quoteId, { content: 'room', emails: ['Maria Santos <maria@abc.example>'] }, dana);
  l = (await linkByToken(db, made.token))!;
  let n = 0;
  setMailer({
    async send(e) {
      const id = `m${++n}`;
      sent.push({ ...e, id });
      return { id };
    },
    async cancel(id) {
      canceled.push(id);
      return true;
    },
  });
});
afterAll(() => {
  setMailer(null);
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('prospect bookmarks', () => {
  it('saves a section and a card in it, and takes one off', async () => {
    const t0 = new Date('2026-12-01T15:00:00Z');
    await setBookmark(db, l, maria, { kind: 's', id: car, on: true }, { ...base, now: t0 });
    const after = await setBookmark(db, l, maria, { kind: 'c', id: cardA, sectionId: car, on: true }, { ...base, now: new Date(t0.getTime() + 60_000) });
    expect(after.map((b) => `${b.kind}${b.id}`)).toEqual([`c${cardA}`, `s${car}`]);
    // Only what's in the section, and only this deal's sections.
    await expect(setBookmark(db, l, maria, { kind: 'c', id: cardB, sectionId: car, on: true }, base)).rejects.toThrow(/isn’t in this section/);
    await expect(setBookmark(db, l, maria, { kind: 's', id: 999999, on: true }, base)).rejects.toThrow(/isn’t in this deal room/);
    const named = await namedBookmarks(db, deal.dealId);
    expect(named.map((b) => [b.title, b.where])).toEqual([
      ['Care app: alerts', 'A closer look'],
      ['A closer look', 'carousel'],
    ]);
  });

  it('tells the owner once an hour in the app, and batches the email', async () => {
    const notes = await prospectNotifications(db, dana, deal.quoteId);
    const marks = notes.filter((n) => n.kind === 'prospect_bookmark');
    expect(marks).toHaveLength(1);
    expect(marks[0].marks?.map((m) => m.title)).toEqual(['Care app: alerts', 'A closer look']);
    expect(marks[0].who).toBe('Maria Santos');
    // The second bookmark canceled the first email and scheduled one with both.
    expect(sent).toHaveLength(2);
    expect(canceled).toEqual([sent[0].id]);
    expect(sent[1]).toMatchObject({ to: 'dana@example.com', replyTo: 'maria@abc.example', subject: 'Maria Santos bookmarked 2 things in the Maple Grove deal room' });
    expect(sent[1].text).toContain('Item: Care app: alerts (in A closer look)');
    expect(sent[1].scheduledAt?.toISOString()).toBe('2026-12-01T15:11:00.000Z');
  });

  it('drops a removed bookmark from the waiting email and the notification', async () => {
    await setBookmark(db, l, maria, { kind: 'c', id: cardA, sectionId: car, on: false }, { ...base, now: new Date('2026-12-01T15:02:00Z') });
    expect((await listBookmarks(db, deal.dealId, maria.email)).map((b) => b.kind)).toEqual(['s']);
    expect(sent).toHaveLength(3);
    expect(sent[2].subject).toBe('Maria Santos bookmarked 1 thing in the Maple Grove deal room');
    const batch = (await bookmarkBatch(db, (await db.execute("SELECT task_id FROM user_notifications WHERE kind = 'prospect_bookmark'")).rows[0].task_id as number))!;
    expect(batch.items.map((b) => b.title)).toEqual(['A closer look']);
  });

  it('saves the bookmark even when the email service refuses', async () => {
    const jordan = { email: 'jordan@abc.example', name: 'Jordan Park', team: false };
    setMailer({
      async send() {
        throw new Error('Email not sent: scheduled_at is invalid');
      },
      async cancel() {
        return false;
      },
    });
    const err = console.error;
    console.error = () => undefined;
    try {
      const marks = await setBookmark(db, l, jordan, { kind: 's', id: car, on: true }, { ...base, now: new Date('2026-12-01T16:00:00Z') });
      expect(marks.map((b) => `${b.kind}${b.id}`)).toEqual([`s${car}`]);
      await expect(setBookmark(db, l, jordan, { kind: 's', id: car, on: false }, { ...base, now: new Date('2026-12-01T16:01:00Z') })).resolves.toEqual([]);
    } finally {
      console.error = err;
      let n = 100;
      setMailer({
        async send(e) {
          const id = `m${++n}`;
          sent.push({ ...e, id });
          return { id };
        },
        async cancel(id) {
          canceled.push(id);
          return true;
        },
      });
    }
  });

  it('keeps the team’s preview bookmarks to themselves', async () => {
    const before = sent.length;
    await setBookmark(db, l, { email: 'dana@example.com', name: 'Dana Lee', team: true }, { kind: 's', id: car, on: true }, base);
    expect(sent.length).toBe(before);
    expect((await namedBookmarks(db, deal.dealId)).every((b) => b.email !== 'dana@example.com')).toBe(true);
    expect(await listBookmarks(db, deal.dealId, 'dana@example.com')).toHaveLength(1);
  });

  it('adds up across deal rooms for Insights (prospects only)', async () => {
    await db.execute({ sql: "INSERT INTO deal_stage_reached (deal_id, stage, reached_at) VALUES (?, 'proposal', '2026-12-02 10:00:00')", args: [deal.dealId] });
    const r = await roomInsights(db, { period: 'all', market: null });
    expect(r).toMatchObject({ bookmarks: 1, rooms: 1, people: 1, movedOn: { n: 1, of: 1 } });
    expect(r.top).toEqual([{ title: 'A closer look', type: 'section', library: false, count: 1, deals: 1 }]);
    expect(r.latest[0]).toMatchObject({ who: 'Maria Santos', title: 'A closer look', kind: 's', quoteId: deal.quoteId });
  });
});
