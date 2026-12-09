/**
 * Scenarios: other options shown alongside the deal (with or without E-Call, as a subscription or an equipment
 * purchase), each worked out from the deal. A scenario stores only what's different (the products, how they buy, and
 * any prices of its own); everything else comes from the deal, so a change to communities, beds or the pilot updates
 * every scenario. The deal itself is always the first option.
 *
 * Where they live: the deal's draft (`draft.scenarios`, so they're saved with each version), and a proposal's own copy
 * once edited there (`layout.bcScenarios`, since a saved version's inputs can't change).
 */
import { SKU, type PriceBook } from '@/lib/pricing/catalog';
import type { EcallOption, QuoteDraft } from './draft';
import { applyChoices, choicesOf } from './products';
import { headerFigures } from './headerFigures';
import { cardName } from '@/lib/proposal/names';

export type ScenarioBuy = 'subscription' | 'capex';

/** Prices of the scenario's own (blank: the deal's). Per bed per month, or per bed once for the purchase packages. */
export interface ScenarioRates {
  /** Subscription, per bed per month. */
  platform?: number;
  /** E-Call (subscription), per bed / room per month. */
  ecall?: number;
  /** Purchase: base package, per bed. */
  base?: number;
  /** Purchase: base package + E-Call (the scenario's system), per bed. */
  baseEcall?: number;
  /** Purchase: software and services, per bed per month. */
  software?: number;
}

export interface Scenario {
  id: string;
  /** Typed by the rep; blank: named from the products and how they buy. */
  name?: string;
  ecall: EcallOption;
  buy: ScenarioBuy;
  /** In the proposal. */
  on: boolean;
  rates?: ScenarioRates;
}

/** The deal as an option (what the scenarios are compared with). */
export interface DealOption {
  ecall: EcallOption;
  buy: ScenarioBuy;
}

export const RATE_KEYS = ['platform', 'ecall', 'base', 'baseEcall', 'software'] as const;
const ECALLS: EcallOption[] = ['none', 'ble', 'inovonics'];
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e6 ? v : undefined);

/** Validate stored scenarios (drafts and proposal layouts): unknown fields and bad values drop out. */
export function normalizeScenarios(v: unknown): Scenario[] {
  if (!Array.isArray(v)) return [];
  const out: Scenario[] = [];
  for (const x of v.slice(0, 12)) {
    if (!x || typeof x !== 'object') continue;
    const r = x as Record<string, unknown>;
    if (typeof r.id !== 'string' || !/^[a-z0-9-]{1,40}$/i.test(r.id) || out.some((s) => s.id === r.id)) continue;
    const ecall = ECALLS.includes(r.ecall as EcallOption) ? (r.ecall as EcallOption) : 'none';
    const buy: ScenarioBuy = r.buy === 'capex' ? 'capex' : 'subscription';
    const rates: ScenarioRates = {};
    if (r.rates && typeof r.rates === 'object') for (const k of RATE_KEYS) {
      const n = num((r.rates as Record<string, unknown>)[k]);
      if (n != null) rates[k] = n;
    }
    out.push({
      id: r.id,
      ...(typeof r.name === 'string' && r.name.trim() ? { name: r.name.slice(0, 80) } : {}),
      ecall,
      buy,
      on: r.on !== false,
      ...(Object.keys(rates).length ? { rates } : {}),
    });
  }
  return out;
}

/** The deal's own option: its E-Call system (or none) and how it's bought (a "both" deal counts as the subscription). */
export function dealOption(d: QuoteDraft): DealOption {
  return { ecall: choicesOf(d).ecall, buy: d.presentation === 'capex' ? 'capex' : 'subscription' };
}

/** A column key for an option: its products and how they buy ("mon-subscription", "ec-capex"). */
export const optionKey = (o: DealOption) => `${o.ecall === 'none' ? 'mon' : 'ec'}-${o.buy}`;
export const sameOption = (a: DealOption, b: DealOption) => a.ecall === b.ecall && a.buy === b.buy;

/** The deal priced as a scenario: its products and how they buy changed, then its own prices. */
export function scenarioDraft(base: QuoteDraft, sc: DealOption & { rates?: ScenarioRates }, book: PriceBook = {}): QuoteDraft {
  const ch = choicesOf(base);
  const changed = sc.ecall !== ch.ecall || (sc.buy === 'capex') !== (base.presentation === 'capex') || base.presentation === 'both';
  let d: QuoteDraft = changed ? applyChoices(base, { ...ch, monitoring: true, structure: sc.buy, ecall: sc.ecall }, book) : base;
  const r = sc.rates ?? {};
  if (Object.keys(r).length) {
    const cx = { ...d.commercial.capex };
    if (r.base != null) cx.basePrice = r.base;
    if (r.baseEcall != null) {
      if (sc.ecall === 'inovonics') cx.inovonicsBasePrice = r.baseEcall;
      else cx.bleBasePrice = r.baseEcall;
    }
    if (r.software != null) cx.softwareRate = r.software;
    d = {
      ...d,
      commercial: {
        ...d.commercial,
        ...(r.platform != null ? { platformRate: r.platform } : {}),
        ...(r.ecall != null ? { ecallRate: r.ecall } : {}),
        capex: cx,
      },
    };
  }
  return { ...d, scenarios: undefined };
}

