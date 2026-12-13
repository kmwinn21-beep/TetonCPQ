/**
 * QuoteDraft — everything a rep edits for one quote. This is what the form
 * holds, what a quote version stores (inputs_json), and what toModelInputs()
 * turns into engine inputs. Rates are fractions; money is dollars.
 */
import { pilotOf, snfPilotDefault } from '@/lib/pricing/pilot';
import type { ProposalNames } from '@/lib/proposal/names';
import { normalizeCover, type DeviceCover } from './roomTypes';
import { devicePricesOf, type DevicePrices } from './devicePrices';
import { applyRoomTypes, type CommonArea, type EcallBilling, type RoomType } from './roomTypes';
import { capexPricingFrom, type CapexPricing } from '@/lib/pricing/capex';
import { finishFrom, normalizeFinish, type FinishSetting } from '@/lib/pricing/finish';
import { normalizeLineup } from '@/lib/pricing/lineup';
import { STANDARD_CASE_METRICS, DEFAULT_CLIENT, type CaseMetrics, type ClientAssumptions, type ComponentToggles, type RoiCase } from '@/lib/model';
import { coversOf, POLICY, SEED_PRODUCTS, SKU, purchaseSold, type PriceBook } from '@/lib/pricing/catalog';
import { defaultPlan, normalizePlan, type ImplementationPlan } from './implementationPlan';
import { normalizeTerms, type TermsSetting } from './terms';
import { normalizeResources, type Resources } from './resources';
import { sanitizeRoiCustom, sanitizeRoiTags } from './roiTags';

export type EcallOption = 'none' | 'ble' | 'inovonics';
/** The four care types a community's beds are split into. */
export type BedKey = 'il' | 'al' | 'mc' | 'snf';
export const BED_KEYS: BedKey[] = ['il', 'al', 'mc', 'snf'];
/** Which products are priced for one care type's beds. */
export interface BedProducts {
  monitoring: boolean;
  ecall: boolean;
}
export type Coverage = 'rooms_only' | 'full_facility';

export interface DraftCommunity {
  id: string;
  name: string;
  /** City; with the state (market) it reads "Louisville, KY". */
  city?: string;
  /** Products priced for each care type's beds (IL starts with neither). Missing on communities saved before
   *  per-care-type products: every care type then takes `monitoring` and `ecall`. */
  products?: Partial<Record<BedKey, BedProducts>>;
  /** @deprecated community-wide resident monitoring, from before `products`. Kept in step with them (any care type). */
  monitoring?: boolean;
  market: string;
  /** Beds by care type. Every bed is priced the same; the split is for scope and reporting. */
  ilBeds: number;
  alBeds: number;
  mcBeds: number;
  /** Skilled nursing beds. */
  snfBeds: number;
  /** @deprecated single bed count from before the IL/AL/MC split; normalizeDraft moves it to alBeds. */
  beds?: number;
  coverage: Coverage;
  /** Takes the deal's e-call add-on: kept in step with `products` (any care type). */
  ecall: boolean;
  pilot: boolean;
  /** null = whole community is in the pilot. */
  pilotUnits: number | null;
  /** null = deal occupancy. */
  occupancy: number | null;
  /** 'yyyy-mm'; null = default (month 1, or right after the pilot for non-pilot sites). */
  goLiveMonth: string | null;
  /** null = deal ROI start delay. */
  roiDelayMonths: number | null;
  additionalSensors: number;
  /** Common-area sensors (outside resident rooms): a setup fee each, then a monthly fee each. Replaces the
   *  full-facility multiplier on new deals (a community still on `coverage: 'full_facility'` keeps the multiplier). */
  commonAreaSensors?: number;
  /** Extra common area sensors on top of those on common areas tagged on the floor plans (a flat number). */
  commonAreaSensorsExtra?: number;
  /** Common area sensors taken off the deal while common areas are tagged: the count is 0, the tags stay. */
  commonAreaOff?: boolean;
  /** Room types from the floor plans (optional). When present they set the beds and additional sensors. */
  roomTypes?: RoomType[];
  /** Allowance for site conditions on top of the plan's sensors (0.03 = 3%). */
  sensorAllowancePct?: number;
  /** Common areas with E-Call pull-cords (each billed per area, per month at the E-Call rate). */
  commonAreas?: CommonArea[];
  /** Contingency on top of the plan's pendants / pull-cords (0.05 = 5%). */
  pendantAllowancePct?: number;
}

