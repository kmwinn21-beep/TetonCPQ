import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createClient, type Client } from '@libsql/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { migrate } from '@/lib/db/migrate';
import { createDeal } from './quotes';
import { saveRoom } from './dealRooms';
import { insertSection } from './roomSite';
import { saveBytes } from './storedFiles';
import { saveLibraryBytes } from './libraryFiles';
import { listVideos, saveVideo } from './roomVideos';
import { createRecording, deleteRecording, getRecording, listRecordings, replaceRecording, saveToLibrary, updateRecording, applyRecording } from './recordings';
import { normalizeTags } from '@/lib/resources/roomVideo';

let db: Client;
let dir: string;
const dana = { id: 0, role: 'rep' };
const maria = { id: 0, role: 'rep' };
const admin = { id: 0, role: 'admin' };
let a: { quoteId: number; dealId: number };
let b: { quoteId: number; dealId: number };

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'teton-recordings-'));
  db = createClient({ url: `file:${path.join(dir, 'test.db')}` });
  await migrate(db);
  const user = async (email: string, name: string, role: string) => Number((await db.execute({ sql: 'INSERT INTO users (email, name, role) VALUES (?, ?, ?) RETURNING id', args: [email, name, role] })).rows[0].id);
  dana.id = await user('dana@example.com', 'Dana Lee', 'rep');
  maria.id = await user('maria@example.com', 'Maria Santos', 'rep');
  admin.id = await user('jamie@example.com', 'Jamie Kim', 'admin');
  a = await createDeal(db, 'Maple Grove', { userId: dana.id });
  b = await createDeal(db, 'Cedar Ridge', { userId: dana.id });
  for (const d of [a, b]) await saveRoom(db, d.quoteId, { style: 'website', enabled: true });
});
afterAll(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

describe('recordings in the library', () => {
  it('tidies tags', () => {
    expect(normalizeTags([' ROI ', 'roi', '', 'Pricing', ...Array.from({ length: 10 }, (_, i) => `t${i}`)])).toEqual(['ROI', 'Pricing', 't0', 't1', 't2', 't3', 't4', 't5']);
  });

  it('saves a note to the library, uses it in another room, counts its rooms and plays, renames, replaces and deletes it', async () => {
    const sa = await insertSection(db, a.quoteId, { pageId: 'overview', type: 'text', body: { body: 'Hi' } }, dana.id);
    const sb = await insertSection(db, b.quoteId, { pageId: 'overview', type: 'text', body: { body: 'Hi' } }, dana.id);
    const clip = await saveBytes(db, a.dealId, { name: 'take.webm', mime: 'video/webm', data: new Uint8Array([1, 2, 3]) }, dana.id);
    await saveVideo(db, a.quoteId, { sectionId: sa.id, fileId: clip, title: 'Why this return', seconds: 60 }, dana.id);

    await expect(saveToLibrary(db, a.quoteId, { sectionId: sa.id }, { title: '  ' }, dana)).rejects.toThrow(/name/);
    const rec = await saveToLibrary(db, a.quoteId, { sectionId: sa.id }, { title: 'How the ROI calculator works', tags: ['ROI'], shared: true }, dana);
    expect(rec).toMatchObject({ kind: 'video', seconds: 60, tags: ['ROI'], shared: true, rooms: 1, canEdit: true, ownerName: 'Dana Lee' });
    const va = (await listVideos(db, a.dealId, { plays: true })).find((v) => v.sectionId === sa.id)!;
    expect(va).toMatchObject({ libraryId: rec.id, libraryRooms: 1 });

    // Another room: its own copy of the file, linked to the recording, titled with the recording's name.
    await applyRecording(db, b.quoteId, { sectionId: sb.id }, rec.id, maria);
    const vb = (await listVideos(db, b.dealId, { plays: true })).find((v) => v.sectionId === sb.id)!;
    expect(vb).toMatchObject({ libraryId: rec.id, libraryRooms: 2, title: 'How the ROI calculator works', kind: 'video', seconds: 60 });
    expect(vb.fileId).not.toBe(va.fileId);
    await db.execute({ sql: "INSERT INTO room_video_plays (video_id, email, plays, watched) VALUES (?, 'x@example.com', 3, 30), (?, 'y@example.com', 1, 60)", args: [va.id, vb.id] });
    expect(await getRecording(db, rec.id, maria)).toMatchObject({ rooms: 2, notes: 2, plays: 4, watched: 75, canEdit: false });

    // Only the owner (or an admin, as it's shared) changes it. Renaming renames notes still carrying the old name.
    await expect(updateRecording(db, rec.id, { title: 'Nope' }, maria)).rejects.toThrow(/Only whoever/);
    await saveVideo(db, a.quoteId, { sectionId: sa.id, title: 'My own words' }, dana.id);
    const renamed = await updateRecording(db, rec.id, { title: 'The ROI calculator, in two minutes', tags: ['ROI', 'Walkthrough'] }, admin);
    expect(renamed.tags).toEqual(['ROI', 'Walkthrough']);
    const titles = (await listVideos(db, a.dealId)).concat(await listVideos(db, b.dealId)).map((v) => v.title);
    expect(titles).toEqual(['My own words', 'The ROI calculator, in two minutes']);

    // Just me: out of others' reach.
    await updateRecording(db, rec.id, { shared: false }, dana);
    expect((await listRecordings(db, maria)).map((r) => r.id)).not.toContain(rec.id);
    await expect(applyRecording(db, b.quoteId, { sectionId: sb.id }, rec.id, maria)).rejects.toThrow(/not found/);
    await updateRecording(db, rec.id, { shared: true }, dana);

    // Replacing the file reaches every room, and their plays start over.
    const nf = await saveLibraryBytes(db, { name: 'new.mp4', mime: 'video/mp4', data: new Uint8Array([9, 9]) }, dana.id);
    const pdf = await saveLibraryBytes(db, { name: 'x.pdf', mime: 'application/pdf', data: new Uint8Array([1]) }, dana.id);
    await expect(replaceRecording(db, rec.id, { fileId: pdf }, dana)).rejects.toThrow(/video or audio/);
    const rep = await replaceRecording(db, rec.id, { fileId: nf, seconds: 75 }, dana);
    expect(rep).toMatchObject({ seconds: 75, plays: 0, rooms: 2 });
    const after = (await listVideos(db, b.dealId)).find((v) => v.sectionId === sb.id)!;
    expect(after.seconds).toBe(75);
    expect(after.fileId).not.toBe(vb.fileId);

    // Re-recording a room's note unlinks it.
    const clip2 = await saveBytes(db, a.dealId, { name: 'again.webm', mime: 'video/webm', data: new Uint8Array([4]) }, dana.id);
    await saveVideo(db, a.quoteId, { sectionId: sa.id, fileId: clip2 }, dana.id);
    expect((await listVideos(db, a.dealId, { plays: true })).find((v) => v.sectionId === sa.id)!.libraryId).toBeUndefined();

    // Deleting it leaves the rooms' notes in place.
    await deleteRecording(db, rec.id, dana);
    expect(await listRecordings(db, dana)).toEqual([]);
    expect((await listVideos(db, b.dealId)).find((v) => v.sectionId === sb.id)).toBeTruthy();
  });

  it('records straight into the library (video or audio only), and an audio recording can’t be the room video', async () => {
    const pdf = await saveLibraryBytes(db, { name: 'x.pdf', mime: 'application/pdf', data: new Uint8Array([1]) }, dana.id);
    await expect(createRecording(db, { fileId: pdf, title: 'X' }, dana)).rejects.toThrow(/video or audio/);
    const f = await saveLibraryBytes(db, { name: 'note.webm', mime: 'audio/webm', data: new Uint8Array([1, 2]) }, dana.id);
    const rec = await createRecording(db, { fileId: f, title: 'Why we price per bed', seconds: 52, tags: ['Pricing'], shared: false }, dana);
    expect(rec).toMatchObject({ kind: 'audio', seconds: 52, shared: false, rooms: 0, plays: 0, watched: null });
    await expect(applyRecording(db, a.quoteId, { sectionId: null }, rec.id, dana)).rejects.toThrow(/needs a video/);
    await applyRecording(db, a.quoteId, { sectionId: null, target: 'calc:staff' }, rec.id, dana);
    expect((await listVideos(db, a.dealId, { plays: true })).find((v) => v.target === 'calc:staff')).toMatchObject({ kind: 'audio', libraryId: rec.id });
  });
});
