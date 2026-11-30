/**
 * The Offer: what a deal sells, worked out once from its inputs, for every proposal page to show.
 *
 * - The product mix: Resident Monitoring only, E-Call only, or both.
 * - The views the proposal may show ("Products shown"): only mixes the deal prices. A deal whose beds each have one
 *   product (some monitoring-only, some E-Call-only) can show either part; a deal with beds that have both is one
 *   bundle price and can't be split.
 * - A deal narrowed to one part (its draft with the other product taken off), to price that part on its own.
 * - The E-Call device names (pendants / pull-cords, wearables / wall buttons) and the equipment purchase's unit
 *   prices and software rows, from the priced figures, never typed into a page.
 */
import { BED_KEYS, productsOf, scopeOf, type QuoteDraft } from '@/lib/quote/draft';
import { pendantScope } from '@/lib/quote/roomTypes';
import { grossBaseRows, grossSensorRow, type CapexResult } from '@/lib/pricing/capex';
import { SKU } from '@/lib/pricing/catalog';
import { capexDeviceRows, deviceSkus } from './devices';
import { cardName, displayName, type ProposalNames } from './names';

export type Mix = 'mon' | 'ecall' | 'both';
export const MIXES: readonly Mix[] = ['mon', 'ecall', 'both'];
export const MIX_LABEL: Record<Mix, string> = { mon: 'Resident Monitoring', ecall: 'E-Call', both: 'Resident Monitoring + E-Call' };
export const MIX_SHORT: Record<Mix, string> = { mon: 'Monitoring', ecall: 'E-Call', both: 'Both' };

/** Priced beds by what they have: monitoring only, E-Call only, or both. */
export function bedParts(d: Pick<QuoteDraft, 'commercial' | 'communities'>): { mon: number; ecall: number; both: number } {
  const ecallOn = d.commercial.ecall !== 'none';
  const out = { mon: 0, ecall: 0, both: 0 };
  for (const c of d.communities ?? []) {
    const s = scopeOf(c, ecallOn);
    if (s.beds > 0) {
      out.both += s.monitoredEcall;
      out.mon += s.monitored - s.monitoredEcall;
      out.ecall += s.ecallOnly;
    } else if (s.uniform) {
      // No beds typed yet: count the community by its products.
      if (s.uniform.monitoring && s.uniform.ecall) out.both += 1;
      else if (s.uniform.ecall) out.ecall += 1;
      else if (s.uniform.monitoring) out.mon += 1;
    }
  }
  return out;
}

/** The deal's product mix. A deal with nothing priced yet counts as Resident Monitoring. */
export function mixOf(d: Pick<QuoteDraft, 'commercial' | 'communities'>): Mix {
  const p = bedParts(d);
  const mon = p.mon + p.both > 0;
  const ec = p.ecall + p.both > 0;
  return mon && ec ? 'both' : ec ? 'ecall' : 'mon';
}

/** The mixes the proposal may show: the deal's own, plus each part when its beds are priced separately. */
export function viewsOf(d: Pick<QuoteDraft, 'commercial' | 'communities'>): Mix[] {
  const own = mixOf(d);
  const p = bedParts(d);
  if (own === 'both' && p.both === 0 && p.mon > 0 && p.ecall > 0) return ['both', 'mon', 'ecall'];
  return [own];
}

/** A view the proposal can show: the one asked for when the deal prices it, else the deal's own. */
export const viewOrOwn = (d: Pick<QuoteDraft, 'commercial' | 'communities'>, v: Mix | 'auto' | null | undefined): Mix =>
  v && v !== 'auto' && viewsOf(d).includes(v) ? v : mixOf(d);

/**
 * The deal narrowed to one part: the other product comes off every care setting, and communities left with nothing
 * priced drop out. The deal's own mix returns the deal unchanged.
 */
export function narrowDraft(d: QuoteDraft, view: Mix): QuoteDraft {
  if (view === 'both' || view === mixOf(d)) return d;
  const communities = d.communities
    .map((c) => {
      const p = productsOf(c);
      const products = Object.fromEntries(
        BED_KEYS.map((k) => [k, view === 'mon' ? { monitoring: p[k].monitoring, ecall: false } : { monitoring: false, ecall: p[k].ecall }]),
      ) as typeof p;
      return { ...c, products, monitoring: view === 'mon', ecall: view === 'ecall' };
    })
    .filter((c) => {
      const s = scopeOf(c, view === 'ecall');
      return s.beds > 0 ? s.priced > 0 : true;
    });
  return { ...d, communities, commercial: view === 'mon' ? { ...d.commercial, ecall: 'none', ecallCompare: false } : d.commercial };
}

