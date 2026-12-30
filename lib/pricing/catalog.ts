/**
 * US price book. This is the seed for the `products` table; the database copy
 * is what the app reads, so prices can change without a deploy and every quote
 * keeps the prices it was built with.
 */

export type PricingModel = 'per_bed_month' | 'per_bed_once' | 'per_unit_once' | 'per_unit_month' | 'multiplier';

export interface Product {
  sku: string;
  name: string;
  pricingModel: PricingModel;
  /** List price in dollars (or the multiplier, for pricingModel 'multiplier'). */
  list: number;
  description: string;
  /** The price book SKU reps see (editable); `sku` is the system key. */
  itemCode?: string | null;
  /** How often it bills: monthly, once, or every N years (everyYears). Missing: from pricingModel. */
  billing?: Billing;
  everyYears?: number | null;
  /** What one unit is (for wording): a bed, room, sensor, device, community, or a flat fee. */
  per?: PerUnit | null;
  /** Items priced generically (added in the price book): what the quantity is, and how pilots treat it. */
  counted?: CountBasis | null;
  pilotRule?: PilotRule | null;
  /** Pilot pricing set in the price book (see lib/pricing/pilot). */
  pilot?: import('./pilot').PilotSettings | null;
  /** Where it sits in the price book (items added in the price book; built-in ones use lib/pricing/markets). */
  category?: string | null;
  sub?: string | null;
  /** Priced generically (quantity × deal price × billing) instead of by a built-in role. */
  /** Icon from the icon pack (lib/resources/iconPack) and its tint; unset: the icon its category gives. */
  icon?: string | null;
  iconTint?: string | null;
  generic?: boolean;
  /** Not sold (or not priced yet) in the price book's market: its list price there is 0. */
  notSold?: boolean;
  /** E-Call items: the devices the price includes, per unit (a wearable and a wall-mounted device per bed). */
  covers?: { wear: number; wall: number } | null;
  /** The name customers see in proposals (tables, line items, quotes); unset: the item name. */
  displayName?: string | null;
  /** A shorter name for proposal unit price cards; unset: the item name. */
  cardName?: string | null;
  /** What a deal room's List pricing card starts with for it (lib/pricing/roomCard); unset: the standard wording. */
  roomCard?: import('./roomCard').RoomCard | null;
}

export type Billing = 'monthly' | 'once' | 'years';
export type PerUnit = 'bed' | 'room' | 'sensor' | 'device' | 'community' | 'flat';
/** The quantity of a generically priced item, per community, from Communities and Scope. */
export type CountBasis = 'monitoredBeds' | 'ecallBeds' | 'ecallOnlyBeds' | 'monitoredEcallBeds' | 'rooms' | 'snfBeds' | 'commonAreaSensors' | 'additionalSensors' | 'perCommunity';
/**
 * How pilot sites are charged. Monthly items: free, the deal price (charged), or their own pilot price (priced);
 * skilled nursing can also follow the subscription's pilot rate (subPilot). One-time items: the conversion credit
 * (credited), full price (none), or free (waived).
 */
export type PilotRule = 'free' | 'charged' | 'credited' | 'none' | 'priced' | 'subPilot' | 'waived';

export const BILLING_LABEL: Record<Billing, string> = { monthly: 'Monthly', once: 'One-time', years: 'Every N years' };
export const PER_LABEL: Record<PerUnit, string> = { bed: 'bed', room: 'room', sensor: 'sensor', device: 'device', community: 'community', flat: 'flat fee' };
export const COUNT_LABEL: Record<CountBasis, string> = {
  monitoredBeds: 'per monitored bed',
  ecallBeds: 'per E-Call bed',
  ecallOnlyBeds: 'per E-Call-only bed',
  monitoredEcallBeds: 'per bed with monitoring and E-Call',
  rooms: 'per room (every priced bed)',
  snfBeds: 'per skilled nursing bed',
  commonAreaSensors: 'per common-area sensor',
  additionalSensors: 'per additional sensor (from the scope)',
  perCommunity: 'one per community',
};
export const COUNT_BASES = Object.keys(COUNT_LABEL) as CountBasis[];