export interface EcallCovers {
  ble: DeviceCover;
  inovonics: DeviceCover;
  bundleBle: DeviceCover;
  bundleInovonics: DeviceCover;
}
// Literal (not DEFAULT_COVER): roomTypes imports this module, so its values may not exist yet while this one loads.
export const DEFAULT_COVERS: EcallCovers = { ble: { wear: 1, wall: 1 }, inovonics: { wear: 1, wall: 1 }, bundleBle: { wear: 1, wall: 1 }, bundleInovonics: { wear: 1, wall: 1 } };
export const normalizeCovers = (v: unknown): EcallCovers => {
  const x = (v && typeof v === 'object' ? v : {}) as Partial<Record<keyof EcallCovers, unknown>>;
  return { ble: normalizeCover(x.ble), inovonics: normalizeCover(x.inovonics), bundleBle: normalizeCover(x.bundleBle), bundleInovonics: normalizeCover(x.bundleInovonics) };
};
/** What the deal's E-Call subscription covers per bed, and a base package + E-Call per package, on its system. */
export const subscriptionCover = (k: Pick<Commercial, 'ecall' | 'ecallCovers'>): DeviceCover => normalizeCovers(k.ecallCovers)[k.ecall === 'inovonics' ? 'inovonics' : 'ble'];
export const bundleCover = (k: Pick<Commercial, 'ecall' | 'ecallCovers'>): DeviceCover => normalizeCovers(k.ecallCovers)[k.ecall === 'inovonics' ? 'bundleInovonics' : 'bundleBle'];

export interface Commercial {
  /** Post-pilot platform rate per bed per month. List $99. */
  platformRate: number;
  /** Pilot platform rate per bed per month. Standard $75. */
  pilotRate: number;
  ecall: EcallOption;
  ecallRate: number;
  ecallPilotRate: number;
  /** Install per bed before credits. List $400. */
  installRate: number;
  /** Install credit on pilot communities, 0–1. */
  installCreditPct: number;
  /** One-time E-Call installation per bed at E-Call-only communities (subscription). */
  ecallInstallRate?: number;
  /** @deprecated Replaced by the system-specific device prices (ecallDevices). */
  ecallDevicePrice?: number;
  /** E-Call devices, each (from the price book): additional on the subscription, and bought with E-Call. */
  ecallDevices?: DevicePrices;
  /** The devices each price includes (from the price book): the subscription per bed, and the base package + E-Call
   *  bundles per package, by system. Missing: one wearable and one wall-mounted device each. */
  ecallCovers?: EcallCovers;
  /** E-Call-only deals: the business case compares Bluetooth and Inovonics (the chosen system still prices the deal). */
  ecallCompare?: boolean;
  /** The other system's E-Call rate per bed per month, for the comparison (blank = its list price). */
  ecallCompareRate?: number | null;
  /** E-Call monthly billing: per room (default; devices beyond the rooms are one-time extras) or per device. */
  ecallBilling?: EcallBilling;
  /** The rep chose a custom install credit (installCreditPct then carries it; blank until typed, which blocks saving). */
  installCreditCustom?: boolean;
  installCreditCustomPct?: number | null;
  /** Credit is clawed back if the customer doesn't convert. */
  installClawback: boolean;
  /** Credit on pilot sites' additional sensors, 0–1 (its own setting, same choices as the install credit). */
  sensorCreditPct: number;
  /** The additional-sensor credit follows the installation credit (sensorCreditPct is then ignored). */
  sensorCreditSame?: boolean;
  /** The rep chose a custom sensor credit (sensorCreditPct then carries it). */
  sensorCreditCustom?: boolean;
  sensorCreditCustomPct?: number | null;
  /** @deprecated Older deals: on = the install credit also applied to sensors. Read into sensorCreditPct. */
  sensorCredit?: boolean;
  /** The install credit has its own after-pilot credit: installCreditPct holds during the pilot, installCreditAfterPct
   *  is kept once the pilot converts (the difference is billed at conversion). Off: the pilot credit is kept. */
  installCreditSplit?: boolean;
  installCreditAfterPct?: number;
  installCreditAfterCustom?: boolean;
  installCreditAfterCustomPct?: number | null;
  /** The same for the additional-sensor credit. Its after-pilot credit can follow installation's (sensorCreditAfterSame). */
  sensorCreditSplit?: boolean;
  sensorCreditAfterPct?: number;
  sensorCreditAfterSame?: boolean;
  sensorCreditAfterCustom?: boolean;
  sensorCreditAfterCustomPct?: number | null;
  /** Optional introductory platform rate for the first months of the service term. */
  specialRate: number | null;
  specialTermMonths: number;
  /** @deprecated pricing for common areas on older deals (communities with coverage 'full_facility'). */
  fullFacilityMultiplier: number;
  sensorPrice: number;
  /** Skilled nursing beds' rate per bed per month (never above the platform rate). Missing on older deals: SNF beds at the platform rate. */
  snfRate?: number | null;
  /** Skilled nursing beds during the pilot (never above snfRate); null: the lower of snfRate and pilotRate. */
  snfPilotRate?: number | null;
  /** Items added in the price book: this deal's pilot price (monthly, pilot 'priced') or credit (one-time, 0–1). */
  pilotPrices?: Record<string, number>;
  pilotCredits?: Record<string, number>;
  /** Teton One + E-Call bundle: taken off each bed with both, per month, by E-Call system. Missing on older deals: none. */
  bundleDiscount?: { ble: number; inovonics: number };
  /** Common-area sensors: setup each (one-time) and monthly each. */
  commonArea?: { setup: number; monthly: number };
  /** Equipment-purchase (CapEx) prices for this deal. */
  capex: CapexPricing;
  /** Installation finish: standard (included) or concealed (an add-on range per room). */
  finish: FinishSetting;
  /** Deal prices of generically priced items, by SKU (missing: the item's list price in the deal's line-up). */
  items?: Record<string, number>;
}

