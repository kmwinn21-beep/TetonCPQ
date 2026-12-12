/**
 * Equipment purchase (CapEx). The customer buys the hardware outright: title
 * passes at install and the embedded license is perpetual, so nearly all of
 * the cost is a capital purchase.
 *
 * Per community (beds = resident rooms):
 *   base packages      = beds × base package price, where the price depends on
 *                        the community's E-Call: base / + E-Call (Bluetooth) /
 *                        + Inovonics E-Call (the complete-solution prices)
 *   additional sensors = sensors × sensor price
 *   one-time equipment = base packages + additional sensors (no separate install, no license fee)
 *   conversion credit  = a deal's per-unit credit on pilot communities, taken off both the
 *                        base package price per bed and the additional sensor price (not below $0)
 *   software           = beds × software rate, per month
 * Cost of ownership over the hardware's useful life (48 months):
 *   equipment + software × 48 + E-Call renewals that fall inside it
 *   (Bluetooth renews every 4 years, Inovonics every 3 years).
 *
 * Not in the ROI workbook; the subscription pricing drives the ROI model.
 */
import { SEED_PRODUCTS, SKU, POLICY } from './catalog';
import { derived, input, type Trace } from '@/lib/model/trace';
import type { EcallOption, QuoteDraft } from '@/lib/quote/draft';
import { scopeOf } from '@/lib/quote/draft';
import { pendantScope, purchaseExtras, sharedResidents } from '@/lib/quote/roomTypes';
import { bundleCover } from '@/lib/quote/draft';
import { devicePricesOf } from '@/lib/quote/devicePrices';
import { pricedDraft } from './lineup';
import { itemPrice, itemQty, itemsOn } from './items';
import { communitySchedule, monthlyFee } from '@/lib/model/cashflow';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { USD, type Money } from '@/lib/money';

/** A deal's equipment-purchase prices (copied from the price book when the deal is created). */
export interface CapexPricing {
  basePrice: number;
  bleBasePrice: number;
  inovonicsBasePrice: number;
  sensorPrice: number;
  /** Software and services, per bed per month. */
  softwareRate: number;
  bleRenewal: number;
  inovonicsRenewal: number;
  /** Per bed and per additional sensor, off the price at pilot communities (0 or blank = none). Not in the price book. */
  conversionCredit?: number | null;
  /** Per additional sensor at pilot communities, when it differs from the conversion credit (blank: the same). */
  sensorConversionCredit?: number | null;
  /** @deprecated Replaced by ecallInstallBle / ecallInstallInovonics (+ ecallSoftware monthly). Kept for older saved deals. */
  ecallOnlyPrice?: number;
  /** Buying E-Call (beds with E-Call only): per bed installed by system, then software per bed per month. Device: each, shown only. */
  ecallInstallBle?: number;
  ecallInstallInovonics?: number;
  /** Legacy single device price; now the line-up switch: 0 makes bought E-Call devices free (each is priced by its own device item). */
  ecallDevice?: number;
  /** Inovonics only: the community already has an Inovonics system, so E-Call-only rooms buy the takeover (per room) instead of the installation. */
  ecallExisting?: boolean;
  /** Takeover of an existing Inovonics system, per room, one-time. */
  ecallTakeover?: number;
  ecallSoftware?: number;
  /** How software & services are billed: monthly (the rates above), or once upfront (the upfront prices). Missing: monthly. */
  softwareBilling?: 'monthly' | 'upfront';
  /** Upfront software & services per monitored bed, and per E-Call-only bed (one-time). */
  softwareUpfront?: number;
  ecallSoftwareUpfront?: number;
}

const seed = (sku: string, fallback: number) => SEED_PRODUCTS.find((p) => p.sku === sku)?.list ?? fallback;

