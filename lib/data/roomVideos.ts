/**
 * The rep's room video and section notes (see lib/resources/roomVideo.ts): saved, replaced and removed by the rep,
 * served to the prospect only while what they belong to is shown, and played (how far, how often, which buttons).
 */
import { bcPageTitle } from '@/lib/proposal/bcPages';
import type { Client, Row } from '@libsql/client';
import { MEDIA_TYPES, TARGET_RE, calcWhere, isRoomVideo, normalizeVideoSettings, type RoomVideo, type VideoEvent, type VideoKind, type VideoPlay } from '@/lib/resources/roomVideo';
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
  target: x.target == null ? null : String(x.target),
  internal: Number(x.internal) === 1,
  kind: x.kind === 'audio' ? 'audio' : 'video',
  title: String(x.title ?? ''),
  seconds: Number(x.seconds) || 0,
  fileId: Number(x.file_id),
  settings: normalizeVideoSettings(json(x.settings, {})),
  updatedAt: String(x.updated_at),
  by: x.by_name == null ? null : { name: String(x.by_name), photoUrl: x.by_photo == null ? null : `/api/users/${Number(x.created_by)}/photo?v=${encodeURIComponent(String(x.by_photo))}` },
});

/** Which video: the room video, a section's note, or a note on a proposal page or agreement round. */
export interface VideoKey {
  sectionId: number | null;
  target?: string | null;
}
const sameKey = (v: RoomVideo, k: VideoKey) => v.sectionId === (k.sectionId ?? null) && v.target === (k.target ?? null);