/** A product's billing (stored, or from its pricing model). */
export const billingOf = (p: Pick<Product, 'billing' | 'pricingModel'>): Billing => p.billing ?? (p.pricingModel === 'per_bed_month' || p.pricingModel === 'per_unit_month' ? 'monthly' : 'once');

/** The pricing model a billing and unit come to (kept for older readers of pricing_model). */
export const pricingModelFor = (billing: Billing, per: PerUnit | null | undefined): PricingModel => (billing === 'monthly' ? (per === 'bed' ? 'per_bed_month' : 'per_unit_month') : per === 'bed' ? 'per_bed_once' : 'per_unit_once');

export const SKU = {
  platform: 'TETON-PLATFORM',
  /** Skilled nursing beds: their own (lower) subscription rate. */
  snf: 'TETON-SNF',
  /** Teton One + E-Call bundles: the subscription with E-Call, per bed per month (less than the two added up). */
  bundleBle: 'BUNDLE-ECALL-BLE',
  bundleInovonics: 'BUNDLE-ECALL-INOVONICS',
  install: 'TETON-INSTALL',
  ecallBle: 'ECALL-BLE',
  ecallInovonics: 'ECALL-INOVONICS',
  fullFacility: 'COVERAGE-FULL-FACILITY',
  sensor: 'SENSOR-ADDITIONAL',
  // Common areas: sensors outside resident rooms, priced each (setup once, then monthly).
  commonAreaSetup: 'COMMON-AREA-SETUP',
  commonAreaMonthly: 'COMMON-AREA-MONTHLY',
  // Equipment purchase (CapEx): title passes at install, perpetual embedded license.
  capexBase: 'CAPEX-BASE',
  capexBaseBle: 'CAPEX-BASE-ECALL-BLE',
  capexBaseInovonics: 'CAPEX-BASE-ECALL-INOVONICS',
  capexSensor: 'CAPEX-SENSOR',
  capexSoftware: 'CAPEX-SOFTWARE',
  /** The same software & services paid once upfront (per room), when a deal bills software upfront. */
  capexSoftwareUpfront: 'CAPEX-SOFTWARE-UPFRONT',
  capexBleRenewal: 'CAPEX-ECALL-BLE-RENEWAL',
  capexInovonicsRenewal: 'CAPEX-ECALL-INOVONICS-RENEWAL',
  // Extra or replacement E-Call devices, each: billed one-time beyond the rooms when E-Call is priced per room.
  ecallBleButton: 'ECALL-BLE-BUTTON',
  ecallBleWearable: 'ECALL-BLE-WEARABLE',
  ecallInoPendant: 'ECALL-INOVONICS-PENDANT',
  ecallInoPullcord: 'ECALL-INOVONICS-PULLCORD',
  capexEcallInstallBle: 'CAPEX-ECALL-INSTALL-BLE',
  capexEcallInstallInovonics: 'CAPEX-ECALL-INSTALL-INOVONICS',
  capexEcallTakeover: 'CAPEX-ECALL-TAKEOVER-INOVONICS',
  capexEcallDevice: 'CAPEX-ECALL-DEVICE',
  capexEcallSoftware: 'CAPEX-ECALL-SOFTWARE',
  capexEcallSoftwareUpfront: 'CAPEX-ECALL-SOFTWARE-UPFRONT',
  // Installation finish: concealed cabling, quoted as a range per room pending the site survey.
  finishConcealedLow: 'FINISH-CONCEALED-LOW',
  finishConcealedHigh: 'FINISH-CONCEALED-HIGH',
  finishStandardCredit: 'FINISH-STANDARD-CREDIT',
} as const;