/** Prices from a price book (or the standard list when a product is missing). */
export function capexPricingFrom(list: (sku: string) => number | undefined): CapexPricing {
  const get = (sku: string, fb: number) => list(sku) ?? seed(sku, fb);
  return {
    basePrice: get(SKU.capexBase, 4570),
    bleBasePrice: get(SKU.capexBaseBle, 5300),
    inovonicsBasePrice: get(SKU.capexBaseInovonics, 5450),
    sensorPrice: get(SKU.capexSensor, 450),
    softwareRate: get(SKU.capexSoftware, 10),
    bleRenewal: get(SKU.capexBleRenewal, 480),
    inovonicsRenewal: get(SKU.capexInovonicsRenewal, 400),
    ecallInstallBle: get(SKU.capexEcallInstallBle, 115),
    ecallInstallInovonics: get(SKU.capexEcallInstallInovonics, 170),
    ecallTakeover: get(SKU.capexEcallTakeover, 100),
    ecallDevice: get(SKU.capexEcallDevice, 150),
    ecallSoftware: get(SKU.capexEcallSoftware, 5),
    softwareUpfront: get(SKU.capexSoftwareUpfront, 480),
    ecallSoftwareUpfront: get(SKU.capexEcallSoftwareUpfront, 240),
  };
}
export const DEFAULT_CAPEX_PRICING: CapexPricing = { ...capexPricingFrom(() => undefined), ecallOnlyPrice: 480 };

export interface CapexCommunity {
  name: string;
  beds: number;
  ecall: EcallOption;
  /** Price per bed after any conversion credit, and before it. */
  basePerBed: number;
  listPerBed?: number;
  basePackages: number;
  sensors: number;
  /** Price per additional sensor after any conversion credit, and before it. */
  sensorPrice?: number;
  listSensorPrice?: number;
  /** The conversion credit applied to each bed here (pilot communities only). */
  credit?: number;
  /** The credit applied to each additional sensor here (unset: the same as each bed's). */
  sensorCredit?: number;
  /** False at an E-Call-only community: E-Call equipment instead of base packages, no sensors or software. */
  monitoring?: boolean;
  sensorCost: number;
  equipment: number;
  softwareMonthly: number;
  /** Software & services paid once at install (deals that bill software upfront; else 0). */
  softwareUpfront?: number;
  renewals: number;
  /** The community's beds by what they buy (where products differ by care type there is more than one). */
  parts?: CapexPart[];
  /** Generic items bought here (lib/pricing/items). One-time ones are in `equipment`. */
  items?: CapexItem[];
  /** Generic items billed monthly here, and their repeats (every N years) inside the ownership period. */
  itemsMonthly?: number;
  itemsRenewals?: number;
  /** Pilot communities: what the pilot is billed before the purchase (pilot rate, E-Call during the pilot, …). */
  pilotFees?: number;
  /** E-Call devices bought with the equipment (in `equipment`): how many, what they cost, and by kind. */
  ecallDevices?: number;
  ecallDeviceCost?: number;
  ecallDeviceSplit?: { wear: number; wall: number; areas: number; wearPrice: number; wallPrice: number };
}

/** A generic item at one community (or, in CapexResult.items, across the deal). */
export interface CapexItem {
  sku: string;
  name: string;
  code: string;
  billing: 'monthly' | 'once' | 'years';
  everyYears?: number;
  qty: number;
  list: number;
  perUnit: number;
  /** qty × perUnit: per month (monthly), or each time it's charged. */
  total: number;
}

/** Beds at one community that buy the same thing at the same price. */
export interface CapexPart {
  /** False: E-Call only units. */
  monitoring: boolean;
  ecall: EcallOption;
  beds: number;
  perBed: number;
  listPerBed: number;
  credit: number;
  total: number;
  renewals: number;
  /** E-Call only, Inovonics: the takeover of an existing system, priced per room (instead of the installation). */
  takeover?: { rooms: number; perRoom: number };
}

/**
 * What each community is billed during its pilot, before the purchase: the subscription's pilot billing (pilot rate,
 * E-Call during the pilot, items charged in the pilot), month by month as the subscription cash flow has it, so it
 * matches the proposal's pilot section. 0 where there's no pilot.
 */