/** The deal's videos and notes (notes on sections that still exist), with who played them when asked. */
export async function listVideos(db: Client, dealId: number, o: { plays?: boolean; names?: Map<string, string> } = {}): Promise<RoomVideo[]> {
  const r = await db.execute({
    sql: `SELECT v.*, u.name AS by_name, up.photo_updated_at AS by_photo,
            (SELECT COUNT(DISTINCT x.deal_id) FROM room_videos x WHERE x.library_recording_id = v.library_recording_id) AS lib_rooms
          FROM room_videos v LEFT JOIN room_sections s ON s.id = v.section_id LEFT JOIN users u ON u.id = v.created_by LEFT JOIN user_profiles up ON up.user_id = v.created_by
          WHERE v.deal_id = ? AND (v.section_id IS NULL OR (s.id IS NOT NULL AND s.deal_id = v.deal_id)) ORDER BY v.id`,
    args: [dealId],
  });
  const vids = r.rows.map(toVideo);
  if (!o.plays || !vids.length) return vids;
  // The rep's view: the library recording each came from.
  r.rows.forEach((x, i) => x.library_recording_id != null && Object.assign(vids[i], { libraryId: Number(x.library_recording_id), libraryRooms: Number(x.lib_rooms) || 0 }));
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
export async function fileInUse(db: Client, dealId: number, fileId: number, exceptVideo: number): Promise<boolean> {
  const r = await db.execute({
    sql: `SELECT (SELECT COUNT(*) FROM room_videos WHERE file_id = ? AND id <> ?) + (SELECT COUNT(*) FROM deal_resources WHERE deal_id = ? AND (file_id = ? OR blocks LIKE ?)) AS n`,
    args: [fileId, exceptVideo, dealId, fileId, `%"fileId":${fileId}%`],
  });
  return Number(r.rows[0].n) > 0;
}

export interface VideoInput {
  sectionId: number | null;
  target?: unknown;
  /** Agreement notes: Teton only. */
  internal?: unknown;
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
  const target = input.target == null || input.target === '' ? null : String(input.target);
  if (target != null) {
    if (sectionId != null || !TARGET_RE.test(target)) throw httpError('Not a page, round or the agreement', 400);
    if (target.startsWith('round:')) {
      const r = await db.execute({ sql: 'SELECT 1 FROM agreement_rounds r JOIN agreement_docs a ON a.id = r.agreement_id WHERE r.id = ? AND a.deal_id = ?', args: [Number(target.slice(6)), d.dealId] });
      if (!r.rows.length) throw httpError('Round not found', 404);
    }
  }
  const key = { sectionId, target };
  if (sectionId != null) {
    const s = await db.execute({ sql: 'SELECT 1 FROM room_sections WHERE id = ? AND deal_id = ?', args: [sectionId, d.dealId] });
    if (!s.rows.length) throw httpError('Section not found', 404);
  }
  const cur = (await listVideos(db, d.dealId)).find((v) => sameKey(v, key)) ?? null;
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
  if (isRoomVideo(key) && kind === 'audio') throw httpError('The room video needs a video, not audio', 400);
  const internal = target?.startsWith('round:') || target?.startsWith('calc:') ? (input.internal === undefined ? cur?.internal ?? false : input.internal === true) : false;
  const seconds = input.seconds === undefined ? cur?.seconds ?? 0 : Math.min(60 * 60, Math.max(0, Number(input.seconds) || 0));
  const title = input.title === undefined ? cur?.title ?? '' : line(input.title, 80);
  const settings = normalizeVideoSettings(input.settings === undefined ? cur?.settings ?? {} : input.settings);
  if (cur) {
    const changed = fileId !== cur.fileId;
    await db.execute({ sql: "UPDATE room_videos SET file_id = ?, kind = ?, title = ?, seconds = ?, settings = ?, internal = ?, updated_at = datetime('now') WHERE id = ?", args: [fileId, kind, title, seconds, JSON.stringify(settings), internal ? 1 : 0, cur.id] });
    if (changed) {
      // A new file is no longer the library's recording (applyRecording links it again).
      await db.execute({ sql: 'UPDATE room_videos SET library_recording_id = NULL WHERE id = ?', args: [cur.id] });
      await db.execute({ sql: 'DELETE FROM room_video_plays WHERE video_id = ?', args: [cur.id] });
      await db.execute({ sql: 'DELETE FROM room_video_events WHERE video_id = ?', args: [cur.id] });
      if (!(await fileInUse(db, d.dealId, cur.fileId, cur.id))) await deleteFile(db, d.dealId, cur.fileId).catch(() => undefined);
    }
  } else {
    await db.execute({ sql: 'INSERT INTO room_videos (deal_id, section_id, target, internal, file_id, kind, title, seconds, settings, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', args: [d.dealId, sectionId, target, internal ? 1 : 0, fileId, kind, title, seconds, JSON.stringify(settings), userId] });
  }
  return (await listVideos(db, d.dealId)).find((v) => sameKey(v, key))!;
}

/** Take a video or note away; its file goes too unless a card uses it. */
export async function removeVideo(db: Client, quoteId: number, key: VideoKey): Promise<void> {
  const d = await dealOfQuote(db, quoteId);
  const cur = (await listVideos(db, d.dealId)).find((v) => sameKey(v, key));
  if (!cur) return;
  await db.execute({ sql: 'DELETE FROM room_video_plays WHERE video_id = ?', args: [cur.id] });
  await db.execute({ sql: 'DELETE FROM room_video_events WHERE video_id = ?', args: [cur.id] });
  await db.execute({ sql: 'DELETE FROM room_videos WHERE id = ?', args: [cur.id] });
  if (!(await fileInUse(db, d.dealId, cur.fileId, cur.id))) await deleteFile(db, d.dealId, cur.fileId).catch(() => undefined);
}

/** What the prospect gets: the room video, and the notes on the sections they see (no file ids, no plays). */
export function publicVideos(vids: RoomVideo[], sectionIds: ReadonlySet<number>, pageIds: ReadonlySet<string>): RoomVideo[] {
  return vids
    .filter((v) => v.target == null && (v.sectionId == null ? true : sectionIds.has(v.sectionId)))
    .map((v) => ({ ...v, fileId: 0, settings: isRoomVideo(v) ? { ...v.settings, pageId: v.settings.pageId && pageIds.has(v.settings.pageId) ? v.settings.pageId : null, buttons: v.settings.buttons.filter((b) => (b.action !== 'section' && b.action !== 'comment') || (b.sectionId != null && sectionIds.has(b.sectionId))) } : { ...v.settings, buttons: [] } }));
}

/**
 * A video the prospect may play: the room video, a note on a section shown to them, on a proposal page, or (when
 * `agreement`: they can see the agreement) a shared note on a round Teton has sent. Its file, and its target.
 */
export async function videoFileFor(db: Client, dealId: number, videoId: number, o: { agreement?: boolean } = {}): Promise<number> {
  const r = await db.execute({
    sql: `SELECT v.file_id, v.target, v.internal, (SELECT sent_at FROM agreement_rounds WHERE 'round:' || id = v.target) AS sent, (SELECT side FROM agreement_rounds WHERE 'round:' || id = v.target) AS side FROM room_videos v LEFT JOIN room_sections s ON s.id = v.section_id
          WHERE v.id = ? AND v.deal_id = ? AND (v.section_id IS NULL OR (s.id IS NOT NULL AND s.hidden = 0))`,
    args: [videoId, dealId],
  });
  const x = r.rows[0];
  if (!x) throw httpError('Not found', 404);
  // A round note: shared, and on a round the prospect has (their own, or one Teton sent). The whole agreement's: agreement access.
  if (String(x.target ?? '').startsWith('round:') && (!o.agreement || Number(x.internal) === 1 || (x.side !== 'prospect' && x.sent == null))) throw httpError('Not found', 404);
  if (x.target === 'agreement' && !o.agreement) throw httpError('Not found', 404);
  if (String(x.target ?? '').startsWith('calc:') && Number(x.internal) === 1) throw httpError('Not found', 404);
  return Number(x.file_id);
}

/** Is this video a note on an agreement round or the whole agreement (so the agreement's access applies)? */
export async function isRoundNote(db: Client, dealId: number, videoId: number): Promise<boolean> {
  const r = await db.execute({ sql: "SELECT 1 FROM room_videos WHERE id = ? AND deal_id = ? AND (target LIKE 'round:%' OR target = 'agreement')", args: [videoId, dealId] });
  return r.rows.length > 0;
}

/** The notes on proposal pages, for the proposal on the link (no file ids, no plays). */
export async function proposalNotes(db: Client, dealId: number): Promise<RoomVideo[]> {
  return (await listVideos(db, dealId)).filter((v) => v.target?.startsWith('page:')).map((v) => ({ ...v, fileId: 0, settings: { ...v.settings, buttons: [] } }));
}

/** Shared notes on these agreement rounds (the ones the prospect has), and the whole agreement's, for the prospect. */
export async function roundNotes(db: Client, dealId: number, roundIds: number[]): Promise<RoomVideo[]> {
  const want = new Set(roundIds.map((id) => `round:${id}`));
  return (await listVideos(db, dealId)).filter((v) => v.target && (want.has(v.target) || v.target === 'agreement') && !v.internal).map((v) => ({ ...v, fileId: 0, settings: { ...v.settings, buttons: [] } }));
}

/** Shared notes on the ROI calculator, for the prospect (no file ids, no plays). */
export async function calcNotes(db: Client, dealId: number): Promise<RoomVideo[]> {
  return (await listVideos(db, dealId)).filter((v) => v.target?.startsWith('calc:') && !v.internal).map((v) => ({ ...v, fileId: 0, settings: { ...v.settings, buttons: [] } }));
}

/** Every play and tap on the deal's videos (Activity's timeline), newest first. */
export async function videoEvents(db: Client, dealId: number, sinceDays: number | null): Promise<VideoEvent[]> {
  const r = await db.execute({
    sql: `SELECT e.* FROM room_video_events e JOIN room_videos v ON v.id = e.video_id WHERE v.deal_id = ? ${sinceDays ? "AND e.at >= datetime('now', ?)" : ''} ORDER BY e.at DESC, e.id DESC LIMIT 500`,
    args: sinceDays ? [dealId, `-${sinceDays} days`] : [dealId],
  });
  return r.rows.map((x) => ({ videoId: Number(x.video_id), email: String(x.email), kind: x.kind === 'tap' ? 'tap' : 'play', label: x.label == null ? null : String(x.label), watched: Number(x.watched) || 0, rate: Number(x.rate) || 1, at: String(x.at) }));
}

/** A prospect played it ({ start }: a new play), got this far, or tapped one of its buttons. */
export async function recordPlay(db: Client, l: PublicLink, email: string, videoId: number, e: { start?: unknown; watched?: unknown; click?: unknown; label?: unknown; rate?: unknown }, o: { agreement?: boolean } = {}): Promise<void> {
  await videoFileFor(db, l.dealId, videoId, o);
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
  // The timeline: a play starts a row that keeps how far it got; a tap is its own row.
  const rate = Math.min(4, Math.max(0.25, Number(e.rate) || 1));
  if (e.start === true) await db.execute({ sql: 'INSERT INTO room_video_events (video_id, email, kind, watched, rate) VALUES (?, ?, ?, ?, ?)', args: [videoId, who, 'play', watched, rate] });
  else if (watched > 0)
    await db.execute({
      sql: `UPDATE room_video_events SET watched = MAX(watched, ?), rate = ? WHERE id = (SELECT id FROM room_video_events WHERE video_id = ? AND email = ? AND kind = 'play' ORDER BY id DESC LIMIT 1)`,
      args: [watched, rate, videoId, who],
    });
  if (click) await db.execute({ sql: 'INSERT INTO room_video_events (video_id, email, kind, label) VALUES (?, ?, ?, ?)', args: [videoId, who, 'tap', line(e.label, 60) || click] });
}

/** A calculator note on Activity: "the ROI calculator", "Annual Return in the ROI calculator", "Staffing Alignment in the ROI calculator". */
const calcActivityName = (t: string) => {
  const w = calcWhere(t);
  return w.kind === 'whole' ? 'the ROI calculator' : `${w.name} in the ROI calculator`;
};

/** A video or note on Activity's grid: what it's on ("Room video", a section, a proposal page, an agreement round). */
export interface VideoActivityItem {
  id: number;
  kind: VideoKind;
  title: string;
  seconds: number;
  group: 'room' | 'section' | 'page' | 'round' | 'calc';
  where: string;
  /** A proposal page's id (Activity names it from the page on screen when it can). */
  pageId: string | null;
}
export interface VideoActivity {
  items: VideoActivityItem[];
  events: VideoEvent[];
}

/** The deal's videos and notes, and every play and tap on them in the period (Activity). */
export async function videoActivity(db: Client, dealId: number, days: number): Promise<VideoActivity> {
  const r = await db.execute({
    sql: `SELECT v.id, v.kind, v.title, v.seconds, v.section_id, v.target, s.title AS s_title, s.type AS s_type, s.deleted_at AS s_gone,
            (SELECT d.name || ' · round ' || ar.no FROM agreement_rounds ar JOIN agreement_documents d ON d.id = ar.document_id WHERE 'round:' || ar.id = v.target) AS round_name
          FROM room_videos v LEFT JOIN room_sections s ON s.id = v.section_id WHERE v.deal_id = ? ORDER BY v.id`,
    args: [dealId],
  });
  const items: VideoActivityItem[] = [];
  for (const x of r.rows) {
    const target = x.target == null ? null : String(x.target);
    if (x.section_id != null && x.s_gone != null) continue;
    const pageId = target?.startsWith('page:') ? target.slice(5) : null;
    const group: VideoActivityItem['group'] = target?.startsWith('calc:') ? 'calc' : target?.startsWith('round:') || target === 'agreement' ? 'round' : pageId ? 'page' : x.section_id != null ? 'section' : 'room';
    const where = group === 'calc' ? calcActivityName(target!) : group === 'room' ? 'Room video' : group === 'section' ? String(x.s_title || 'A section') : group === 'round' ? (target === 'agreement' ? 'The whole agreement' : String(x.round_name ?? 'An agreement round')) : pageId === '*' ? 'The whole proposal' : bcPageTitle(pageId!);
    items.push({ id: Number(x.id), kind: x.kind === 'audio' ? 'audio' : 'video', title: String(x.title ?? ''), seconds: Number(x.seconds) || 0, group, where, pageId: pageId === '*' ? null : pageId });
  }
  return { items, events: items.length ? await videoEvents(db, dealId, days) : [] };
}
