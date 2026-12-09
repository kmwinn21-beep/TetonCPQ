/**
 * The deal room's ROI calculator ("Your numbers"): the prospect changes the assumptions behind the Annual Return and
 * What happens if… pages and sees the return move. Pure, so the browser recalculates on every change with exactly the
 * engine the proposal used (`toModelInputs` + `annualForCase`), only on the proposal's selected case.
 *
 * Three kinds of number, each coloured on the page:
 *  - perf: how well Teton performs (the case metrics) — the rep can lock these;
 *  - you:  facts about the prospect's communities;
 *  - ind:  industry benchmarks Teton uses.
 * Units are never editable: they're the proposal's scope, and the cost of Teton follows them.
 */
import { annualForCase, occupiedUnits, type AnnualCaseResult } from '@/lib/model/annual';
import type { ModelInputs, RoiCase } from '@/lib/model/types';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import type { QuoteDraft } from '@/lib/quote/draft';
import { mixOf } from '@/lib/proposal/offer';
import { roiMask } from '@/lib/proposal/roiScope';
import { cleanOut, type RoiProduct } from '@/lib/proposal/roiProducts';

export type CalcKind = 'perf' | 'you' | 'ind';
export type CalcFmt = 'pct' | 'pct1' | 'usd' | 'num' | 'months' | 'hours';

export const CALC_KEYS = [
  'occupancy', 'avgRent', 'avgRevenue', 'locUplift', 'moveRate', 'ratio', 'wage', 'shift', 'techSpend',
  'falls', 'hospPct', 'hospCost', 'dischPct', 'los', 'coc', 'yr1',
  'fallRed', 'locPct', 'moveUp', 'staff', 'tech',
] as const;
export type CalcKey = (typeof CALC_KEYS)[number];
export type Overrides = Partial<Record<CalcKey, number>> & {
  /** Products this person left out of their return (where the rep lets them choose); unset: the card's choice. */
  prodOut?: RoiProduct[];
};

export interface CalcInput {
  kind: CalcKind;
  label: string;
  /** What it means, for the editor's popover. */
  q: string;
  fmt: CalcFmt;
  min: number;
  max: number;
  step: number;
}

export const CALC_INPUTS: Record<CalcKey, CalcInput> = {
  occupancy: { kind: 'you', label: 'Occupancy', q: 'Share of units occupied today', fmt: 'pct', min: 0.3, max: 1, step: 0.01 },
  avgRent: { kind: 'you', label: 'Average rent per resident a month', q: 'Average monthly rent', fmt: 'usd', min: 500, max: 20000, step: 100 },
  avgRevenue: { kind: 'you', label: 'Average revenue per new resident a month', q: 'Rent plus care revenue a new resident brings each month', fmt: 'usd', min: 500, max: 25000, step: 100 },
  locUplift: { kind: 'you', label: 'More a month per care-level step', q: 'What a resident pays more each month when they move up one care level', fmt: 'usd', min: 0, max: 5000, step: 25 },
  moveRate: { kind: 'you', label: 'Move-ins a month', q: 'Move-ins each month, as a share of occupied units', fmt: 'pct1', min: 0, max: 0.2, step: 0.005 },
  ratio: { kind: 'you', label: 'Residents per night caregiver', q: 'How many residents each night caregiver covers today', fmt: 'num', min: 1, max: 40, step: 1 },
  wage: { kind: 'you', label: 'Caregiver hourly wage', q: 'Hourly wage of night caregivers', fmt: 'usd', min: 5, max: 100, step: 0.5 },
  shift: { kind: 'you', label: 'Night shift hours', q: 'Hours in a night shift', fmt: 'hours', min: 1, max: 16, step: 1 },
  techSpend: { kind: 'you', label: 'Supportive tech spend per resident a year', q: 'What you spend today on systems Teton can replace (call systems, sensors, monitoring)', fmt: 'usd', min: 0, max: 10000, step: 25 },
  falls: { kind: 'ind', label: 'Falls per resident a year', q: 'How often a resident falls in a year', fmt: 'num', min: 0, max: 10, step: 0.1 },
  hospPct: { kind: 'ind', label: 'Falls that go to hospital', q: 'Share of falls that end in a hospital stay', fmt: 'pct', min: 0, max: 1, step: 0.01 },
  hospCost: { kind: 'ind', label: 'Cost per hospitalization', q: 'What a fall-related hospitalization costs the community', fmt: 'usd', min: 0, max: 50000, step: 100 },
  dischPct: { kind: 'ind', label: 'Falls that lead to a move-out', q: 'Share of falls that lead to a resident moving out', fmt: 'pct', min: 0, max: 1, step: 0.01 },
  los: { kind: 'ind', label: 'Longer stay per move-out avoided', q: 'Months a resident stays longer when a move-out is avoided', fmt: 'months', min: 0, max: 36, step: 0.5 },
  coc: { kind: 'ind', label: 'Months until a care change is noticed', q: 'Without Teton, how long a care-level change goes unnoticed', fmt: 'months', min: 0, max: 24, step: 1 },
  yr1: { kind: 'ind', label: 'Year-one revenue months per move-in', q: 'Months of revenue a new move-in brings in its first year', fmt: 'months', min: 0, max: 12, step: 1 },
  fallRed: { kind: 'perf', label: 'Fall reduction', q: 'Share of falls Teton prevents', fmt: 'pct', min: 0, max: 1, step: 0.01 },
  locPct: { kind: 'perf', label: 'Care-level gaps found a month', q: 'Share of residents Teton flags each month as needing a different care level', fmt: 'pct1', min: 0, max: 0.5, step: 0.005 },
  moveUp: { kind: 'perf', label: 'Move-in uplift', q: 'Extra move-ins Teton brings, as a share of today’s move-ins', fmt: 'pct', min: 0, max: 1, step: 0.01 },
  staff: { kind: 'perf', label: 'Staffing alignment', q: 'Share of night staffing cost saved', fmt: 'pct', min: 0, max: 1, step: 0.01 },
  tech: { kind: 'perf', label: 'Tech replacement', q: 'Share of today’s supportive tech spend Teton replaces', fmt: 'pct', min: 0, max: 1, step: 0.05 },
};