export function pilotFeesOf(draft: QuoteDraft): number[] {
  const none = draft.communities.map(() => 0);
  if (!draft.schedule?.withPilot || !draft.communities.some((c) => c.pilot)) return none;
  const inputs = toModelInputs(draft);
  return inputs.communities.map((c) => {
    const s = communitySchedule(inputs, c, 0);
    if (!s.inPilot) return 0;
    let t = 0;
    for (let m = s.goLiveMonth; m < s.firstPostPilotMonth; m++) t += monthlyFee(inputs, c, s, m);
    return t;
  });
}

/** A community's parts (results saved before parts: one, from the community's own fields). */
export const partsOf = (x: CapexCommunity): CapexPart[] =>
  x.parts ?? [{ monitoring: x.monitoring !== false, ecall: x.ecall, beds: x.beds, perBed: x.basePerBed, listPerBed: x.listPerBed ?? x.basePerBed, credit: x.credit ?? 0, total: x.basePackages, renewals: x.renewals }];

export interface CapexResult {
  /** Marks results from this equipment-purchase model (older saved versions used a different one). */
  model: 'equipment';
  ownershipMonths: number;
  pricing: CapexPricing;
  communities: CapexCommunity[];
  beds: number;
  sensors: number;
  basePackages: number;
  sensorCost: number;
  /** One-time equipment cost, paid at install. */
  equipment: number;
  softwareMonthly: number;
  /** Software & services paid once at install (deals that bill software upfront; else 0). */
  softwareUpfront: number;
  /** How software & services are billed on this deal. */
  softwareBilling: 'monthly' | 'upfront';
  /** Software over the ownership period (monthly × months, or the upfront total). */
  software: number;
  /** E-Call renewals that fall inside the ownership period. */
  renewals: number;
  /** Generic items across the deal (one-time ones are in `equipment`), billed monthly, and repeats inside the period. */
  items?: CapexItem[];
  itemsMonthly?: number;
  itemsRenewals?: number;
  /** Pilot fees billed before the purchase at pilot communities (pilot rate, E-Call during the pilot, …). */
  pilotFees?: number;
  /** E-Call devices bought across the deal (beyond what the base packages include) and what they cost, in `equipment`. */
  ecallDevices?: number;
  ecallDeviceCost?: number;
  ecallDeviceSplit?: { wear: number; wall: number; wearPrice: number; wallPrice: number };
  /** Equipment + software + renewals (+ generic items, + pilot fees) over the ownership period. */
  ownershipTotal: number;
  /** Equipment ÷ cost of ownership. */
  equipmentShare: number;
  trace: Trace;
}

export const isEquipmentCapex = (c: unknown): c is Omit<CapexResult, 'trace'> => !!c && typeof c === 'object' && (c as { model?: string }).model === 'equipment';

/** Renewals inside the ownership period: one each time the term ends before the period does. */
export const renewalsWithin = (months: number, years: number) => Math.max(0, Math.ceil(months / (years * 12)) - 1);

