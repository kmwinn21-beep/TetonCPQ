/**
 * The List pricing section: the deal's unit prices as cards (the deal's rate, the list price struck through when
 * the rate is lower), one row of up to four per line. Every word can be typed over; what isn't follows the deal and
 * the price book. Reps can hide the deal's cards and add their own blank ones. Deals priced both ways have an
 * OpEx (subscription) and a CapEx (purchase) side: the prospect gets a switch, or sees only the default side.
 */
import { formatMoney, type MoneyFormat } from '@/lib/money';
import { groupsOf, type RoomCardGroup } from '@/lib/pricing/roomCard';
import type { PriceCardFact, PricingFacts } from './site';

export type PriceSide = 'opex' | 'capex';
/** Words and prices the rep typed over on a card (missing: the deal's / the price book's). */
export interface PriceCardText {
  eyebrow?: string;
  name?: string;
  /** Per unit; null on `list`: no list price (nothing struck through). */
  rate?: number;
  list?: number | null;
  unit?: string;
  note?: string;
  desc?: string;
  incl?: string;
  qty?: string;
  groups?: RoomCardGroup[];
}
export type PriceTextKey = Exclude<keyof PriceCardText, 'groups' | 'rate' | 'list'>;
/** A card in the section: the deal's (key: its SKU) or the rep's own (key null). */
export interface PriceCardEdit {
  id: string;
  key: string | null;
  /** The rep's own cards: which side they show on. */
  side: 'both' | PriceSide;
  /** One-time or monthly (the rep's own cards; the deal's follow the deal). */
  recurring?: boolean;
  hidden: boolean;
  o: PriceCardText;
}
export interface PricingBody {
  eyebrow: string;
  text: string;
  /** The intro on the CapEx side (empty: the same as OpEx's). */
  capexText: string;
  strike: boolean;
  discount: boolean;
  discountAs: 'pct' | 'usd';
  /** "{amount} discount": {amount} is "25%" or "$30". */
  discountLabel: string;
  included: boolean;
  quantities: boolean;
  /** "{qty} {units} in scope". */
  qtyLabel: string;
  proposalLink: boolean;
  /** The prospect can switch between OpEx and CapEx (deals priced both ways); off: they see `side` only. */
  switcher: boolean;
  side: PriceSide;
  perRow: 2 | 3 | 4;
  labels: Record<PriceSide, string>;
  /** "Includes", above each card's included lines. */
  incl: string;
  footer: string;
  button: string;
  cards: PriceCardEdit[];
}

export const PRICING_DEFAULTS: Omit<PricingBody, 'cards'> = {
  eyebrow: 'Pricing',
  text: 'Your rate for each part of the proposal, per unit, against our list price.',
  capexText: '',
  strike: true,
  discount: true,
  discountAs: 'pct',
  discountLabel: '{amount} discount',
  included: true,
  quantities: true,
  qtyLabel: '{qty} {units} in scope',
  proposalLink: true,
  switcher: false,
  side: 'opex',
  perRow: 4,
  labels: { opex: 'OpEx', capex: 'CapEx' },
  incl: 'Includes',
  footer: 'Your rates for this proposal, with the list price struck through where yours is lower. Your proposal has the totals.',
  button: 'View Full Proposal',
};

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '');
const line = (v: unknown, max: number) => str(v, max).replace(/\s+/g, ' ');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e9 ? Math.round(v * 100) / 100 : undefined);
const TEXT_MAX: Record<PriceTextKey, number> = { eyebrow: 40, name: 80, unit: 40, note: 80, desc: 300, incl: 40, qty: 80 };

function textOf(v: unknown): PriceCardText {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const out: PriceCardText = {};
  for (const k of Object.keys(TEXT_MAX) as PriceTextKey[]) if (typeof o[k] === 'string') out[k] = k === 'desc' ? str(o[k], TEXT_MAX[k]) : line(o[k], TEXT_MAX[k]);
  if (num(o.rate) !== undefined) out.rate = num(o.rate);
  if (o.list === null) out.list = null;
  else if (num(o.list) !== undefined) out.list = num(o.list);
  if (Array.isArray(o.groups)) out.groups = groupsOf(o.groups);
  return out;
}

/** A List pricing section as saved. */
export function pricingBodyOf(v: unknown): PricingBody {
  const o = v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
  const d = PRICING_DEFAULTS;
  const t = (k: 'eyebrow' | 'discountLabel' | 'qtyLabel' | 'incl' | 'button', max: number) => (typeof o[k] === 'string' ? line(o[k], max) : d[k]);
  const lab = o.labels && typeof o.labels === 'object' ? (o.labels as Record<string, unknown>) : {};
  const seen = new Set<string>();
  const cards: PriceCardEdit[] = [];
  for (const c of Array.isArray(o.cards) ? o.cards.slice(0, 24) : []) {
    const x = c && typeof c === 'object' ? (c as Record<string, unknown>) : {};
    const id = line(x.id, 24) || `c${cards.length + 1}`;
    const key = typeof x.key === 'string' && x.key ? line(x.key, 60) : null;
    if (seen.has(id) || (key && cards.some((y) => y.key === key))) continue;
    seen.add(id);
    cards.push({ id, key, side: x.side === 'opex' || x.side === 'capex' ? x.side : 'both', ...(key ? {} : { recurring: x.recurring === true }), hidden: x.hidden === true, o: textOf(x.o) });
  }
  return {
    eyebrow: t('eyebrow', 40),
    text: typeof o.text === 'string' ? str(o.text, 600) : d.text,
    capexText: str(o.capexText, 600),
    strike: o.strike !== false,
    discount: o.discount !== false,
    discountAs: o.discountAs === 'usd' ? 'usd' : 'pct',
    discountLabel: t('discountLabel', 40),
    included: o.included !== false,
    quantities: o.quantities !== false,
    qtyLabel: t('qtyLabel', 60),
    proposalLink: o.proposalLink !== false,
    switcher: o.switcher === true,
    side: o.side === 'capex' ? 'capex' : 'opex',
    perRow: o.perRow === 2 || o.perRow === 3 ? o.perRow : 4,
    labels: { opex: line(lab.opex, 20) || d.labels.opex, capex: line(lab.capex, 20) || d.labels.capex },
    incl: t('incl', 40),
    footer: typeof o.footer === 'string' ? str(o.footer, 300) : d.footer,
    button: t('button', 40),
    cards,
  };
}

