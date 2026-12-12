/**
 * One pagers: budgetary quote pages for the business case, off until the rep adds one (from Removed → One Pagers).
 * Three per product scope (Resident Monitoring only, E-Call only, both), each showing purchase and subscription,
 * subscription only, or purchase only. Pages that include E-Call price both systems (Bluetooth and Inovonics): the
 * deal's system at its own rates, the other at its comparison rate (or list).
 *
 * The pricing is the scope's standard pricing (no pilot credits: a pilot's costs show in its own bar).
 */
import { displayName } from './names';
import { deviceSkus } from './devices';
export { DEVICE_SKUS } from './devices';
import { buildPriceLines, postPilotLines, type PriceLine } from '@/lib/pricing/lines';
import { computeCapex, partsOf } from '@/lib/pricing/capex';
import { SEED_PRODUCTS, SKU } from '@/lib/pricing/catalog';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { monitors, scopeOf, subscriptionCover, type QuoteDraft } from '@/lib/quote/draft';
import { caSensorScope, communityEdges, pendantScope, sharedResidents } from '@/lib/quote/roomTypes';
import { itemsOn } from '@/lib/pricing/items';
import { ONE_PAGERS } from './layout';
import { netOneTime } from './costMath';
import { USD, type Money } from '@/lib/money';

export const OP_SCOPES = ['rm', 'ec', 'both'] as const;
export const OP_MODES = ['both', 'opex', 'capex'] as const;
export type OpScope = (typeof OP_SCOPES)[number];
export type OpMode = (typeof OP_MODES)[number];
export type OpSys = 'ble' | 'inov';

export { ONE_PAGERS };
export type OnePagerId = (typeof ONE_PAGERS)[number];

export const isOnePager = (id: string): id is OnePagerId => (ONE_PAGERS as readonly string[]).includes(id);
export const onePagerId = (scope: OpScope, mode: OpMode) => `op-${scope}-${mode}` as OnePagerId;
export const onePagerParts = (id: OnePagerId) => {
  const [, scope, mode] = id.split('-');
  return { scope: scope as OpScope, mode: mode as OpMode };
};

const SCOPE_NAME: Record<OpScope, string> = { rm: 'Resident Monitoring', ec: 'E-Call', both: 'Resident Monitoring + E-Call' };
const MODE_NAME: Record<OpMode, string> = { both: 'purchase or subscription', opex: 'subscription', capex: 'purchase' };
/** "One pager · Resident Monitoring, subscription" */
export const onePagerTitle = (id: OnePagerId) => {
  const { scope, mode } = onePagerParts(id);
  return `One pager · ${SCOPE_NAME[scope]}, ${MODE_NAME[mode]}`;
};

/** What the deal's scope covers: Resident Monitoring, E-Call, or both (null with neither). */
export function onePagerScope(draft: Pick<QuoteDraft, 'commercial' | 'communities'>): OpScope | null {
  const ecallOn = draft.commercial.ecall !== 'none';
  const hasMon = draft.communities.some((c) => monitors(c));
  const hasEc = draft.communities.some((c) => pendantScope(c, ecallOn).total > 0);
  return hasEc ? (hasMon ? 'both' : 'ec') : hasMon ? 'rm' : null;
}

/** For the Removed list: the deal's scope, and whether it has a pilot (the pilot table can be added then). */
export interface OnePagerInfo {
  scope: OpScope | null;
  pilot: boolean;
}
export const onePagerInfo = (draft: QuoteDraft): OnePagerInfo => ({
  scope: onePagerScope(draft),
  pilot: !!draft.schedule?.withPilot && draft.communities.some((c) => c.pilot),
});

const listEcall = (sys: OpSys) => SEED_PRODUCTS.find((x) => x.sku === (sys === 'ble' ? SKU.ecallBle : SKU.ecallInovonics))?.list ?? (sys === 'ble' ? 10 : 15);
export const chosenSys = (draft: Pick<QuoteDraft, 'commercial'>): OpSys => (draft.commercial.ecall === 'inovonics' ? 'inov' : 'ble');

/** The deal priced with this E-Call system: its own rate if it's the deal's, else the comparison rate (or list). */
export function draftForSystem(draft: QuoteDraft, sys: OpSys): QuoteDraft {
  const own = chosenSys(draft) === sys && draft.commercial.ecall !== 'none';
  return {
    ...draft,
    commercial: {
      ...draft.commercial,
      ecall: sys === 'ble' ? 'ble' : 'inovonics',
      ecallRate: own ? draft.commercial.ecallRate : draft.commercial.ecallCompareRate ?? listEcall(sys),
    },
  };
}