export const SEED_PRODUCTS: Product[] = [
  { sku: SKU.platform, name: 'Teton subscription', pricingModel: 'per_bed_month', list: 99, description: 'Ambient monitoring platform, support and analytics, per bed per month (Teton One).' },
  { sku: SKU.snf, name: 'Teton subscription — skilled nursing', pricingModel: 'per_bed_month', list: 49, description: 'Skilled nursing (SNF) beds, per bed per month.' },
  { sku: SKU.bundleBle, name: 'Teton One + E-Call (Bluetooth) bundle', pricingModel: 'per_bed_month', list: 105, description: 'Subscription with Bluetooth E-Call on the same bed, per bed per month. The saving against the two added up is taken off as a bundle discount.' },
  { sku: SKU.bundleInovonics, name: 'Teton One + E-Call (Inovonics) bundle', pricingModel: 'per_bed_month', list: 110, description: 'Subscription with Inovonics E-Call on the same bed, per bed per month. The saving against the two added up is taken off as a bundle discount.' },
  { sku: SKU.install, name: 'Installation & implementation', pricingModel: 'per_bed_once', list: 400, description: 'One-time, per bed.' },
  { sku: SKU.ecallBle, name: 'E-Call (Bluetooth)', pricingModel: 'per_bed_month', list: 10, description: 'Add-on nurse call on Teton’s Bluetooth network.' },
  { sku: SKU.ecallInovonics, name: 'E-Call (Inovonics)', pricingModel: 'per_bed_month', list: 15, description: 'Add-on nurse call on Inovonics 900 MHz; supports UL 2560 path.' },
  { sku: SKU.fullFacility, name: 'Full-facility coverage', pricingModel: 'multiplier', list: 1.3, description: 'Older deals only: common areas priced as a markup on rooms-only. New deals price common-area sensors each.' },
  { sku: SKU.sensor, name: 'Additional sensor', pricingModel: 'per_unit_once', list: 300, description: 'One-time, per sensor.' },
  { sku: SKU.commonAreaSetup, name: 'Common area setup', pricingModel: 'per_unit_once', list: 200, description: 'Per common-area sensor, one-time.' },
  { sku: SKU.commonAreaMonthly, name: 'Common area', pricingModel: 'per_unit_month', list: 50, description: 'Per common-area sensor, per month.' },
  { sku: SKU.capexBase, name: 'Base package', pricingModel: 'per_bed_once', list: 4570, description: 'Edge unit + sensor, installed. No separate installation charge and no license fee; title passes at install.' },
  { sku: SKU.capexBaseBle, name: 'Base package + E-Call (Bluetooth/WiFi)', pricingModel: 'per_bed_once', list: 5300, description: 'Teton One + E-Call: base package plus E-Call pendant and wall-mount pendant. Replaces the base package price for beds with E-Call.' },
  { sku: SKU.capexBaseInovonics, name: 'Base package + Inovonics E-Call', pricingModel: 'per_bed_once', list: 5450, description: 'Teton One + Inovonics E-Call: base package plus E-Call pendant and wall-mount pull cord. Replaces the base package price for beds with E-Call.' },
  { sku: SKU.capexSensor, name: 'Additional sensor', pricingModel: 'per_unit_once', list: 450, description: 'One-time, per sensor.' },
  { sku: SKU.capexSoftware, name: 'Software and services', pricingModel: 'per_bed_month', list: 10, description: 'Per bed per month, when software is billed monthly.' },
  { sku: SKU.capexSoftwareUpfront, name: 'Software and services, upfront', pricingModel: 'per_bed_once', list: 480, description: 'Per bed, one-time, when software is billed upfront (covers the 4-year ownership period).' },
  { sku: SKU.capexBleRenewal, name: 'E-Call (Bluetooth/WiFi) renewal', pricingModel: 'per_bed_once', list: 480, description: 'Every 4 years, per bed.' },
  { sku: SKU.capexInovonicsRenewal, name: 'Inovonics E-Call renewal', pricingModel: 'per_bed_once', list: 400, description: 'Every 3 years after the first 3-year contract, per bed.' },
  { sku: SKU.capexEcallInstallBle, name: 'E-Call infrastructure and installation (Bluetooth/WiFi)', pricingModel: 'per_bed_once', list: 115, description: 'Buying E-Call: network, head end, install and onboarding, per bed, one-time. No devices: each is bought at its own price (then E-Call software per bed per month).' },
  { sku: SKU.capexEcallInstallInovonics, name: 'E-Call infrastructure and installation (Inovonics)', pricingModel: 'per_bed_once', list: 170, description: 'Buying E-Call: network, head end, install and onboarding, per bed, one-time. No devices: each is bought at its own price (then E-Call software per bed per month).' },
  { sku: SKU.capexEcallTakeover, name: 'Takeover of an existing Inovonics system', pricingModel: 'per_unit_once', list: 100, description: 'Buying Inovonics E-Call where the community already has an Inovonics system: per room, one-time, in place of the infrastructure and installation. No devices.' },
  { sku: SKU.ecallBleWearable, name: 'Bluetooth wearable', pricingModel: 'per_unit_once', list: 75, description: 'E-Call device, each, one-time: additional on the subscription, or bought with E-Call (new or replacement).' },
  { sku: SKU.ecallBleButton, name: 'Bluetooth wall button', pricingModel: 'per_unit_once', list: 75, description: 'E-Call device, each, one-time: additional on the subscription, or bought with E-Call (new or replacement).' },
  { sku: SKU.ecallInoPendant, name: 'Inovonics pendant', pricingModel: 'per_unit_once', list: 150, description: 'E-Call device, each, one-time: additional on the subscription, or bought with E-Call (new or replacement).' },
  { sku: SKU.ecallInoPullcord, name: 'Inovonics pull-cord station', pricingModel: 'per_unit_once', list: 150, description: 'E-Call device, each, one-time: additional on the subscription, or bought with E-Call (new or replacement).' },
  { sku: SKU.capexEcallDevice, name: 'E-Call device', pricingModel: 'per_unit_once', list: 150, description: 'Each pendant or pull-cord, one-time.' },
  { sku: SKU.capexEcallSoftware, name: 'E-Call software', pricingModel: 'per_bed_month', list: 5, description: 'E-Call only beds, per bed per month (Bluetooth and Inovonics), when software is billed monthly.' },
  { sku: SKU.capexEcallSoftwareUpfront, name: 'E-Call software, upfront', pricingModel: 'per_bed_once', list: 240, description: 'E-Call only beds, per bed, one-time, when software is billed upfront (4 years).' },
  { sku: SKU.finishConcealedLow, name: 'Concealed installation, low estimate', pricingModel: 'per_bed_once', list: 700, description: 'Cables behind the wall and/or above the ceiling, no raceway showing. Per room, pending the site survey.' },
  { sku: SKU.finishConcealedHigh, name: 'Concealed installation, high estimate', pricingModel: 'per_bed_once', list: 1000, description: 'Upper end of the concealed range, per room. Depends on building materials and access; painting not included.' },
  { sku: SKU.finishStandardCredit, name: 'Standard installation credit', pricingModel: 'per_bed_once', list: 400, description: 'Value of the standard (raceway) installation, credited against the concealed price, per room.' },
];

