/**
 * A market's readiness check: what has to be true before deals can be priced in it (the price book's Make Live gate).
 * Pure, safe in the browser. It blocks only on what would put a wrong figure on a customer's page (an item the market
 * sells with no price); everything else is a warning the team can clear later.
 */
import { formatMoney, moneyNumber, type MoneyFormat } from '@/lib/money';

export type CheckState = 'ok' | 'warn' | 'block';
export type CheckKey = 'format' | 'prices' | 'capex' | 'costBook' | 'roi' | 'entity';

export interface ReadinessCheck {
  key: CheckKey;
  state: CheckState;
  label: string;
  detail: string;
  /** The skus behind a price check that isn't ok (the list's to-do). */
  skus?: string[];
}

export interface ReadinessItem {
  sku: string;
  category: string | null;
  /** The market's price: a number, not sold, or neither (no price yet). */
  price: number | null;
  notSold: boolean;
}

export interface ReadinessInput {
  code: string;
  name: string;
  money: MoneyFormat;
  /** 1 USD = rate (null: not set). */
  rate: { rate: number; at: string | null } | null;
  items: ReadinessItem[];
  costBook: { published: boolean; converted: { rate: number; at: string } | null };
  /** The market has its own ROI figures. */
  roi?: boolean;
  /** The entity its deals contract under; own: the market points at it (else it's the default). */
  entity?: { name: string; own: boolean } | null;
}

export interface Readiness {
  checks: ReadinessCheck[];
  /** Nothing blocks: the market can go Live. */
  ready: boolean;
}

export const isEquipmentPurchase = (i: { sku: string; category: string | null }) => i.sku.startsWith('CAPEX-') || i.category === 'Capital purchase';
const handled = (i: ReadinessItem) => i.notSold || i.price != null;
const items = (n: number) => `${n} item${n === 1 ? '' : 's'}`;

/** "NOK · 1 450 kr · no decimals on totals". */
export function formatSummary(f: MoneyFormat): string {
  const parts = [f.currency, formatMoney(f, 1450), f.minor === 0 ? 'no decimals' : 'no decimals on totals'];
  if (f.round) parts.push(`prices round to ${moneyNumber(f, f.round, 2)}`);
  return parts.join(' · ');
}

export function marketReadiness(m: ReadinessInput): Readiness {
  const checks: ReadinessCheck[] = [];
  checks.push({ key: 'format', state: 'ok', label: 'Currency and format', detail: formatSummary(m.money) });

  const core = m.items.filter((i) => !isEquipmentPurchase(i));
  const coreMissing = core.filter((i) => !handled(i));
  checks.push(
    coreMissing.length
      ? { key: 'prices', state: 'block', label: 'Platform and add-on prices', detail: `${items(coreMissing.length)} have no price. Price them, or mark them not sold in ${m.name}.`, skus: coreMissing.map((i) => i.sku) }
      : { key: 'prices', state: 'ok', label: 'Platform and add-on prices', detail: `${core.length} of ${core.length} items priced or marked not sold` },
  );

  const capex = m.items.filter(isEquipmentPurchase);
  const capexMissing = capex.filter((i) => !handled(i));
  const capexSold = capex.filter((i) => !i.notSold);
  checks.push(
    capexMissing.length
      ? { key: 'capex', state: 'block', label: 'Equipment purchase', detail: `${items(capexMissing.length)} ${capexMissing.length === 1 ? 'has' : 'have'} no price. Price them, or mark equipment purchase as not sold in ${m.name}.`, skus: capexMissing.map((i) => i.sku) }
      : { key: 'capex', state: 'ok', label: 'Equipment purchase', detail: capex.length && !capexSold.length ? `Not sold in ${m.name}` : `${capex.length} of ${capex.length} items priced or marked not sold` },
  );

  const rateText = (r: number) => `1 USD = ${r} ${m.money.currency}`;
  if (m.code === 'US' || m.costBook.published) checks.push({ key: 'costBook', state: 'ok', label: 'Cost book', detail: m.code === 'US' ? 'The US cost book' : `${m.name}’s own, in ${m.money.currency}` });
  else if (m.costBook.converted) checks.push({ key: 'costBook', state: 'warn', label: 'Cost book', detail: `Converted from the US at ${rateText(m.costBook.converted.rate)}. Nobody has checked it yet.` });
  else checks.push({ key: 'costBook', state: 'warn', label: 'Cost book', detail: m.rate ? 'None yet. Start one from the US cost book.' : `None yet. Set the rate to USD to start one from the US cost book.` });

  if (m.code === 'US' || m.roi) checks.push({ key: 'roi', state: 'ok', label: 'ROI defaults', detail: m.code === 'US' ? 'The US figures' : `${m.name}’s own, in ${m.money.currency}` });
  else checks.push({ key: 'roi', state: 'warn', label: 'ROI defaults', detail: 'Wages and hospitalization cost are still the US figures.' });
  const ent = m.entity ?? { name: 'Teton', own: false };
  checks.push({ key: 'entity', state: 'ok', label: 'Contracting entity', detail: ent.own ? ent.name : `${ent.name} (default for markets without their own)` });

  return { checks, ready: !checks.some((c) => c.state === 'block') };
}
