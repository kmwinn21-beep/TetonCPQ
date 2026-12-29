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
