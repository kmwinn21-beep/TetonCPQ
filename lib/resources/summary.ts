/**
 * A Proposal summary built from elements: totals, tables, payments, OpEx vs CapEx, what's included, a note from the
 * rep, and the ROI calculator's cost savings, revenue growth, annual return and payback. Each element is full, half
 * or a third wide, light, dark or green, and shows what the rep picks. Any text or figure can be typed over (`ov`,
 * by key): it then stays as typed until the rep resets it. A section with no elements shows today's layout.
 */
import type { RoiCase } from '@/lib/model/types';

export type SummaryKind = 'stat' | 'pilot' | 'after' | 'products' | 'payments' | 'compare' | 'included' | 'note' | 'savings' | 'growth' | 'roi' | 'payback';
export type SummaryWidth = 'full' | 'half' | 'third';
export type SummaryTone = 'light' | 'dark' | 'tint';
export type SummaryMetric = 'pilot' | 'monthly' | 'annual' | 'onetime' | 'firstyear' | 'contract' | 'perbed';
export type SummaryCol = 'community' | 'product' | 'qty' | 'unit' | 'monthly' | 'onetime';
export type SummaryFig = 'payback' | 'multiple' | 'annual';
/** 'deal': the case picked in the deal's ROI inputs (the modeled case). */
export type SummaryCase = 'deal' | RoiCase;

export interface SummaryBlock {
  id: string;
  kind: SummaryKind;
  w: SummaryWidth;
  tone: SummaryTone;
  /** The element's heading (empty: its usual one). */
  title: string;
  /** A total's figure. */
  metric: SummaryMetric;
  /** Show the line under a figure (how it adds up) or an ROI element's subtitle. */
  sub: boolean;
  /** A table's columns, in order. */
  cols: SummaryCol[];
  /** A totals row under the table. */
  totals: boolean;
  /** How a payment schedule is billed. */
  plan: 'monthly' | 'quarterly' | 'annual';
  /** The ROI elements' case. */
  roiCase: SummaryCase;
  /** ROI elements: each line under the totals; the pilot: what's in it. */
  lines: boolean;
  /** Annual return: the return against cost bar. */
  bar: boolean;
  /** Annual return: the two tables side by side, or as one. */
  style: 'side' | 'one';
  /** ROI payback: which figures, the first one leading. */
  figs: SummaryFig[];
  /** A note's words. */
  text: string;
  /** What's included: its lines. */
  items: string[];
  /** Text and figures typed over, by key. */
  ov: Record<string, string>;
}

export const SUMMARY_KINDS: readonly SummaryKind[] = ['stat', 'pilot', 'after', 'products', 'payments', 'compare', 'included', 'note', 'savings', 'growth', 'roi', 'payback'];
export const ROI_KINDS: ReadonlySet<SummaryKind> = new Set(['savings', 'growth', 'roi', 'payback']);
export const METRICS: readonly SummaryMetric[] = ['pilot', 'monthly', 'annual', 'onetime', 'firstyear', 'contract', 'perbed'];
export const COLS: readonly SummaryCol[] = ['community', 'product', 'qty', 'unit', 'monthly', 'onetime'];
export const COL_NAMES: Record<SummaryCol, string> = { community: 'Community', product: 'Product', qty: 'Qty', unit: 'Unit price', monthly: 'Monthly', onetime: 'One-time' };
export const FIGS: readonly SummaryFig[] = ['payback', 'multiple', 'annual'];
export const FIG_NAMES: Record<SummaryFig, string> = { payback: 'Payback period', multiple: 'Return on cost', annual: 'Annual return' };
export const CASES: readonly SummaryCase[] = ['deal', 'stretch', 'target', 'base', 'underperforming'];
export const INCLUDED = ['Installation and staff training', '24/7 support', 'Hardware warranty for the term', 'Quarterly results reviews'];
export const MAX_BLOCKS = 24;

/** The element's usual heading. */
export const KIND_TITLE: Record<SummaryKind, string> = {
  stat: '',
  pilot: 'The pilot',
  after: 'After the pilot',
  products: 'Your products',
  payments: 'Payment schedule',
  compare: 'OpEx vs CapEx',
  included: 'What’s included',
  note: 'A note from your rep',
  savings: 'Cost savings / avoidance',
  growth: 'Revenue growth',
  roi: 'Annual Return on Teton',
  payback: 'ROI payback',
};

const pick = <T extends string>(v: unknown, all: readonly T[], d: T): T => (all.includes(v as T) ? (v as T) : d);
const text = (v: unknown, max: number) => String(v ?? '').replace(/\r\n?/g, '\n').trim().slice(0, max);

