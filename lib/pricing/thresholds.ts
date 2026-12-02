/**
 * Approval thresholds per price book item: how low a price can go before someone has to approve it. Admins and
 * Rev Ops set them in the item's Guardrails tab; the approval workflow that will read them comes later (today's
 * guardrail checks in ./guardrails keep working as they are).
 *
 * Thresholds are a price (in the market's currency, per the item's unit) or a percent off the market's list price.
 * From the top: the rep limit (lowest price with no approval), then tiers (an approval role and the lowest price it
 * covers), then the hard floor (the lowest price anyone can quote).
 */
import type { Billing } from './catalog';

export type ThresholdMode = 'price' | 'pct';

export interface ThresholdTier {
  /** An approval role's id (see ApprovalRole). */
  role: string;
  /** The lowest price (or the most % off) this role can approve. */
  down: number | null;
}

export interface MarketThresholds {
  /** Lowest price (or most % off) a rep can quote with no approval. */
  repLimit: number | null;
  tiers: ThresholdTier[];
  /** Nothing below this can be quoted. */
  floor: number | null;
}

export type ConditionKey = 'pilotBelow' | 'introLonger' | 'creditAbove' | 'smallDeal' | 'volume';

export interface ThresholdCondition {
  key: ConditionKey;
  on: boolean;
  /** pilotBelow: price · introLonger: months · creditAbove: % · smallDeal: beds · volume: beds. */
  value: number | null;
  /** volume: the extra % off reps get on deals that size. */
  extra?: number | null;
  /** Who approves (not used by volume, which widens the rep limit). */
  role: string;
}

export interface ItemThresholds {
  mode: ThresholdMode;
  /** One set for every market, as % off each market's list (mode 'pct'); off: each market has its own. */
  sameEverywhere: boolean;
  /** By market code; 'US' always. */
  markets: Record<string, MarketThresholds>;
  conditions: ThresholdCondition[];
  /** Shown to approvers. */
  note: string;
}

export interface ApprovalRole {
  id: string;
  name: string;
  /** The people who can approve for this role. */
  userIds: number[];
}

export const DEFAULT_APPROVAL_ROLES: ApprovalRole[] = [
  { id: 'deal_desk', name: 'Deal Desk', userIds: [] },
  { id: 'exec', name: 'VP Sales or CEO', userIds: [] },
];

export const CONDITION_DEFS: Array<{ key: ConditionKey; label: string; unit: string; billing: Billing[] }> = [
  { key: 'pilotBelow', label: 'The pilot price is below', unit: 'price', billing: ['monthly'] },
  { key: 'introLonger', label: 'An intro rate runs longer than', unit: 'months', billing: ['monthly'] },
  { key: 'creditAbove', label: 'A credit on this item is above', unit: '%', billing: ['once'] },
  { key: 'smallDeal', label: 'The deal is smaller than', unit: 'beds', billing: ['monthly', 'once', 'years'] },
  { key: 'volume', label: 'Volume: allow more off list on big deals', unit: 'beds', billing: ['monthly', 'once', 'years'] },
];

export const emptyMarket = (): MarketThresholds => ({ repLimit: null, tiers: [], floor: null });

export const defaultThresholds = (): ItemThresholds => ({
  mode: 'price',
  sameEverywhere: true,
  markets: { US: emptyMarket() },
  conditions: CONDITION_DEFS.map((c) => ({ key: c.key, on: false, value: null, role: DEFAULT_APPROVAL_ROLES[0].id, ...(c.key === 'volume' ? { extra: null } : {}) })),
  note: '',
});

const num = (v: unknown, max: number): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.min(max, Math.round(n * 100) / 100);
};
const id = (v: unknown) => String(v ?? '').replace(/[^a-z0-9_-]/gi, '').slice(0, 40);

