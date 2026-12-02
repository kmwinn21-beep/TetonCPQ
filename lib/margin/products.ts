/**
 * The products on a proposal, one row per SKU (for the Internal Cost Analysis): what the deal sells, with its
 * price book display name, SKU and item code, how it's billed, how many, the unit price (a range when pilot and
 * term rates differ) and the total over the pilot and term (or the ownership period, for an equipment purchase).
 */
import { SKU, type PriceBook } from '@/lib/pricing/catalog';
import { buildPriceLines, lineTotal } from '@/lib/pricing/lines';
import { basePackageRows, computeCapex } from '@/lib/pricing/capex';
import { displayName } from '@/lib/proposal/names';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import type { QuoteDraft } from '@/lib/quote/draft';
import type { MarginBasis } from './dealMargin';

export interface ProductRow {
  sku: string;
  itemCode: string | null;
  name: string;
  billing: 'monthly' | 'one_time' | 'renewal';
  qty: number;
  /** Unit prices charged (lowest to highest). */
  units: number[];
  /** Unit prices after the pilot (the main price), and during the pilot. */
  termUnits: number[];
  pilotUnits: number[];
  total: number;
  communities: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

export function proposalProducts(draft: QuoteDraft, book: PriceBook, basis: MarginBasis): ProductRow[] {
  const rows = new Map<string, ProductRow & { per: Map<number, number>; unitSet: Set<number>; termSet: Set<number>; pilotSet: Set<number> }>();
  const add = (sku: string, billing: ProductRow['billing'], community: number, qty: number, unit: number, total: number, fallback: string, pilot = false) => {
    if (qty <= 0 && total <= 0) return;
    const k = `${sku}|${billing}`;
    const r = rows.get(k) ?? { sku, itemCode: book[sku]?.itemCode ?? null, name: displayName(draft, sku, book[sku]?.name ?? fallback), billing, qty: 0, units: [], termUnits: [], pilotUnits: [], total: 0, communities: 0, per: new Map(), unitSet: new Set(), termSet: new Set(), pilotSet: new Set() };
    // A product's quantity counts once per community (its pilot and term lines are the same units).
    r.per.set(community, Math.max(r.per.get(community) ?? 0, qty));
    if (unit > 0) {
      r.unitSet.add(r2(unit));
      (pilot ? r.pilotSet : r.termSet).add(r2(unit));
    }
    r.total += total;
    rows.set(k, r);
  };

  if (basis === 'subscription') {
    for (const l of buildPriceLines(draft, toModelInputs(draft), book)) {
      if (l.qty <= 0) continue;
      add(l.sku, l.billing, l.communityPosition, l.qty, l.unitNet, lineTotal(l), l.description, !!l.pilot);
    }
  } else {
    const c = computeCapex(draft);
    const months = c.ownershipMonths;
    const upfront = c.pricing.softwareBilling === 'upfront';
    c.communities.forEach((x, i) => {
      for (const p of basePackageRows({ communities: [x] })) {
        const sku = p.key.startsWith('ecallonly') ? (p.ecall === 'inovonics' ? SKU.capexEcallInstallInovonics : SKU.capexEcallInstallBle) : p.ecall === 'inovonics' ? SKU.capexBaseInovonics : p.ecall === 'ble' ? SKU.capexBaseBle : SKU.capexBase;
        add(sku, 'one_time', i, p.beds, p.perBed, p.total, p.label);
      }
      if (x.sensors) add(SKU.capexSensor, 'one_time', i, x.sensors, x.sensorPrice ?? c.pricing.sensorPrice, x.sensorCost, 'Additional sensor');
      if (x.ecallDevices) add(SKU.capexEcallDevice, 'one_time', i, x.ecallDevices, x.ecallDevices ? (x.ecallDeviceCost ?? 0) / x.ecallDevices : 0, x.ecallDeviceCost ?? 0, 'E-Call device');
      const swBeds = x.monitoring === false ? 0 : x.beds;
      if (upfront && x.softwareUpfront) add(SKU.capexSoftwareUpfront, 'one_time', i, swBeds, swBeds ? x.softwareUpfront / swBeds : 0, x.softwareUpfront, 'Software & services, upfront');
      if (!upfront && x.softwareMonthly) add(SKU.capexSoftware, 'monthly', i, swBeds, swBeds ? x.softwareMonthly / swBeds : 0, x.softwareMonthly * months, 'Software & services');
      if (x.renewals) add(x.ecall === 'inovonics' ? SKU.capexInovonicsRenewal : SKU.capexBleRenewal, 'renewal', i, x.beds, 0, x.renewals, 'E-Call renewal');
      for (const it of x.items ?? []) add(it.sku, it.billing === 'monthly' ? 'monthly' : it.billing === 'years' ? 'renewal' : 'one_time', i, it.qty, it.perUnit, it.billing === 'monthly' ? it.qty * it.perUnit * months : it.qty * it.perUnit, it.name);
    });
  }

  const order = { one_time: 1, monthly: 0, renewal: 2 } as const;
  const pair = (a: ProductRow, b: ProductRow) => (a.sku === SKU.platform && b.sku === SKU.snf ? -1 : a.sku === SKU.snf && b.sku === SKU.platform ? 1 : 0);
  return Array.from(rows.values())
    .map(({ per, unitSet, termSet, pilotSet, ...r }) => {
      const sorted = (x: Set<number>) => Array.from(x).sort((a, b) => a - b);
      return { ...r, qty: Array.from(per.values()).reduce((a, b) => a + b, 0), units: sorted(unitSet), termUnits: sorted(termSet), pilotUnits: sorted(pilotSet), communities: per.size };
    })
    // Skilled nursing sits right under the subscription it splits from.
    .sort((a, b) => order[a.billing] - order[b.billing] || pair(a, b) || b.total - a.total);
}