let n = 0;
/** A new element id. */
export const blockId = () => `b${Date.now().toString(36)}${(n++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/** A new element of a kind, with its usual settings. */
export function newBlock(kind: SummaryKind, p: Partial<SummaryBlock> = {}): SummaryBlock {
  return {
    id: blockId(),
    kind,
    w: kind === 'stat' || kind === 'payback' || kind === 'note' || kind === 'savings' || kind === 'growth' ? 'half' : 'full',
    tone: kind === 'stat' && p.metric === 'pilot' ? 'dark' : kind === 'payback' ? 'tint' : 'light',
    title: '',
    metric: 'monthly',
    sub: true,
    cols: kind === 'pilot' ? ['community', 'product', 'qty', 'monthly'] : ['product', 'qty', 'monthly', 'onetime'],
    totals: kind === 'after',
    plan: 'monthly',
    roiCase: 'deal',
    lines: true,
    bar: true,
    style: 'side',
    figs: ['payback'],
    text: kind === 'note' ? 'Happy to walk through any line of this with you.' : '',
    items: kind === 'included' ? [...INCLUDED] : [],
    ov: {},
    ...p,
  };
}

/** An element as saved. */
export function normalizeBlock(v: unknown): SummaryBlock | null {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  if (!o || !SUMMARY_KINDS.includes(o.kind as SummaryKind)) return null;
  const kind = o.kind as SummaryKind;
  const d = newBlock(kind);
  const cols = Array.isArray(o.cols) ? COLS.filter((c) => (o.cols as unknown[]).includes(c)) : d.cols;
  const figs = Array.isArray(o.figs) ? [...new Set((o.figs as unknown[]).filter((f): f is SummaryFig => FIGS.includes(f as SummaryFig)))] : d.figs;
  const ov: Record<string, string> = {};
  if (o.ov && typeof o.ov === 'object')
    for (const [k, x] of Object.entries(o.ov as Record<string, unknown>).slice(0, 120)) {
      const key = k.slice(0, 40);
      const val = text(x, 300);
      if (key && val) ov[key] = val;
    }
  return {
    id: typeof o.id === 'string' && /^[\w-]{1,40}$/.test(o.id) ? o.id : blockId(),
    kind,
    w: pick(o.w, ['full', 'half', 'third'] as const, d.w),
    tone: pick(o.tone, ['light', 'dark', 'tint'] as const, d.tone),
    title: text(o.title, 120),
    metric: pick(o.metric, METRICS, d.metric),
    sub: o.sub !== false,
    cols: cols.length ? cols : d.cols,
    totals: typeof o.totals === 'boolean' ? o.totals : d.totals,
    plan: pick(o.plan, ['monthly', 'quarterly', 'annual'] as const, 'monthly'),
    roiCase: pick(o.roiCase, CASES, 'deal'),
    lines: o.lines !== false,
    bar: o.bar !== false,
    style: o.style === 'one' ? 'one' : 'side',
    figs: figs.length ? figs : d.figs,
    text: typeof o.text === 'string' ? text(o.text, 2000) : d.text,
    items: Array.isArray(o.items) ? o.items.map((x) => text(x, 200)).filter(Boolean).slice(0, 12) : d.items,
    ov,
  };
}

/** The elements as saved (null: none yet, today's layout). */
export function normalizeBlocks(v: unknown): SummaryBlock[] | null {
  if (!Array.isArray(v)) return null;
  const seen = new Set<string>();
  const out: SummaryBlock[] = [];
  for (const x of v.slice(0, MAX_BLOCKS)) {
    const b = normalizeBlock(x);
    if (!b) continue;
    if (seen.has(b.id)) b.id = blockId();
    seen.add(b.id);
    out.push(b);
  }
  return out;
}

/** What the deal has, for today's layout. */
export interface SummaryHas {
  pilot: boolean;
  monthly: boolean;
  onetime: boolean;
}

/** Today's layout: the headline totals, the pilot and (with the products shown) what comes after it. */
export function defaultBlocks(has: SummaryHas, lines: boolean): SummaryBlock[] {
  const stats: SummaryBlock[] = [newBlock('stat', { metric: has.pilot ? 'pilot' : 'contract', tone: 'dark' })];
  if (has.monthly) stats.push(newBlock('stat', { metric: 'monthly' }));
  if (has.onetime) stats.push(newBlock('stat', { metric: 'onetime' }));
  for (const s of stats) s.w = stats.length >= 3 ? 'third' : stats.length === 2 ? 'half' : 'full';
  const out = [...stats];
  if (has.pilot) out.push(newBlock('pilot', { lines }));
  if (lines) out.push(newBlock('after', { title: has.pilot ? '' : 'Your products', totals: false }));
  return out;
}

/** Layouts to start from. */
export const SUMMARY_LAYOUTS: Array<{ id: string; name: string; sub: string; blocks: (has: SummaryHas, roi: boolean) => SummaryBlock[] }> = [
  { id: 'today', name: 'Pilot, then rollout', sub: 'Today’s layout', blocks: (has) => defaultBlocks(has, true) },
  {
    id: 'numbers',
    name: 'Just the numbers',
    sub: 'Three totals',
    blocks: () => [newBlock('stat', { metric: 'monthly', w: 'third', tone: 'dark' }), newBlock('stat', { metric: 'onetime', w: 'third' }), newBlock('stat', { metric: 'firstyear', w: 'third' })],
  },
  {
    id: 'full',
    name: 'Full breakdown',
    sub: 'Totals, lines, ROI, payments',
    blocks: (_h, roi) => [
      newBlock('stat', { metric: 'firstyear', w: 'third', tone: 'dark' }),
      newBlock('stat', { metric: 'monthly', w: 'third' }),
      newBlock('stat', { metric: 'perbed', w: 'third' }),
      newBlock('after', { cols: ['community', 'product', 'qty', 'unit', 'monthly', 'onetime'] }),
      ...(roi ? [newBlock('savings'), newBlock('growth')] : []),
      newBlock('payments', { w: 'half' }),
      newBlock('included', { w: 'half' }),
    ],
  },
  {
    id: 'value',
    name: 'Value first',
    sub: 'ROI payback and your note lead',
    blocks: (_h, roi) => [
      ...(roi ? [newBlock('payback', { figs: ['payback', 'multiple', 'annual'] })] : []),
      newBlock('note', { w: roi ? 'half' : 'full' }),
      ...(roi ? [newBlock('roi')] : []),
      newBlock('stat', { metric: 'monthly' }),
      newBlock('stat', { metric: 'onetime' }),
    ],
  },
];

/** A copy of an element, with a new id. */
export const copyBlock = (b: SummaryBlock): SummaryBlock => ({ ...b, id: blockId(), cols: [...b.cols], figs: [...b.figs], items: [...b.items], ov: { ...b.ov } });