export function computeCapex(draft: QuoteDraft, ownershipMonths: number = POLICY.capexOwnershipMonths): CapexResult {
  draft = pricedDraft(draft); // the line-up's removed items are free
  const pricing: CapexPricing = { ...DEFAULT_CAPEX_PRICING, ...(draft.commercial.capex ?? {}) };
  const option = draft.commercial.ecall;
  const conversion = Math.max(0, Number(pricing.conversionCredit) || 0);
  const upfront = pricing.softwareBilling === 'upfront';
  const renewalPer = (ecall: EcallOption) =>
    ecall === 'ble'
      ? pricing.bleRenewal * renewalsWithin(ownershipMonths, POLICY.capexBleRenewalYears)
      : ecall === 'inovonics'
        ? pricing.inovonicsRenewal * renewalsWithin(ownershipMonths, POLICY.capexInovonicsRenewalYears)
        : 0;
  const generic = itemsOn(draft, 'capex');
  const pilotBills = pilotFeesOf(draft);
  const communities: CapexCommunity[] = draft.communities.map((c, ci) => {
    const sc = scopeOf(c, option !== 'none');
    // E-Call devices bought with the equipment, each at its own price: beyond what each base package + E-Call
    // includes (one wearable and one wall device by default), every device in E-Call-only rooms, and every common
    // area device. The line-up can make them free (ecallDevice 0).
    const ps = pendantScope(c, option !== 'none');
    const ex = option !== 'none' ? purchaseExtras(ps, bundleCover(draft.commercial)) : { wear: 0, wall: 0, areas: 0 };
    const devPrice = Number(pricing.ecallDevice) === 0 ? { wear: 0, wall: 0 } : devicePricesOf(draft.commercial);
    const extraDevices = ex.wear + ex.wall;
    const deviceCost = ex.wear * devPrice.wear + ex.wall * devPrice.wall;
    // Generic items bought with the equipment: one-time ones are paid with it at install.
    const items: CapexItem[] = [];
    for (const it of generic) {
      const qty = itemQty(c, option !== 'none', it.spec.counted);
      if (!qty) continue;
      const per = itemPrice(draft, it.sku, it.spec);
      items.push({ sku: it.sku, name: it.spec.name, code: it.spec.code, billing: it.spec.billing, ...(it.spec.billing === 'years' ? { everyYears: it.spec.everyYears ?? 1 } : {}), qty, list: it.spec.list, perUnit: per, total: qty * per });
    }
    const itemsOnce = items.filter((x) => x.billing !== 'monthly').reduce((t, x) => t + x.total, 0);
    const itemsMonthly = items.filter((x) => x.billing === 'monthly').reduce((t, x) => t + x.total, 0);
    const itemsRenewals = items.filter((x) => x.billing === 'years').reduce((t, x) => t + x.total * renewalsWithin(ownershipMonths, x.everyYears ?? 1), 0);
    const credit = draft.schedule?.withPilot && c.pilot ? conversion : 0;
    // Monitored beds buy base packages (with E-Call where their care type has it); beds with E-Call only buy
    // E-Call units (no base package, sensors or software). Unpriced beds buy nothing.
    const parts: CapexPart[] = [];
    const pkg = (ecall: EcallOption, beds: number) => {
      if (beds <= 0) return;
      const list = ecall === 'ble' ? pricing.bleBasePrice : ecall === 'inovonics' ? pricing.inovonicsBasePrice : pricing.basePrice;
      const per = Math.max(0, list - credit);
      parts.push({ monitoring: true, ecall, beds, perBed: per, listPerBed: list, credit, total: beds * per, renewals: beds * renewalPer(ecall) });
    };
    // One base package per room: residents sharing a room buy its extra sensor (and E-Call device), not a package.
    const sh = sharedResidents(c, option !== 'none');
    pkg(option, sc.monitoredEcall - sh.monitoredEcall);
    pkg('none', sc.monitored - sc.monitoredEcall - (sh.monitored - sh.monitoredEcall));
    if (sc.ecallOnly > 0) {
      // Inovonics where the community already has a system: the takeover, per room, instead of the installation.
      const takeover = option === 'inovonics' && pricing.ecallExisting === true;
      if (takeover) {
        const rooms = ps.only.rooms || sc.ecallOnly;
        const perRoom = Math.max(0, Number(pricing.ecallTakeover ?? 100));
        const total = rooms * perRoom;
        parts.push({ monitoring: false, ecall: option, beds: sc.ecallOnly, perBed: total / sc.ecallOnly, listPerBed: total / sc.ecallOnly, credit: 0, total, renewals: 0, takeover: { rooms, perRoom } });
      } else {
        const per = Math.max(0, Number((option === 'inovonics' ? pricing.ecallInstallInovonics : pricing.ecallInstallBle) ?? (option === 'inovonics' ? 170 : 115)));
        parts.push({ monitoring: false, ecall: option, beds: sc.ecallOnly, perBed: per, listPerBed: per, credit: 0, total: sc.ecallOnly * per, renewals: 0 });
      }
    }
    const monitored = sc.monitored > 0 || (sc.priced === 0 && sc.uniform?.monitoring !== false);
    // The community's headline price: its first part (or what a monitored bed would cost here).
    const head = parts[0] ?? { monitoring: monitored, ecall: (monitored ? (sc.uniform?.ecall ? option : 'none') : option) as EcallOption, perBed: 0, listPerBed: 0, credit };
    if (!parts.length && monitored) {
      const list = head.ecall === 'ble' ? pricing.bleBasePrice : head.ecall === 'inovonics' ? pricing.inovonicsBasePrice : pricing.basePrice;
      Object.assign(head, { listPerBed: list, perBed: Math.max(0, list - credit) });
    }
    const sensors = monitored ? Math.max(0, Number(c.additionalSensors) || 0) : 0;
    // Additional sensors: their own conversion credit where the deal sets one, else the base package's.
    const sensorCredit = draft.schedule?.withPilot && c.pilot ? (pricing.sensorConversionCredit == null ? conversion : Math.max(0, Number(pricing.sensorConversionCredit) || 0)) : 0;
    const sensorPrice = monitored ? Math.max(0, pricing.sensorPrice - sensorCredit) : 0;
    const basePackages = parts.reduce((s, p) => s + p.total, 0);
    return {
      name: c.name,
      beds: sc.priced,
      ecall: head.ecall,
      basePerBed: head.perBed,
      listPerBed: head.listPerBed,
      basePackages,
      sensors,
      sensorPrice,
      listSensorPrice: pricing.sensorPrice,
      credit: monitored ? credit : 0,
      sensorCredit: monitored ? Math.min(sensorCredit, pricing.sensorPrice) : 0,
      sensorCost: sensors * sensorPrice,
      equipment: basePackages + sensors * sensorPrice + itemsOnce + deviceCost,
      // Software: monitored beds at the software rate; E-Call-only beds at the E-Call software rate. Billed monthly,
      // or (deals that bill software upfront) once at install at the upfront prices.
      softwareMonthly: upfront ? 0 : sc.monitored * pricing.softwareRate + sc.ecallOnly * Math.max(0, Number(pricing.ecallSoftware ?? 5)),
      softwareUpfront: upfront ? sc.monitored * Math.max(0, Number(pricing.softwareUpfront ?? 480)) + sc.ecallOnly * Math.max(0, Number(pricing.ecallSoftwareUpfront ?? 240)) : 0,
      renewals: parts.reduce((s, p) => s + p.renewals, 0),
      ...(monitored ? {} : { monitoring: false }),
      parts,
      ...(items.length ? { items, itemsMonthly, itemsRenewals } : {}),
      ...(pilotBills[ci] ? { pilotFees: pilotBills[ci] } : {}),
      ...(extraDevices ? { ecallDevices: extraDevices, ecallDeviceCost: deviceCost, ecallDeviceSplit: { wear: ex.wear, wall: ex.wall, areas: ex.areas, wearPrice: devPrice.wear, wallPrice: devPrice.wall } } : {}),
    };
  });
  const sum = (k: 'beds' | 'sensors' | 'basePackages' | 'sensorCost' | 'equipment' | 'softwareMonthly' | 'renewals') => communities.reduce((s, c) => s + c[k], 0);
  const equipment = sum('equipment');
  const softwareMonthly = sum('softwareMonthly');
  const softwareUpfront = communities.reduce((s, c) => s + (c.softwareUpfront ?? 0), 0);
  const software = upfront ? softwareUpfront : softwareMonthly * ownershipMonths;
  const renewals = sum('renewals');
  // Generic items across the deal: one line per item (their one-time totals are already in equipment).
  const itemRows = new Map<string, CapexItem>();
  for (const x of communities.flatMap((c) => c.items ?? [])) {
    const r = itemRows.get(x.sku) ?? { ...x, qty: 0, total: 0 };
    r.qty += x.qty;
    r.total += x.total;
    itemRows.set(x.sku, r);
  }
  const itemsMonthly = communities.reduce((t, c) => t + (c.itemsMonthly ?? 0), 0);
  const itemsRenewals = communities.reduce((t, c) => t + (c.itemsRenewals ?? 0), 0);
  const pilotFees = communities.reduce((t, c) => t + (c.pilotFees ?? 0), 0);
  const ecallDevices = communities.reduce((t, c) => t + (c.ecallDevices ?? 0), 0);
  const ecallDeviceCost = communities.reduce((t, c) => t + (c.ecallDeviceCost ?? 0), 0);
  const splits = communities.map((c) => c.ecallDeviceSplit).filter((x): x is NonNullable<typeof x> => !!x);
  const ecallDeviceSplit = splits.length
    ? { wear: splits.reduce((t, x) => t + x.wear, 0), wall: splits.reduce((t, x) => t + x.wall + x.areas, 0), wearPrice: splits[0].wearPrice, wallPrice: splits[0].wallPrice }
    : undefined;
  const ownershipTotal = equipment + software + renewals + itemsMonthly * ownershipMonths + itemsRenewals + pilotFees;

  const trace = derived('capex.total', 'One-time equipment cost', equipment, 'usd', `Base packages + Additional sensors${itemRows.size ? ' + one-time items' : ''}${ecallDevices ? ' + E-Call devices' : ''}`, [
    derived('capex.base', 'Base packages', sum('basePackages'), 'usd', 'Σ beds × base package price (by E-Call option)', communities.map((c, i) =>
      derived(`capex.base.c${i}`, `Base packages — ${c.name}`, c.basePackages, 'usd', 'Beds × price per bed', partsOf(c).flatMap((p, j) => {
        const what = !p.monitoring ? ' (E-Call only units)' : p.ecall === 'ble' ? ' (with E-Call)' : p.ecall === 'inovonics' ? ' (with Inovonics E-Call)' : '';
        const sfx = j ? `.${j}` : '';
        return [
          input(`capex.beds.c${i}${sfx}`, `Beds${what} — ${c.name}`, p.beds, 'count'),
          input(`capex.price.c${i}${sfx}`, `Price per bed${what}${p.credit ? ' after the conversion credit' : ''}`, p.perBed, 'usd'),
        ];
      })),
    )),
    ...Array.from(itemRows.values())
      .filter((x) => x.billing !== 'monthly')
      .map((x) => derived(`capex.item.${x.sku}`, x.name, x.total, 'usd', 'Quantity × price', [input(`capex.item.${x.sku}.qty`, `${x.name}: quantity`, x.qty, 'count'), input(`capex.item.${x.sku}.price`, `${x.name}: price`, x.perUnit, 'usd')])),
    derived('capex.sensors', 'Additional sensors', sum('sensorCost'), 'usd', conversion ? 'Sensors × sensor price (less the conversion credit at pilot communities)' : 'Sensors × sensor price', [
      input('capex.sensorCount', 'Additional sensors', sum('sensors'), 'count'),
      input('capex.sensorPrice', 'Price per sensor', pricing.sensorPrice, 'usd'),
      ...(conversion || pricing.sensorConversionCredit ? [input('capex.conversionCredit', pricing.sensorConversionCredit == null ? 'Conversion credit per bed and sensor (pilot communities)' : 'Conversion credit per sensor (pilot communities)', pricing.sensorConversionCredit == null ? conversion : Math.max(0, Number(pricing.sensorConversionCredit) || 0), 'usd')] : []),
    ]),
    ...(ecallDevices
      ? [derived('capex.ecallDevices', 'E-Call devices', ecallDeviceCost, 'usd', 'Wearables × wearable price + wall devices × wall device price (beyond what the base packages include)', [
          input('capex.ecallDeviceWear', 'Wearables (pendants)', ecallDeviceSplit?.wear ?? 0, 'count'),
          input('capex.ecallDeviceWearPrice', 'Price per wearable', ecallDeviceSplit?.wearPrice ?? 0, 'usd'),
          input('capex.ecallDeviceWall', 'Wall devices (incl. common areas)', ecallDeviceSplit?.wall ?? 0, 'count'),
          input('capex.ecallDeviceWallPrice', 'Price per wall device', ecallDeviceSplit?.wallPrice ?? 0, 'usd'),
        ])]
      : []),
  ]);

  return {
    model: 'equipment',
    ownershipMonths,
    pricing,
    communities,
    beds: sum('beds'),
    sensors: sum('sensors'),
    basePackages: sum('basePackages'),
    sensorCost: sum('sensorCost'),
    equipment,
    softwareMonthly,
    softwareUpfront,
    softwareBilling: upfront ? 'upfront' : 'monthly',
    software,
    renewals,
    ...(itemRows.size ? { items: Array.from(itemRows.values()), itemsMonthly, itemsRenewals } : {}),
    ...(pilotFees ? { pilotFees } : {}),
    ...(ecallDevices ? { ecallDevices, ecallDeviceCost, ...(ecallDeviceSplit ? { ecallDeviceSplit } : {}) } : {}),
    ownershipTotal,
    equipmentShare: ownershipTotal > 0 ? equipment / ownershipTotal : 0,
    trace,
  };
}

