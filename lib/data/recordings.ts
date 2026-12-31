/**
 * Recordings in the library (Library › Recordings): a room's video or audio note saved once, then used as a note in any
 * deal room. Each room that uses one gets its own copy of the file (the R2 object is shared), and its plays are
 * counted in that room; the library adds them up.
 *
 * - Renaming one renames the rooms' notes that still carry its old name; replacing its file replaces every room's copy
 *   (their plays start over, as a re-recorded note's do).
 * - Deleting one leaves every room's copy in place.
 */
import type { Client, Row } from '@libsql/client';
import { MEDIA_TYPES, normalizeTags, type LibraryRecording, type VideoKind } from '@/lib/resources/roomVideo';
import { dealOfQuote } from './dealRooms';
import { copyDealFileToLibrary, copyLibraryFileToDeal, deleteLibraryFile, libraryFileInfo } from './libraryFiles';
import { fileInUse, listVideos, saveVideo, type VideoKey } from './roomVideos';
import { deleteFile } from './storedFiles';

const httpError = (message: string, status = 400) => Object.assign(new Error(message), { status });
const line = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const json = <T>(v: unknown, d: T): T => {
  try {
    return v == null ? d : (JSON.parse(String(v)) as T);
  } catch {
    return d;
  }
};
export type Actor = { id: number; role: string };

const SELECT = `SELECT r.*, u.name AS owner_name,
    (SELECT COUNT(DISTINCT v.deal_id) FROM room_videos v WHERE v.library_recording_id = r.id) AS rooms,
    (SELECT COUNT(*) FROM room_videos v WHERE v.library_recording_id = r.id) AS notes,
    (SELECT MAX(v.updated_at) FROM room_videos v WHERE v.library_recording_id = r.id) AS last_used,
    (SELECT COALESCE(SUM(p.plays), 0) FROM room_video_plays p JOIN room_videos v ON v.id = p.video_id WHERE v.library_recording_id = r.id) AS plays,
    (SELECT AVG(MIN(1.0, p.watched / r.seconds)) FROM room_video_plays p JOIN room_videos v ON v.id = p.video_id WHERE v.library_recording_id = r.id AND r.seconds > 0) AS watched
  FROM library_recordings r LEFT JOIN users u ON u.id = r.owner_id`;

const toRecording = (x: Row, u: Actor): LibraryRecording => {
  const ownerId = x.owner_id == null ? null : Number(x.owner_id);
  const shared = Number(x.shared) === 1;
  return {
    id: Number(x.id),
    title: String(x.title),
    kind: x.kind === 'audio' ? 'audio' : 'video',
    seconds: Number(x.seconds) || 0,
    tags: normalizeTags(json(x.tags, [])),
    shared,
    ownerId,
    ownerName: x.owner_name == null ? null : String(x.owner_name),
    rooms: Number(x.rooms) || 0,
    notes: Number(x.notes) || 0,
    plays: Number(x.plays) || 0,
    watched: x.watched == null ? null : Math.round(Number(x.watched) * 100),
    lastUsed: x.last_used == null ? null : String(x.last_used),
    updatedAt: String(x.updated_at),
    canEdit: ownerId === u.id || (shared && u.role === 'admin'),
  };
};

/** The recordings this person can use: the team's (shared) and their own, newest first. */
export async function listRecordings(db: Client, u: Actor): Promise<LibraryRecording[]> {
  const r = await db.execute({ sql: `${SELECT} WHERE r.shared = 1 OR r.owner_id = ? ORDER BY r.updated_at DESC, r.id DESC`, args: [u.id] });
  return r.rows.map((x) => toRecording(x, u));
}

async function recRow(db: Client, id: number, u: Actor): Promise<Row> {
  const r = await db.execute({ sql: `${SELECT} WHERE r.id = ? AND (r.shared = 1 OR r.owner_id = ?)`, args: [id, u.id] });
  if (!r.rows.length) throw httpError('Recording not found', 404);
  return r.rows[0];
}
export async function getRecording(db: Client, id: number, u: Actor): Promise<LibraryRecording> {
  return toRecording(await recRow(db, id, u), u);
}
/** Its library file (to play it in the library and the picker). */
export async function recordingFileId(db: Client, id: number, u: Actor): Promise<number> {
  return Number((await recRow(db, id, u)).file_id);
}

