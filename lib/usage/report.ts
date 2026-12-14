/**
 * The Usage dashboard's shapes and the pure parts of the math: medians and averages, the range, and the
 * "Worth a look" findings worked out from a report. Browser-safe; the data comes from lib/data/usage.ts.
 */
import type { AreaKey } from './areas';

export const RANGES = [
  { key: '7d', label: '7 days', days: 7 },
  { key: '30d', label: '30 days', days: 30 },
  { key: 'quarter', label: 'Quarter', days: 91 },
  { key: 'year', label: 'Year', days: 365 },
] as const;
export type RangeKey = (typeof RANGES)[number]['key'];
export const rangeOf = (v: unknown): RangeKey => (RANGES.find((r) => r.key === v)?.key ?? '30d');
export const rangeDays = (k: RangeKey) => RANGES.find((r) => r.key === k)!.days;

/** Fewer deals than this on either side of a comparison: marked as a small sample. */
export const SMALL_SAMPLE = 5;
/** Open deals this long in their stage count as stalled. */
export const STALLED_DAYS = 21;
/** Features fewer people than this used in the range are "rarely used". */
export const RARELY_USED = 3;

export interface Stat {
  n: number;
  median: number | null;
  avg: number | null;
}
export function stat(xs: number[]): Stat {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return { n: 0, median: null, avg: null };
  const mid = Math.floor(v.length / 2);
  const median = v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
  return { n: v.length, median, avg: v.reduce((s, x) => s + x, 0) / v.length };
}

/** SQLite "YYYY-MM-DD HH:MM:SS" (UTC) or ISO, in ms. */
export function ms(at: string | null | undefined): number | null {
  if (!at) return null;
  const s = String(at);
  const t = Date.parse(s.includes('T') ? (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? s : `${s}Z`) : `${s.replace(' ', 'T')}Z`);
  return Number.isFinite(t) ? t : null;
}
export const DAY = 86_400_000;
/** Days from a to b (null when either is missing or b is before a). */
export function daysBetween(a: string | null | undefined, b: string | null | undefined): number | null {
  const x = ms(a);
  const y = ms(b);
  return x == null || y == null || y < x ? null : (y - x) / DAY;
}

/** "19 days", "1 day", "5 hrs" (under a day). */
export function daysLabel(d: number | null): string {
  if (d == null) return '—';
  if (d < 1) {
    const h = Math.max(1, Math.round(d * 24));
    return `${h} hr${h === 1 ? '' : 's'}`;
  }
  const n = Math.round(d);
  return `${n} day${n === 1 ? '' : 's'}`;
}

export type MeasureKey = 'quote' | 'proposal' | 'agreement';
export const MEASURES: Array<{ key: MeasureKey; label: string }> = [
  { key: 'quote', label: 'Quote → Sign' },
  { key: 'proposal', label: 'Proposal → Sign' },
  { key: 'agreement', label: 'Agreement → Sign' },
];
export interface CycleMeasure {
  key: MeasureKey;
  label: string;
  all: Stat;
  room: Stat;
  none: Stat;
  /** The same measure over the period before. */
  prev: Stat;
}
export interface CycleDeal {
  dealId: number;
  quoteId: number | null;
  name: string;
  owner: string | null;
  signedAt: string;
  /** Days from the start of each measure to signature (null: the deal skipped that stage, or its date isn't known). */
  days: Record<MeasureKey, number | null>;
  /** Whether the deal room was shared before each measure's start (Quote → Sign: any time before signature). */
  room: Record<MeasureKey, boolean>;
}
export interface StageWait {
  id: string;
  label: string;
  count: number;
  /** Median days in the stage so far. */
  median: number | null;
}
export interface DealRef {
  dealId: number;
  quoteId: number | null;
  name: string;
  owner: string | null;
  stage: string;
  days: number;
}
export interface Handoff {
  key: 'scope' | 'proposal' | 'draft' | 'counter';
  label: string;
  who: string;
  /** Done in the range, and the median days it took. */
  done: number;
  median: number | null;
  avg: number | null;
  /** Waiting now, and how many of those for over 3 days. */
  waiting: number;
  over3: number;
}
export interface FeatureUse {
  key: AreaKey;
  label: string;
  people: number;
  uses: number;
}
export interface PersonRow {
  id: number;
  name: string;
  role: string;
  lastActive: string | null;
  deals: number;
  proposals: number;
  /** Median days in Agreement for their deals signed in the range. */
  agreementDays: number | null;
}
export interface Kpi {
  now: number;
  prev: number;
  /** Six equal slices of the range, oldest first. */
  spark: number[];
}
export interface UsageReport {
  range: RangeKey;
  from: string;
  to: string;
  active: Kpi;
  activeOf: number;
  proposals: Kpi;
  signed: Kpi;
  waiting: { now: number; over3: number };
  cycle: { measures: CycleMeasure[]; deals: CycleDeal[] };
  stages: StageWait[];
  steps: StageWait[];
  stalled: DealRef[];
  /** Open deals in Proposal now, and how many have had the deal room shared. */
  proposalRooms: { open: number; withRoom: number; without: DealRef[] };
  handoffs: Handoff[];
  features: FeatureUse[];
  /** Uses by UTC day of week (0 = Sunday) × 24 + hour. */
  heat: number[];
  people: PersonRow[];
  links: { emailed: number; opened: number };
  /** When the usage log started (null: nothing logged yet). */
  logSince: string | null;
}

