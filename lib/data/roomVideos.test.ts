import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from './quotes';
import { roomForLink, saveRoom } from './dealRooms';
import { insertSection, updateSection } from './roomSite';
import { linkByToken, saveShareLink } from './shareLinks';
import { saveBytes } from './storedFiles';
import { linkNames, listVideos, recordPlay, removeVideo, saveVideo, videoFileFor } from './roomVideos';
import { normalizeVideoSettings, playedWords } from '@/lib/resources/roomVideo';

let db: Client;
let dir: string;
let dana = 0;
let deal: { quoteId: number; dealId: number };
const file = (mime: string) => saveBytes(db, deal.dealId, { name: 'clip', mime, data: new Uint8Array([1, 2, 3]) }, dana);

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-videos-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  dana = Number((await db.execute({ sql: "INSERT INTO users (email, name, role) VALUES ('dana@example.com', 'Dana Lee', 'rep') RETURNING id", args: [] })).rows[0].id);
  deal = await createDeal(db, 'Maple Grove', { userId: dana });
  await saveRoom(db, deal.quoteId, { style: 'website', enabled: true });
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('room video and section notes', () => {
  it('keeps up to three buttons, each with what it needs', () => {
    const s = normalizeVideoSettings({ buttons: [{ action: 'book' }, { action: 'link', url: 'example.com/x', label: '  Read  ' }, { action: 'link', url: 'javascript:alert(1)' }, { action: 'section', sectionId: 4 }, { action: 'nope' }], opens: 'open' });
    expect(s.buttons.map((b) => [b.action, b.label, b.url])).toEqual([
      ['book', 'Book a meeting', null],
      ['link', 'Read', 'https://example.com/x'],
      ['link', 'Learn more', null],
    ]);
    expect(s.opens).toBe('open');
    expect(playedWords({ watched: 58 }, 60)).toBe('all of it');
    expect(playedWords({ watched: 20 }, 70)).toBe('0:20 of 1:10');
  });

  it('saves the room video and a note, replaces a note (starting its plays over) and shows the prospect only what they can see', async () => {
    const intro = await insertSection(db, deal.quoteId, { pageId: 'overview', type: 'text', body: { body: 'Hello' } }, dana);
    const hidden = await insertSection(db, deal.quoteId, { pageId: 'overview', type: 'text', body: { body: 'Later' } }, dana);
    await updateSection(db, deal.quoteId, hidden.id, { hidden: true });
    await expect(saveVideo(db, deal.quoteId, { sectionId: null, fileId: await file('application/pdf') }, dana)).rejects.toThrow(/video or audio/);
    await expect(saveVideo(db, deal.quoteId, { sectionId: null, fileId: await file('audio/webm') }, dana)).rejects.toThrow(/needs a video/);
    const room = await saveVideo(db, deal.quoteId, { sectionId: null, fileId: await file('video/webm'), title: 'A quick hello', seconds: 54, settings: { buttons: [{ action: 'book' }, { action: 'comment', sectionId: hidden.id }] } }, dana);
    expect(room).toMatchObject({ kind: 'video', title: 'A quick hello', seconds: 54 });
    const note = await saveVideo(db, deal.quoteId, { sectionId: intro.id, fileId: await file('audio/webm'), seconds: 70 }, dana);
    expect(note.kind).toBe('audio');
    await saveVideo(db, deal.quoteId, { sectionId: hidden.id, fileId: await file('video/mp4') }, dana);

    await db.execute({ sql: "INSERT INTO users (email, name, role) VALUES ('x@example.com', 'X', 'rep')", args: [] });
    const made = await saveShareLink(db, deal.quoteId, { content: 'room', emails: ['Maria Santos <maria@abc.example>'] }, dana);
    const l = (await linkByToken(db, made.token))!;
    const pr = (await roomForLink(db, l, null, { who: { email: 'maria@abc.example', team: false } }))!;
    // The hidden section's note, and the button pointing at it, aren't sent; nor are file ids.
    expect(pr.videos.map((v) => v.sectionId)).toEqual([null, intro.id]);
    expect(pr.videos[0].settings.buttons.map((b) => b.action)).toEqual(['book']);
    expect(pr.videos.every((v) => v.fileId === 0)).toBe(true);
    const hiddenNote = (await listVideos(db, deal.dealId)).find((v) => v.sectionId === hidden.id)!;
    await expect(videoFileFor(db, deal.dealId, hiddenNote.id)).rejects.toThrow(/Not found/);

    await recordPlay(db, l, 'Maria@abc.example', note.id, { start: true, watched: 30 });
    await recordPlay(db, l, 'maria@abc.example', note.id, { watched: 12, click: 'reply' });
    let plays = (await listVideos(db, deal.dealId, { plays: true, names: await linkNames(db, deal.dealId) })).find((v) => v.id === note.id)!.plays!;
    expect(plays).toEqual([expect.objectContaining({ email: 'maria@abc.example', name: 'Maria Santos', plays: 1, watched: 30, clicks: { reply: 1 } })]);
    // A new recording: the old file goes, and its plays with it.
    const oldFile = note.fileId;
    await saveVideo(db, deal.quoteId, { sectionId: intro.id, fileId: await file('video/webm'), seconds: 40 }, dana);
    plays = (await listVideos(db, deal.dealId, { plays: true })).find((v) => v.id === note.id)!.plays!;
    expect(plays).toEqual([]);
    expect((await db.execute({ sql: 'SELECT 1 FROM stored_files WHERE id = ?', args: [oldFile] })).rows.length).toBe(0);
    await removeVideo(db, deal.quoteId, intro.id);
    expect((await listVideos(db, deal.dealId)).map((v) => v.sectionId)).toEqual([null, hidden.id]);
  });
});