/** A row of a pricing table. `min`/`max`: the price per unit (a range where communities differ). */
export interface OpRow {
  key: string;
  label: string;
  qty: number | null;
  min: number;
  max: number;
  total: number;
  kind: 'once' | 'monthly' | 'total';
  /** Under the label: the credit already taken off the unit price (e.g. "After 50% pilot credit"). */
  note?: string;
  /** Device rows (each type shown): the price book item this system's column prices, by its display name. */
  item?: string;
}
/** Pricing table options: E-Call devices as one row, or a row per type (worn, wall-mounted). */
export interface OpTableOpts {
  /** The deal's money format (US dollars by default). */
  money?: Money;
  splitDevices?: boolean;
}
const devSkus = (d: Pick<QuoteDraft, 'commercial'>) => deviceSkus(d.commercial.ecall);
export interface OpTable {
  rows: OpRow[];
  /** One-time, and per month. */
  upfront: number;
  monthly: number;
  /** Subscriptions priced per room: the devices each room's price includes (worn, wall-mounted). */
  cover?: { wear: number; wall: number };
}

const DEVICE_SKU_SET = new Set<string>([SKU.ecallBleWearable, SKU.ecallBleButton, SKU.ecallInoPendant, SKU.ecallInoPullcord]);
const SEED_NAME: Record<string, string> = Object.fromEntries(SEED_PRODUCTS.map((p) => [p.sku, p.name]));

const finish = (rows: OpRow[], totalRow: boolean, cover?: { wear: number; wall: number }): OpTable => {
  const upfront = rows.filter((r) => r.kind === 'once').reduce((s, r) => s + r.total, 0);
  const monthly = rows.filter((r) => r.kind === 'monthly').reduce((s, r) => s + r.total, 0);
  const out = rows.filter((r) => r.qty !== 0 && r.total !== 0);
  if (totalRow) {
    const at = out.findIndex((r) => r.kind === 'monthly');
    const tot: OpRow = { key: 'total', label: 'Total upfront', qty: null, min: 0, max: 0, total: upfront, kind: 'total' };
    out.splice(at < 0 ? out.length : at, 0, tot);
  }
  return { rows: out, upfront, monthly, ...(cover ? { cover } : {}) };
};

/** Group price lines into one row: units, the price range per unit, and the total (one-time, or per month). */
function group(key: string, label: string, ls: PriceLine[], kind: 'once' | 'monthly'): OpRow {
  const qty = ls.reduce((s, l) => s + l.qty, 0);
  const total = ls.reduce((s, l) => s + l.qty * l.unitNet, 0);
  const per = ls.map((l) => l.unitNet);
  return { key, label, qty, min: per.length ? Math.min(...per) : 0, max: per.length ? Math.max(...per) : 0, total, kind };
}

/** One-time charges as a row, net of the pilot credits taken off them (unit price after credit; a range where sites differ). */
function onceGroup(key: string, label: string, rows: ReturnType<typeof netOneTime>): OpRow {
  const qty = rows.reduce((s, r) => s + r.line.qty, 0);
  const per = rows.map((r) => r.line.unitNet - r.creditPer);
  const total = rows.reduce((s, r) => s + r.line.qty * (r.line.unitNet - r.creditPer), 0);
  const credited = rows.filter((r) => r.creditPer > 0);
  const pcts = Array.from(new Set(credited.map((r) => Math.round((r.creditPer / r.line.unitNet) * 100))));
  const what = credited.length && credited.every((r) => r.line.phase === 'conversion') ? 'credit' : 'pilot credit';
  const note = credited.length ? `${pcts.length === 1 ? `After ${pcts[0]}% ${what}` : `After ${what}s`}${credited.length < rows.length ? ' at pilot sites' : ''}` : undefined;
  return { key, label, qty, min: per.length ? Math.min(...per) : 0, max: per.length ? Math.max(...per) : 0, total, kind: 'once', ...(note ? { note } : {}) };
}

