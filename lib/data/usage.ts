/**
 * The Usage dashboard (admins, RevOps and the VP of Sales): what gets used, the sales cycle, where deals wait, and
 * each person's activity.
 *
 * - Feature use, "When people work", deals worked and last active come from usage_events, logged as people open
 *   pages and features (logUse; lib/usage/track.ts). They start from the day that log shipped.
 * - Everything about deals comes from history the app already keeps: the stage facts (lib/data/dealStage.ts), deal
 *   room sharing (share link emails), proposal requests and signatures.
 */
import type { Client } from '@libsql/client';
import { AGREEMENT_STEPS, STAGES, stageView } from '@/lib/quote/stages';
import { AREAS, areaOfPath, isArea } from '@/lib/usage/areas';
import { DEFAULT_MARKET } from '@/lib/markets/access';
import {
  DAY,
  MEASURES,
  STALLED_DAYS,
  daysBetween,
  ms,
  rangeDays,
  stat,
  type CycleDeal,
  type DealRef,
  type Handoff,
  type MeasureKey,
  type RangeKey,
  type StageWait,
  type UsageReport,
} from '@/lib/usage/report';
import { stageFacts } from './dealStage';
import { listRoles } from './roles';

const sqlAt = (t: number) => new Date(t).toISOString().replace('T', ' ').slice(0, 19);

/** Count a use: a page (by its address) or a feature (by its key, on a deal by quote id). False: not counted. */
export async function logUse(db: Client, userId: number, input: { path?: unknown; area?: unknown; quoteId?: unknown }): Promise<boolean> {
  let area: string;
  let quoteId: number | null = null;
  let versionId: number | null = null;
  if (typeof input.path === 'string') {
    const m = areaOfPath(input.path.slice(0, 300));
    if (!m) return false;
    area = m.area;
    quoteId = m.quoteId ?? null;
    versionId = m.versionId ?? null;
  } else if (isArea(input.area)) {
    area = input.area;
    const q = Number(input.quoteId);
    quoteId = Number.isInteger(q) && q > 0 ? q : null;
  } else return false;
  let dealId: number | null = null;
  if (quoteId) dealId = Number((await db.execute({ sql: 'SELECT deal_id FROM quotes WHERE id = ?', args: [quoteId] })).rows[0]?.deal_id ?? 0) || null;
  else if (versionId) dealId = Number((await db.execute({ sql: 'SELECT q.deal_id FROM quote_versions v JOIN quotes q ON q.id = v.quote_id WHERE v.id = ?', args: [versionId] })).rows[0]?.deal_id ?? 0) || null;
  // The same person, feature and deal within 10 minutes is one use (reloads, going back and forth).
  const recent = await db.execute({
    sql: "SELECT 1 FROM usage_events WHERE user_id = ? AND area = ? AND deal_id IS ? AND created_at >= datetime('now', '-10 minutes') LIMIT 1",
    args: [userId, area, dealId],
  });
  if (recent.rows.length) return false;
  await db.execute({ sql: 'INSERT INTO usage_events (user_id, area, deal_id) VALUES (?, ?, ?)', args: [userId, area, dealId] });
  // Keep about two years (the Year view compares with the year before).
  if (Math.random() < 0.01) await db.execute("DELETE FROM usage_events WHERE created_at < datetime('now', '-800 days')");
  return true;
}