export interface RecordingInput {
  title?: unknown;
  tags?: unknown;
  shared?: unknown;
}
const fields = (input: RecordingInput, cur?: { title: string; tags: string[]; shared: boolean }) => {
  const title = input.title === undefined ? cur?.title ?? '' : line(input.title, 80);
  if (!title) throw httpError('Give it a name');
  return { title, tags: input.tags === undefined ? cur?.tags ?? [] : normalizeTags(input.tags), shared: input.shared === undefined ? cur?.shared ?? true : input.shared !== false };
};

/** Saves a room's note (or the room video) to the library, and links the note to it. */
export async function saveToLibrary(db: Client, quoteId: number, key: VideoKey, input: RecordingInput, u: Actor): Promise<LibraryRecording> {
  const d = await dealOfQuote(db, quoteId);
  const v = (await listVideos(db, d.dealId)).find((x) => x.sectionId === (key.sectionId ?? null) && x.target === (key.target ?? null));
  if (!v) throw httpError('Record the note first', 404);
  const f = fields(input, { title: v.title, tags: [], shared: true });
  const fileId = await copyDealFileToLibrary(db, d.dealId, v.fileId, u.id);
  const r = await db.execute({ sql: 'INSERT INTO library_recordings (title, kind, seconds, tags, file_id, shared, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id', args: [f.title, v.kind, v.seconds, JSON.stringify(f.tags), fileId, f.shared ? 1 : 0, u.id] });
  const id = Number(r.rows[0].id);
  await db.execute({ sql: 'UPDATE room_videos SET library_recording_id = ? WHERE id = ?', args: [id, v.id] });
  return getRecording(db, id, u);
}

/** Checks a library file is a finished video or audio file, and says which. */
async function mediaKind(db: Client, fileId: number): Promise<VideoKind> {
  const f = await libraryFileInfo(db, fileId);
  const mime = f.mime.split(';')[0];
  if (!f.complete || !MEDIA_TYPES.test(mime)) throw httpError('Use a video or audio file (MP4, MOV, WebM, M4A, MP3)');
  return mime.startsWith('audio/') ? 'audio' : 'video';
}

/** A recording made (or uploaded) straight into the library: an uploaded library file, its length, name and tags. */
export async function createRecording(db: Client, input: RecordingInput & { fileId?: unknown; seconds?: unknown; kind?: unknown }, u: Actor): Promise<LibraryRecording> {
  const fileId = Number(input.fileId);
  const kind = (await mediaKind(db, fileId)) === 'audio' || input.kind === 'audio' ? 'audio' : 'video';
  const f = fields(input);
  const seconds = Math.min(60 * 60, Math.max(0, Number(input.seconds) || 0));
  const r = await db.execute({ sql: 'INSERT INTO library_recordings (title, kind, seconds, tags, file_id, shared, owner_id) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id', args: [f.title, kind, seconds, JSON.stringify(f.tags), fileId, f.shared ? 1 : 0, u.id] });
  return getRecording(db, Number(r.rows[0].id), u);
}

/** Puts a library recording on a room's section, page, round, calculator spot (or as the room video). */
export async function applyRecording(db: Client, quoteId: number, key: VideoKey & { internal?: unknown; title?: unknown }, recordingId: number, u: Actor): Promise<void> {
  const row = await recRow(db, recordingId, u);
  const d = await dealOfQuote(db, quoteId);
  const fileId = await copyLibraryFileToDeal(db, Number(row.file_id), d.dealId, u.id);
  try {
    await saveVideo(db, quoteId, { sectionId: key.sectionId ?? null, target: key.target ?? null, internal: key.internal, fileId, kind: row.kind, seconds: Number(row.seconds) || 0, title: key.title === undefined ? String(row.title) : key.title }, u.id);
  } catch (e) {
    await deleteFile(db, d.dealId, fileId).catch(() => undefined);
    throw e;
  }
  await db.execute({ sql: 'UPDATE room_videos SET library_recording_id = ? WHERE deal_id = ? AND file_id = ?', args: [recordingId, d.dealId, fileId] });
}

