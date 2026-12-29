/**
 * The rep's room video and section notes (see lib/resources/roomVideo.ts): saved, replaced and removed by the rep,
 * served to the prospect only while what they belong to is shown, and played (how far, how often, which buttons).
 */
import type { Client, Row } from '@libsql/client';
import { MEDIA_TYPES, normalizeVideoSettings, type RoomVideo, type VideoKind, type VideoPlay } from '@/lib/resources/roomVideo';
import { dealOfQuote } from './dealRooms';
import { deleteFile } from './storedFiles';
import type { PublicLink } from './shareLinks';

const httpError = (message: string, status: number) => Object.assign(new Error(message), { status });
const json = <T>(v: unknown, d: T): T => {
  try {
    return v == null ? d : (JSON.parse(String(v)) as T);
  } catch {
    return d;
  }
};
const line = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

const toVideo = (x: Row): RoomVideo => ({
  id: Number(x.id),
  sectionId: x.section_id == null ? null : Number(x.section_id),
  kind: x.kind === 'audio' ? 'audio' : 'video',
  title: String(x.title ?? ''),
  seconds: Number(x.seconds) || 0,
  fileId: Number(x.file_id),
  settings: normalizeVideoSettings(json(x.settings, {})),
  updatedAt: String(x.updated_at),
});

/** The deal's room video and section notes (for sections that still exist), with who played them when asked. */
export async function listVideos(db: Client, dealId: number, o: { plays?: boolean; names?: Map<string, string> } = {}): Promise<RoomVideo[]> {
  const r = await db.execute({
    sql: `SELECT v.* FROM room_videos v LEFT JOIN room_sections s ON s.id = v.section_id
          WHERE v.deal_id = ? AND (v.section_id IS NULL OR (s.id IS NOT NULL AND s.deal_id = v.deal_id)) ORDER BY v.id`,
    args: [dealId],
  });
  const vids = r.rows.map(toVideo);
  if (!o.plays || !vids.length) return vids;
  const p = await db.execute({ sql: `SELECT p.* FROM room_video_plays p JOIN room_videos v ON v.id = p.video_id WHERE v.deal_id = ? ORDER BY p.last_at DESC`, args: [dealId] });
  const by = new Map<number, VideoPlay[]>();
  for (const x of p.rows) {
    const email = String(x.email);
    const list = by.get(Number(x.video_id)) ?? [];
    list.push({ email, name: o.names?.get(email) ?? null, plays: Number(x.plays), watched: Number(x.watched), clicks: json<Record<string, number>>(x.clicks, {}), lastAt: String(x.last_at) });
    by.set(Number(x.video_id), list);
  }
  return vids.map((v) => ({ ...v, plays: by.get(v.id) ?? [] }));
}

/** Names of the people on the deal's links, by email (for "Played by Maria"). */
export async function linkNames(db: Client, dealId: number): Promise<Map<string, string>> {
  const r = await db.execute({ sql: `SELECT e.email, e.name FROM share_link_emails e JOIN share_links l ON l.id = e.link_id WHERE l.deal_id = ?`, args: [dealId] });
  return new Map(r.rows.filter((x) => x.name).map((x) => [String(x.email).toLowerCase(), String(x.name)]));
}

/** Is a deal file in use by anything but this video (a card, a card's block, another video)? */
async function fileInUse(db: Client, dealId: number, fileId: number, exceptVideo: number): Promise<boolean> {
  const r = await db.execute({
    sql: `SELECT (SELECT COUNT(*) FROM room_videos WHERE file_id = ? AND id <> ?) + (SELECT COUNT(*) FROM deal_resources WHERE deal_id = ? AND (file_id = ? OR blocks LIKE ?)) AS n`,
    args: [fileId, exceptVideo, dealId, fileId, `%"fileId":${fileId}%`],
  });
  return Number(r.rows[0].n) > 0;
}

export interface VideoInput {
  sectionId: number | null;
  /** A new file (a recording or upload, or a card's video); leave out to keep the current one. */
  fileId?: unknown;
  kind?: unknown;
  title?: unknown;
  seconds?: unknown;
  settings?: unknown;
}

