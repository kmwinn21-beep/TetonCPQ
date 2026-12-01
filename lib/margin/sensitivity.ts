/**
 * Sensitivity (what-if) for the internal cost analysis: move any cost book input or the deal's own terms (rates,
 * one-time fees, credits, pilot length, service term) and see the margin as it would be. Nothing is saved: the cost
 * book and the deal stay as they are. Deal changes are made on a copy of the draft and priced by the same engine, so
 * the figures match what the deal would quote.
 */
import { POLICY, type PriceBook } from '@/lib/pricing/catalog';
import type { QuoteDraft } from '@/lib/quote/draft';
import { sensorCreditPctOf } from '@/lib/quote/draft';
import { COST_DEF, COST_KEYS, type CostKey } from './costBook';
import { dealFigures, marginOf, type Costs, type DealMargin, type MarginBasis } from './dealMargin';

export type DealKey = 'platformRate' | 'pilotRate' | 'installRate' | 'installCreditPct' | 'sensorPrice' | 'sensorCreditPct' | 'capexBase' | 'capexSensor' | 'capexSoftware' | 'pilotMonths' | 'termMonths';

export interface DealInputDef {
  key: DealKey;
  label: string;
  unit: string;
  kind: 'money' | 'pct' | 'months';
  group: 'Recurring fees' | 'One-time fees' | 'Term & pilot';
  /** A higher value is better for Teton (more revenue). */
  up: boolean;
  /** Shown only on these bases. */
  bases: MarginBasis[];
  /** Shown only for a deal with a pilot. */
  pilot?: boolean;
  get: (d: QuoteDraft) => number;
  /** A copy of the draft with this value (the service term is passed to the engine instead). */
  set?: (d: QuoteDraft, v: number) => QuoteDraft;
}

const com = (d: QuoteDraft, patch: Partial<QuoteDraft['commercial']>): QuoteDraft => ({ ...d, commercial: { ...d.commercial, ...patch } });
const capex = (d: QuoteDraft, patch: Partial<QuoteDraft['commercial']['capex']>): QuoteDraft => com(d, { capex: { ...d.commercial.capex, ...patch } });

export const DEAL_INPUTS: DealInputDef[] = [
  { key: 'platformRate', label: 'Rate per bed', unit: 'per bed per month', kind: 'money', group: 'Recurring fees', up: true, bases: ['subscription'], get: (d) => d.commercial.platformRate, set: (d, v) => com(d, { platformRate: v }) },
  { key: 'pilotRate', label: 'Pilot rate per bed', unit: 'per bed per month', kind: 'money', group: 'Recurring fees', up: true, bases: ['subscription'], pilot: true, get: (d) => d.commercial.pilotRate, set: (d, v) => com(d, { pilotRate: v }) },
  { key: 'capexSoftware', label: 'Software & services', unit: 'per bed per month', kind: 'money', group: 'Recurring fees', up: true, bases: ['purchase'], get: (d) => d.commercial.capex.softwareRate, set: (d, v) => capex(d, { softwareRate: v }) },
  { key: 'installRate', label: 'Installation', unit: 'per bed', kind: 'money', group: 'One-time fees', up: true, bases: ['subscription'], get: (d) => d.commercial.installRate, set: (d, v) => com(d, { installRate: v }) },
  { key: 'sensorPrice', label: 'Each additional sensor', unit: 'per sensor', kind: 'money', group: 'One-time fees', up: true, bases: ['subscription'], get: (d) => d.commercial.sensorPrice, set: (d, v) => com(d, { sensorPrice: v }) },
  { key: 'installCreditPct', label: 'Install credit (pilot sites)', unit: 'off', kind: 'pct', group: 'One-time fees', up: false, bases: ['subscription'], pilot: true, get: (d) => d.commercial.installCreditPct ?? 0, set: (d, v) => com(d, { installCreditPct: v }) },
  {
    key: 'sensorCreditPct',
    label: 'Credit on additional sensors (pilot sites)',
    unit: 'off',
    kind: 'pct',
    group: 'One-time fees',
    up: false,
    bases: ['subscription'],
    pilot: true,
    get: (d) => sensorCreditPctOf(d.commercial),
    // Its own value from here on (no longer following the install credit).
    set: (d, v) => com(d, { sensorCreditPct: v, sensorCreditSame: false }),
  },
  { key: 'capexBase', label: 'Equipment', unit: 'per bed', kind: 'money', group: 'One-time fees', up: true, bases: ['purchase'], get: (d) => d.commercial.capex.basePrice, set: (d, v) => capex(d, { basePrice: v }) },
  { key: 'capexSensor', label: 'Equipment: each additional sensor', unit: 'per sensor', kind: 'money', group: 'One-time fees', up: true, bases: ['purchase'], get: (d) => d.commercial.capex.sensorPrice, set: (d, v) => capex(d, { sensorPrice: v }) },
  { key: 'pilotMonths', label: 'Pilot length', unit: 'months', kind: 'months', group: 'Term & pilot', up: false, bases: ['subscription', 'purchase'], pilot: true, get: (d) => d.schedule.pilotLengthMonths, set: (d, v) => ({ ...d, schedule: { ...d.schedule, pilotLengthMonths: Math.max(1, Math.round(v)) } }) },
  { key: 'termMonths', label: 'Service term after the pilot', unit: 'months', kind: 'months', group: 'Term & pilot', up: true, bases: ['subscription'], get: () => POLICY.serviceTermMonths },
];
export const DEAL_INPUT: Record<DealKey, DealInputDef> = Object.fromEntries(DEAL_INPUTS.map((d) => [d.key, d])) as Record<DealKey, DealInputDef>;