const mayEdit = (rec: LibraryRecording) => {
  if (!rec.canEdit) throw httpError('Only whoever saved it (or an admin, for a shared one) can change it', 403);
};

/** Renames it (and the rooms' notes still carrying its old name), retags it, or changes who can use it. */
export async function updateRecording(db: Client, id: number, input: RecordingInput, u: Actor): Promise<LibraryRecording> {
  const cur = await getRecording(db, id, u);
  mayEdit(cur);
  const f = fields(input, cur);
  await db.execute({ sql: "UPDATE library_recordings SET title = ?, tags = ?, shared = ?, updated_at = datetime('now') WHERE id = ?", args: [f.title, JSON.stringify(f.tags), f.shared ? 1 : 0, id] });
  if (f.title !== cur.title) await db.execute({ sql: 'UPDATE room_videos SET title = ? WHERE library_recording_id = ? AND title = ?', args: [f.title, id, cur.title] });
  const r = await db.execute({ sql: `${SELECT} WHERE r.id = ?`, args: [id] });
  return toRecording(r.rows[0], u);
}

/** A new file for it (an uploaded library file): every room that uses it gets the new one, and its plays start over. */
export async function replaceRecording(db: Client, id: number, input: { fileId?: unknown; seconds?: unknown }, u: Actor): Promise<LibraryRecording> {
  const cur = await getRecording(db, id, u);
  mayEdit(cur);
  const fileId = Number(input.fileId);
  const kind = await mediaKind(db, fileId);
  const seconds = Math.min(60 * 60, Math.max(0, Number(input.seconds) || 0));
  const old = await recordingFileId(db, id, u);
  await db.execute({ sql: "UPDATE library_recordings SET file_id = ?, kind = ?, seconds = ?, updated_at = datetime('now') WHERE id = ?", args: [fileId, kind, seconds, id] });
  const uses = await db.execute({ sql: 'SELECT id, deal_id, file_id, section_id, target FROM room_videos WHERE library_recording_id = ?', args: [id] });
  for (const v of uses.rows) {
    // The room video can't be audio: that room keeps what it has (and stops following the recording).
    if (kind === 'audio' && v.section_id == null && v.target == null) {
      await db.execute({ sql: 'UPDATE room_videos SET library_recording_id = NULL WHERE id = ?', args: [Number(v.id)] });
      continue;
    }
    const dealId = Number(v.deal_id);
    const copy = await copyLibraryFileToDeal(db, fileId, dealId, u.id);
    await db.execute({ sql: "UPDATE room_videos SET file_id = ?, kind = ?, seconds = ?, updated_at = datetime('now') WHERE id = ?", args: [copy, kind, seconds, Number(v.id)] });
    await db.execute({ sql: 'DELETE FROM room_video_plays WHERE video_id = ?', args: [Number(v.id)] });
    await db.execute({ sql: 'DELETE FROM room_video_events WHERE video_id = ?', args: [Number(v.id)] });
    if (!(await fileInUse(db, dealId, Number(v.file_id), Number(v.id)))) await deleteFile(db, dealId, Number(v.file_id)).catch(() => undefined);
  }
  await deleteLibraryFile(db, old);
  return getRecording(db, id, u);
}

/** Takes it out of the library. Rooms that use it keep their own copy. */
export async function deleteRecording(db: Client, id: number, u: Actor): Promise<void> {
  const cur = await getRecording(db, id, u);
  mayEdit(cur);
  const fileId = await recordingFileId(db, id, u);
  await db.execute({ sql: 'UPDATE room_videos SET library_recording_id = NULL WHERE library_recording_id = ?', args: [id] });
  await db.execute({ sql: 'DELETE FROM library_recordings WHERE id = ?', args: [id] });
  await deleteLibraryFile(db, fileId);
}