/** How the investment is presented to the customer. */
export type Presentation = 'opex' | 'capex' | 'both';

export interface QuoteDraft {
  /** Saved versions: the proposal names (price book display/card names, product families) when it was saved. */
  names?: ProposalNames;
  customerName: string;
  roiCase: RoiCase;
  components: ComponentToggles;
  /** false = the workbook's uniform metrics (one value for every case). */
  customizeCaseMetrics: boolean;
  caseMetrics: Record<RoiCase, CaseMetrics>;
  valuation: { capRate: number; operatingMargin: number };
  monthsUntilCocNoticed: number;
  client: Omit<ClientAssumptions, 'avgRevenuePerResident'> & { avgRevenuePerResidentOverride: number | null };
  cfo: { annualDiscountRate: number; portfolioUnitsOverride: number | null; reimbursementPerOccupiedUnitMonth: number };
  schedule: {
    withPilot: boolean;
    pilotLengthMonths: number;
    roiStartDelayMonths: number;
    rampMonths: number;
    horizonMonths: number;
    includeReimbursement: boolean;
  };
  implementation: {
    /** Also month 1 of the cash flow. */
    desiredGoLive: string;
    communicationWeeks: number;
    installationWeeks: number;
    baselineWeeks: number;
    onboardingDays: number;
  };
  /** Stage lengths from contract to go-live, worked back from pilot go-live dates. */
  implementationPlan: ImplementationPlan;
  /** Terms / Notes on the proposal. null = the standard terms for this deal. */
  terms: TermsSetting | null;
  /** Next steps (business case): null = the standard steps. */
  nextSteps: TermsSetting | null;
  /** The customer's estimated hours by role and implementation stage. */
  resources: Resources;
  commercial: Commercial;
  presentation: Presentation;
  communities: DraftCommunity[];
  /** The products the rep added from the price book (see lib/quote/products). Missing on older deals: implied by the settings. */
  products?: import('./products').DealProduct[];
  /** The core products line-up this deal was built with (lib/pricing/lineup). Missing: the default line-up. */
  lineup?: import('@/lib/pricing/lineup').Lineup;
  /** Core products added in the price book that the rep picked (built-in ones follow from products). */
  extraCores?: string[];
  /** Other options shown alongside the deal (lib/quote/scenarios): each stores only what differs from it. */
  scenarios?: import('./scenarios').Scenario[];
  /** ROI Setup: departments impacted and ROI type per ROI component (lib/quote/roiTags). Missing = the defaults. */
  roiTags?: import('./roiTags').RoiTags;
  /**
   * The ROI calculator only: the communities (ids) the proposal shows the return for (unset: every community). Set
   * where the calculator reads a version's figures (withRoiScope), from the proposal's layout; never saved.
   */
  roiOnly?: string[];
  /** With roiOnly: don't name them under the calculator's headings (never saved). */
  roiLine?: false;
  /** The ROI calculator only: products left out of the return, from the card (never saved; lib/proposal/roiProducts). */
  roiOut?: Array<'ecall' | 'commonArea'>;
  /** The ROI calculator only: the prospect can turn those products on and off (never saved). */
  roiProdSwitch?: boolean;
  /** Department and ROI type options made for this deal only. */
  roiCustom?: import('./roiTags').RoiCustom;
}