const ECALL_LABEL: Record<EcallOption, string> = { none: 'Base package', ble: 'Base package + E-Call', inovonics: 'Base package + Inovonics E-Call' };

export interface PriceRow {
  /** Unique per row (E-Call option and credit). */
  key: string;
  /** The list price, the conversion credit taken off it (0 = none), and the price after it. */
  list: number;
  credit: number;
  perUnit: number;
  units: number;
  total: number;
}

/** "($4,600 − $250)" when a conversion credit applies, else "$4,600". */
export const unitPriceText = (r: Pick<PriceRow, 'list' | 'credit'>, money: (n: number) => string) => (r.credit > 0 ? `(${money(r.list)} − ${money(r.credit)})` : money(r.list));

/** The conversion credit in this result, if any community has one. */
export const conversionCreditOf = (c: Pick<CapexResult, 'communities'>) => Math.max(0, ...c.communities.map((x) => (x.credit ?? 0)));
/** The credit on each additional sensor at pilot communities (the base package's unless the deal sets its own). */
export const sensorConversionCreditOf = (c: Pick<CapexResult, 'communities'>) => Math.max(0, ...c.communities.filter((x) => x.sensors > 0).map((x) => x.sensorCredit ?? x.credit ?? 0));
/** Whether the deal's additional sensors get a different conversion credit from its base packages. */
export const sensorCreditDiffers = (c: Pick<CapexResult, 'communities'>) => c.communities.some((x) => x.sensors > 0 && (x.sensorCredit ?? x.credit ?? 0) !== (x.credit ?? 0));
/** How the conversion credit reads under the prices: one credit for both, or each said on its own. */
export function conversionNoteParts(c: Pick<CapexResult, 'communities'>, money: (n: number) => string): { credit: string; sensors: string } {
  const s = sensorConversionCreditOf(c);
  const sensors = !sensorCreditDiffers(c) ? ' and additional sensor' : s > 0 ? ` and ${money(s)} on each additional sensor` : '; additional sensors are at full price';
  return { credit: money(conversionCreditOf(c)), sensors };
}

