/**
 * Insights → Deal rooms: what prospects bookmark across deal rooms. Counts the people on the links (never the deal's
 * own team previewing), for bookmarks still saved, made in the period picked.
 * - "Moved on": deals that reached a new stage after their first bookmark.
 * - Time: average time spent in rooms with a bookmark against visited rooms without one.
 * - Most bookmarked: the same library item across deals counts as one; other cards and sections by their title.
 */
import type { Client } from '@libsql/client';

export const ROOM_PERIODS = [
  { key: '30', label: 'Last 30 days', days: 30 },
  { key: '90', label: 'Last 90 days', days: 90 },
  { key: '365', label: 'Last year', days: 365 },
  { key: 'all', label: 'All time', days: null },
] as const;
export type RoomPeriod = (typeof ROOM_PERIODS)[number]['key'];
export const roomPeriodOf = (s: string | undefined): RoomPeriod => (ROOM_PERIODS.some((p) => p.key === s) ? (s as RoomPeriod) : '90');

export interface RoomInsights {
  bookmarks: number;
  rooms: number;
  people: number;
  /** Deals with a bookmark that reached a new stage after the first one. */
  movedOn: { n: number; of: number };
  /** Average seconds spent in a room: with a bookmark, and visited rooms without one. */
  time: { withMark: number | null; without: number | null };
  top: Array<{ title: string; type: string; library: boolean; count: number; deals: number }>;
  latest: Array<{ quoteId: number; deal: string; who: string; title: string; where: string | null; kind: 's' | 'c'; at: string }>;
  videos: VideoInsights;
}

/** Plays of the reps' room videos and notes, from prospects (the team's own plays aren't recorded). */
export interface VideoInsights {
  plays: number;
  people: number;
  rooms: number;
  /** Videos and notes recorded in the period. */
  recorded: number;
  /** Plays that reached the end (90%+), by kind. */
  toEnd: { n: number; of: number; audio: { n: number; of: number }; video: { n: number; of: number } };
  taps: { n: number; by: Array<{ label: string; n: number }> };
  /** Deals with a play that reached a new stage after the first one, against visited rooms with no videos. */
  movedOn: { n: number; of: number; without: { n: number; of: number } };
  where: Array<{ key: 'room' | 'section' | 'page' | 'round' | 'calc'; label: string; plays: number; toEnd: number }>;
  reps: Array<{ name: string; notes: number; plays: number; toEnd: number }>;
}
const WHERE_LABEL = { room: 'Room videos', section: 'Notes on room sections', page: 'Notes on proposal pages', round: 'Agreement walkthroughs', calc: 'ROI calculator walkthroughs' } as const;