export const dealHasPilot = (d: QuoteDraft) => !!d.schedule.withPilot && d.communities.some((c) => c.pilot);

/** The deal inputs that apply to this deal and basis. */
export const dealInputsFor = (draft: QuoteDraft, basis: MarginBasis) => DEAL_INPUTS.filter((x) => x.bases.includes(basis) && (!x.pilot || dealHasPilot(draft)));

export interface WhatIf {
  cost: Partial<Costs>;
  deal: Partial<Record<DealKey, number>>;
}
export const NO_WHAT_IF: WhatIf = { cost: {}, deal: {} };

/** Keep only real changes (a value equal to the original is no change). */
export function cleanWhatIf(w: WhatIf, k: Costs, draft: QuoteDraft): WhatIf {
  const cost: Partial<Costs> = {};
  for (const key of COST_KEYS) {
    const v = w.cost[key];
    if (v != null && Number.isFinite(v) && Math.abs(v - k[key]) > 1e-9) cost[key] = Math.max(0, COST_DEF[key].kind === 'pct' ? Math.min(1, v) : v);
  }
  const deal: WhatIf['deal'] = {};
  for (const x of DEAL_INPUTS) {
    const v = w.deal[x.key];
    if (v != null && Number.isFinite(v) && Math.abs(v - x.get(draft)) > 1e-9) deal[x.key] = Math.max(0, x.kind === 'pct' ? Math.min(1, v) : v);
  }
  return { cost, deal };
}

export const changeCount = (w: WhatIf) => Object.keys(w.cost).length + Object.keys(w.deal).length;

/** The deal and costs with the what-if applied. */
export function applyWhatIf(draft: QuoteDraft, k: Costs, w: WhatIf): { draft: QuoteDraft; k: Costs; termMonths: number } {
  let d = draft;
  for (const [key, v] of Object.entries(w.deal) as Array<[DealKey, number]>) {
    const def = DEAL_INPUT[key];
    if (def?.set) d = def.set(d, v);
  }
  return { draft: d, k: { ...k, ...w.cost }, termMonths: Math.max(1, Math.round(w.deal.termMonths ?? POLICY.serviceTermMonths)) };
}

export interface WhatIfMargins {
  all: DealMargin | null;
  each: DealMargin[];
  excluded: string[];
}

/** The margin (all communities, and each one) with a what-if. */
export function whatIfMargins(draft: QuoteDraft, book: PriceBook, k: Costs, basis: MarginBasis, w: WhatIf): WhatIfMargins {
  const a = applyWhatIf(draft, k, w);
  const { deals, excluded } = dealFigures(a.draft, book, basis, a.termMonths);
  const all = marginOf(deals, a.k, basis, excluded);
  return { all, each: all ? deals.map((x) => marginOf([x], a.k, basis)!) : [], excluded };
}

export interface ChangeImpact {
  side: 'cost' | 'deal';
  key: CostKey | DealKey;
  label: string;
  /** Change in time to recoup (months; null when either never recoups). */
  recoup: number | null;
  /** Change in margin over the pilot and term. */
  margin: number;
}