const { avgRevenuePerResident: _derived, ...clientDefaults } = DEFAULT_CLIENT;

export function newCommunity(i: number): DraftCommunity {
  return {
    id: `c${Date.now().toString(36)}${i}`,
    name: '',
    city: '',
    market: '',
    ilBeds: 0,
    alBeds: 0,
    mcBeds: 0,
    snfBeds: 0,
    coverage: 'rooms_only',
    ecall: true,
    products: defaultProducts(),
    pilot: false,
    pilotUnits: null,
    occupancy: null,
    goLiveMonth: null,
    roiDelayMonths: null,
    additionalSensors: 0,
  };
}

/** The bundle's saving per bed per month: subscription + E-Call list prices, less the bundle's list price (not below $0). */
export function bundleDiscountFrom(book: PriceBook): { ble: number; inovonics: number } {
  const p = book[SKU.platform]?.list ?? 99;
  const d = (ecall: string, bundle: string, fe: number, fb: number) => Math.max(0, Math.round((p + (book[ecall]?.list ?? fe) - (book[bundle]?.list ?? fb)) * 100) / 100);
  return { ble: d(SKU.ecallBle, SKU.bundleBle, 10, 105), inovonics: d(SKU.ecallInovonics, SKU.bundleInovonics, 15, 110) };
}

export function defaultDraft(customerName: string, book: PriceBook, today = new Date(), opts: { softwareBilling?: 'monthly' | 'upfront' } = {}): QuoteDraft {
  // Default go-live: first of the month, three months out.
  const goLive = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() + 3, 1)).toISOString().slice(0, 10);
  return {
    customerName,
    roiCase: 'target',
    components: {
      careRevenueRecapture: true,
      fallsHospitalization: true,
      fallsDischarge: true,
      staffingAlignment: true,
      moveInImpact: true,
      techReplacement: true,
    },
    customizeCaseMetrics: true,
    caseMetrics: structuredClone(STANDARD_CASE_METRICS),
    valuation: { capRate: 0.09, operatingMargin: 0.35 },
    monthsUntilCocNoticed: 6,
    client: { ...clientDefaults, avgRevenuePerResidentOverride: null },
    cfo: { annualDiscountRate: 0.08, portfolioUnitsOverride: null, reimbursementPerOccupiedUnitMonth: 86 },
    schedule: { withPilot: true, pilotLengthMonths: POLICY.standardPilotMonths, roiStartDelayMonths: 3, rampMonths: 3, horizonMonths: 36, includeReimbursement: false },
    implementation: { desiredGoLive: goLive, communicationWeeks: 3, installationWeeks: 1, baselineWeeks: 4, onboardingDays: 3 },
    implementationPlan: defaultPlan(),
    terms: null,
    nextSteps: null,
    resources: [],
    commercial: {
      platformRate: book[SKU.platform]?.list ?? 99,
      pilotRate: pilotOf(book[SKU.platform] ?? { sku: SKU.platform, pricingModel: 'per_bed_month' }).price ?? POLICY.standardPilotRate,
      ecall: 'ble',
      ecallRate: book[SKU.ecallBle]?.list ?? 10,
      ecallPilotRate: pilotOf(book[SKU.ecallBle] ?? { sku: SKU.ecallBle, pricingModel: 'per_bed_month' }).price ?? 0, // free during the pilot unless the price book says otherwise
      ecallBilling: 'room',
      installRate: book[SKU.install]?.list ?? 400,
      installCreditPct: pilotOf(book[SKU.install] ?? { sku: SKU.install, pricingModel: 'per_bed_once' }).credit ?? 0,
      installClawback: false,
      sensorCreditPct: pilotOf(book[SKU.sensor] ?? { sku: SKU.sensor, pricingModel: 'per_unit_once' }).credit ?? 0,
      // Additional sensors follow the install credit unless the price book gives them their own.
      sensorCreditSame: pilotOf(book[SKU.sensor] ?? { sku: SKU.sensor, pricingModel: 'per_unit_once' }).credit == null,
      specialRate: null,
      specialTermMonths: 0,
      fullFacilityMultiplier: book[SKU.fullFacility]?.list ?? 1.3,
      sensorPrice: book[SKU.sensor]?.list ?? 300,
      snfRate: book[SKU.snf]?.list ?? 49,
      snfPilotRate: snfPilotDefault(pilotOf(book[SKU.snf] ?? { sku: SKU.snf, pricingModel: 'per_bed_month' })),
      bundleDiscount: bundleDiscountFrom(book),
      commonArea: { setup: book[SKU.commonAreaSetup]?.list ?? 200, monthly: book[SKU.commonAreaMonthly]?.list ?? 50 },
      ecallDevices: { bleWearable: book[SKU.ecallBleWearable]?.list ?? 75, bleButton: book[SKU.ecallBleButton]?.list ?? 75, inoPendant: book[SKU.ecallInoPendant]?.list ?? 150, inoPullcord: book[SKU.ecallInoPullcord]?.list ?? 150 },
      ecallCovers: normalizeCovers({ ble: coversOf(book[SKU.ecallBle], SKU.ecallBle), inovonics: coversOf(book[SKU.ecallInovonics], SKU.ecallInovonics), bundleBle: coversOf(book[SKU.capexBaseBle], SKU.capexBaseBle), bundleInovonics: coversOf(book[SKU.capexBaseInovonics], SKU.capexBaseInovonics) }),
      capex: { ...capexPricingFrom((sku) => book[sku]?.list), softwareBilling: opts.softwareBilling ?? 'monthly' },
      finish: finishFrom((sku) => book[sku]?.list),
    },
    presentation: 'opex',
    communities: [{ ...newCommunity(0), pilot: true }],
  };
}