/** Base packages grouped by price: one row per E-Call option in use, split where a conversion credit applies. */
export function basePackageRows(c: Pick<CapexResult, 'communities'>): Array<PriceRow & { ecall: EcallOption; label: string; perBed: number; beds: number }> {
  const rows = new Map<string, PriceRow & { ecall: EcallOption; label: string; perBed: number; beds: number }>();
  for (const p of c.communities.flatMap(partsOf)) {
    if (!p.beds) continue;
    // Beds with E-Call only buy E-Call units, not base packages.
    const eo = !p.monitoring;
    const key = `${p.ecall}:${p.perBed}:${p.credit}:${eo ? 'eo' : ''}`;
    const r = rows.get(key) ?? { key: `${eo ? 'ecallonly' : p.ecall}${p.credit ? '-credited' : ''}`, ecall: p.ecall, label: eo ? 'E-Call only unit' : ECALL_LABEL[p.ecall], perBed: p.perBed, list: p.listPerBed, credit: p.credit, perUnit: p.perBed, units: 0, beds: 0, total: 0 };
    r.beds += p.beds;
    r.units += p.beds;
    r.total += p.total;
    rows.set(key, r);
  }
  return Array.from(rows.values());
}

/** Additional sensors grouped by price: one row, or two where a conversion credit applies to some communities. */
export function sensorRows(c: Pick<CapexResult, 'communities' | 'pricing'>): PriceRow[] {
  const rows = new Map<string, PriceRow>();
  for (const x of c.communities) {
    if (!x.sensors) continue;
    const credit = x.sensorCredit ?? x.credit ?? 0;
    const list = x.listSensorPrice ?? c.pricing.sensorPrice;
    const per = x.sensorPrice ?? list;
    const k = `${per}:${credit}`;
    const r = rows.get(k) ?? { key: credit ? 'credited' : 'list', list, credit, perUnit: per, units: 0, total: 0 };
    r.units += x.sensors;
    r.total += x.sensorCost;
    rows.set(k, r);
  }
  return Array.from(rows.values());
}