/** Each change on its own against the deal as it stands, largest effect on time to recoup first. */
export function changeImpacts(draft: QuoteDraft, book: PriceBook, k: Costs, basis: MarginBasis, w: WhatIf, base: DealMargin): ChangeImpact[] {
  const one = (x: WhatIf) => whatIfMargins(draft, book, k, basis, x).all;
  const diff = (m: DealMargin | null) => ({
    recoup: m && m.total.recoup != null && base.total.recoup != null ? m.total.recoup - base.total.recoup : null,
    margin: m ? m.total.margin - base.total.margin : 0,
  });
  const out: ChangeImpact[] = [
    ...(Object.entries(w.cost) as Array<[CostKey, number]>).map(([key, v]) => ({ side: 'cost' as const, key, label: COST_DEF[key].label, ...diff(one({ cost: { [key]: v }, deal: {} })) })),
    ...(Object.entries(w.deal) as Array<[DealKey, number]>).map(([key, v]) => ({ side: 'deal' as const, key, label: DEAL_INPUT[key].label, ...diff(one({ cost: {}, deal: { [key]: v } })) })),
  ];
  return out.sort((a, b) => Math.abs(b.recoup ?? 99) - Math.abs(a.recoup ?? 99) || Math.abs(b.margin) - Math.abs(a.margin));
}

const SCALED: CostKey[] = ['computeUnit', 'sensor', 'freight', 'installRoom', 'installSensor', 'survey', 'travel', 'cloud', 'support'];
const r2 = (n: number) => Math.round(n * 100) / 100;

export interface Preset {
  key: string;
  label: string;
  make: (k: Costs, draft: QuoteDraft, basis: MarginBasis) => WhatIf | null;
}

/** Quick sets of changes (each replaces what's changed). */
export const PRESETS: Preset[] = [
  { key: 'target', label: 'Teton target install rates', make: (k) => ({ cost: { installRoom: k.targetInstallRoom, installSensor: k.targetInstallSensor }, deal: {} }) },
  { key: 'hw10', label: 'Hardware +10%', make: (k) => ({ cost: { computeUnit: r2(k.computeUnit * 1.1), sensor: r2(k.sensor * 1.1) }, deal: {} }) },
  { key: 'rate5', label: 'Rate −$5 / bed', make: (_k, d, b) => (b === 'subscription' ? { cost: {}, deal: { platformRate: Math.max(0, d.commercial.platformRate - 5) } } : { cost: {}, deal: { capexSoftware: Math.max(0, d.commercial.capex.softwareRate - 5) } }) },
  { key: 'credit50', label: '50% install credit', make: (_k, d, b) => (b === 'subscription' && dealHasPilot(d) ? { cost: {}, deal: { installCreditPct: 0.5, sensorCreditPct: 0.5 } } : null) },
  { key: 'worst', label: 'Worst case (costs +20%)', make: (k) => ({ cost: Object.fromEntries(SCALED.map((c) => [c, r2(k[c] * 1.2)])), deal: {} }) },
  { key: 'best', label: 'Best case (costs −20%)', make: (k) => ({ cost: Object.fromEntries(SCALED.map((c) => [c, r2(k[c] * 0.8)])), deal: {} }) },
];

/** A value for display: $1,250 · $4.50 · 25% · 3 months. */
export function formatValue(kind: 'money' | 'pct' | 'months', v: number): string {
  if (kind === 'pct') return `${Math.round(v * 1000) / 10}%`;
  if (kind === 'months') return `${Math.round(v * 10) / 10} ${v === 1 ? 'month' : 'months'}`;
  return `$${v.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`;
}

/** The what-if in a URL (PDF link): c.key=value&d.key=value. */
export function whatIfToQuery(w: WhatIf): string {
  const q = new URLSearchParams();
  for (const [key, v] of Object.entries(w.cost)) q.set(`c.${key}`, String(v));
  for (const [key, v] of Object.entries(w.deal)) q.set(`d.${key}`, String(v));
  return q.toString();
}

export function whatIfFromQuery(q: URLSearchParams | Record<string, string | string[] | undefined>): WhatIf {
  const get = (name: string): string | undefined => (q instanceof URLSearchParams ? q.get(name) ?? undefined : ((v) => (Array.isArray(v) ? v[0] : v))(q[name]));
  const cost: Partial<Costs> = {};
  for (const key of COST_KEYS) {
    const n = Number(get(`c.${key}`));
    if (get(`c.${key}`) != null && Number.isFinite(n)) cost[key] = n;
  }
  const deal: WhatIf['deal'] = {};
  for (const x of DEAL_INPUTS) {
    const n = Number(get(`d.${x.key}`));
    if (get(`d.${x.key}`) != null && Number.isFinite(n)) deal[x.key] = n;
  }
  return { cost, deal };
}