/** The sides a deal is priced on. */
export const sidesOf = (f: PricingFacts | null | undefined): PriceSide[] => (!f ? [] : ([...(f.opex.length ? ['opex'] : []), ...(f.capex.length ? ['capex'] : [])] as PriceSide[]));

const PLURAL: Record<string, string> = { bed: 'beds', room: 'rooms', sensor: 'sensors', device: 'devices', community: 'communities', unit: 'units' };
export const unitsWord = (per: string, n: number) => (n === 1 ? per : PLURAL[per] ?? `${per}s`);

/** A card as shown: the deal's figures and the price book's words, with what the rep typed over. */
export interface PriceCardView {
  id: string;
  /** The deal's card (null: the rep's own). */
  fact: PriceCardFact | null;
  edit: PriceCardEdit | null;
  eyebrow: string;
  name: string;
  rate: number | null;
  rateMax: number | null;
  list: number | null;
  unit: string;
  recurring: boolean;
  note: string;
  desc: string;
  incl: string;
  groups: RoomCardGroup[];
  qty: string;
  /** What the rep typed over (for the editor's Custom ↺). */
  custom: Set<string>;
}

/**
 * The cards on one side, in the rep's order: the deal's (unless hidden) and the rep's own for that side, then any of
 * the deal's the rep hasn't placed yet. With `all`, hidden ones too (the editor lists them to bring back).
 */
export function pricingCards(body: PricingBody, facts: PricingFacts | null | undefined, side: PriceSide, all = false): PriceCardView[] {
  const deal = (facts?.[side] ?? []) as PriceCardFact[];
  const out: PriceCardView[] = [];
  const view = (f: PriceCardFact | null, e: PriceCardEdit | null): PriceCardView => {
    const o = e?.o ?? {};
    const custom = new Set(Object.keys(o).filter((k) => o[k as keyof PriceCardText] !== undefined));
    const qtyAuto = f?.qty ? body.qtyLabel.replace(/\{qty\}/g, f.qty.toLocaleString('en-US')).replace(/\{units\}/g, unitsWord(o.unit ?? f.per, f.qty)) : '';
    return {
      id: e?.id ?? `k:${f!.key}`,
      fact: f,
      edit: e,
      eyebrow: o.eyebrow ?? f?.eyebrow ?? '',
      name: o.name ?? f?.name ?? '',
      rate: o.rate ?? f?.rate ?? null,
      rateMax: o.rate !== undefined ? o.rate : f?.rateMax ?? null,
      list: o.list !== undefined ? o.list : f?.list ?? null,
      unit: o.unit ?? f?.per ?? 'unit',
      recurring: f ? f.recurring : e?.recurring === true,
      note: o.note ?? f?.note ?? '',
      desc: o.desc ?? f?.desc ?? '',
      incl: o.incl ?? body.incl,
      groups: o.groups ?? f?.groups ?? [],
      qty: o.qty ?? qtyAuto,
      custom,
    };
  };
  for (const e of body.cards) {
    if (e.key) {
      const f = deal.find((x) => x.key === e.key);
      if (f && (all || !e.hidden)) out.push(view(f, e));
    } else if ((e.side === 'both' || e.side === side) && (all || !e.hidden)) out.push(view(null, e));
  }
  for (const f of deal) if (!body.cards.some((e) => e.key === f.key)) out.push(view(f, null));
  return out;
}

/** "$27.90", "$6.25", "$150" (cents only when there are any). */
export const priceText = (m: MoneyFormat | undefined, n: number) => (m ? formatMoney(m, n, { cents: 'auto' }) : `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`);

/** The discount pill's words ("11% discount", "$3.60 discount"); null: none (at or above list, or no list). */
export function discountText(c: Pick<PriceCardView, 'rate' | 'rateMax' | 'list'>, body: Pick<PricingBody, 'discountAs' | 'discountLabel'>, m?: MoneyFormat): string | null {
  if (c.rate == null || c.list == null || c.rateMax == null || c.rateMax > c.rate + 0.004 || !(c.list > c.rate + 0.004)) return null;
  const amount = body.discountAs === 'usd' ? priceText(m, Math.round((c.list - c.rate) * 100) / 100) : `${Math.round((1 - c.rate / c.list) * 100)}%`;
  return (body.discountLabel || PRICING_DEFAULTS.discountLabel).replace(/\{amount\}/g, amount);
}