export const PERF_KEYS = CALC_KEYS.filter((k) => CALC_INPUTS[k].kind === 'perf');

/** The six lines, in the order the pages list them, with the inputs each one's working uses. */
export type LineId = 'staff' | 'fall' | 'tech' | 'care' | 'move' | 'los';
export const LINES: Array<{ id: LineId; group: 's' | 'r'; label: string; keys: CalcKey[] }> = [
  { id: 'staff', group: 's', label: 'Staffing Alignment', keys: ['ratio', 'wage', 'shift', 'staff'] },
  { id: 'fall', group: 's', label: 'Fall cost avoidance', keys: ['occupancy', 'falls', 'fallRed', 'hospPct', 'hospCost'] },
  { id: 'tech', group: 's', label: 'Tech replacement', keys: ['occupancy', 'techSpend', 'tech'] },
  { id: 'care', group: 'r', label: 'Care Revenue Capture', keys: ['occupancy', 'locPct', 'coc', 'locUplift'] },
  { id: 'move', group: 'r', label: 'Move-in impact', keys: ['occupancy', 'moveRate', 'moveUp', 'avgRevenue', 'yr1'] },
  { id: 'los', group: 'r', label: 'Increased Length of Stay', keys: ['occupancy', 'falls', 'fallRed', 'dischPct', 'los', 'avgRent'] },
];
const LINE_FIELD: Record<LineId, keyof AnnualCaseResult['totals']> = {
  staff: 'nightShiftSavings',
  fall: 'fallCostAvoidance',
  tech: 'techReplacement',
  care: 'recapturedCareRevenue',
  move: 'moveInImpact',
  los: 'revenueFromLosIncrease',
};
const LINE_COMPONENT: Record<LineId, keyof ModelInputs['components']> = {
  staff: 'staffingAlignment',
  fall: 'fallsHospitalization',
  tech: 'techReplacement',
  care: 'careRevenueRecapture',
  move: 'moveInImpact',
  los: 'fallsDischarge',
};

/** Keep only known keys with finite numbers, inside each input's range; perf keys dropped when they're locked. */
export function sanitizeOverrides(v: unknown, opts: { lockPerf?: boolean } = {}): Overrides {
  const out: Overrides = {};
  if (!v || typeof v !== 'object') return out;
  const po = (v as { prodOut?: unknown }).prodOut;
  if (Array.isArray(po)) out.prodOut = cleanOut(po);
  for (const k of CALC_KEYS) {
    const raw = (v as Record<string, unknown>)[k];
    if (raw === null || raw === undefined || raw === '') continue;
    const n = Number(raw);
    if (!Number.isFinite(n)) continue;
    if (opts.lockPerf && CALC_INPUTS[k].kind === 'perf') continue;
    const d = CALC_INPUTS[k];
    out[k] = Math.min(d.max, Math.max(d.min, n));
  }
  return out;
}

/** The value of every input before any change: what the proposal used (occupancy is the weighted average). */
export function baseValues(draft: QuoteDraft): Record<CalcKey, number> {
  const inputs = toModelInputs(draft);
  return valuesOf(inputs);
}