/** Add or change the room video (sectionId null) or a section's note. A new file starts its plays over. */
export async function saveVideo(db: Client, quoteId: number, input: VideoInput, userId: number | null): Promise<RoomVideo> {
  const d = await dealOfQuote(db, quoteId);
  const sectionId = input.sectionId == null ? null : Number(input.sectionId);
  if (sectionId != null) {
    const s = await db.execute({ sql: 'SELECT 1 FROM room_sections WHERE id = ? AND deal_id = ?', args: [sectionId, d.dealId] });
    if (!s.rows.length) throw httpError('Section not found', 404);
  }
  const cur = (await listVideos(db, d.dealId)).find((v) => v.sectionId === sectionId) ?? null;
  let fileId = cur?.fileId ?? null;
  let kind: VideoKind = cur?.kind ?? 'video';
  if (input.fileId != null) {
    const f = await db.execute({ sql: 'SELECT mime FROM stored_files WHERE id = ? AND deal_id = ? AND complete = 1', args: [Number(input.fileId), d.dealId] });
    if (!f.rows.length) throw httpError('File not found', 404);
    const mime = String(f.rows[0].mime).split(';')[0];
    if (!MEDIA_TYPES.test(mime)) throw httpError('Use a video or audio file (MP4, MOV, WebM, M4A, MP3)', 400);
    fileId = Number(input.fileId);
    kind = mime.startsWith('audio/') || input.kind === 'audio' ? 'audio' : 'video';
  }
  if (fileId == null) throw httpError('Record or upload a video first', 400);
  if (sectionId == null && kind === 'audio') throw httpError('The room video needs a video, not audio', 400);
  const seconds = input.seconds === undefined ? cur?.seconds ?? 0 : Math.min(60 * 60, Math.max(0, Number(input.seconds) || 0));
  const title = input.title === undefined ? cur?.title ?? '' : line(input.title, 80);
  const settings = normalizeVideoSettings(input.settings === undefined ? cur?.settings ?? {} : input.settings);
  if (cur) {
    const changed = fileId !== cur.fileId;
    await db.execute({ sql: "UPDATE room_videos SET file_id = ?, kind = ?, title = ?, seconds = ?, settings = ?, updated_at = datetime('now') WHERE id = ?", args: [fileId, kind, title, seconds, JSON.stringify(settings), cur.id] });
    if (changed) {
      await db.execute({ sql: 'DELETE FROM room_video_plays WHERE video_id = ?', args: [cur.id] });
      if (!(await fileInUse(db, d.dealId, cur.fileId, cur.id))) await deleteFile(db, d.dealId, cur.fileId).catch(() => undefined);
    }
  } else {
    await db.execute({ sql: 'INSERT INTO room_videos (deal_id, section_id, file_id, kind, title, seconds, settings, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', args: [d.dealId, sectionId, fileId, kind, title, seconds, JSON.stringify(settings), userId] });
  }
  return (await listVideos(db, d.dealId)).find((v) => v.sectionId === sectionId)!;
}

/** Take the room video (sectionId null) or a section's note away; its file goes too unless a card uses it. */
export async function removeVideo(db: Client, quoteId: number, sectionId: number | null): Promise<void> {
  const d = await dealOfQuote(db, quoteId);
  const cur = (await listVideos(db, d.dealId)).find((v) => v.sectionId === sectionId);
  if (!cur) return;
  await db.execute({ sql: 'DELETE FROM room_video_plays WHERE video_id = ?', args: [cur.id] });
  await db.execute({ sql: 'DELETE FROM room_videos WHERE id = ?', args: [cur.id] });
  if (!(await fileInUse(db, d.dealId, cur.fileId, cur.id))) await deleteFile(db, d.dealId, cur.fileId).catch(() => undefined);
}

/** What the prospect gets: the room video, and the notes on the sections they see (no file ids, no plays). */
export function publicVideos(vids: RoomVideo[], sectionIds: ReadonlySet<number>, pageIds: ReadonlySet<string>): RoomVideo[] {
  return vids
    .filter((v) => (v.sectionId == null ? true : sectionIds.has(v.sectionId)))
    .map((v) => ({ ...v, fileId: 0, settings: v.sectionId == null ? { ...v.settings, pageId: v.settings.pageId && pageIds.has(v.settings.pageId) ? v.settings.pageId : null, buttons: v.settings.buttons.filter((b) => (b.action !== 'section' && b.action !== 'comment') || (b.sectionId != null && sectionIds.has(b.sectionId))) } : { ...v.settings, buttons: [] } }));
}

/** A video the prospect may play (its section, if it has one, shown to them): its file. */
export async function videoFileFor(db: Client, dealId: number, videoId: number): Promise<number> {
  const r = await db.execute({
    sql: `SELECT v.file_id FROM room_videos v LEFT JOIN room_sections s ON s.id = v.section_id
          WHERE v.id = ? AND v.deal_id = ? AND (v.section_id IS NULL OR (s.id IS NOT NULL AND s.hidden = 0))`,
    args: [videoId, dealId],
  });
  if (!r.rows.length) throw httpError('Not found', 404);
  return Number(r.rows[0].file_id);
}

/** A prospect played it ({ start }: a new play), got this far, or tapped one of its buttons. */
export async function recordPlay(db: Client, l: PublicLink, email: string, videoId: number, e: { start?: unknown; watched?: unknown; click?: unknown }): Promise<void> {
  await videoFileFor(db, l.dealId, videoId);
  const who = email.trim().toLowerCase();
  if (!who) return;
  const watched = Math.min(60 * 60, Math.max(0, Number(e.watched) || 0));
  const click = line(e.click, 24).replace(/[^\w-]/g, '');
  const cur = await db.execute({ sql: 'SELECT clicks FROM room_video_plays WHERE video_id = ? AND email = ?', args: [videoId, who] });
  const clicks = json<Record<string, number>>(cur.rows[0]?.clicks, {});
  if (click) clicks[click] = (clicks[click] ?? 0) + 1;
  await db.execute({
    sql: `INSERT INTO room_video_plays (video_id, email, link_id, plays, watched, clicks) VALUES (?, ?, ?, ?, ?, ?)
          ON CONFLICT (video_id, email) DO UPDATE SET plays = plays + excluded.plays, watched = MAX(watched, excluded.watched), clicks = excluded.clicks, link_id = excluded.link_id, last_at = datetime('now')`,
    args: [videoId, who, l.id, e.start === true ? 1 : 0, watched, JSON.stringify(clicks)],
  });
}