/** One line for the whole deal: units across every community, and the price per unit after any conversion credit (a range when it differs). */
export interface GrossRow {
  key: string;
  units: number;
  total: number;
  /** Lowest and highest price per unit, after the credit. */
  minPer: number;
  maxPer: number;
}

/** "$5,050", or "$5,050–$5,300" when only some communities get the credit. */
export const perUnitText = (r: Pick<GrossRow, 'minPer' | 'maxPer'>, money: (n: number) => string) => (r.minPer === r.maxPer ? money(r.minPer) : `${money(r.minPer)}–${money(r.maxPer)}`);

function gross<T extends string>(items: Array<{ key: T; units: number; per: number; total: number }>): Array<GrossRow & { key: T }> {
  const rows = new Map<T, GrossRow & { key: T }>();
  for (const it of items) {
    if (!it.units) continue;
    const r = rows.get(it.key) ?? { key: it.key, units: 0, total: 0, minPer: it.per, maxPer: it.per };
    r.units += it.units;
    r.total += it.total;
    r.minPer = Math.min(r.minPer, it.per);
    r.maxPer = Math.max(r.maxPer, it.per);
    rows.set(it.key, r);
  }
  return Array.from(rows.values());
}

/** Base packages for the whole deal: one line per E-Call option in use. */
export const grossBaseRows = (c: Pick<CapexResult, 'communities'>) =>
  gross(c.communities.flatMap(partsOf).map((p) => ({ key: !p.monitoring ? ('ecallonly' as const) : p.ecall, units: p.beds, per: p.perBed, total: p.total })));