function valuesOf(inputs: ModelInputs): Record<CalcKey, number> {
  const c = inputs.client;
  const m = inputs.caseMetrics[inputs.roiCase];
  const units = inputs.communities.reduce((s, x) => s + x.units, 0);
  const occ = inputs.communities.reduce((s, x) => s + x.units * (x.occupancy ?? c.occupancy), 0);
  return {
    occupancy: units > 0 ? occ / units : c.occupancy,
    avgRent: c.avgRent,
    avgRevenue: c.avgRevenuePerResident,
    locUplift: c.locGapUpliftPerTierStep,
    moveRate: c.moveInRatePerMonth,
    ratio: c.nightResidentToStaffRatio,
    wage: c.nightHourlyWage,
    shift: c.nightShiftHours,
    techSpend: c.supportiveTechSpendPerResident,
    falls: c.fallsPerResidentYear,
    hospPct: c.pctFallsHospitalization,
    hospCost: c.costPerHospitalization,
    dischPct: c.pctFallsDischarge,
    los: c.losIncreaseMonths,
    coc: inputs.monthsUntilCocNoticed,
    yr1: c.yr1RevenueMonthsPerMoveIn,
    fallRed: m.fallReduction,
    locPct: m.locGapIdentifiedPerMonth,
    moveUp: m.moveInUplift,
    staff: m.staffingAlignment,
    tech: m.techReplacement,
  };
}

/**
 * The model inputs with the prospect's numbers in. Facts about their communities go into the draft first, so anything
 * the proposal works out from them follows (average revenue from rent when the proposal doesn't set it; the standard
 * staffing metric from the staffing ratio). Teton's performance numbers then replace the selected case's metrics.
 * `perfCase` is the case whose metrics take the perf overrides (the other cases keep Teton's).
 */
export function inputsWith(draft: QuoteDraft, o: Overrides): ModelInputs {
  const cl = { ...draft.client };
  const set = <K extends keyof typeof cl>(k: K, v: number | undefined) => {
    if (v !== undefined) (cl as Record<string, unknown>)[k as string] = v;
  };
  set('avgRent', o.avgRent);
  set('locGapUpliftPerTierStep', o.locUplift);
  set('moveInRatePerMonth', o.moveRate);
  set('nightResidentToStaffRatio', o.ratio);
  set('nightHourlyWage', o.wage);
  set('nightShiftHours', o.shift);
  set('supportiveTechSpendPerResident', o.techSpend);
  set('fallsPerResidentYear', o.falls);
  set('pctFallsHospitalization', o.hospPct);
  set('costPerHospitalization', o.hospCost);
  set('pctFallsDischarge', o.dischPct);
  set('losIncreaseMonths', o.los);
  set('yr1RevenueMonthsPerMoveIn', o.yr1);
  if (o.avgRevenue !== undefined) cl.avgRevenuePerResidentOverride = o.avgRevenue;
  if (o.occupancy !== undefined) cl.occupancy = o.occupancy;
  const d: QuoteDraft = { ...draft, client: cl, monthsUntilCocNoticed: o.coc ?? draft.monthsUntilCocNoticed };
  const inputs = toModelInputs(d);
  // One occupancy for every community once the prospect sets it.
  if (o.occupancy !== undefined) inputs.communities = inputs.communities.map((x) => ({ ...x, occupancy: o.occupancy as number }));
  const rc = inputs.roiCase;
  const m = inputs.caseMetrics[rc];
  inputs.caseMetrics = {
    ...inputs.caseMetrics,
    [rc]: {
      fallReduction: o.fallRed ?? m.fallReduction,
      locGapIdentifiedPerMonth: o.locPct ?? m.locGapIdentifiedPerMonth,
      moveInUplift: o.moveUp ?? m.moveInUplift,
      staffingAlignment: o.staff ?? m.staffingAlignment,
      techReplacement: o.tech ?? m.techReplacement,
    },
  };
  return inputs;
}

/** The figures a line's working shows, summed over the monitored communities. */
export interface Working {
  units: number;
  residents: number;
  fallsAvoided: number;
  hospStays: number;
  dischAvoided: number;
  realigned: number;
  nightBase: number;
  extraMoveIns: number;
  /** Extra move-ins were capped by empty units somewhere. */
  capped: boolean;
}

export interface CalcResult {
  roiCase: RoiCase;
  values: Record<CalcKey, number>;
  /** The six lines (only the ones switched on for this proposal). */
  lines: Array<{ id: LineId; group: 's' | 'r'; label: string; value: number }>;
  savings: number;
  growth: number;
  total: number;
  working: Working;
  /** Gross with the Underperforming case's metrics (and the prospect's facts). */
  underTotal: number;
}