/**
 * Fill fields added after a draft was saved, so older drafts and versions
 * still load. Only adds what's missing; never changes a value that's there.
 */
/** The credit on pilot sites' additional sensors: the installation credit's when it follows it, else its own. */
export const sensorCreditPctOf = (k: Pick<Commercial, 'installCreditPct' | 'sensorCreditPct' | 'sensorCreditSame'>) => (k.sensorCreditSame ? k.installCreditPct ?? 0 : k.sensorCreditPct ?? 0);

const pct01 = (v: unknown) => (Number.isFinite(Number(v)) ? Math.min(1, Math.max(0, Number(v))) : 0);
type CreditKeys = 'installCreditPct' | 'installCreditSplit' | 'installCreditAfterPct' | 'sensorCreditPct' | 'sensorCreditSame' | 'sensorCreditSplit' | 'sensorCreditAfterPct' | 'sensorCreditAfterSame';
/**
 * A pilot-site credit in its two parts. `pilot`: the credit on what's billed for the pilot (at pilot end). `after`:
 * null when the credit simply carries over (charged once); otherwise the credit on a second charge billed when the
 * pilot converts. Together the two charges never exceed the price: pilot + after is at least 100%.
 */
export interface CreditPhases { pilot: number; after: number | null }
export const installCreditPhases = (k: Pick<Commercial, CreditKeys>): CreditPhases => ({
  pilot: pct01(k.installCreditPct),
  after: k.installCreditSplit ? Math.max(pct01(k.installCreditAfterPct), 1 - pct01(k.installCreditPct)) : null,
});
/** The additional-sensor credit's parts ("Same as installation" follows installation's, split included). */
export const sensorCreditPhases = (k: Pick<Commercial, CreditKeys>): CreditPhases => {
  if (!k.sensorCreditSplit) return k.sensorCreditSame ? installCreditPhases(k) : { pilot: pct01(k.sensorCreditPct), after: null };
  const pilot = pct01(sensorCreditPctOf(k));
  // "Same as installation" after the pilot: installation's conversion credit (all of it when installation has none).
  const after = k.sensorCreditAfterSame ? installCreditPhases(k).after ?? 1 : pct01(k.sensorCreditAfterPct);
  return { pilot, after: Math.max(after, 1 - pilot) };
};
/** The least the after-pilot credit can be, so both charges together stay within the price. */
export const minAfterCredit = (pilot: number) => Math.max(0, Math.round((1 - pct01(pilot)) * 10000) / 10000);
/** The share of the price credited in all (0–1): what's billed for pilot units is the price × (1 − this). */
export const netCreditOf = (p: CreditPhases) => (p.after == null ? p.pilot : Math.min(1, Math.max(0, p.pilot + p.after - 1)));
/** The installation credit at pilot sites in all (pilot charge + conversion charge = price × (1 − this)). */
export const installCreditNetOf = (k: Pick<Commercial, CreditKeys>) => netCreditOf(installCreditPhases(k));
/** The same for additional sensors. */
export const sensorCreditNetOf = (k: Pick<Commercial, CreditKeys>) => netCreditOf(sensorCreditPhases(k));
/** Whether either credit has a separate after-pilot charge (then there's no clawback: stopping costs the pilot charge). */
export const creditSplits = (k: Pick<Commercial, CreditKeys>) => installCreditPhases(k).after != null || sensorCreditPhases(k).after != null;
/** Clawback applies only when no credit is split. */
export const clawbackOn = (k: Pick<Commercial, CreditKeys | 'installClawback'>) => !!k.installClawback && !creditSplits(k);

