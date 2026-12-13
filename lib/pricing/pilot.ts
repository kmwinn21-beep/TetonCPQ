/**
 * Pilot pricing per price book item: how pilot sites are charged for it, its default pilot price or credit, and
 * whether reps can change it on a deal. Admins and Rev Ops set it in the item's Pricing tab; new deals start from
 * it, and the deal page's "On the deal" table shows (and, where allowed, edits) it in its Pilot column.
 *
 * Built-in items keep the pilot behaviour they have always had unless the price book changes it, so saved deals
 * price the same:
 *   subscription  its own pilot rate (deal field pilotRate)          E-Call   its own pilot rate (ecallPilotRate)
 *   skilled nursing  the lower of the SNF rate and the subscription's pilot rate, or its own (snfPilotRate)
 *   installation  the deal's install credit %                          additional sensors  the sensor credit %
 * Items added in the price book use their pilot rule (free / billed / own price; credited / full price / free).
 * The rest (common areas, devices, bundle, purchase items) follow fixed rules, shown as text.
 */
import { POLICY, SEED_PRODUCTS, SKU, billingOf, type PilotRule, type PriceBook, type Product } from './catalog';

/** What the price book stores per item (missing parts use the item's default). */
export interface PilotSettings {
  /** Built-in items with a choice (skilled nursing); items added in the price book keep theirs in pilotRule. */
  rule?: PilotRule | null;
  /** The default pilot price for new deals (per unit, US), for rules that use one. */
  price?: number | null;
  /** One-time items: the default credit (0–1); null: the deal's install credit. */
  credit?: number | null;
  /** Whether reps can change it on a deal. */
  editable?: boolean | null;
}

export type PilotKind = 'subscription' | 'snf' | 'ecall' | 'install' | 'sensor' | 'monthly' | 'once' | 'fixed';

export interface PilotInfo {
  kind: PilotKind;
  rule: PilotRule;
  /** The rules this item can use (one: shown, not chosen). */
  rules: PilotRule[];
  price: number | null;
  credit: number | null;
  editable: boolean;
  /** Fixed items: what happens, in words. */
  text?: string;
}

export const PILOT_RULE_LABEL: Record<PilotRule, string> = {
  free: 'Free',
  charged: 'Deal price',
  priced: 'Pilot price',
  subPilot: 'Subscription pilot rate',
  credited: 'Conversion credit',
  none: 'Full price',
  waived: 'Free',
};

const FIXED: Record<string, string> = {
  [SKU.commonAreaMonthly]: 'Free during the pilot (billing starts after it)',
  [SKU.commonAreaSetup]: 'Uses the deal’s install credit',
  [SKU.ecallBleWearable]: 'Uses the deal’s install credit',
  [SKU.ecallBleButton]: 'Uses the deal’s install credit',
  [SKU.ecallInoPendant]: 'Uses the deal’s install credit',
  [SKU.ecallInoPullcord]: 'Uses the deal’s install credit',
  [SKU.bundleBle]: 'Follows the subscription and E-Call pilot rates',
  [SKU.bundleInovonics]: 'Follows the subscription and E-Call pilot rates',
};

const num = (v: unknown, max: number): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.round(n * 100) / 100) : null;
};