export function calc(draft: QuoteDraft, o: Overrides): CalcResult {
  const inputs = inputsWith(draft, o);
  const rc = inputs.roiCase;
  const res = annualForCase(inputs, rc);
  const under = annualForCase(inputs, 'underperforming');
  // The proposal can show the return for some communities only (draft.roiOnly): only theirs adds up.
  const mask = roiMask(draft.communities, draft.roiOnly);
  const total = (r: AnnualCaseResult, f: keyof AnnualCaseResult['totals']) =>
    mask ? r.communities.reduce((s, c, i) => s + (mask[i] ? Number(c[f as keyof typeof c]) || 0 : 0), 0) : Number(r.totals[f]) || 0;
  const lines = LINES.filter((l) => inputs.components[LINE_COMPONENT[l.id]]).map((l) => ({ id: l.id, group: l.group, label: l.label, value: total(res, LINE_FIELD[l.id]) }));
  const savings = lines.filter((l) => l.group === 's').reduce((s, l) => s + l.value, 0);
  const growth = lines.filter((l) => l.group === 'r').reduce((s, l) => s + l.value, 0);
  const mon = inputs.communities.map((c, i) => ({ c, d: res.drivers[i], i })).filter((x) => x.c.monitoring !== false && (!mask || mask[x.i]));
  const sum = (f: (x: (typeof mon)[number]) => number) => mon.reduce((s, x) => s + f(x), 0);
  const working: Working = {
    units: sum((x) => x.c.units),
    residents: sum((x) => occupiedUnits(inputs, x.c)),
    fallsAvoided: sum((x) => x.d.fallsAvoided),
    hospStays: sum((x) => Math.round(x.d.fallsToHospitalization)),
    dischAvoided: sum((x) => x.d.fallsToDischarge),
    realigned: sum((x) => x.d.residentsRealigned),
    nightBase: sum((x) => x.d.nightShiftCostBase),
    extraMoveIns: sum((x) => x.d.incrementalMoveIns),
    capped: mon.some((x) => x.d.incrementalMoveInsUncapped > x.d.incrementalMoveIns),
  };
  return { roiCase: rc, values: valuesOf(inputs), lines, savings, growth, total: savings + growth, working, underTotal: total(under, 'annualRoi') };
}

/** The stress tests on the What happens if… page, with these numbers. 1.0× is break even. */
export function calcStress(r: CalcResult, annualCost: number) {
  const per = (n: number) => (annualCost > 0 ? n / annualCost : 0);
  const staff = r.lines.find((l) => l.id === 'staff')?.value ?? 0;
  return {
    breakevenShare: r.total > 0 ? annualCost / r.total : 0,
    savingsOnly: per(r.savings),
    half: per(r.total / 2),
    noStaffing: per(r.total - staff),
    under: per(r.underTotal),
  };
}

/** The inputs that differ from the proposal's, in the catalog's order. */
export function changedKeys(base: Record<CalcKey, number>, o: Overrides): CalcKey[] {
  return CALC_KEYS.filter((k) => o[k] !== undefined && Math.abs((o[k] as number) - base[k]) > 1e-9);
}

/** Overrides with anything equal to the proposal's value dropped (so "changed" is exact). */
export function trimOverrides(base: Record<CalcKey, number>, o: Overrides): Overrides {
  const out: Overrides = o.prodOut ? { prodOut: [...o.prodOut] } : {};
  for (const k of changedKeys(base, o)) out[k] = o[k];
  return out;
}

/** Display a value in its input's format. */
export function fmtValue(k: CalcKey, v: number): string {
  const f = CALC_INPUTS[k].fmt;
  if (f === 'pct') return `${Math.round(v * 1000) / 10}%`;
  if (f === 'pct1') return `${Math.round(v * 1000) / 10}%`;
  if (f === 'usd') return `$${(Math.round(v * 100) / 100).toLocaleString('en-US', { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: v % 1 ? 2 : 0 })}`;
  if (f === 'months') return `${Math.round(v * 10) / 10} mo`;
  if (f === 'hours') return `${Math.round(v * 10) / 10}h`;
  return `${Math.round(v * 10) / 10}`;
}


/**
 * Why the calculator can't run on a shared version, or null when it can: it needs the proposal's figures, and a return
 * (an E-Call-only proposal has no ROI pages).
 */
export function calcUnavailable(draft: QuoteDraft | null | undefined, hasOutputs: boolean): string | null {
  if (!draft || !hasOutputs) return 'Share the proposal in this deal room first: the calculator works from its numbers.';
  if (mixOf(draft) === 'ecall') return 'This proposal is E-Call only, so it has no return to calculate.';
  return null;
}