export function normalizeDraft(d: QuoteDraft): QuoteDraft {
  return {
    ...d,
    presentation: d.presentation ?? 'opex',
    implementationPlan: normalizePlan(d.implementationPlan),
    terms: normalizeTerms(d.terms),
    nextSteps: normalizeTerms(d.nextSteps, 'nextSteps'),
    resources: normalizeResources(d.resources),
    commercial: normalizeCommercial(d.commercial),
    communities: (d.communities ?? []).map((c) => applyRoomTypes(normalizeCommunity(c))),
    ...(d.lineup ? { lineup: normalizeLineup(d.lineup) } : {}),
    roiTags: sanitizeRoiTags(d.roiTags),
    roiCustom: sanitizeRoiCustom(d.roiCustom),
  };
}

/** Drafts from before equipment-purchase pricing had a capex discount rate instead: drop it, add the list prices. */
function normalizeCommercial(c: Commercial): Commercial {
  const { capexDiscountRate: _old, sensorCredit: _was, ...rest } = c as Commercial & { capexDiscountRate?: number };
  const sensorCreditOf = (r: Commercial) => {
    const pct = Number(r.sensorCreditPct);
    // Older deals had an on/off switch that reused the install credit.
    if (!Number.isFinite(pct)) return { sensorCreditPct: _was === true ? r.installCreditPct ?? 0 : 0 };
    return { sensorCreditPct: Math.min(1, Math.max(0, pct)) };
  };
  const seedList = (sku: string, fb: number) => SEED_PRODUCTS.find((p) => p.sku === sku)?.list ?? fb;
  const capex = { ...capexPricingFrom(() => undefined), ...(rest.capex ?? {}) };
  // E-Call purchase follows the Commercial Overview: earlier list prices for the installation ($165 / $240 Bluetooth,
  // $480 Inovonics) and the devices ($100 Bluetooth, $160 Inovonics pendant) move to today's list. A price a rep set
  // themselves (anything else) is kept.
  if (capex.ecallInstallBle === 165 || capex.ecallInstallBle === 240) capex.ecallInstallBle = 115;
  if (capex.ecallInstallInovonics === 480) capex.ecallInstallInovonics = 170;
  const old = (rest.ecallDevices ?? {}) as Partial<DevicePrices>;
  const was = (v: number | undefined, from: number, to: number) => (v == null || v === from ? to : v);
  const button = was(old.bleButton, 100, seedList(SKU.ecallBleButton, 75));
  const devices: DevicePrices = {
    bleWearable: old.bleWearable ?? button,
    bleButton: button,
    inoPendant: was(old.inoPendant, 160, seedList(SKU.ecallInoPendant, 150)),
    inoPullcord: old.inoPullcord ?? seedList(SKU.ecallInoPullcord, 150),
  };
  // Older deals: billed monthly (as they were). SNF rate, bundle discount: absent = none (their totals don't change).
  capex.softwareBilling = capex.softwareBilling === 'upfront' ? 'upfront' : 'monthly';
  const commonArea = rest.commonArea ?? { setup: seedList(SKU.commonAreaSetup, 200), monthly: seedList(SKU.commonAreaMonthly, 50) };
  return { ...rest, ecallDevices: devices, ecallCovers: normalizeCovers(rest.ecallCovers), capex, commonArea, finish: normalizeFinish(rest.finish), ...sensorCreditOf(rest), ecallBilling: rest.ecallBilling === 'device' ? 'device' : 'room' };
}

/** One wall-mounted E-Call device on the deal's system (a Bluetooth wall button, an Inovonics pull-cord). */
export function extraDevicePrice(k: Pick<Commercial, 'ecall' | 'ecallDevices'>): number {
  return devicePricesOf(k).wall;
}

/** Communities saved before the IL/AL/MC split had one bed count: it becomes AL. */
export function normalizeCommunity(c: DraftCommunity): DraftCommunity {
  const { beds: _legacy, ...rest } = c;
  const b = bedsByCare(c);
  // Products per care type (older communities: their community-wide switches, for every care type).
  const products = productsOf(c);
  const withProducts = { ...rest, ilBeds: b.il, alBeds: b.al, mcBeds: b.mc, snfBeds: b.snf, products };
  return { ...withProducts, monitoring: monitors(withProducts), ecall: hasEcall(withProducts) };
}