/** Additional sensors for the whole deal: one line (or none). */
export const grossSensorRow = (c: Pick<CapexResult, 'communities' | 'pricing'>): GrossRow | null =>
  gross(c.communities.map((x) => ({ key: 'sensors' as const, units: x.sensors, per: x.sensorPrice ?? c.pricing.sensorPrice, total: x.sensorCost })))[0] ?? null;

/** The E-Call devices bought, said by kind: "100 pendants × $150 + 200 pull-cords × $150". */
export function ecallDeviceNote(c: Pick<CapexResult, 'ecallDevices' | 'ecallDeviceSplit' | 'pricing'>, ecall: string | undefined, money: Money = USD): string {
  const usd = (n: number) => money(n);
  const sp = c.ecallDeviceSplit;
  if (!sp) return `${(c.ecallDevices ?? 0).toLocaleString('en-US')} × ${usd(Math.max(0, Number(c.pricing.ecallDevice) || 0))}`;
  const ino = ecall === 'inovonics';
  const part = (n: number, one: string, many: string, price: number) => (n > 0 ? `${n.toLocaleString('en-US')} ${n === 1 ? one : many} × ${usd(price)}` : '');
  return [part(sp.wear, ino ? 'pendant' : 'wearable', ino ? 'pendants' : 'wearables', sp.wearPrice), part(sp.wall, ino ? 'pull-cord' : 'wall button', ino ? 'pull-cords' : 'wall buttons', sp.wallPrice)].filter(Boolean).join(' + ');
}