/** Subscription: monthly fees after any pilot (standard rates, not introductory) and the one-time charges, net of pilot credits. */
export function subscriptionTable(draft: QuoteDraft, sys: OpSys | null, opts: OpTableOpts = {}): OpTable {
  const d = sys ? draftForSystem(draft, sys) : draft;
  const lines = buildPriceLines(d, toModelInputs(d), {});
  const pilotish = (l: PriceLine) => l.description.includes('pilot') || l.description.includes('introductory');
  const monthly = lines.filter((l) => l.billing === 'monthly' && !pilotish(l));
  // After the pilot: pilot units at their charge on conversion (a separate after-pilot credit), not their pilot charge.
  const once = netOneTime(postPilotLines(lines));
  const onceOf = (f: (l: PriceLine) => boolean) => once.filter((r) => f(r.line));
  const isEc = (l: PriceLine) => l.sku === SKU.ecallBle || l.sku === SKU.ecallInovonics;
  const perRoom = d.commercial.ecallBilling !== 'device';
  const areas = d.communities.reduce((s, c) => s + pendantScope(c, d.commercial.ecall !== 'none').areas, 0);
  const ecWhat = perRoom ? `per room${areas ? ` (incl. ${areas} common area${areas === 1 ? '' : 's'})` : ''}` : 'per device';
  return finish(
    [
      group('sub', `${displayName(d, SKU.platform, 'Resident Monitoring subscription')}, per bed`, monthly.filter((l) => l.sku === SKU.platform), 'monthly'),
      group('snf', `${displayName(d, SKU.snf, 'Skilled nursing beds')}, per bed`, monthly.filter((l) => l.sku === SKU.snf), 'monthly'),
      group('ecall', `${displayName(d, d.commercial.ecall === 'inovonics' ? SKU.ecallInovonics : SKU.ecallBle, 'E-Call')}, ${ecWhat}`, monthly.filter(isEc), 'monthly'),
      // The bundle's saving (Teton One + E-Call on the same bed) and common-area sensors, billed with the subscription.
      group('bundle', `${displayName(d, d.commercial.ecall === 'inovonics' ? SKU.bundleInovonics : SKU.bundleBle, 'Teton One + E-Call bundle')} discount, per bed`, monthly.filter((l) => l.sku === SKU.bundleBle || l.sku === SKU.bundleInovonics), 'monthly'),
      group('camonthly', displayName(d, SKU.commonAreaMonthly, 'Common-area sensors'), monthly.filter((l) => l.sku === SKU.commonAreaMonthly), 'monthly'),
      onceGroup('install', `${displayName(d, SKU.install, 'Installation')}, per bed`, onceOf((l) => l.sku === SKU.install && l.description !== 'E-Call installation')),
      onceGroup('ecinstall', 'E-Call installation, per bed', onceOf((l) => l.description === 'E-Call installation')),
      onceGroup('sensors', displayName(d, SKU.sensor, 'Additional sensors'), onceOf((l) => l.sku === SKU.sensor)),
      onceGroup('casetup', displayName(d, SKU.commonAreaSetup, 'Common area sensor setup'), onceOf((l) => l.sku === SKU.commonAreaSetup)),
      // E-Call devices (worn and wall-mounted): one row, or a row per type priced by its own price book item.
      ...(opts.splitDevices
        ? (['wear', 'wall'] as const).map((t) => ({
            ...onceGroup(`dev${t}`, `${perRoom ? 'Additional ' : ''}${t === 'wear' ? 'wearable' : 'wall-mounted'} devices`.replace(/^./, (x) => x.toUpperCase()), onceOf((l) => l.sku === devSkus(d)[t])),
            item: displayName(d, devSkus(d)[t], SEED_NAME[devSkus(d)[t]] ?? ''),
          }))
        : [onceGroup('devices', displayName(d, devSkus(d).wall, perRoom ? 'Additional E-Call devices' : 'E-Call devices'), onceOf((l) => DEVICE_SKU_SET.has(l.sku)))]),
      // Generic items (added in the price book): monthly after any pilot, or their first one-time charge.
      ...itemsOn(d, 'subscription').map((it) =>
        it.spec.billing === 'monthly'
          ? group(`item.${it.sku}`, it.spec.name, monthly.filter((l) => l.sku === it.sku), 'monthly')
          : onceGroup(`item.${it.sku}`, it.spec.billing === 'years' ? `${it.spec.name} (every ${it.spec.everyYears ?? 1} years)` : it.spec.name, onceOf((l) => l.sku === it.sku && !l.description.endsWith('(renewal)'))),
      ),
    ],
    false,
    perRoom && d.commercial.ecall !== 'none' ? subscriptionCover(d.commercial) : undefined,
  );
}