/** Clean anything stored or sent: known keys, numbers ≥ 0 (percentages ≤ 100), at most 6 tiers. */
export function normalizeThresholds(raw: unknown, markets: readonly string[] = ['US']): ItemThresholds {
  const x = (raw && typeof raw === 'object' ? raw : {}) as Partial<ItemThresholds>;
  const mode: ThresholdMode = x.mode === 'pct' ? 'pct' : 'price';
  const cap = mode === 'pct' ? 100 : 1e7;
  const mkt = (m: unknown): MarketThresholds => {
    const y = (m && typeof m === 'object' ? m : {}) as Partial<MarketThresholds>;
    return {
      repLimit: num(y.repLimit, cap),
      tiers: (Array.isArray(y.tiers) ? y.tiers : []).slice(0, 6).map((t) => ({ role: id((t as ThresholdTier)?.role), down: num((t as ThresholdTier)?.down, cap) })).filter((t) => t.role),
      floor: num(y.floor, cap),
    };
  };
  const src = (x.markets && typeof x.markets === 'object' ? x.markets : {}) as Record<string, unknown>;
  const out: Record<string, MarketThresholds> = { US: mkt(src.US) };
  for (const code of markets) if (code !== 'US' && src[code]) out[code] = mkt(src[code]);
  const given = Array.isArray(x.conditions) ? (x.conditions as ThresholdCondition[]) : [];
  const conditions = CONDITION_DEFS.map((d) => {
    const c = given.find((g) => g?.key === d.key);
    const max = d.unit === '%' ? 100 : d.unit === 'price' ? 1e7 : 100000;
    return { key: d.key, on: !!c?.on, value: num(c?.value, max), role: id(c?.role) || DEFAULT_APPROVAL_ROLES[0].id, ...(d.key === 'volume' ? { extra: num(c?.extra, 100) } : {}) };
  });
  return {
    mode,
    sameEverywhere: x.sameEverywhere !== false,
    markets: out,
    conditions,
    note: String(x.note ?? '').replace(/\s+/g, ' ').trim().slice(0, 500),
  };
}

/**
 * What's wrong with a market's thresholds, in plain words: each step down must be lower than the one above it (in
 * price mode; in % mode, more off), and nothing above list price.
 */
export function thresholdProblems(m: MarketThresholds, mode: ThresholdMode, list: number | null): string[] {
  const out: string[] = [];
  const steps: Array<[string, number]> = [];
  if (m.repLimit != null) steps.push(['The rep limit', m.repLimit]);
  m.tiers.forEach((t, i) => t.down != null && steps.push([`Tier ${i + 1}`, t.down]));
  if (m.floor != null) steps.push(['The floor', m.floor]);
  for (let i = 1; i < steps.length; i++) {
    const [a, av] = steps[i - 1];
    const [b, bv] = steps[i];
    if (mode === 'price' ? bv > av : bv < av) out.push(`${b} should be ${mode === 'price' ? 'at or below' : 'at least as much off as'} ${a.toLowerCase()}.`);
  }
  if (mode === 'price' && list != null && m.repLimit != null && m.repLimit > list) out.push('The rep limit is above the list price.');
  if (mode === 'pct' && steps.some(([, v]) => v > 100)) out.push('Percent off can’t be more than 100.');
  return out;
}

/** "Thresholds: rep $9, Deal Desk $7.50, floor $6 · 2 conditions" (History). */
export function thresholdSummary(t: ItemThresholds | null, roles: ApprovalRole[] = DEFAULT_APPROVAL_ROLES): string {
  if (!t) return 'none';
  const m = t.markets.US ?? emptyMarket();
  const v = (n: number | null) => (n == null ? '—' : t.mode === 'pct' ? `${n}% off` : `$${n}`);
  const parts = [`rep ${v(m.repLimit)}`, ...m.tiers.map((x) => `${roles.find((r) => r.id === x.role)?.name ?? x.role} ${v(x.down)}`), `floor ${v(m.floor)}`];
  const on = t.conditions.filter((c) => c.on).length;
  return `${parts.join(', ')}${on ? ` · ${on} ${on === 1 ? 'condition' : 'conditions'}` : ''}`;
}

/** Clean the approval roles: a name, a unique id, people by user id. */
export function normalizeApprovalRoles(raw: unknown): ApprovalRole[] {
  if (!Array.isArray(raw)) return DEFAULT_APPROVAL_ROLES.map((r) => ({ ...r, userIds: [] }));
  const seen = new Set<string>();
  const out: ApprovalRole[] = [];
  for (const r of raw.slice(0, 12) as Array<Partial<ApprovalRole>>) {
    const name = String(r?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    let rid = id(r?.id) || name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 40);
    if (!name || !rid) continue;
    while (seen.has(rid)) rid = `${rid}_2`;
    seen.add(rid);
    out.push({ id: rid, name, userIds: [...new Set((Array.isArray(r?.userIds) ? r.userIds : []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 20) });
  }
  return out.length ? out : DEFAULT_APPROVAL_ROLES.map((r) => ({ ...r, userIds: [] }));
}