/** New communities: independent living beds start with no products; the rest with both. */
export const defaultProducts = (): Record<BedKey, BedProducts> => ({
  il: { monitoring: false, ecall: false },
  al: { monitoring: true, ecall: true },
  mc: { monitoring: true, ecall: true },
  snf: { monitoring: true, ecall: true },
});

/** The same products on every care type. */
export const allProducts = (p: BedProducts): Record<BedKey, BedProducts> => Object.fromEntries(BED_KEYS.map((k) => [k, { ...p }])) as Record<BedKey, BedProducts>;

type CommunityLike = Partial<DraftCommunity> | undefined | null;

/** Each care type's products (communities from before per-care-type products: the community-wide switches for all four). */
export function productsOf(c: CommunityLike): Record<BedKey, BedProducts> {
  const legacy: BedProducts = { monitoring: c?.monitoring !== false, ecall: c?.ecall !== false };
  const p = c?.products;
  return Object.fromEntries(
    BED_KEYS.map((k) => {
      const x = p?.[k];
      return [k, x ? { monitoring: x.monitoring === true, ecall: x.ecall === true } : p ? defaultProducts()[k] : legacy];
    }),
  ) as Record<BedKey, BedProducts>;
}

/** Beds by care type. Tolerates un-normalized legacy communities (one bed count = assisted living). */
export function bedsByCare(c: CommunityLike): Record<BedKey, number> {
  const split = c?.ilBeds != null || c?.alBeds != null || c?.mcBeds != null;
  return {
    il: split ? Number(c?.ilBeds) || 0 : 0,
    al: split ? Number(c?.alBeds) || 0 : Number(c?.beds) || 0,
    mc: split ? Number(c?.mcBeds) || 0 : 0,
    snf: Number(c?.snfBeds) || 0,
  };
}

/** What a community's beds are priced with. */
export interface CommunityScope {
  /** Every bed. */
  beds: number;
  /** Beds with resident monitoring (Edge units, sensors, subscription, ROI). */
  monitored: number;
  /** Beds with E-Call (with or without monitoring). */
  ecall: number;
  /** Of those, beds with monitoring too. */
  monitoredEcall: number;
  /** Beds with E-Call and no monitoring. */
  ecallOnly: number;
  /** Beds with at least one product. */
  priced: number;
  /** Beds with no product (left out of the pricing). */
  unpriced: number;
  /** Beds of each care type that are priced, and that are monitored. */
  pricedByCare: Record<BedKey, number>;
  monitoredByCare: Record<BedKey, number>;
  /** The products every priced bed shares; null when they differ by care type. */
  uniform: BedProducts | null;
}

/**
 * A community's scope from its beds and each care type's products. E-Call only counts when the deal has
 * E-Call (`ecallOn`). With no beds yet, `uniform` follows the care types' settings.
 */
export function scopeOf(c: CommunityLike, ecallOn = true): CommunityScope {
  const beds = bedsByCare(c);
  const p = productsOf(c);
  const z = () => ({ il: 0, al: 0, mc: 0, snf: 0 }) as Record<BedKey, number>;
  const s: CommunityScope = { beds: 0, monitored: 0, ecall: 0, monitoredEcall: 0, ecallOnly: 0, priced: 0, unpriced: 0, pricedByCare: z(), monitoredByCare: z(), uniform: null };
  const combos = new Set<string>();
  for (const k of BED_KEYS) {
    const n = beds[k];
    const m = p[k].monitoring;
    const e = ecallOn && p[k].ecall;
    s.beds += n;
    if (m) { s.monitored += n; s.monitoredByCare[k] = n; }
    if (e) s.ecall += n;
    if (m && e) s.monitoredEcall += n;
    if (e && !m) s.ecallOnly += n;
    if (m || e) { s.priced += n; s.pricedByCare[k] = n; if (n > 0) combos.add(`${m}:${e}`); }
    else s.unpriced += n;
  }
  if (combos.size === 1) {
    const [m, e] = Array.from(combos)[0].split(':');
    s.uniform = { monitoring: m === 'true', ecall: e === 'true' };
  } else if (combos.size === 0) {
    // No priced beds yet: the first care type with a product (assisted living first).
    const k = (['al', 'mc', 'snf', 'il'] as const).find((x) => p[x].monitoring || (ecallOn && p[x].ecall));
    s.uniform = k ? { monitoring: p[k].monitoring, ecall: ecallOn && p[k].ecall } : { monitoring: true, ecall: false };
  }
  return s;
}