export type InsightTone = 'amber' | 'red' | 'purple' | 'grey';
export interface Insight {
  tone: InsightTone;
  strong: string;
  text: string;
  /** Opens a list on the page. */
  link?: { label: string; target: 'cycle-deals' | 'stalled' | 'no-room' | 'stages' | 'handoffs' | 'features' };
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What's worth a look, most telling first (at most 5). */
export function insights(r: UsageReport): Insight[] {
  const out: Insight[] = [];
  // Deal rooms and the sales cycle.
  const q = r.cycle.measures.find((m) => m.key === 'quote');
  if (q && q.room.median != null && q.none.median != null && q.room.n >= 2 && q.none.n >= 2) {
    const gap = Math.round(q.none.median - q.room.median);
    if (gap >= 3) {
      const rest = r.proposalRooms.open ? `, but only ${r.proposalRooms.withRoom} of the ${plural(r.proposalRooms.open, 'deal')} now in Proposal ${r.proposalRooms.withRoom === 1 ? 'has' : 'have'} one.` : '.';
      out.push({ tone: 'purple', strong: `Deals with a shared deal room sign ${gap} days sooner`, text: rest, link: r.proposalRooms.without.length ? { label: `See the ${r.proposalRooms.without.length} without →`, target: 'no-room' } : undefined });
    } else if (gap <= -3) {
      out.push({ tone: 'grey', strong: `Deals with a shared deal room take ${-gap} days longer to sign`, text: '. Worth checking what those rooms hold.', link: { label: 'See the deals →', target: 'cycle-deals' } });
    }
  }
  // The slowest stage, and inside Agreement the slowest step.
  const slow = [...r.stages].filter((s) => s.count > 0 && s.median != null).sort((a, b) => b.median! - a.median!)[0];
  if (slow && slow.median! >= 7) {
    const step = slow.id === 'agreement' ? [...r.steps].filter((s) => s.count > 0 && s.median != null).sort((a, b) => b.median! - a.median!)[0] : null;
    if (step && step.median! >= 3)
      out.push({ tone: 'amber', strong: `${step.label} is where Agreement waits`, text: `: ${plural(step.count, 'deal')} there, a median ${daysLabel(step.median)} so far.`, link: { label: 'See the stages →', target: 'stages' } });
    else out.push({ tone: 'amber', strong: `${slow.label} is the slowest stage`, text: `: ${plural(slow.count, 'deal')} there, a median ${daysLabel(slow.median)} so far.`, link: { label: 'See the stages →', target: 'stages' } });
  }
  // The slowest handoff.
  const h = [...r.handoffs].filter((x) => x.median != null && x.done > 0).sort((a, b) => b.median! - a.median!)[0];
  if (h && h.median! >= 2) {
    const others = r.handoffs.filter((x) => x !== h && x.median != null);
    const fast = others.length && others.every((x) => x.median! < 1) ? '; every other handoff takes under a day' : '';
    out.push({ tone: 'red', strong: `${h.label} takes ${daysLabel(h.median)}`, text: ` (${h.who})${fast}.${h.waiting ? ` ${h.waiting} waiting now.` : ''}`, link: { label: 'See handoffs →', target: 'handoffs' } });
  }
  // Prospects opening what's sent.
  if (r.links.emailed >= 5) {
    const pct = Math.round((r.links.opened / r.links.emailed) * 100);
    if (pct < 60) out.push({ tone: 'amber', strong: `Prospects opened ${pct}% of the links emailed`, text: ` (${r.links.opened} of ${r.links.emailed}). A follow-up call may help.` });
  }
  // Stalled deals.
  if (r.stalled.length) {
    const by = new Map<string, number>();
    for (const d of r.stalled) if (d.owner) by.set(d.owner, (by.get(d.owner) ?? 0) + 1);
    const top = [...by].sort((a, b) => b[1] - a[1])[0];
    const who = top && r.stalled.length >= 3 && top[1] * 2 > r.stalled.length ? ` ${top[1] === r.stalled.length ? 'All' : top[1]} ${top[1] === 1 ? 'is' : 'are'} ${top[0]}’s.` : '';
    out.push({ tone: 'grey', strong: `${plural(r.stalled.length, 'deal hasn’t', 'deals haven’t')} moved in ${STALLED_DAYS}+ days.`, text: who, link: { label: 'See stalled deals →', target: 'stalled' } });
  }
  // Features hardly anyone uses (only once the log has some history).
  if (r.logSince && r.active.now >= 3) {
    const rare = r.features.filter((f) => f.people < RARELY_USED);
    if (rare.length) {
      const names = rare.slice(0, 3).map((f) => f.label);
      const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0];
      out.push({ tone: 'amber', strong: `${list}${rare.length > 3 ? ` and ${rare.length - 3} more` : ''} ${rare.length === 1 ? 'was' : 'were'} rarely used`, text: `: fewer than ${RARELY_USED} people in this period.`, link: { label: 'See feature use →', target: 'features' } });
    }
  }
  return out.slice(0, 5);
}