/** What the deal's E-Call devices are called: by kind, and together (pendants and pull-cords → "devices"). */
export function deviceWords(d: Pick<QuoteDraft, 'commercial' | 'communities'>, compare = false) {
  const ino = d.commercial.ecall === 'inovonics';
  const kinds = ino ? { wear: ['pendant', 'pendants'], wall: ['pull-cord', 'pull-cords'] } : { wear: ['wearable', 'wearables'], wall: ['wall button', 'wall buttons'] };
  let wear = 0;
  let wall = 0;
  for (const c of d.communities ?? []) {
    const ps = pendantScope(c, d.commercial.ecall !== 'none');
    wear += ps.roomPendants;
    wall += ps.roomWall + ps.areaPendants;
  }
  // One kind only: name it; both kinds (or comparing systems): "devices".
  const [one, many] = compare || (wear > 0 && wall > 0) || (!wear && !wall) ? ['device', 'devices'] : wear > 0 ? kinds.wear : kinds.wall;
  const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
  return { one, many, Many: cap(many), rm: `${cap(many === 'pull-cords' ? 'cords' : many)}/rm`, wear, wall, wearName: kinds.wear[1], wallName: kinds.wall[1] };
}

export interface UnitCard {
  k: string;
  name: string;
  /** Lowest and highest price (a range when communities differ). */
  min: number;
  max: number;
  freq: string;
  desc: string;
  /** Not a price (e.g. "Included"). */
  text?: string;
}

/**
 * The equipment purchase's unit prices for the mix shown: base package (with E-Call when bundled), E-Call
 * installation (or the Inovonics takeover), additional sensors, E-Call devices and software, whichever the deal has.
 * Three at most, the most telling first.
 */
export function capexUnitCards(capex: Omit<CapexResult, 'trace'>, d: Pick<QuoteDraft, 'commercial' | 'communities'> & { names?: ProposalNames }, opts: { splitDevices?: boolean } = {}): UnitCard[] {
  const ino = d.commercial.ecall === 'inovonics';
  // Card names from the price book (the version's snapshot); no snapshot: the standard wording.
  const cn = (sku: string, fallback: string) => cardName(d, sku, fallback);
  const rows = grossBaseRows(capex);
  const row = (k: string) => rows.find((r) => r.key === k);
  const bundle = rows.filter((r) => r.key === 'ble' || r.key === 'inovonics');
  const base = row('none');
  const only = row('ecallonly');
  const takeover = capex.communities.some((c) => c.parts?.some((p) => !p.monitoring && p.takeover));
  const sensor = grossSensorRow(capex);
  const upfront = capex.softwareBilling === 'upfront';
  const years = capex.ownershipMonths / 12;
  const parts = bedParts(d);
  const cards: UnitCard[] = [];
  if (bundle.length) {
    cards.push({
      k: 'bundle',
      name: cn(ino ? SKU.capexBaseInovonics : SKU.capexBaseBle, 'Base package + E-Call'),
      min: Math.min(...bundle.map((r) => r.minPer)),
      max: Math.max(...bundle.map((r) => r.maxPer)),
      freq: 'per room · one-time',
      desc: `Edge unit and a sensor, with a ${ino ? 'pendant and a pull-cord' : 'wearable and a wall button'}, installed in each room`,
    });
  }
  if (base) cards.push({ k: 'base', name: cn(SKU.capexBase, 'Base package'), min: base.minPer, max: base.maxPer, freq: 'per room · one-time', desc: 'Edge unit and a sensor for each resident, installed in each resident room' });
  if (only) {
    cards.push(
      takeover
        ? { k: 'takeover', name: cn(SKU.capexEcallTakeover, 'Inovonics takeover'), min: only.minPer, max: only.maxPer, freq: 'per bed · one-time', desc: 'Teton takes over the Inovonics system already in the building' }
        : { k: 'ecinstall', name: cn(ino ? SKU.capexEcallInstallInovonics : SKU.capexEcallInstallBle, 'E-Call infrastructure & installation'), min: only.minPer, max: only.maxPer, freq: 'per bed · one-time', desc: `${ino ? 'Inovonics' : 'Bluetooth'} E-Call network and installation in each room` },
    );
  }
  const sp = capex.ecallDeviceSplit;
  const devPrices = sp ? [...(sp.wear ? [sp.wearPrice] : []), ...(sp.wall ? [sp.wallPrice] : [])] : [];
  const devices: UnitCard | null = devPrices.length
    ? { k: 'devices', name: cn(SKU.capexEcallDevice, 'E-Call devices'), min: Math.min(...devPrices), max: Math.max(...devPrices), freq: 'each · one-time', desc: ino ? 'Pendants and pull-cords, beyond what the packages include' : 'Wearables and wall buttons, beyond what the packages include' }
    : null;
  // Each device type on its own card (its price book item's card name), when the rep shows them apart.
  const devCards: UnitCard[] = opts.splitDevices && devices
    ? capexDeviceRows(capex).map((r) => ({
        k: `dev${r.t}`,
        name: cn(deviceSkus(d.commercial.ecall)[r.t], r.t === 'wear' ? (ino ? 'Pendants' : 'Wearables') : ino ? 'Pull-cords' : 'Wall buttons'),
        min: r.min,
        max: r.max,
        freq: 'each · one-time',
        desc: r.t === 'wear' ? 'Worn by residents, beyond what the packages include' : 'Mounted in rooms and common areas, beyond what the packages include',
      }))
    : devices ? [devices] : [];
  const most = devCards.length > 1 ? 4 : 3;
  const sensors: UnitCard | null = sensor ? { k: 'sensors', name: cn(SKU.capexSensor, 'Additional sensors'), min: sensor.minPer, max: sensor.maxPer, freq: 'per sensor · one-time', desc: 'For rooms that need more than one sensor (bedrooms, living areas)' } : null;
  const monSw = parts.mon + parts.both > 0;
  const ecSw = parts.ecall > 0;
  const swMon: UnitCard = upfront
    ? { k: 'software', name: cn(SKU.capexSoftwareUpfront, 'Software & services'), min: capex.pricing.softwareUpfront ?? 480, max: capex.pricing.softwareUpfront ?? 480, freq: `per bed · one-time, ${years} years`, desc: `Platform, staff app${parts.both ? ', E-Call' : ''}, updates and support, paid upfront` }
    : { k: 'software', name: cn(SKU.capexSoftware, 'Software & services'), min: capex.pricing.softwareRate, max: capex.pricing.softwareRate, freq: 'per bed · per month', desc: `Platform, staff app${parts.both ? ', E-Call' : ''}, updates and support` };
  const ecPrice = upfront ? capex.pricing.ecallSoftwareUpfront ?? 240 : capex.pricing.ecallSoftware ?? 5;
  const swEc: UnitCard = { k: 'ecsoftware', name: cn(upfront ? SKU.capexEcallSoftwareUpfront : SKU.capexEcallSoftware, 'E-Call software'), min: ecPrice, max: ecPrice, freq: upfront ? `per bed · one-time, ${years} years` : 'per bed · per month', desc: 'Teton E-Call app, alerts, reporting and support' };
  // Monitoring in the mix: packages, sensors, software. E-Call only: installation, devices, E-Call software.
  if (monSw) {
    const rest = [sensors, ...devCards, swMon, ecSw ? swEc : null].filter((x): x is UnitCard => !!x);
    // Always keep the software card: it's the recurring price.
    const out = [...cards, ...rest];
    if (out.length <= most) return out;
    const keep = out.slice(0, most - 1);
    return [...keep, out.includes(swMon) && !keep.includes(swMon) ? swMon : out[most - 1]];
  }
  return [...cards, ...devCards, swEc].slice(0, most);
}

