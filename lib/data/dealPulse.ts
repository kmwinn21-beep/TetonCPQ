/**
 * The Deals page's prospect activity: for each deal its stage, what's shared (proposal version, deal room, agreement,
 * signatures) and the latest thing a prospect did; a feed of prospect events across the deals; and the rooms a
 * prospect opened lately, live ones first ("viewing now" = a heartbeat in the last 75 seconds; the prospect view
 * sends one every 15 seconds while the page is visible).
 */
import type { Client, InValue } from '@libsql/client';
import { stageFacts } from './dealStage';
import { stageView, TURN_LABEL } from '@/lib/quote/stages';
import { bcPageTitle } from '@/lib/proposal/bcPages';

export type BadgeTone = 'p' | 'rm' | 'ag' | 'sg';
/** One shared thing, as a circle (short) that opens to a pill (label). */
export interface SharedBadge {
  key: string;
  short: string;
  label: string;
  tone: BadgeTone;
}
export type FeedKind = 'visits' | 'clicks' | 'comments' | 'agreement' | 'signatures';
export interface FeedEvent {
  id: string;
  quoteId: number;
  dealName: string;
  at: string;
  who: string;
  /** What they did (after the name). */
  text: string;
  detail: string | null;
  kind: FeedKind;
  icon: 'visit' | 'click' | 'download' | 'comment' | 'request' | 'agreement' | 'sign';
  action: { label: string; href: string } | null;
  live?: boolean;
}
export interface DealPulse {
  quoteId: number;
  /** Stage: index 0–4 of five, and its words. */
  stage: { index: number; label: string } | null;
  shared: SharedBadge[];
  last: { at: string; who: string; text: string } | null;
  live: { who: string; where: string } | null;
}
/** A room shared with the prospect now: a live link (not revoked, not expired), opened or not. */
export interface ActiveRoom {
  quoteId: number;
  dealName: string;
  ownerName: string | null;
  /** Someone on the link right now, and where. */
  live: { who: string; where: string } | null;
  lastVisit: { at: string; who: string } | null;
  /** Everyone it's shared with (opened = has visited). */
  people: Array<{ name: string; full: string; initials: string; opened: boolean }>;
  sharedAt: string;
  /** When it was first emailed (null: the link was copied, not emailed). */
  sentAt: string | null;
  /** The last day it opens (null: its clock starts on the first visit). */
  expiresOn: string | null;
  expiryDays: number | null;
  /** Expires within 3 days. */
  expiringSoon: boolean;
  visitsWeek: number;
  content: 'both' | 'room';
  /** The link's token (the rep can copy or preview it). */
  token: string;
}
export interface PulseData {
  deals: DealPulse[];
  feed: FeedEvent[];
  rooms: ActiveRoom[];
  /** Server time, so "2 min ago" is measured against the same clock. */
  now: string;
}

const LIVE_SECONDS = 75;
const FEED_DAYS = 30;
const s = (v: unknown) => (v == null ? null : String(v));
/**
 * Any stored time as SQLite's "YYYY-MM-DD HH:MM:SS" (UTC). Most already are; some (e-sign, imports) are ISO with a
 * zone. Unreadable values stay as they were (the page skips them).
 */