/** Which buying model a product belongs to, for the price book. */
export const productGroup = (sku: string): 'subscription' | 'capex' | 'finish' => (sku.startsWith('CAPEX-') ? 'capex' : sku.startsWith('FINISH-') ? 'finish' : 'subscription');

/** List prices keyed by SKU, as the app reads them. */
export type PriceBook = Record<string, Product>;

/** An equipment purchase item (capital purchase). */
export const isPurchaseItem = (p: Pick<Product, 'sku'> & { category?: string | null }) => p.sku.startsWith('CAPEX-') || p.category === 'Capital purchase';

/** Whether the deal's market sells equipment purchase: not when every purchase item is marked not sold there. */
export function purchaseSold(book: PriceBook): boolean {
  const items = Object.values(book).filter(isPurchaseItem);
  return !items.length || items.some((p) => !p.notSold);
}

export function priceBook(products?: Product[]): PriceBook {
  // The built-in items alone: with their standard proposal names.
  const list = products ?? SEED_PRODUCTS.map((p) => (PROPOSAL_NAME_DEFAULTS[p.sku] ? { ...p, displayName: PROPOSAL_NAME_DEFAULTS[p.sku].display, cardName: PROPOSAL_NAME_DEFAULTS[p.sku].card } : p));
  return Object.fromEntries(list.map((p) => [p.sku, p]));
}