export interface SoftwareRow {
  k: 'software' | 'ecsoftware';
  name: string;
  unit: string;
  /** Per month (monthly billing) or one-time (upfront). */
  amount: number;
}

/** The equipment purchase's software rows: Software & services for monitored beds, E-Call software for E-Call-only beds. */
export function capexSoftwareRows(capex: Omit<CapexResult, 'trace'>, d: Pick<QuoteDraft, 'commercial' | 'communities'> & { names?: ProposalNames }): SoftwareRow[] {
  const parts = bedParts(d);
  const monBeds = parts.mon + parts.both;
  const upfront = capex.softwareBilling === 'upfront';
  const money = (n: number) => `$${n.toLocaleString('en-US', { maximumFractionDigits: 2, minimumFractionDigits: Number.isInteger(n) ? 0 : 2 })}`;
  const rows: SoftwareRow[] = [];
  const monName = displayName(d, upfront ? SKU.capexSoftwareUpfront : SKU.capexSoftware, 'Software & services');
  const ecName = displayName(d, upfront ? SKU.capexEcallSoftwareUpfront : SKU.capexEcallSoftware, 'E-Call software');
  const mon = upfront ? capex.pricing.softwareUpfront ?? 480 : capex.pricing.softwareRate;
  const ec = upfront ? capex.pricing.ecallSoftwareUpfront ?? 240 : capex.pricing.ecallSoftware ?? 5;
  const total = upfront ? capex.softwareUpfront : capex.softwareMonthly;
  if (monBeds > 0 && parts.ecall > 0) {
    const ecAmount = parts.ecall * ec;
    rows.push({ k: 'software', name: monName, unit: `${money(mon)} per bed, ${upfront ? 'one-time' : 'per month'}`, amount: total - ecAmount });
    rows.push({ k: 'ecsoftware', name: ecName, unit: `${money(ec)} per bed, ${upfront ? 'one-time' : 'per month'}`, amount: ecAmount });
  } else if (parts.ecall > 0) {
    rows.push({ k: 'ecsoftware', name: ecName, unit: `${money(ec)} per bed, ${upfront ? 'one-time' : 'per month'}`, amount: total });
  } else {
    rows.push({ k: 'software', name: monName, unit: `${money(mon)} per bed, ${upfront ? 'one-time' : 'per month'}`, amount: total });
  }
  return rows;
}