export function normTime(v: unknown): string {
  const t = String(v ?? '').trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(t)) return t;
  const iso = t.replace(' ', 'T');
  const n = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(t) ? `${t}T00:00:00Z` : /(Z|[+-]\d{2}:?\d{2})$/i.test(iso) ? iso : `${iso}Z`);
  return Number.isFinite(n) ? new Date(n).toISOString().replace('T', ' ').slice(0, 19) : t;
}
const excerpt = (v: unknown, n = 90) => {
  const t = String(v ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};
export const initialsOf = (name: string) =>
  name
    .replace(/@.*/, '')
    .replace(/[._-]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('') || '?';
/** "Jane Rivera" → "J. Rivera"; an email → its name part. */
export const shortName = (name: string) => {
  const n = name.includes('@') && !name.includes(' ') ? name.replace(/@.*/, '').replace(/[._-]+/g, ' ') : name;
  const w = n.trim().split(/\s+/);
  return w.length > 1 ? `${w[0]![0]!.toUpperCase()}. ${w.slice(1).join(' ')}` : w[0] ? w[0][0]!.toUpperCase() + w[0].slice(1) : name;
};

// Custom pages have no built-in name: just "the proposal".
const pageTitle = (id: string | null) => {
  const t = id ? bcPageTitle(id) : '';
  return t && t !== id ? t : 'the proposal';
};

/** Activity for these deals (the ones the person sees on the page). `withStage` off skips the stage (the costly part). */
export async function dealsPulse(db: Client, deals: Array<{ dealId: number; quoteId: number; customerName: string; ownerName?: string | null }>, opts: { withStage?: boolean } = {}): Promise<PulseData> {
  const now = String((await db.execute("SELECT datetime('now') AS t")).rows[0]!.t);
  if (!deals.length) return { deals: [], feed: [], rooms: [], now };
  const ids = deals.map((d) => d.dealId);
  const inList = ids.map(() => '?').join(',');
  const byDeal = new Map(deals.map((d) => [d.dealId, d]));
  const q = async (sql: string, extra: InValue[] = []) => (await db.execute({ sql: sql.replace('(:ids)', `(${inList})`), args: [...ids, ...extra] })).rows;
  const since = `-${FEED_DAYS} days`;

  // Who's who: the names the rep gave each email on the share link.
  const names = new Map<string, string>();
  const nameRows = await q('SELECT l.deal_id, e.email, e.name FROM share_link_emails e JOIN share_links l ON l.id = e.link_id WHERE l.deal_id IN (:ids)');
  for (const r of nameRows) if (r.name) names.set(`${r.deal_id}:${String(r.email).toLowerCase()}`, String(r.name));
  const who = (dealId: unknown, email: unknown, name?: unknown) => shortName(String(name || names.get(`${dealId}:${String(email ?? '').toLowerCase()}`) || email || 'Someone'));

  const feed: FeedEvent[] = [];
  const push = (dealId: number, e: Omit<FeedEvent, 'quoteId' | 'dealName'>) => {
    const d = byDeal.get(dealId);
    if (d) feed.push({ ...e, at: normTime(e.at), quoteId: d.quoteId, dealName: d.customerName });
  };

  // Opened the link (first time per person).
  for (const r of await q("SELECT l.deal_id, l.content, l.calc_only, l.matrix_only, e.id, e.email, e.name, e.first_opened_at FROM share_link_emails e JOIN share_links l ON l.id = e.link_id WHERE l.deal_id IN (:ids) AND e.first_opened_at >= datetime('now', ?)", [since]))
    push(Number(r.deal_id), { id: `open-${r.id}`, at: String(r.first_opened_at), who: who(r.deal_id, r.email, r.name), text: `opened the ${Number(r.calc_only) === 1 ? 'ROI calculator' : Number(r.matrix_only) === 1 ? 'decision matrix' : String(r.content) === 'room' ? 'deal room' : 'proposal'}`, detail: null, kind: 'visits', icon: 'visit', action: null });

  // What they did on the link: pages (grouped into a visit per person per hour), resources opened / clicked / downloaded.
  const ev = await q(
    "SELECT e.id, e.deal_id, e.email, e.target, e.kind, e.detail, e.created_at, r.title FROM resource_events e LEFT JOIN deal_resources r ON r.id = e.resource_id WHERE e.deal_id IN (:ids) AND e.created_at >= datetime('now', ?) AND e.kind IN ('page', 'open', 'click', 'download') ORDER BY e.id",
    [since],
  );
  const visits = new Map<string, { dealId: number; email: string; at: string; pages: Set<string>; last: string | null; id: string }>();
  for (const r of ev) {
    const dealId = Number(r.deal_id);
    const at = String(r.created_at);
    if (r.kind === 'page') {
      const k = `${dealId}:${r.email}:${at.slice(0, 13)}`;
      const v = visits.get(k) ?? { dealId, email: String(r.email), at, pages: new Set<string>(), last: null, id: `visit-${r.id}` };
      if (r.detail) v.pages.add(String(r.detail));
      v.last = s(r.detail);
      v.at = at;
      visits.set(k, v);
    } else if (r.kind === 'download') {
      push(dealId, { id: `ev-${r.id}`, at, who: who(dealId, r.email), text: r.target === 'proposal' ? 'downloaded the proposal PDF' : `downloaded ${String(r.title ?? 'a file')}`, detail: r.target === 'proposal' ? null : 'deal room', kind: 'clicks', icon: 'download', action: null });
    } else if (r.target === 'item' || r.target === 'team') {
      const what = r.target === 'team' ? 'your team page' : String(r.title ?? 'a resource');
      push(dealId, { id: `ev-${r.id}`, at, who: who(dealId, r.email), text: `${r.kind === 'click' ? 'clicked' : 'opened'} ${what}`, detail: 'deal room', kind: 'clicks', icon: 'click', action: null });
    }
  }
  for (const v of visits.values())
    push(v.dealId, { id: v.id, at: v.at, who: who(v.dealId, v.email), text: 'viewed the proposal', detail: `${v.pages.size} page${v.pages.size === 1 ? '' : 's'}${v.last ? ` · last: ${pageTitle(v.last)}` : ''}`, kind: 'visits', icon: 'visit', action: null });

  // Their comments (and answers to questions), on the proposal.
  for (const r of await q("SELECT id, deal_id, version_id, prospect_email, prospect_name, target_label, body, created_at FROM proposal_comments WHERE deal_id IN (:ids) AND prospect_email IS NOT NULL AND created_at >= datetime('now', ?)", [since]))
    push(Number(r.deal_id), { id: `c-${r.id}`, at: String(r.created_at), who: who(r.deal_id, r.prospect_email, r.prospect_name), text: r.target_label ? `commented on ${String(r.target_label)}` : 'commented', detail: `“${excerpt(r.body)}”`, kind: 'comments', icon: 'comment', action: r.version_id ? { label: 'Reply', href: `/proposal/${r.version_id}` } : null });

  // Requests: an agreement, or a proposal from a room-only link.
  for (const r of await q("SELECT id, deal_id, email, name, created_at FROM agreement_requests WHERE deal_id IN (:ids) AND created_at >= datetime('now', ?)", [since]))
    push(Number(r.deal_id), { id: `ar-${r.id}`, at: String(r.created_at), who: who(r.deal_id, r.email, r.name), text: 'requested an agreement', detail: null, kind: 'agreement', icon: 'request', action: { label: 'Open deal', href: `/quotes/${byDeal.get(Number(r.deal_id))?.quoteId}` } });
  for (const r of await q("SELECT id, deal_id, email, name, created_at FROM proposal_requests WHERE deal_id IN (:ids) AND created_at >= datetime('now', ?)", [since]))
    push(Number(r.deal_id), { id: `pr-${r.id}`, at: String(r.created_at), who: who(r.deal_id, r.email, r.name), text: 'requested a proposal', detail: null, kind: 'agreement', icon: 'request', action: { label: 'Open deal', href: `/quotes/${byDeal.get(Number(r.deal_id))?.quoteId}` } });

  // The agreement: what the prospect side did (uploads, comments, approvals).
  for (const r of await q(
    "SELECT e.id, a.deal_id, a.title AS doc, e.message, e.actor_email, e.actor_name, e.created_at FROM agreement_events e JOIN agreement_docs a ON a.id = e.agreement_id WHERE a.deal_id IN (:ids) AND e.actor_id IS NULL AND e.actor_email IS NOT NULL AND e.created_at >= datetime('now', ?)",
    [since],
  ))
    push(Number(r.deal_id), { id: `ag-${r.id}`, at: String(r.created_at), who: who(r.deal_id, r.actor_email, r.actor_name), text: excerpt(r.message, 70), detail: s(r.doc), kind: 'agreement', icon: 'agreement', action: { label: 'Open agreement', href: `/quotes/${byDeal.get(Number(r.deal_id))?.quoteId}` } });

  // Signatures: opened the signing page, signed.
  const signers = await q("SELECT g.id, r.deal_id, r.status, g.side, g.email, g.name, g.viewed_at, g.signed_at FROM signature_signers g JOIN signature_requests r ON r.id = g.request_id WHERE r.deal_id IN (:ids) AND r.status NOT IN ('voided', 'declined', 'expired') ORDER BY r.id");
  for (const r of signers) {
    if (r.side === 'teton') continue;
    const dealId = Number(r.deal_id);
    const href = `/quotes/${byDeal.get(dealId)?.quoteId}`;
    if (r.signed_at) push(dealId, { id: `sg-${r.id}`, at: String(r.signed_at), who: who(dealId, r.email, r.name), text: 'signed the agreement', detail: null, kind: 'signatures', icon: 'sign', action: { label: 'Open signatures', href } });
    else if (r.viewed_at) push(dealId, { id: `sv-${r.id}`, at: String(r.viewed_at), who: who(dealId, r.email, r.name), text: 'opened the signing page', detail: null, kind: 'signatures', icon: 'sign', action: null });
  }

  feed.sort((a, b) => b.at.localeCompare(a.at));

  // The deal room's mutual action plan: steps the prospect checked off.
  for (const r of await q(
    "SELECT c.rowid AS id, c.deal_id, c.step_id, c.done_by, c.done_email, c.done_at, s.title, s.body FROM room_plan_checks c JOIN room_sections s ON s.id = c.section_id AND s.deleted_at IS NULL WHERE c.deal_id IN (:ids) AND c.done_email IS NOT NULL AND c.user_id IS NULL AND c.done_at >= datetime('now', ?)",
    [since],
  )) {
    let step = 'a step';
    try {
      const b = JSON.parse(String(r.body)) as { phases?: Array<{ steps?: Array<{ id?: string; text?: string }> }> };
      step = (b.phases ?? []).flatMap((p) => p.steps ?? []).find((x) => x.id === String(r.step_id))?.text || step;
    } catch {}
    push(Number(r.deal_id), { id: `pc-${r.id}`, at: String(r.done_at), who: who(r.deal_id, r.done_email, r.done_by), text: `checked off “${excerpt(step, 60)}”`, detail: 'mutual action plan', kind: 'clicks', icon: 'click', action: null });
  }

  // Live: a heartbeat (or any event) in the last 75 seconds, and where.
  const liveRows = await q(
    "SELECT e.deal_id, e.email, e.target, e.detail, e.created_at, r.title FROM resource_events e LEFT JOIN deal_resources r ON r.id = e.resource_id WHERE e.deal_id IN (:ids) AND e.created_at >= datetime('now', ?) ORDER BY e.id DESC",
    [`-${LIVE_SECONDS} seconds`],
  );
  const live = new Map<number, Array<{ who: string; where: string; at: string }>>();
  for (const r of liveRows) {
    const dealId = Number(r.deal_id);
    const list = live.get(dealId) ?? [];
    const w = who(dealId, r.email);
    if (list.some((x) => x.who === w)) continue;
    const where = r.target === 'proposal' ? pageTitle(s(r.detail)) : r.target === 'team' ? 'your team page' : String(r.title ?? 'the deal room');
    list.push({ who: w, where, at: String(r.created_at) });
    live.set(dealId, list);
  }

  // What's shared: the newest live link (proposal version and/or room), the agreement, signatures.
  const links = await q("SELECT l.deal_id, l.content, l.calc_only, l.matrix_only, v.version_no, EXISTS (SELECT 1 FROM deal_resources r WHERE r.deal_id = l.deal_id AND r.deleted_at IS NULL) AS has_room FROM share_links l LEFT JOIN quote_versions v ON v.id = l.version_id WHERE l.deal_id IN (:ids) AND l.revoked_at IS NULL ORDER BY l.id");
  const docs = await q("SELECT deal_id, status FROM agreement_docs WHERE deal_id IN (:ids) AND status <> 'draft'");
  const shared = new Map<number, SharedBadge[]>();
  for (const id of ids) {
    const out: SharedBadge[] = [];
    const l = links.filter((x) => Number(x.deal_id) === id).pop();
    if (l) {
      if (String(l.content) !== 'room' && l.version_no != null) out.push({ key: 'p', short: `P${l.version_no}`, label: `Proposal v${l.version_no}`, tone: 'p' });
      if (Number(l.calc_only) === 1) out.push({ key: 'rm', short: 'ROI', label: 'ROI calculator', tone: 'rm' });
      else if (Number(l.matrix_only) === 1) out.push({ key: 'rm', short: 'DM', label: 'Decision matrix only', tone: 'rm' });
      else if (String(l.content) === 'room' || Number(l.has_room) === 1) out.push({ key: 'rm', short: 'DR', label: 'Deal room', tone: 'rm' });
    }
    const ds = docs.filter((x) => Number(x.deal_id) === id).map((x) => String(x.status));
    if (ds.length) {
      const st = ds.includes('with_teton') ? TURN_LABEL.teton : ds.includes('with_prospect') ? TURN_LABEL.prospect : ds.every((x) => x === 'signed') ? 'Signed' : 'Final';
      out.push({ key: 'ag', short: 'AG', label: `Agreement · ${st}`, tone: 'ag' });
    }
    const sg = signers.filter((x) => Number(x.deal_id) === id && x.side !== 'teton');
    if (sg.length) {
      const done = sg.filter((x) => x.signed_at).length;
      out.push(done === sg.length ? { key: 'sg', short: '✓', label: 'Signed', tone: 'sg' } : { key: 'sg', short: `${done}/${sg.length}`, label: `${done} of ${sg.length} signed`, tone: 'sg' });
    }
    shared.set(id, out);
  }

  // Stage (the costly part: a handful of queries per deal), in parallel.
  const stages = new Map<number, { index: number; label: string }>();
  if (opts.withStage !== false) {
    await Promise.all(
      ids.map(async (id) => {
        try {
          const f = await stageFacts(db, id);
          const v = stageView(f.facts);
          const cur = v.stages[v.current];
          const label = cur?.id === 'agreement' && f.facts.agreement.turn ? TURN_LABEL[f.facts.agreement.turn] : cur?.label ?? '';
          stages.set(id, { index: v.won ? 4 : v.current, label });
        } catch {
          /* a deal without a quote: no stage */
        }
      }),
    );
  }

  const lastBy = new Map<number, FeedEvent>();
  for (const e of feed) {
    const id = deals.find((d) => d.quoteId === e.quoteId)!.dealId;
    if (!lastBy.has(id)) lastBy.set(id, e);
  }
  const out: DealPulse[] = deals.map((d) => {
    const l = live.get(d.dealId)?.[0];
    const last = lastBy.get(d.dealId);
    return {
      quoteId: d.quoteId,
      stage: stages.get(d.dealId) ?? null,
      shared: shared.get(d.dealId) ?? [],
      last: last ? { at: last.at, who: last.who, text: last.text } : null,
      live: l ? { who: l.who, where: l.where } : null,
    };
  });

  // Live viewers lead the feed.
  for (const [dealId, list] of live) for (const l of list) push(dealId, { id: `live-${dealId}-${l.who}`, at: l.at, who: l.who, text: 'is viewing now', detail: l.where, kind: 'visits', icon: 'visit', action: null, live: true });
  feed.sort((a, b) => Number(!!b.live) - Number(!!a.live) || b.at.localeCompare(a.at));

  // Rooms shared now: each deal's live link (not revoked, not past its last day), opened or not. Live first, then the
  // latest visit, then the ones nobody has opened (newest share first).
  const linkRows = await q(
    "SELECT l.id, l.deal_id, l.token, l.content, l.created_at, l.expires_on, l.expiry_days FROM share_links l WHERE l.deal_id IN (:ids) AND l.revoked_at IS NULL AND (l.expiry_days IS NOT NULL OR l.expires_on >= date('now')) AND l.id = (SELECT MAX(id) FROM share_links x WHERE x.deal_id = l.deal_id AND x.revoked_at IS NULL)",
  );
  const linkIds = linkRows.map((r) => Number(r.id));
  const lin = linkIds.map(() => '?').join(',') || 'NULL';
  const emailsOf = linkIds.length ? (await db.execute({ sql: `SELECT link_id, email, name, emailed_at, first_opened_at, last_seen_at FROM share_link_emails WHERE link_id IN (${lin}) ORDER BY id`, args: linkIds })).rows : [];
  const evRows = linkIds.length ? (await db.execute({ sql: `SELECT link_id, email, created_at FROM resource_events WHERE link_id IN (${lin}) AND kind IN ('page', 'open', 'click', 'download', 'time') AND created_at >= datetime('now', '-7 days') ORDER BY id`, args: linkIds })).rows : [];
  const lastEv = linkIds.length ? (await db.execute({ sql: `SELECT link_id, email, MAX(created_at) AS at FROM resource_events WHERE link_id IN (${lin}) GROUP BY link_id, email`, args: linkIds })).rows : [];
  const soon = new Date(Date.parse(`${now.slice(0, 10)}T00:00:00Z`) + 3 * 86400000).toISOString().slice(0, 10);
  const rooms: ActiveRoom[] = [];
  for (const r of linkRows) {
    const dealId = Number(r.deal_id);
    const d = byDeal.get(dealId)!;
    const lid = Number(r.id);
    const em = emailsOf.filter((x) => Number(x.link_id) === lid);
    // The last visit: the latest of each person's last seen and last event.
    let lastVisit: { at: string; who: string } | null = null;
    for (const x of em) for (const at of [x.last_seen_at, x.first_opened_at]) if (at && (!lastVisit || normTime(at) > lastVisit.at)) lastVisit = { at: normTime(at), who: who(dealId, x.email, x.name) };
    for (const x of lastEv.filter((y) => Number(y.link_id) === lid)) if (x.at && (!lastVisit || normTime(x.at) > lastVisit.at)) lastVisit = { at: normTime(x.at), who: who(dealId, x.email) };
    const visited = new Set(lastEv.filter((y) => Number(y.link_id) === lid).map((y) => String(y.email).toLowerCase()));
    const people = em.map((x) => {
      const full = String(x.name || x.email);
      return { name: shortName(full), full, initials: initialsOf(full), opened: x.first_opened_at != null || visited.has(String(x.email).toLowerCase()) };
    });
    const sessions = new Set(evRows.filter((y) => Number(y.link_id) === lid).map((y) => `${y.email}:${String(y.created_at).slice(0, 13)}`));
    const l = live.get(dealId)?.[0];
    const sent = em.map((x) => x.emailed_at).filter(Boolean).map((x) => normTime(x)).sort()[0] ?? null;
    const expiresOn = r.expiry_days == null ? String(r.expires_on) : null;
    rooms.push({
      quoteId: d.quoteId,
      dealName: d.customerName,
      ownerName: d.ownerName ?? null,
      live: l ? { who: l.who, where: l.where } : null,
      lastVisit,
      people,
      sharedAt: normTime(r.created_at),
      sentAt: sent,
      expiresOn,
      expiryDays: r.expiry_days == null ? null : Number(r.expiry_days),
      expiringSoon: !!expiresOn && expiresOn <= soon,
      visitsWeek: sessions.size,
      content: String(r.content) === 'room' ? 'room' : 'both',
      token: String(r.token),
    });
  }
  rooms.sort((a, b) => Number(!!b.live) - Number(!!a.live) || (b.lastVisit?.at ?? '').localeCompare(a.lastVisit?.at ?? '') || b.sharedAt.localeCompare(a.sharedAt));

  return { deals: out, feed: feed.slice(0, 80), rooms, now };
}