/** An item's pilot pricing: the price book's settings over the item's defaults. */
export function pilotOf(p: Pick<Product, 'sku' | 'pricingModel'> & Partial<Pick<Product, 'billing' | 'generic' | 'pilotRule' | 'pilot'>>): PilotInfo {
  const s = p.pilot ?? {};
  const ed = (d: boolean) => (typeof s.editable === 'boolean' ? s.editable : d);
  if (p.sku === SKU.platform) return { kind: 'subscription', rule: 'priced', rules: ['priced'], price: num(s.price, 1e5) ?? POLICY.standardPilotRate, credit: null, editable: ed(true) };
  if (p.sku === SKU.ecallBle || p.sku === SKU.ecallInovonics) return { kind: 'ecall', rule: 'priced', rules: ['priced'], price: num(s.price, 1e5) ?? 0, credit: null, editable: ed(true) };
  if (p.sku === SKU.snf) {
    const rule = s.rule === 'priced' || s.rule === 'free' ? s.rule : 'subPilot';
    return { kind: 'snf', rule, rules: ['subPilot', 'priced', 'free'], price: num(s.price, 1e5), credit: null, editable: ed(true) };
  }
  if (p.sku === SKU.install) return { kind: 'install', rule: 'credited', rules: ['credited'], price: null, credit: num(s.credit, 1) ?? 0, editable: ed(true) };
  if (p.sku === SKU.sensor) return { kind: 'sensor', rule: 'credited', rules: ['credited'], price: null, credit: num(s.credit, 1), editable: ed(true) };
  if (p.generic) {
    const monthly = billingOf(p as Product) === 'monthly';
    const rules: PilotRule[] = monthly ? ['free', 'charged', 'priced'] : ['credited', 'none', 'waived'];
    const rule = p.pilotRule && rules.includes(p.pilotRule) ? p.pilotRule : rules[0];
    return { kind: monthly ? 'monthly' : 'once', rule, rules, price: num(s.price, 1e7), credit: num(s.credit, 1), editable: ed(false) };
  }
  return { kind: 'fixed', rule: 'none', rules: [], price: null, credit: null, editable: false, text: FIXED[p.sku] ?? 'No pilot pricing (priced the same on pilot sites)' };
}

/** Clean what's sent for an item: only what its kind uses. */
export function normalizePilot(raw: unknown, info: Pick<PilotInfo, 'kind' | 'rules'>): PilotSettings {
  const x = (raw && typeof raw === 'object' ? raw : {}) as PilotSettings;
  const out: PilotSettings = {};
  if (info.kind === 'fixed') return out;
  if (typeof x.editable === 'boolean') out.editable = x.editable;
  if (info.kind === 'snf' && x.rule && info.rules.includes(x.rule)) out.rule = x.rule;
  if (info.kind === 'subscription' || info.kind === 'ecall' || info.kind === 'snf' || info.kind === 'monthly') out.price = num(x.price, 1e7);
  if (info.kind === 'install' || info.kind === 'sensor' || info.kind === 'once') out.credit = num(x.credit, 1);
  return out;
}

/** "Pilot price $49", "Conversion credit 50%", for History. */
export function pilotSummary(info: PilotInfo): string {
  if (info.kind === 'fixed') return info.text ?? '';
  const pct = (c: number | null) => (c == null ? 'the deal’s install credit' : `${Math.round(c * 100)}%`);
  const what =
    info.rule === 'priced' ? `${PILOT_RULE_LABEL.priced} ${info.price == null ? '(deal price)' : `$${info.price}`}`
    : info.rule === 'credited' ? `${PILOT_RULE_LABEL.credited} ${pct(info.credit)}`
    : PILOT_RULE_LABEL[info.rule];
  return `${what}${info.editable ? '' : ' · locked'}`;
}

/** The skilled nursing pilot rate a new deal starts with (null: the lower of the SNF and pilot rates, as before). */
export function snfPilotDefault(info: PilotInfo): number | null {
  return info.rule === 'free' ? 0 : info.rule === 'priced' ? info.price : null;
}

/**
 * The pilot and floor rules in a deal's currency. The US uses POLICY's figures; another market its own subscription
 * pilot price, and a post-pilot floor at the same share of its list price as the US floor is of the US list.
 */
export function pilotPolicy(book: PriceBook, market: string | null | undefined): { standardPilot: number; postPilotFloor: number } {
  if (!market || market === 'US') return { standardPilot: POLICY.standardPilotRate, postPilotFloor: POLICY.postPilotFloor };
  const p = book[SKU.platform];
  const usList = SEED_PRODUCTS.find((x) => x.sku === SKU.platform)?.list ?? 99;
  const list = p?.list ?? 0;
  return { standardPilot: p ? pilotOf(p).price ?? 0 : 0, postPilotFloor: Math.round(list * (POLICY.postPilotFloor / usList) * 100) / 100 };
}
