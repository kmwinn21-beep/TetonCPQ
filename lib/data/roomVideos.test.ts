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
import { roomInsights } from '@/lib/insights/rooms';
import { linkNames, listVideos, proposalNotes, videoActivity, recordPlay, removeVideo, roundNotes, saveVideo, videoEvents, videoFileFor } from './roomVideos';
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
    await removeVideo(db, deal.quoteId, { sectionId: intro.id });
    expect((await listVideos(db, deal.dealId)).map((v) => v.sectionId)).toEqual([null, hidden.id]);
  });

  it('keeps notes on proposal pages and agreement rounds; a round note only once the round is sent, and never a Teton-only one', async () => {
    await expect(saveVideo(db, deal.quoteId, { sectionId: null, target: 'nope:1', fileId: await file('video/webm') }, dana)).rejects.toThrow(/page, round or the agreement/);
    const page = await saveVideo(db, deal.quoteId, { sectionId: null, target: 'page:investment', fileId: await file('video/webm'), seconds: 59, title: 'Why the fee steps down' }, dana);
    const whole = await saveVideo(db, deal.quoteId, { sectionId: null, target: 'page:*', fileId: await file('audio/webm'), seconds: 30 }, dana);
    expect([page.target, whole.kind]).toEqual(['page:investment', 'audio']);
    // The room video is still the only one without a section or target.
    expect((await listVideos(db, deal.dealId)).filter((v) => v.sectionId == null && v.target == null)).toHaveLength(1);
    expect((await proposalNotes(db, deal.dealId)).map((v) => [v.target, v.fileId])).toEqual([
      ['page:investment', 0],
      ['page:*', 0],
    ]);

    const ag = Number((await db.execute({ sql: 'INSERT INTO agreement_docs (deal_id) VALUES (?) RETURNING id', args: [deal.dealId] })).rows[0].id);
    const doc = Number((await db.execute({ sql: "INSERT INTO agreement_documents (agreement_id, name) VALUES (?, 'Order Form') RETURNING id", args: [ag] })).rows[0].id);
    const f = await file('application/octet-stream');
    const round = Number((await db.execute({ sql: "INSERT INTO agreement_rounds (agreement_id, document_id, no, side, file_id, file_name, doc_json) VALUES (?, ?, 1, 'teton', ?, 'r1.docx', '{}') RETURNING id", args: [ag, doc, f] })).rows[0].id);
    await expect(saveVideo(db, deal.quoteId, { sectionId: null, target: 'round:999999', fileId: await file('audio/webm') }, dana)).rejects.toThrow(/Round not found/);
    const rn = await saveVideo(db, deal.quoteId, { sectionId: null, target: `round:${round}`, fileId: await file('audio/webm'), seconds: 108 }, dana);
    expect(rn.internal).toBe(false);
    // Not sent yet: nobody on the link can play it; sent, only with the agreement.
    await expect(videoFileFor(db, deal.dealId, rn.id, { agreement: true })).rejects.toThrow(/Not found/);
    await db.execute({ sql: "UPDATE agreement_rounds SET sent_at = datetime('now') WHERE id = ?", args: [round] });
    await expect(videoFileFor(db, deal.dealId, rn.id)).rejects.toThrow(/Not found/);
    expect(await videoFileFor(db, deal.dealId, rn.id, { agreement: true })).toBe(rn.fileId);
    expect((await roundNotes(db, deal.dealId, [round])).map((v) => v.id)).toEqual([rn.id]);
    await saveVideo(db, deal.quoteId, { sectionId: null, target: `round:${round}`, internal: true }, dana);
    expect(await roundNotes(db, deal.dealId, [round])).toEqual([]);
    await expect(videoFileFor(db, deal.dealId, rn.id, { agreement: true })).rejects.toThrow(/Not found/);
    // A note on the prospect's own round (Teton reviewing it) plays for them right away.
    const theirs = Number((await db.execute({ sql: "INSERT INTO agreement_rounds (agreement_id, document_id, no, side, file_id, file_name, doc_json) VALUES (?, ?, 2, 'prospect', ?, 'r2.docx', '{}') RETURNING id", args: [ag, doc, f] })).rows[0].id);
    const pn = await saveVideo(db, deal.quoteId, { sectionId: null, target: `round:${theirs}`, fileId: await file('video/webm'), seconds: 48, title: 'Why we can’t take the cure-period change' }, dana);
    expect(await videoFileFor(db, deal.dealId, pn.id, { agreement: true })).toBe(pn.fileId);
    // The whole agreement: one note, with the agreement's access, never Teton only.
    const all = await saveVideo(db, deal.quoteId, { sectionId: null, target: 'agreement', fileId: await file('video/webm'), seconds: 72, internal: true }, dana);
    expect(all.internal).toBe(false);
    await expect(videoFileFor(db, deal.dealId, all.id)).rejects.toThrow(/Not found/);
    expect(await videoFileFor(db, deal.dealId, all.id, { agreement: true })).toBe(all.fileId);
    expect((await roundNotes(db, deal.dealId, [round, theirs])).map((v) => v.target).sort()).toEqual(['agreement', `round:${theirs}`]);
    await removeVideo(db, deal.quoteId, { sectionId: null, target: `round:${theirs}` });
    await removeVideo(db, deal.quoteId, { sectionId: null, target: 'agreement' });

    // Each play is a row that keeps how far it got (and its speed); taps are rows too.
    const l = (await linkByToken(db, (await saveShareLink(db, deal.quoteId, { content: 'room', emails: ['jordan@abc.example'] }, dana)).token))!;
    await recordPlay(db, l, 'jordan@abc.example', page.id, { start: true });
    await recordPlay(db, l, 'jordan@abc.example', page.id, { watched: 20, rate: 1.5 });
    await recordPlay(db, l, 'jordan@abc.example', page.id, { start: true });
    await recordPlay(db, l, 'jordan@abc.example', page.id, { watched: 59, click: 'reply', label: 'Comment on this page' });
    const ev = (await videoEvents(db, deal.dealId, 30)).filter((e) => e.videoId === page.id);
    expect(ev.map((e) => [e.kind, e.watched, e.label]).sort()).toEqual([
      ['play', 20, null],
      ['play', 59, null],
      ['tap', 0, 'Comment on this page'],
    ]);
    // Activity: each note with what it's on; Insights: plays, to the end, taps, by rep.
    const act = await videoActivity(db, deal.dealId, 30);
    expect(act.items.find((i) => i.id === page.id)).toMatchObject({ group: 'page', pageId: 'investment' });
    expect(act.items.find((i) => i.id === rn.id)).toMatchObject({ group: 'round', where: 'Order Form · round 1' });
    const ins = (await roomInsights(db, { period: 'all', market: null })).videos;
    expect(ins).toMatchObject({ plays: 2, people: 1, rooms: 1, toEnd: { n: 1, of: 2 }, taps: { n: 1, by: [{ label: 'Comment on this page', n: 1 }] } });
    expect(ins.where).toEqual([expect.objectContaining({ key: 'page', plays: 2, toEnd: 0.5 })]);
    expect(ins.reps[0]).toMatchObject({ name: 'Dana Lee', plays: 2 });
    await removeVideo(db, deal.quoteId, { sectionId: null, target: 'page:investment' });
    expect((await proposalNotes(db, deal.dealId)).map((v) => v.target)).toEqual(['page:*']);
    expect(await videoEvents(db, deal.dealId, null)).toEqual(expect.not.arrayContaining([expect.objectContaining({ videoId: page.id })]));
  });
});