/** Pricing policy (US). Rules, not prices — change here and in the tests together. */
export const POLICY = {
  standardPilotRate: 75,
  standardPilotMonths: 3,
  serviceTermMonths: 36,
  postPilotFloor: 89,
  /** Below this fraction of list needs tier 1 approval. */
  hardFloorPct: 0.5,
  /** Service-term rate below this fraction of list is a soft warning. */
  serviceTermFloorPct: 0.9,
  fullFacilityRange: [1.2, 1.4] as const,
  /** Equipment purchase: cost of ownership is shown over the hardware's useful life. */
  capexOwnershipMonths: 48,
  capexBleRenewalYears: 4,
  capexInovonicsRenewalYears: 3,
} as const;

/** Item details of the built-in items (filled in where a product has none; admins' edits are kept). */
export const BUILTIN_DETAILS: Record<string, { billing: Billing; everyYears?: number; per: PerUnit }> = Object.fromEntries(
  SEED_PRODUCTS.filter((p) => p.pricingModel !== 'multiplier').map((p) => {
    const sensor = [SKU.sensor, SKU.capexSensor, SKU.commonAreaSetup, SKU.commonAreaMonthly].includes(p.sku as never);
    const device = [SKU.ecallBleButton, SKU.ecallBleWearable, SKU.ecallInoPendant, SKU.ecallInoPullcord, SKU.capexEcallDevice].includes(p.sku as never);
    const room = p.sku.startsWith('FINISH-') || p.sku === SKU.capexEcallTakeover;
    const years = p.sku === SKU.capexBleRenewal ? POLICY.capexBleRenewalYears : p.sku === SKU.capexInovonicsRenewal ? POLICY.capexInovonicsRenewalYears : undefined;
    const billing: Billing = years ? 'years' : billingOf(p);
    return [p.sku, { billing, ...(years ? { everyYears: years } : {}), per: sensor ? 'sensor' : device ? 'device' : room ? 'room' : 'bed' }];
  }),
);

/** Items priced from their own details that ship with the app (see migrate). Admins add them to core products. */
export const GENERIC_SEED: Array<Required<Pick<Product, 'sku' | 'name' | 'pricingModel' | 'list' | 'description'>> & { itemCode: string; billing: Billing; per: PerUnit; counted: CountBasis; pilotRule: PilotRule; category: string; sub: string }> = [
  {
    sku: 'CAPEX-COMMON-AREA',
    name: 'Common area sensor (purchase)',
    itemCode: 'TT-CAP-014',
    pricingModel: 'per_unit_once',
    // A starting price (the purchase price of an additional sensor) until one is set.
    list: 450,
    description: 'A common-area sensor bought outright and installed. One-time, per sensor; no software fee.',
    billing: 'once',
    per: 'sensor',
    counted: 'commonAreaSensors',
    pilotRule: 'none',
    category: 'Capital purchase',
    sub: 'Components',
  },
];

/** Built-in items (the pricing rules are written around them) can't be deleted; items added in the price book can. */
export const deletableItem = (sku: string) => !BUILTIN_DETAILS[sku] && !SEED_PRODUCTS.some((p) => p.sku === sku);