/** What a scenario's own rates replace: the deal's figures for the same fields (for the editor's "list" column). */
export function baseRates(d: QuoteDraft, ecall: EcallOption): Required<ScenarioRates> {
  const cx = d.commercial.capex;
  return {
    platform: d.commercial.platformRate,
    ecall: d.commercial.ecallRate,
    base: cx.basePrice,
    baseEcall: ecall === 'inovonics' ? cx.inovonicsBasePrice : cx.bleBasePrice,
    software: cx.softwareRate,
  };
}

/** The products' name on proposal pills and column headers: the price book's card name for the subscription or bundle. */
export function productLabel(d: QuoteDraft, ecall: EcallOption): string {
  if (ecall === 'none') return cardName(d, SKU.platform, 'Teton One');
  return cardName(d, ecall === 'inovonics' ? SKU.bundleInovonics : SKU.bundleBle, 'Teton One + E-Call');
}
export const buyLabel = (b: ScenarioBuy) => (b === 'capex' ? 'Purchase' : 'Subscription');
export const buyLong = (b: ScenarioBuy) => (b === 'capex' ? 'Purchase (CapEx)' : 'Subscription (OpEx)');
/** "Teton One · Subscription", or the name the rep typed. */
export const optionName = (d: QuoteDraft, o: DealOption & { name?: string }) => o.name?.trim() || `${productLabel(d, o.ecall)} · ${buyLabel(o.buy)}`;

/** An option's figures: due at installation, per month after the pilot, the pilot, and the total paid by the end of each year. */
export interface OptionFigures {
  upfront: number;
  monthly: number;
  pilot: number;
  pilotMonths: number;
  /** Total paid to date at the end of the pilot (when there is one), then each calendar year by month number, through the last paid month. */
  schedule: ScheduleRow[];
  /** The pilot plus four full years at the monthly price (the purchase's ownership period, so both ways to buy compare over the same paid months). */
  total: number;
  /** Months in the window: the pilot's plus the 48 paid months. */
  months: number;
  /** Per bed per month over the whole window (pilot included). */
  perBedMonth: number;
  /** Per bed per month over the 48 paid months only (the same as perBedMonth with no pilot). */
  perBedPaidMonth: number;
  beds: number;
}

export const COMPARE_YEARS = 4;
export const COMPARE_MONTHS = 12 * COMPARE_YEARS;

/** One row of the year-by-year schedule: months from–to (1-based, counted from the pilot's first month) and the total paid by its end. */
export interface ScheduleRow {
  kind: 'pilot' | 'year';
  /** Calendar year number (1 = months 1–12); 0 for the pilot. */
  year: number;
  from: number;
  to: number;
  paid: number;
}

/**
 * The comparison window is the pilot plus 48 paid months. The schedule shows the pilot as its own row, then calendar years by
 * month number (a year the pilot covers entirely is left out), the last one cut short at the final paid month. What's due at
 * installation is counted at the end of the pilot.
 */
export function compareSchedule(pilotMonths: number, pilot: number, upfront: number, monthly: number): ScheduleRow[] {
  const p = Math.max(0, Math.round(pilotMonths));
  const end = p + COMPARE_MONTHS;
  const rows: ScheduleRow[] = p > 0 ? [{ kind: 'pilot', year: 0, from: 1, to: p, paid: pilot }] : [];
  for (let y = 1; 12 * (y - 1) < end; y++) {
    const from = Math.max(12 * (y - 1) + 1, p + 1);
    const to = Math.min(12 * y, end);
    if (from > to) continue;
    rows.push({ kind: 'year', year: y, from, to, paid: pilot + upfront + monthly * (to - p) });
  }
  return rows;
}

export function optionFigures(d: QuoteDraft, book: PriceBook = {}): OptionFigures {
  const f = headerFigures(d, book);
  const pilotMonths = f.pilot ? Math.max(0, Math.round(f.pilot.months)) : 0;
  const pilot = f.pilot?.total ?? 0;
  const schedule = compareSchedule(pilotMonths, pilot, f.oneTime, f.recurringMonthly);
  const total = schedule[schedule.length - 1].paid;
  const months = pilotMonths + COMPARE_MONTHS;
  const beds = d.communities.reduce((s, c) => s + (Number(c.ilBeds) || 0) + (Number(c.alBeds) || 0) + (Number(c.mcBeds) || 0) + (Number(c.snfBeds) || 0), 0);
  return {
    upfront: f.oneTime,
    monthly: f.recurringMonthly,
    pilot,
    pilotMonths,
    schedule,
    total,
    months,
    perBedMonth: beds ? total / beds / months : 0,
    perBedPaidMonth: beds ? total / beds / COMPARE_MONTHS : 0,
    beds,
  };
}