/** Purchase: the equipment (after any conversion credit at pilot communities), then software and services per month. */
export function purchaseTable(draft: QuoteDraft, sys: OpSys | null, opts: OpTableOpts = {}): OpTable {
  const d = sys ? draftForSystem(draft, sys) : draft;
  const c = computeCapex(d);
  const parts = c.communities.flatMap(partsOf).filter((p) => p.beds > 0);
  const pkg = (key: string, label: string, ps: typeof parts): OpRow => {
    const qty = ps.reduce((s, p) => s + p.beds, 0);
    const per = ps.map((p) => p.perBed);
    return { key, label, qty, min: per.length ? Math.min(...per) : 0, max: per.length ? Math.max(...per) : 0, total: ps.reduce((s, p) => s + p.total, 0), kind: 'once', ...convNote(ps.map((p) => p.credit)) };
  };
  // The conversion credit taken off pilot communities' equipment, said once under the row.
  const convNote = (credits: number[]): { note?: string } => {
    const on = credits.filter((x) => x > 0);
    if (!on.length) return {};
    const each = Array.from(new Set(on));
    return { note: `${each.length === 1 ? `After ${(opts.money ?? USD)(each[0])} conversion credit` : 'After conversion credits'}${on.length < credits.length ? ' at pilot sites' : ''}` };
  };
  const sensorSites = c.communities.filter((x) => x.sensors > 0);
  const sensors = sensorSites.reduce((s, x) => s + x.sensors, 0);
  const sensorPer = sensorSites.map((x) => x.sensorPrice ?? c.pricing.sensorPrice);
  const devSites = c.communities.filter((x) => (x.ecallDevices ?? 0) > 0);
  const devPrices = devSites.flatMap((x) => (x.ecallDeviceSplit ? [...(x.ecallDeviceSplit.wear ? [x.ecallDeviceSplit.wearPrice] : []), ...(x.ecallDeviceSplit.wall + x.ecallDeviceSplit.areas ? [x.ecallDeviceSplit.wallPrice] : [])] : [Math.max(0, Number(c.pricing.ecallDevice) || 0)]));
  const devMin = devPrices.length ? Math.min(...devPrices) : 0;
  const devMax = devPrices.length ? Math.max(...devPrices) : 0;
  const ecallOn = d.commercial.ecall !== 'none';
  const monBeds = d.communities.reduce((s, x) => s + scopeOf(x, ecallOn).monitored, 0);
  const ecOnly = d.communities.reduce((s, x) => s + scopeOf(x, ecallOn).ecallOnly, 0);
  const ecSw = Math.max(0, Number(c.pricing.ecallSoftware ?? 5));
  return finish(
    [
      // One base package per room (residents sharing a room share its Edge unit).
      pkg('base', `${displayName(d, SKU.capexBase, 'Base package (edge unit + sensor)')}, per room`, parts.filter((p) => p.monitoring && p.ecall === 'none')),
      pkg('baseec', `${displayName(d, d.commercial.ecall === 'inovonics' ? SKU.capexBaseInovonics : SKU.capexBaseBle, 'Base package + E-Call')}, per room`, parts.filter((p) => p.monitoring && p.ecall !== 'none')),
      pkg('ecunit', `${displayName(d, d.commercial.ecall === 'inovonics' ? SKU.capexEcallInstallInovonics : SKU.capexEcallInstallBle, 'E-Call infrastructure and installation')}, per bed`, parts.filter((p) => !p.monitoring)),
      { key: 'sensors', label: displayName(d, SKU.capexSensor, 'Additional sensors'), qty: sensors, min: sensorPer.length ? Math.min(...sensorPer) : c.pricing.sensorPrice, max: sensorPer.length ? Math.max(...sensorPer) : c.pricing.sensorPrice, total: sensorSites.reduce((s, x) => s + (x.sensorCost ?? x.sensors * c.pricing.sensorPrice), 0), kind: 'once', ...convNote(sensorSites.map((x) => x.sensorCredit ?? x.credit ?? 0)) },
      ...(opts.splitDevices
        ? (['wear', 'wall'] as const).map((t): OpRow => {
            // Each type at its own price (the deal's device prices, seeded from these price book items).
            const ss = devSites.map((x) => x.ecallDeviceSplit).filter((x): x is NonNullable<typeof x> => !!x && x[t] > 0);
            const per = ss.map((x) => (t === 'wear' ? x.wearPrice : x.wallPrice));
            return { key: `dev${t}`, label: t === 'wear' ? 'Wearable devices' : 'Wall-mounted devices', item: displayName(d, devSkus(d)[t], SEED_NAME[devSkus(d)[t]] ?? ''), qty: ss.reduce((s, x) => s + x[t], 0), min: per.length ? Math.min(...per) : 0, max: per.length ? Math.max(...per) : 0, total: ss.reduce((s, x) => s + x[t] * (t === 'wear' ? x.wearPrice : x.wallPrice), 0), kind: 'once' };
          })
        : [{ key: 'devices', label: displayName(d, SKU.capexEcallDevice, 'E-Call devices'), qty: devSites.reduce((s, x) => s + (x.ecallDevices ?? 0), 0), min: devMin, max: devMax, total: devSites.reduce((s, x) => s + (x.ecallDeviceCost ?? 0), 0), kind: 'once' as const }]),
      // Generic one-time items, with the equipment (at the deal's price).
      ...(c.items ?? []).filter((x) => x.billing !== 'monthly').map((x) => ({ key: `item.${x.sku}`, label: x.billing === 'years' ? `${displayName(d, x.sku, x.name)} (every ${x.everyYears ?? 1} years)` : displayName(d, x.sku, x.name), qty: x.qty, min: x.perUnit, max: x.perUnit, total: x.total, kind: 'once' as const })),
      ...(c.pricing.softwareBilling === 'upfront'
        ? [
            { key: 'software', label: `${displayName(d, SKU.capexSoftwareUpfront, 'Software & services')}, upfront, per bed`, qty: monBeds, min: c.pricing.softwareUpfront ?? 480, max: c.pricing.softwareUpfront ?? 480, total: monBeds * (c.pricing.softwareUpfront ?? 480), kind: 'once' as const },
            { key: 'ecsoftware', label: `${displayName(d, SKU.capexEcallSoftwareUpfront, 'E-Call software')}, upfront, per bed`, qty: ecOnly, min: c.pricing.ecallSoftwareUpfront ?? 240, max: c.pricing.ecallSoftwareUpfront ?? 240, total: ecOnly * (c.pricing.ecallSoftwareUpfront ?? 240), kind: 'once' as const },
          ]
        : [
            { key: 'software', label: `Plus ${displayName(d, SKU.capexSoftware, 'software & services')}, per bed`, qty: monBeds, min: c.pricing.softwareRate, max: c.pricing.softwareRate, total: monBeds * c.pricing.softwareRate, kind: 'monthly' as const },
            { key: 'ecsoftware', label: `Plus ${displayName(d, SKU.capexEcallSoftware, 'E-Call software')}, per bed`, qty: ecOnly, min: ecSw, max: ecSw, total: ecOnly * ecSw, kind: 'monthly' as const },
          ]),
      // Generic items billed monthly, after software.
      ...(c.items ?? []).filter((x) => x.billing === 'monthly').map((x) => ({
        key: `item.${x.sku}`,
        label: x.billing === 'monthly' ? `Plus ${displayName(d, x.sku, x.name)}` : x.billing === 'years' ? `${displayName(d, x.sku, x.name)} (every ${x.everyYears ?? 1} years)` : displayName(d, x.sku, x.name),
        qty: x.qty,
        min: x.perUnit,
        max: x.perUnit,
        total: x.total,
        kind: x.billing === 'monthly' ? ('monthly' as const) : ('once' as const),
      })),
    ],
    true,
  );
}

/** The scope in numbers: residents (priced beds), sensors and Edge units (monitored), E-Call devices. */
export function onePagerCounts(draft: QuoteDraft) {
  const ecallOn = draft.commercial.ecall !== 'none';
  let beds = 0;
  let edges = 0;
  let sensors = 0;
  let devices = 0;
  let areas = 0;
  let caSensors = 0;
  for (const c of draft.communities) {
    const sc = scopeOf(c, ecallOn);
    beds += sc.priced;
    // Edge units installed (one per room unless a room needs more).
    edges += monitors(c) ? communityEdges(c) : 0;
    // One sensor per resident is included; the rest are additional.
    if (monitors(c)) sensors += sc.monitored + Math.max(0, Number(c.additionalSensors) || 0);
    caSensors += caSensorScope(c).total;
    const ps = pendantScope(c, ecallOn);
    devices += ps.total;
    areas += ps.areas;
  }
  // Common area sensors count with the rooms' sensors (where any community has Resident Monitoring).
  if (!draft.communities.some((c) => monitors(c))) caSensors = 0;
  return { beds, edges, sensors: sensors + caSensors, caSensors, devices, areas };
}