/** The E-Call items that say which devices their price includes, and what they include out of the box. */
export const COVER_DEFAULTS: Record<string, { wear: number; wall: number }> = {
  [SKU.ecallBle]: { wear: 1, wall: 1 },
  [SKU.ecallInovonics]: { wear: 1, wall: 1 },
  [SKU.capexBaseBle]: { wear: 1, wall: 1 },
  [SKU.capexBaseInovonics]: { wear: 1, wall: 1 },
  [SKU.capexEcallInstallBle]: { wear: 0, wall: 0 },
  [SKU.capexEcallInstallInovonics]: { wear: 0, wall: 0 },
  [SKU.capexEcallTakeover]: { wear: 0, wall: 0 },
};
/** An E-Call item's devices (its own setting, else the default). */
export const coversOf = (p: Pick<Product, 'sku' | 'covers'> | undefined, sku: string) => p?.covers ?? COVER_DEFAULTS[sku] ?? null;

/** Proposal names for built-in items: today's proposal wording, filled in once (a name someone clears stays cleared). */
export const PROPOSAL_NAME_DEFAULTS: Record<string, { display: string; card: string | null }> = {
  'TETON-PLATFORM': { display: 'Resident Monitoring subscription', card: null },
  'ECALL-BLE': { display: 'E-Call', card: null },
  'ECALL-INOVONICS': { display: 'E-Call', card: null },
  'TETON-INSTALL': { display: 'Installation', card: 'Installation' },
  'SENSOR-ADDITIONAL': { display: 'Additional Sensors', card: 'Additional Sensors' },
  'COMMON-AREA-SETUP': { display: 'Common-area setup', card: null },
  'COMMON-AREA-MONTHLY': { display: 'Common-area sensors', card: null },
  'ECALL-BLE-WEARABLE': { display: 'Additional E-Call devices', card: 'Additional E-Call devices' },
  'ECALL-BLE-BUTTON': { display: 'Additional E-Call devices', card: 'Additional E-Call devices' },
  'ECALL-INOVONICS-PENDANT': { display: 'Additional E-Call devices', card: 'Additional E-Call devices' },
  'ECALL-INOVONICS-PULLCORD': { display: 'Additional E-Call devices', card: 'Additional E-Call devices' },
  'CAPEX-BASE': { display: 'Base packages', card: 'Base package' },
  'CAPEX-BASE-ECALL-BLE': { display: 'Base packages + E-Call', card: 'Base package + E-Call' },
  'CAPEX-BASE-ECALL-INOVONICS': { display: 'Base packages + E-Call', card: 'Base package + E-Call' },
  'CAPEX-SENSOR': { display: 'Additional Sensors', card: 'Additional sensors' },
  'CAPEX-SOFTWARE': { display: 'Software & services', card: 'Software & services' },
  'CAPEX-SOFTWARE-UPFRONT': { display: 'Software & services', card: 'Software & services' },
  'CAPEX-ECALL-INSTALL-BLE': { display: 'E-Call infrastructure & installation', card: 'E-Call infrastructure & installation' },
  'CAPEX-ECALL-INSTALL-INOVONICS': { display: 'E-Call infrastructure & installation', card: 'E-Call infrastructure & installation' },
  'CAPEX-ECALL-TAKEOVER-INOVONICS': { display: 'Inovonics takeover', card: 'Inovonics takeover' },
  'CAPEX-ECALL-SOFTWARE': { display: 'E-Call software', card: 'E-Call software' },
  'CAPEX-ECALL-SOFTWARE-UPFRONT': { display: 'E-Call software', card: 'E-Call software' },
  'CAPEX-ECALL-DEVICE': { display: 'E-Call devices', card: 'E-Call devices' },
  'CAPEX-ECALL-BLE-RENEWAL': { display: 'E-Call renewals', card: null },
  'CAPEX-ECALL-INOVONICS-RENEWAL': { display: 'E-Call renewals', card: null },
};