async function videoInsights(db: Client, since: string, market: string | null): Promise<VideoInsights> {
  const mk = market ? 'AND d.market = ?' : '';
  const args = [since, ...(market ? [market] : [])];
  const ev = await db.execute({
    sql: `SELECT e.kind, e.email, e.label, e.watched, e.at, v.id AS vid, v.deal_id, v.kind AS vkind, v.seconds, v.section_id, v.target, v.created_by, u.name AS rep
          FROM room_video_events e JOIN room_videos v ON v.id = e.video_id JOIN deals d ON d.id = v.deal_id LEFT JOIN users u ON u.id = v.created_by
          WHERE e.at >= ? ${mk} AND d.archived_at IS NULL ORDER BY e.at`,
    args,
  });
  const rec = await db.execute({
    sql: `SELECT v.id, v.created_by, u.name AS rep FROM room_videos v JOIN deals d ON d.id = v.deal_id LEFT JOIN users u ON u.id = v.created_by WHERE v.created_at >= ? ${mk} AND d.archived_at IS NULL`,
    args,
  });
  const groupOf = (x: Record<string, unknown>) => {
    const t = String(x.target ?? '');
    return t.startsWith('calc:') ? 'calc' : t.startsWith('round:') || t === 'agreement' ? 'round' : t.startsWith('page:') ? 'page' : x.section_id != null ? 'section' : 'room';
  };
  const plays = ev.rows.filter((x) => x.kind === 'play');
  const taps = ev.rows.filter((x) => x.kind === 'tap');
  const ended = (x: (typeof plays)[number]) => Number(x.seconds) > 0 && Number(x.watched) / Number(x.seconds) >= 0.9;
  const frac = (xs: typeof plays) => ({ n: xs.filter(ended).length, of: xs.length });
  const tapBy = new Map<string, number>();
  for (const x of taps) tapBy.set(String(x.label ?? 'A button'), (tapBy.get(String(x.label ?? 'A button')) ?? 0) + 1);

  // Moved on: a stage reached after the deal's first play; against rooms visited in the period with no videos at all.
  const firstPlay = new Map<number, string>();
  for (const x of plays) if (!firstPlay.has(Number(x.deal_id))) firstPlay.set(Number(x.deal_id), String(x.at));
  const stageAfter = async (deal: number, at: string) => (await db.execute({ sql: 'SELECT 1 FROM deal_stage_reached WHERE deal_id = ? AND reached_at > ? LIMIT 1', args: [deal, at] })).rows.length > 0;
  let moved = 0;
  for (const [d, at] of firstPlay) if (await stageAfter(d, at)) moved++;
  const quiet = await db.execute({
    sql: `SELECT e.deal_id, MIN(e.created_at) AS at FROM resource_events e JOIN deals d ON d.id = e.deal_id
          WHERE e.kind = 'time' AND e.created_at >= ? ${mk} AND d.archived_at IS NULL AND NOT EXISTS (SELECT 1 FROM room_videos v WHERE v.deal_id = e.deal_id) GROUP BY e.deal_id`,
    args,
  });
  let quietMoved = 0;
  for (const x of quiet.rows) if (await stageAfter(Number(x.deal_id), String(x.at))) quietMoved++;

  const where = (['room', 'section', 'page', 'round', 'calc'] as const)
    .map((key) => {
      const xs = plays.filter((x) => groupOf(x) === key);
      return { key, label: WHERE_LABEL[key], plays: xs.length, toEnd: xs.length ? xs.filter(ended).length / xs.length : 0 };
    })
    .filter((w) => w.plays > 0);
  const reps = new Map<string, { name: string; notes: Set<number>; plays: number; ended: number }>();
  const repOf = (id: unknown, name: unknown) => {
    const k = String(id ?? 'none');
    const r = reps.get(k) ?? { name: name ? String(name) : 'Someone', notes: new Set<number>(), plays: 0, ended: 0 };
    reps.set(k, r);
    return r;
  };
  for (const x of rec.rows) repOf(x.created_by, x.rep).notes.add(Number(x.id));
  for (const x of plays) {
    const r = repOf(x.created_by, x.rep);
    r.notes.add(Number(x.vid));
    r.plays++;
    if (ended(x)) r.ended++;
  }
  return {
    plays: plays.length,
    people: new Set(plays.map((x) => `${x.deal_id}|${x.email}`)).size,
    rooms: firstPlay.size,
    recorded: rec.rows.length,
    toEnd: { ...frac(plays), audio: frac(plays.filter((x) => x.vkind === 'audio')), video: frac(plays.filter((x) => x.vkind !== 'audio')) },
    taps: { n: taps.length, by: [...tapBy].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n).slice(0, 3) },
    movedOn: { n: moved, of: firstPlay.size, without: { n: quietMoved, of: quiet.rows.length } },
    where,
    reps: [...reps.values()]
      .filter((r) => r.plays > 0 || r.notes.size > 0)
      .map((r) => ({ name: r.name, notes: r.notes.size, plays: r.plays, toEnd: r.plays ? r.ended / r.plays : 0 }))
      .sort((a, b) => b.plays - a.plays || b.notes - a.notes)
      .slice(0, 8),
  };
}