/** Whether a community has resident monitoring on any of its beds (else it is E-Call only, or not priced). */
export const monitors = (c: CommunityLike) => {
  const s = scopeOf(c);
  return s.beds > 0 ? s.monitored > 0 : !!s.uniform?.monitoring;
};

/** A deal with E-Call and no Resident Monitoring anywhere (the business case then shows E-Call only). */
export const isEcallOnlyDeal = (d: Pick<QuoteDraft, 'commercial' | 'communities'>) =>
  d.commercial.ecall !== 'none' && d.communities.length > 0 && !d.communities.some((c) => monitors(c)) && d.communities.some((c) => hasEcall(c));

/** Whether a community has E-Call on any of its beds (ignores whether the deal offers E-Call). */
export const hasEcall = (c: CommunityLike) => {
  const s = scopeOf(c);
  return s.beds > 0 ? s.ecall > 0 : BED_KEYS.some((k) => productsOf(c)[k].ecall);
};

/** Beds that are priced (have at least one product). */
export const pricedBedsOf = (c: CommunityLike, ecallOn = true) => scopeOf(c, ecallOn).priced;

/** "Louisville, KY", "Louisville", "KY" or "" from the community's city and state. */
export const placeOf = (c: Pick<DraftCommunity, 'city' | 'market'>) => [c.city?.trim(), c.market?.trim()].filter(Boolean).join(', ');

/** Total beds (IL + AL + MC + SNF), priced or not. Tolerates un-normalized legacy communities. */
export function bedsOf(c: Partial<DraftCommunity> | undefined | null): number {
  if (!c) return 0;
  const b = bedsByCare(c);
  return b.il + b.al + b.mc + b.snf;
}

/** Generic items' deal prices and pilot prices from a market's price book (a market deal doesn't use the US list in its line-up). */
/** A market that doesn't sell equipment purchase: the deal is a subscription (the proposal can't show a purchase). */
export function onlyWhatsSold(d: QuoteDraft, book: PriceBook): QuoteDraft {
  if (d.presentation !== 'opex' && !purchaseSold(book)) d.presentation = 'opex';
  return d;
}

export function priceItemsInMarket(d: QuoteDraft, book: PriceBook): QuoteDraft {
  const items: Record<string, number> = {};
  const pilotPrices: Record<string, number> = {};
  for (const p of Object.values(book)) {
    if (!p.generic) continue;
    items[p.sku] = p.list;
    if (p.pilot?.price != null) pilotPrices[p.sku] = p.pilot.price;
  }
  d.commercial.items = items;
  d.commercial.pilotPrices = pilotPrices;
  return d;
}

/**
 * A draft moved to another market (its geography changed before any saved version): every price the price book
 * gave it is taken again from the new market's book. Choices (E-Call system, billing, credits, communities) stay.
 */
export function repriceDraft(d: QuoteDraft, book: PriceBook, market: string): QuoteDraft {
  const fresh = defaultDraft(d.customerName ?? '', book).commercial;
  const k = d.commercial;
  d.commercial = {
    ...k,
    platformRate: fresh.platformRate,
    pilotRate: fresh.pilotRate,
    ecallRate: fresh.ecallRate,
    ecallPilotRate: fresh.ecallPilotRate,
    installRate: fresh.installRate,
    sensorPrice: fresh.sensorPrice,
    snfRate: fresh.snfRate,
    snfPilotRate: fresh.snfPilotRate,
    fullFacilityMultiplier: fresh.fullFacilityMultiplier,
    bundleDiscount: fresh.bundleDiscount,
    commonArea: fresh.commonArea,
    ecallDevices: fresh.ecallDevices,
    capex: { ...k.capex, ...fresh.capex, softwareBilling: k.capex.softwareBilling, conversionCredit: null, sensorConversionCredit: null },
    finish: { ...fresh.finish, concealed: k.finish.concealed },
    // Intro rates and E-Call comparison rates were in the old currency.
    specialRate: null,
    specialTermMonths: 0,
    ...(k.ecallCompareRate != null ? { ecallCompareRate: null } : {}),
    items: {},
    pilotPrices: {},
  };
  if (market !== 'US') priceItemsInMarket(d, book);
  else {
    delete d.commercial.items;
    delete d.commercial.pilotPrices;
  }
  return onlyWhatsSold(d, book);
}