/** Run fn over items, a few at a time. */
async function pool<T, R>(items: T[], size: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

export interface UsageFilters {
  range: RangeKey;
  /** A market code (deals in it, people whose home market it is); null: all. */
  market: string | null;
  /** A role key (people with it, deals they own); null: all. */
  role: string | null;
  /** For tests. */
  now?: Date;
}

export async function usageReport(db: Client, f: UsageFilters): Promise<UsageReport> {
  const now = (f.now ?? new Date()).getTime();
  const span = rangeDays(f.range) * DAY;
  const from = now - span;
  const prevFrom = from - span;
  const inRange = (t: number | null) => t != null && t >= from && t <= now;
  const inPrev = (t: number | null) => t != null && t >= prevFrom && t < from;
  const slice = (t: number | null) => (t == null || t < from || t > now ? -1 : Math.min(5, Math.floor(((t - from) / span) * 6)));
  const spark = (ts: Array<number | null>) => {
    const s = [0, 0, 0, 0, 0, 0];
    for (const t of ts) {
      const i = slice(t);
      if (i >= 0) s[i]++;
    }
    return s;
  };

  // People.
  const roleName = new Map((await listRoles(db)).map((r) => [r.key, r.name]));
  const users = (await db.execute('SELECT id, name, role, home_market FROM users WHERE active = 1 ORDER BY name')).rows
    .map((r) => ({ id: Number(r.id), name: String(r.name), role: String(r.role), market: String(r.home_market ?? DEFAULT_MARKET) }))
    .filter((u) => (!f.role || u.role === f.role) && (!f.market || u.market === f.market));
  const ids = users.map((u) => u.id);
  const inIds = ids.length ? `user_id IN (${ids.join(',')})` : '0';

  // The usage log.
  const fromAt = sqlAt(from);
  const nowAt = sqlAt(now);
  const prevAt = sqlAt(prevFrom);
  const features = new Map((await db.execute({ sql: `SELECT area, COUNT(DISTINCT user_id) AS people, COUNT(*) AS uses FROM usage_events WHERE created_at >= ? AND created_at <= ? AND ${inIds} GROUP BY area`, args: [fromAt, nowAt] })).rows.map((r) => [String(r.area), { people: Number(r.people), uses: Number(r.uses) }]));
  const activeNow = Number((await db.execute({ sql: `SELECT COUNT(DISTINCT user_id) AS n FROM usage_events WHERE created_at >= ? AND created_at <= ? AND ${inIds}`, args: [fromAt, nowAt] })).rows[0].n);
  const activePrev = Number((await db.execute({ sql: `SELECT COUNT(DISTINCT user_id) AS n FROM usage_events WHERE created_at >= ? AND created_at < ? AND ${inIds}`, args: [prevAt, fromAt] })).rows[0].n);
  const activeSpark = [0, 0, 0, 0, 0, 0];
  for (const r of (await db.execute({ sql: `SELECT MIN(5, CAST((julianday(created_at) - julianday(?)) * 6 / ? AS INTEGER)) AS b, COUNT(DISTINCT user_id) AS n FROM usage_events WHERE created_at >= ? AND created_at <= ? AND ${inIds} GROUP BY b`, args: [fromAt, span / DAY, fromAt, nowAt] })).rows) {
    const b = Number(r.b);
    if (b >= 0 && b < 6) activeSpark[b] = Number(r.n);
  }
  const heat = new Array(168).fill(0);
  for (const r of (await db.execute({ sql: `SELECT CAST(strftime('%w', created_at) AS INTEGER) AS d, CAST(strftime('%H', created_at) AS INTEGER) AS h, COUNT(*) AS n FROM usage_events WHERE created_at >= ? AND created_at <= ? AND ${inIds} GROUP BY d, h`, args: [fromAt, nowAt] })).rows) heat[Number(r.d) * 24 + Number(r.h)] = Number(r.n);
  const worked = new Map((await db.execute({ sql: `SELECT user_id, COUNT(DISTINCT deal_id) AS n FROM usage_events WHERE created_at >= ? AND created_at <= ? AND deal_id IS NOT NULL AND ${inIds} GROUP BY user_id`, args: [fromAt, nowAt] })).rows.map((r) => [Number(r.user_id), Number(r.n)]));
  const lastActive = new Map((await db.execute(`SELECT user_id, MAX(created_at) AS at FROM usage_events WHERE ${inIds} GROUP BY user_id`)).rows.map((r) => [Number(r.user_id), String(r.at)]));
  const logSince = (await db.execute('SELECT MIN(created_at) AS at FROM usage_events')).rows[0]?.at;

  // Deals: open and signed ones, not archived.
  const roleOf = new Map((await db.execute('SELECT id, role FROM users')).rows.map((r) => [Number(r.id), String(r.role)]));
  const deals = (await db.execute({
    sql: `SELECT d.id, d.customer_name, d.status, d.owner_id, u.name AS owner, (SELECT MIN(id) FROM quotes q WHERE q.deal_id = d.id) AS quote_id
          FROM deals d LEFT JOIN users u ON u.id = d.owner_id
          WHERE d.archived_at IS NULL AND d.status IN ('open', 'won')${f.market ? ' AND COALESCE(d.market, ?) = ?' : ''}`,
    args: f.market ? [DEFAULT_MARKET, f.market] : [],
  })).rows
    .map((r) => ({ id: Number(r.id), name: String(r.customer_name), status: String(r.status), ownerId: r.owner_id == null ? null : Number(r.owner_id), owner: r.owner == null ? null : String(r.owner), quoteId: r.quote_id == null ? null : Number(r.quote_id) }))
    .filter((d) => d.quoteId != null && (!f.role || (d.ownerId != null && roleOf.get(d.ownerId) === f.role)));
  const dealIds = new Set(deals.map((d) => d.id));

  // When each deal's room was first shared: the first email of a link that shows the deal room.
  const roomAt = new Map(
    (await db.execute(`
      SELECT l.deal_id, MIN(e.emailed_at) AS at FROM share_link_emails e JOIN share_links l ON l.id = e.link_id
      WHERE e.emailed_at IS NOT NULL AND l.calc_only = 0 AND l.matrix_only = 0
        AND (l.content = 'room' OR EXISTS (SELECT 1 FROM deal_rooms r WHERE r.deal_id = l.deal_id AND r.enabled = 1))
      GROUP BY l.deal_id`)).rows.map((r) => [Number(r.deal_id), String(r.at)]),
  );

  const facts = await pool(deals, 8, async (d) => {
    try {
      const sf = await stageFacts(db, d.id);
      return { d, f: sf.facts, v: stageView(sf.facts) };
    } catch {
      return null;
    }
  });

  const cycleDeals: CycleDeal[] = [];
  const prevDays: Record<MeasureKey, number[]> = { quote: [], proposal: [], agreement: [] };
  const proposalAts: Array<number | null> = [];
  const signedAts: Array<number | null> = [];
  let proposalsPrev = 0;
  let signedPrev = 0;
  const stageDays: number[][] = [[], [], [], []];
  const stepDays = new Map<string, number[]>(AGREEMENT_STEPS.map((s) => [s.id, []]));
  const stalled: DealRef[] = [];
  const noRoom: DealRef[] = [];
  let inProposal = 0;
  const h = {
    scope: { done: [] as number[], waiting: [] as number[] },
    draft: { done: [] as number[], waiting: [] as number[] },
    counter: { done: [] as number[], waiting: [] as number[] },
  };
  const ownedProposals = new Map<number, number>();
  const ownedAgreement = new Map<number, number[]>();

  for (const x of facts) {
    if (!x) continue;
    const { d, f: sf, v } = x;
    const at = (i: number) => (v.stages[i]?.state === 'skipped' ? null : v.stages[i]?.at ?? null);
    const room = roomAt.get(d.id) ?? null;
    const roomBefore = (start: string | null) => room != null && start != null && ms(room)! <= ms(start)!;

    // Proposals sent (the deal reached Proposal).
    const pAt = ms(at(2));
    if (inRange(pAt)) {
      proposalAts.push(pAt);
      if (d.ownerId != null) ownedProposals.set(d.ownerId, (ownedProposals.get(d.ownerId) ?? 0) + 1);
    } else if (inPrev(pAt)) proposalsPrev++;

    // Signed: the sales cycle. Every deal starts at Quote, so for Quote → Sign a room shared any time before signature
    // counts; for Proposal and Agreement it has to be shared before the deal reached that stage.
    const signed = v.won ? at(4) : null;
    const sAt = ms(signed);
    const starts: Record<MeasureKey, string | null> = { quote: at(0), proposal: at(2), agreement: at(3) };
    if (signed && inRange(sAt)) {
      signedAts.push(sAt);
      const days = { quote: daysBetween(starts.quote, signed), proposal: daysBetween(starts.proposal, signed), agreement: daysBetween(starts.agreement, signed) };
      cycleDeals.push({ dealId: d.id, quoteId: d.quoteId, name: d.name, owner: d.owner, signedAt: signed, days, room: { quote: roomBefore(signed), proposal: roomBefore(starts.proposal), agreement: roomBefore(starts.agreement) } });
      if (d.ownerId != null && days.agreement != null) ownedAgreement.set(d.ownerId, [...(ownedAgreement.get(d.ownerId) ?? []), days.agreement]);
    } else if (signed && inPrev(sAt)) {
      signedPrev++;
      for (const m of MEASURES) {
        const n = daysBetween(starts[m.key], signed);
        if (n != null) prevDays[m.key].push(n);
      }
    }

    // Handoffs done in the range.
    const a = sf.agreement;
    if (sf.scope && inRange(ms(sf.scope.approvedAt))) {
      const n = daysBetween(at(1), sf.scope.approvedAt);
      if (n != null) h.scope.done.push(n);
    }
    if (a.requestedAt && a.draftedAt && inRange(ms(a.draftedAt))) {
      const n = daysBetween(a.requestedAt, a.draftedAt);
      if (n != null) h.draft.done.push(n);
    }
    if (a.signing?.prospectSignedAt && a.signedAt && inRange(ms(a.signedAt))) {
      const n = daysBetween(a.signing.prospectSignedAt, a.signedAt);
      if (n != null) h.counter.done.push(n);
    }

    // Open deals: where they wait now.
    if (v.won || d.status !== 'open') continue;
    const cur = Math.min(3, v.current);
    const start = at(cur) ?? sf.createdAt;
    const inStage = Math.max(0, (now - (ms(start) ?? now)) / DAY);
    stageDays[cur].push(inStage);
    const ref: DealRef = { dealId: d.id, quoteId: d.quoteId, name: d.name, owner: d.owner, stage: STAGES[cur].label, days: inStage };
    if (inStage >= STALLED_DAYS) stalled.push(ref);
    if (cur === 2) {
      inProposal++;
      if (!room) noRoom.push(ref);
    }
    if (cur === 3 && v.agreementStep) {
      const step = v.agreementSteps.find((s) => s.id === v.agreementStep);
      const stepAt = step?.at ?? (v.agreementStep === 'redlines' ? a.sentAt : null) ?? at(3);
      const n = daysBetween(stepAt, sqlAt(now));
      stepDays.get(v.agreementStep)!.push(n ?? inStage);
    }
    // Handoffs waiting now.
    if (cur === 1 && (sf.hasPlans || sf.hasCounts) && (!sf.scope || sf.scope.stale)) h.scope.waiting.push(daysBetween(at(1), sqlAt(now)) ?? 0);
    if (a.requestedAt && !a.draftedAt && !a.sentAt) h.draft.waiting.push(daysBetween(a.requestedAt, sqlAt(now)) ?? 0);
    if (a.signing?.prospectSigned && !a.signedAt) h.counter.waiting.push(daysBetween(a.signing.prospectSignedAt, sqlAt(now)) ?? 0);
  }

  // Proposals the prospect asked for in the deal room.
  const pr = { done: [] as number[], waiting: [] as number[] };
  const openIds = new Set(facts.filter((x) => x && !x.v.won && x.d.status === 'open').map((x) => x!.d.id));
  for (const r of (await db.execute('SELECT deal_id, created_at, sent_at FROM proposal_requests')).rows) {
    const id = Number(r.deal_id);
    if (!dealIds.has(id)) continue;
    if (r.sent_at && inRange(ms(String(r.sent_at)))) {
      const n = daysBetween(String(r.created_at), String(r.sent_at));
      if (n != null) pr.done.push(n);
    } else if (!r.sent_at && openIds.has(id)) pr.waiting.push(daysBetween(String(r.created_at), sqlAt(now)) ?? 0);
  }
  const handoff = (key: Handoff['key'], label: string, who: string, x: { done: number[]; waiting: number[] }): Handoff => {
    const s = stat(x.done);
    return { key, label, who, done: s.n, median: s.median, avg: s.avg, waiting: x.waiting.length, over3: x.waiting.filter((n) => n > 3).length };
  };
  const handoffs = [
    handoff('scope', 'Scope approval', 'RevOps', h.scope),
    handoff('proposal', 'Proposal the prospect asked for', 'Deal owner', pr),
    handoff('draft', 'First agreement draft', 'Teton', h.draft),
    handoff('counter', 'Countersignature', 'Countersigner', h.counter),
  ];

  // Share links emailed in the range, and how many were opened.
  let emailed = 0;
  let opened = 0;
  for (const r of (await db.execute({ sql: 'SELECT l.deal_id, e.first_opened_at FROM share_link_emails e JOIN share_links l ON l.id = e.link_id WHERE e.emailed_at >= ? AND e.emailed_at <= ?', args: [fromAt, nowAt] })).rows) {
    if (!dealIds.has(Number(r.deal_id))) continue;
    emailed++;
    if (r.first_opened_at) opened++;
  }

  const measures = MEASURES.map((m) => {
    const with_ = cycleDeals.filter((c) => c.days[m.key] != null);
    return {
      key: m.key,
      label: m.label,
      all: stat(with_.map((c) => c.days[m.key]!)),
      room: stat(with_.filter((c) => c.room[m.key]).map((c) => c.days[m.key]!)),
      none: stat(with_.filter((c) => !c.room[m.key]).map((c) => c.days[m.key]!)),
      prev: stat(prevDays[m.key]),
    };
  });
  const stages: StageWait[] = STAGES.slice(0, 4).map((s, i) => ({ id: s.id, label: s.label, count: stageDays[i].length, median: stat(stageDays[i]).median }));
  const steps: StageWait[] = AGREEMENT_STEPS.map((s) => ({ id: s.id, label: s.label, count: stepDays.get(s.id)!.length, median: stat(stepDays.get(s.id)!).median }));
  const byDays = (a: DealRef, b: DealRef) => b.days - a.days;

  return {
    range: f.range,
    from: fromAt,
    to: nowAt,
    active: { now: activeNow, prev: activePrev, spark: activeSpark },
    activeOf: users.length,
    proposals: { now: proposalAts.length, prev: proposalsPrev, spark: spark(proposalAts) },
    signed: { now: signedAts.length, prev: signedPrev, spark: spark(signedAts) },
    waiting: { now: handoffs.reduce((s, x) => s + x.waiting, 0), over3: handoffs.reduce((s, x) => s + x.over3, 0) },
    cycle: { measures, deals: cycleDeals.sort((a, b) => b.signedAt.localeCompare(a.signedAt)) },
    stages,
    steps,
    stalled: stalled.sort(byDays),
    proposalRooms: { open: inProposal, withRoom: inProposal - noRoom.length, without: noRoom.sort(byDays) },
    handoffs,
    features: AREAS.map((a) => ({ key: a.key, label: a.label, people: features.get(a.key)?.people ?? 0, uses: features.get(a.key)?.uses ?? 0 })).sort((a, b) => b.people - a.people || b.uses - a.uses),
    heat,
    people: users
      .map((u) => ({ id: u.id, name: u.name, role: roleName.get(u.role) ?? u.role, lastActive: lastActive.get(u.id) ?? null, deals: worked.get(u.id) ?? 0, proposals: ownedProposals.get(u.id) ?? 0, agreementDays: stat(ownedAgreement.get(u.id) ?? []).median }))
      .sort((a, b) => (b.lastActive ?? '').localeCompare(a.lastActive ?? '') || a.name.localeCompare(b.name)),
    links: { emailed, opened },
    logSince: logSince ? String(logSince) : null,
  };
}