export async function roomInsights(db: Client, opts: { period: RoomPeriod; market: string | null }, now = new Date()): Promise<RoomInsights> {
  const days = ROOM_PERIODS.find((p) => p.key === opts.period)?.days ?? null;
  const since = days == null ? '1970-01-01 00:00:00' : new Date(now.getTime() - days * 86400000).toISOString().replace('T', ' ').slice(0, 19);
  const mk = opts.market ? 'AND d.market = ?' : '';
  const args = (extra: Array<string | number> = []) => [since, ...(opts.market ? [opts.market] : []), ...extra];
  const r = await db.execute({
    sql: `SELECT b.deal_id, b.email, b.name, b.kind, b.target_id, b.created_at, d.customer_name,
                 (SELECT q.id FROM quotes q WHERE q.deal_id = b.deal_id ORDER BY q.id LIMIT 1) AS quote_id,
                 s.title AS s_title, s.type AS s_type, r.title AS r_title, r.kind AS r_kind, r.library_item_id
          FROM room_bookmarks b JOIN deals d ON d.id = b.deal_id
          LEFT JOIN room_sections s ON s.id = b.section_id AND s.deleted_at IS NULL
          LEFT JOIN deal_resources r ON b.kind = 'c' AND r.id = b.target_id AND r.deleted_at IS NULL
          WHERE b.removed_at IS NULL AND b.team = 0 AND b.created_at >= ? ${mk} AND d.archived_at IS NULL
          ORDER BY b.created_at DESC, b.id DESC`,
    args: args(),
  });
  const rows = r.rows.filter((x) => (x.kind === 'c' ? x.r_title != null : x.s_title != null));
  const fill = (t: unknown, deal: unknown) => String(t ?? '').replace(/\{customer\}/gi, String(deal ?? ''));
  const deals = new Set(rows.map((x) => Number(x.deal_id)));
  const people = new Set(rows.map((x) => `${x.deal_id}|${x.email}`));

  // Moved on: a stage reached after the deal's first bookmark.
  const first = new Map<number, string>();
  for (const x of rows) {
    const d = Number(x.deal_id);
    const at = String(x.created_at);
    if (!first.has(d) || at < first.get(d)!) first.set(d, at);
  }
  let moved = 0;
  for (const [d, at] of first) {
    const s = await db.execute({ sql: 'SELECT 1 FROM deal_stage_reached WHERE deal_id = ? AND reached_at > ? LIMIT 1', args: [d, at] });
    if (s.rows.length) moved++;
  }

  // Time in rooms (prospects' time events in the period), with a bookmark or without.
  const t = await db.execute({
    sql: `SELECT e.deal_id, SUM(e.value) AS secs FROM resource_events e JOIN deals d ON d.id = e.deal_id
          WHERE e.kind = 'time' AND e.created_at >= ? ${mk} AND d.archived_at IS NULL GROUP BY e.deal_id`,
    args: args(),
  });
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const withMark = t.rows.filter((x) => deals.has(Number(x.deal_id))).map((x) => Number(x.secs));
  const without = t.rows.filter((x) => !deals.has(Number(x.deal_id))).map((x) => Number(x.secs));

  // Most bookmarked.
  const groups = new Map<string, { title: string; type: string; library: boolean; count: number; deals: Set<number> }>();
  for (const x of rows) {
    const lib = x.kind === 'c' && x.library_item_id != null;
    const key = x.kind === 's' ? `s|${x.s_type}|${fill(x.s_title, '').toLowerCase()}` : lib ? `l|${x.library_item_id}` : `c|${x.r_kind}|${String(x.r_title).toLowerCase()}`;
    const g = groups.get(key) ?? { title: x.kind === 's' ? fill(x.s_title, '{customer}') : String(x.r_title), type: x.kind === 's' ? 'section' : String(x.r_kind), library: lib, count: 0, deals: new Set<number>() };
    g.count++;
    g.deals.add(Number(x.deal_id));
    groups.set(key, g);
  }
  const top = [...groups.values()]
    .sort((a, b) => b.count - a.count || b.deals.size - a.deals.size || a.title.localeCompare(b.title))
    .slice(0, 8)
    .map((g) => ({ title: g.title, type: g.type, library: g.library, count: g.count, deals: g.deals.size }));

  return {
    videos: await videoInsights(db, since, opts.market),
    bookmarks: rows.length,
    rooms: deals.size,
    people: people.size,
    movedOn: { n: moved, of: first.size },
    time: { withMark: avg(withMark), without: avg(without) },
    top,
    latest: rows.slice(0, 8).map((x) => ({
      quoteId: Number(x.quote_id),
      deal: String(x.customer_name ?? ''),
      who: x.name ? String(x.name) : String(x.email),
      title: x.kind === 's' ? fill(x.s_title, x.customer_name) : String(x.r_title),
      where: x.kind === 'c' && x.s_title != null ? fill(x.s_title, x.customer_name) : null,
      kind: x.kind === 'c' ? ('c' as const) : ('s' as const),
      at: String(x.created_at),
    })),
  };
}