let seq = 0;
const newId = () => `s${Date.now().toString(36)}${(seq++).toString(36)}`;

/**
 * The standard scenarios for "Compare options": with E-Call (the deal's products with E-Call added, or taken off), as
 * an equipment purchase (or as the subscription), or both for the 2×2. Ones already there aren't added twice.
 */
export function generateScenarios(base: QuoteDraft, existing: Scenario[], want: { ecall: boolean; buy: boolean }, ecallSystem: Exclude<EcallOption, 'none'> = 'ble'): Scenario[] {
  const deal = dealOption(base);
  const products: EcallOption[] = [deal.ecall, ...(want.ecall ? [(deal.ecall === 'none' ? ecallSystem : 'none') as EcallOption] : [])];
  const buys: ScenarioBuy[] = [deal.buy, ...(want.buy ? [deal.buy === 'capex' ? 'subscription' : 'capex'] as ScenarioBuy[] : [])];
  const out = [...existing];
  for (const ecall of products)
    for (const buy of buys) {
      const o = { ecall, buy };
      if (sameOption(o, deal) || out.some((s) => sameOption(s, o))) continue;
      out.push({ id: newId(), ecall, buy, on: true });
    }
  return out;
}

/** Every option shown, the deal first, then the scenarios that are on; in a steady order (products, then how they buy). */
export function shownOptions(base: QuoteDraft, scenarios: Scenario[]): Array<DealOption & { id: string; name?: string; rates?: ScenarioRates; deal: boolean }> {
  const deal = { ...dealOption(base), id: 'deal', deal: true };
  const list = [deal, ...scenarios.filter((s) => s.on && !sameOption(s, deal)).map((s) => ({ ...s, deal: false }))];
  // Each product (no E-Call, Bluetooth, Inovonics) together, subscription before purchase.
  const rank = (o: DealOption) => ECALLS.indexOf(o.ecall) * 2 + (o.buy === 'capex' ? 1 : 0);
  return list.sort((a, b) => rank(a) - rank(b));
}

/**
 * Make a scenario the deal: the deal's inputs change to it (products, how they buy, its prices), and the old deal stays
 * as a scenario so the comparison still works.
 */
export function makeScenarioDeal(base: QuoteDraft, id: string, book: PriceBook = {}): QuoteDraft {
  const list = normalizeScenarios(base.scenarios);
  const sc = list.find((s) => s.id === id);
  if (!sc) return base;
  const old = dealOption(base);
  const next = scenarioDraft(base, sc, book);
  const rest = list.filter((s) => s.id !== id && !sameOption(s, sc));
  return { ...next, scenarios: [...rest, { id: newId(), ecall: old.ecall, buy: old.buy, on: true }] };
}

/** "What's included": a standard row's default marks by option column. */
export interface IncludedRow {
  id: string;
  /** Standard rows are named from the price book (live); added rows have the text the rep typed. */
  text: string;
  marks: Record<string, boolean>;
  added?: boolean;
}

/** The standard "What's included" rows, named from the price book and product families. */
export function standardIncluded(d: QuoteDraft, names: { mon: string; ecall: string; display: (sku: string, fb: string) => string }): IncludedRow[] {
  const all = { 'mon-subscription': true, 'mon-capex': true, 'ec-subscription': true, 'ec-capex': true };
  const ec = { 'mon-subscription': false, 'mon-capex': false, 'ec-subscription': true, 'ec-capex': true };
  const sub = { 'mon-subscription': true, 'mon-capex': false, 'ec-subscription': true, 'ec-capex': false };
  const cx = { 'mon-subscription': false, 'mon-capex': true, 'ec-subscription': false, 'ec-capex': true };
  const ino = d.commercial.ecall === 'inovonics';
  return [
    { id: 'mon', text: names.mon, marks: all },
    { id: 'sub', text: names.display(SKU.platform, 'Teton One subscription'), marks: sub },
    { id: 'base', text: names.display(SKU.capexBase, 'Base package (edge unit + sensor), installed'), marks: cx },
    { id: 'ecall', text: names.ecall, marks: ec },
    { id: 'devices', text: `${names.display(ino ? SKU.ecallInoPendant : SKU.ecallBleWearable, ino ? 'Pendant' : 'Wearable')} and ${names.display(ino ? SKU.ecallInoPullcord : SKU.ecallBleButton, ino ? 'pull-cord' : 'wall button')}`, marks: ec },
    { id: 'software', text: names.display(SKU.capexSoftware, 'Software and services'), marks: cx },
    { id: 'lease', text: 'Equipment stays Teton’s, replaced at no cost', marks: sub },
    { id: 'owned', text: 'Equipment owned: title passes at installation', marks: cx },
    { id: 'support', text: 'Support, customer success and software updates', marks: all },
  ];
}
