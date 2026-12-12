/**
 * What changed between two quote versions, in words a rep can read out:
 * "Platform rate: $99 → $89", "Added community: Riverside (120 beds)".
 * Pure; works on any two QuoteDrafts.
 */
import { planChanges } from './implementationPlan';
import { normalizeTerms, termsChanges } from './terms';
import { resourcesChanges } from './resources';
import { BED_KEYS, bedsOf, productsOf, type DraftCommunity, type QuoteDraft } from './draft';
import { lineupOf, sameLineup } from '@/lib/pricing/lineup';
import { roiTagChanges } from './roiTags';
import { USD, type Money } from '@/lib/money';

export type Fmt = 'usd' | 'pct' | 'num' | 'bool' | 'text' | 'mult' | 'products';

export interface Change {
  group: string;
  label: string;
  from: string;
  to: string;
}

type Field = { label: string; fmt: Fmt };

/** Labels for every draft field worth reporting. Anything not listed is reported by its path. */
const PRODUCT_LABEL: Record<string, string> = { subscription: 'Subscription', ecall: 'E-Call', capex: 'Equipment purchase', snf: 'Skilled nursing', sensor: 'Additional sensors', commonArea: 'Common areas', finish: 'Concealed finish' };

const FIELDS: Record<string, Field> = {
  customerName: { label: 'Customer name', fmt: 'text' },
  roiCase: { label: 'ROI case', fmt: 'text' },
  presentation: { label: 'Proposal shows', fmt: 'text' },
  products: { label: 'Products', fmt: 'products' },
  extraCores: { label: 'Other core products', fmt: 'text' },
  customizeCaseMetrics: { label: 'Customize case metrics', fmt: 'bool' },
  'components.careRevenueRecapture': { label: 'Care Revenue Recapture', fmt: 'bool' },
  'components.fallsHospitalization': { label: 'Falls → Hospitalization', fmt: 'bool' },
  'components.fallsDischarge': { label: 'Falls → Discharge', fmt: 'bool' },
  'components.staffingAlignment': { label: 'Staffing Alignment', fmt: 'bool' },
  'components.moveInImpact': { label: 'Move-in Impact', fmt: 'bool' },
  'components.techReplacement': { label: 'Tech Replacement', fmt: 'bool' },
  'valuation.capRate': { label: 'Cap rate', fmt: 'pct' },
  'valuation.operatingMargin': { label: 'Operating margin', fmt: 'pct' },
  monthsUntilCocNoticed: { label: 'Months until change of condition noticed', fmt: 'num' },
  'client.occupancy': { label: 'Occupancy', fmt: 'pct' },
  'client.avgRent': { label: 'Avg rent', fmt: 'usd' },
  'client.careRevenuePerResident': { label: 'Care revenue / resident / mo', fmt: 'usd' },
  'client.locGapUpliftPerTierStep': { label: 'LOC gap uplift per tier step', fmt: 'usd' },
  'client.moveInRatePerMonth': { label: 'Move-ins per month', fmt: 'pct' },
  'client.yr1RevenueMonthsPerMoveIn': { label: 'Yr-1 revenue months per move-in', fmt: 'num' },
  'client.avgRevenuePerResidentOverride': { label: 'Avg revenue / resident (override)', fmt: 'usd' },
  'client.fallsPerResidentYear': { label: 'Falls per resident per year', fmt: 'num' },
  'client.pctFallsHospitalization': { label: '% falls → hospitalization', fmt: 'pct' },
  'client.costPerHospitalization': { label: 'Cost per hospitalization', fmt: 'usd' },
  'client.pctFallsDischarge': { label: '% falls → discharge', fmt: 'pct' },
  'client.losIncreaseMonths': { label: 'LOS increase (months)', fmt: 'num' },
  'client.nightResidentToStaffRatio': { label: 'Residents per night staff', fmt: 'num' },
  'client.nightShiftHours': { label: 'Night shift hours', fmt: 'num' },
  'client.nightHourlyWage': { label: 'Night staff hourly wage', fmt: 'usd' },
  'client.newNightResidentToStaffRatio': { label: 'New night staffing ratio', fmt: 'num' },
  'client.supportiveTechSpendPerResident': { label: 'Supportive tech spend / resident', fmt: 'usd' },
  'cfo.annualDiscountRate': { label: 'Annual discount rate', fmt: 'pct' },
  'cfo.portfolioUnitsOverride': { label: 'Total portfolio units', fmt: 'num' },
  'cfo.reimbursementPerOccupiedUnitMonth': { label: 'Reimbursement per occupied unit', fmt: 'usd' },
  'schedule.withPilot': { label: 'Start with a pilot', fmt: 'bool' },
  'schedule.pilotLengthMonths': { label: 'Pilot length (months)', fmt: 'num' },
  'schedule.roiStartDelayMonths': { label: 'ROI start delay (months)', fmt: 'num' },
  'schedule.rampMonths': { label: 'Time to full ROI (months)', fmt: 'num' },
  'schedule.horizonMonths': { label: 'Model horizon (months)', fmt: 'num' },
  'schedule.includeReimbursement': { label: 'Include reimbursement', fmt: 'bool' },
  'implementation.desiredGoLive': { label: 'Desired go-live', fmt: 'text' },
  'implementation.communicationWeeks': { label: 'Communication (weeks)', fmt: 'num' },
  'implementation.installationWeeks': { label: 'Installation (weeks)', fmt: 'num' },
  'implementation.baselineWeeks': { label: 'Baseline (weeks)', fmt: 'num' },
  'implementation.onboardingDays': { label: 'Onboarding (days)', fmt: 'num' },
  'commercial.platformRate': { label: 'Platform rate / bed / mo', fmt: 'usd' },
  'commercial.pilotRate': { label: 'Pilot rate / bed / mo', fmt: 'usd' },
  'commercial.ecall': { label: 'E-Call', fmt: 'text' },
  'commercial.ecallRate': { label: 'E-Call rate / mo (per bed or device set)', fmt: 'usd' },
  'commercial.ecallBilling': { label: 'E-Call pricing (room / device)', fmt: 'text' },
  'commercial.ecallDevices.bleWearable': { label: 'Bluetooth wearable', fmt: 'usd' },
  'commercial.ecallDevices.bleButton': { label: 'Bluetooth wall button', fmt: 'usd' },
  'commercial.ecallDevices.inoPendant': { label: 'Inovonics pendant', fmt: 'usd' },
  'commercial.ecallDevices.inoPullcord': { label: 'Inovonics pull-cord', fmt: 'usd' },
  'commercial.capex.ecallExisting': { label: 'Existing Inovonics system (takeover)', fmt: 'text' },
  'commercial.capex.ecallTakeover': { label: 'Equipment: Inovonics takeover / room', fmt: 'usd' },
  'commercial.ecallCompare': { label: 'Compare Bluetooth and Inovonics', fmt: 'bool' },
  'commercial.ecallCompareRate': { label: 'Comparison E-Call rate / bed / mo', fmt: 'usd' },
  'commercial.ecallPilotRate': { label: 'E-Call during pilot', fmt: 'usd' },
  'commercial.installRate': { label: 'Install / bed', fmt: 'usd' },
  'commercial.installCreditPct': { label: 'Install credit on pilot sites', fmt: 'pct' },
  'commercial.installCreditCustom': { label: 'Custom install credit', fmt: 'bool' },
  'commercial.installCreditCustomPct': { label: 'Custom install credit %', fmt: 'pct' },
  'commercial.ecallInstallRate': { label: 'E-Call installation / bed (E-Call only)', fmt: 'usd' },
  'commercial.capex.ecallOnlyPrice': { label: 'Equipment: E-Call only / bed', fmt: 'usd' },
  'commercial.capex.ecallInstallBle': { label: 'Equipment: E-Call only / bed (Bluetooth)', fmt: 'usd' },
  'commercial.capex.ecallInstallInovonics': { label: 'Equipment: E-Call only / bed (Inovonics)', fmt: 'usd' },
  'commercial.capex.ecallSoftware': { label: 'E-Call software / bed / mo', fmt: 'usd' },
  'commercial.installClawback': { label: 'Install credit clawback', fmt: 'bool' },
  'commercial.sensorCreditPct': { label: 'Credit on additional sensors', fmt: 'pct' },
  'commercial.sensorCreditSame': { label: 'Sensor credit same as installation', fmt: 'bool' },
  'commercial.installCreditSplit': { label: 'Separate after-pilot install credit', fmt: 'bool' },
  'commercial.installCreditAfterPct': { label: 'Install credit after the pilot converts', fmt: 'pct' },
  'commercial.installCreditAfterCustom': { label: 'Custom after-pilot install credit', fmt: 'bool' },
  'commercial.installCreditAfterCustomPct': { label: 'Custom after-pilot install credit %', fmt: 'pct' },
  'commercial.sensorCreditSplit': { label: 'Separate after-pilot sensor credit', fmt: 'bool' },
  'commercial.sensorCreditAfterPct': { label: 'Sensor credit after the pilot converts', fmt: 'pct' },
  'commercial.sensorCreditAfterSame': { label: 'After-pilot sensor credit same as installation', fmt: 'bool' },
  'commercial.sensorCreditAfterCustom': { label: 'Custom after-pilot sensor credit', fmt: 'bool' },
  'commercial.sensorCreditAfterCustomPct': { label: 'Custom after-pilot sensor credit %', fmt: 'pct' },
  'commercial.capex.sensorConversionCredit': { label: 'Equipment: conversion credit per additional sensor', fmt: 'usd' },
  'commercial.sensorCreditCustom': { label: 'Custom sensor credit', fmt: 'bool' },
  'commercial.sensorCreditCustomPct': { label: 'Custom sensor credit %', fmt: 'pct' },
  'commercial.specialRate': { label: 'Intro rate / bed / mo', fmt: 'usd' },
  'commercial.specialTermMonths': { label: 'Intro term (months)', fmt: 'num' },
  'commercial.fullFacilityMultiplier': { label: 'Full-facility multiplier', fmt: 'mult' },
  'commercial.sensorPrice': { label: 'Additional sensor price', fmt: 'usd' },
  'commercial.snfRate': { label: 'Skilled nursing rate / bed / mo', fmt: 'usd' },
  'commercial.snfPilotRate': { label: 'Skilled nursing pilot rate / bed / mo', fmt: 'usd' },
  'commercial.bundleDiscount.ble': { label: 'Bundle discount (Bluetooth) / bed / mo', fmt: 'usd' },
  'commercial.bundleDiscount.inovonics': { label: 'Bundle discount (Inovonics) / bed / mo', fmt: 'usd' },
  'commercial.commonArea.setup': { label: 'Common area setup / sensor', fmt: 'usd' },
  'commercial.commonArea.monthly': { label: 'Common area / sensor / mo', fmt: 'usd' },
  'commercial.capex.softwareBilling': { label: 'Equipment: software billing (monthly / upfront)', fmt: 'text' },
  'commercial.capex.softwareUpfront': { label: 'Equipment: software & services upfront / bed', fmt: 'usd' },
  'commercial.capex.ecallSoftwareUpfront': { label: 'E-Call software upfront / bed', fmt: 'usd' },
  'commercial.finish.concealed': { label: 'Concealed finish offered', fmt: 'bool' },
  'commercial.finish.low': { label: 'Concealed finish, low / room', fmt: 'usd' },
  'commercial.finish.high': { label: 'Concealed finish, high / room', fmt: 'usd' },
  'commercial.finish.credit': { label: 'Standard installation credit / room', fmt: 'usd' },
  'commercial.capex.basePrice': { label: 'Equipment: base package / bed', fmt: 'usd' },
  'commercial.capex.bleBasePrice': { label: 'Equipment: with E-Call / bed', fmt: 'usd' },
  'commercial.capex.inovonicsBasePrice': { label: 'Equipment: with Inovonics E-Call / bed', fmt: 'usd' },
  'commercial.capex.sensorPrice': { label: 'Equipment: additional sensor', fmt: 'usd' },
  'commercial.capex.softwareRate': { label: 'Equipment: software & services / bed / mo', fmt: 'usd' },
  'commercial.capex.bleRenewal': { label: 'Equipment: E-Call renewal / bed', fmt: 'usd' },
  'commercial.capex.inovonicsRenewal': { label: 'Equipment: Inovonics renewal / bed', fmt: 'usd' },
  'commercial.capex.conversionCredit': { label: 'Equipment: conversion credit', fmt: 'usd' },
};

const GROUP: Record<string, string> = {
  commercial: 'Pricing',
  presentation: 'Pricing',
  schedule: 'ROI Setup',
  implementation: 'Implementation',
  implementationPlan: 'Implementation',
  client: 'Client assumptions',
  cfo: 'CFO inputs',
  valuation: 'Valuation',
  components: 'ROI Setup',
  roiCase: 'ROI Setup',
  customizeCaseMetrics: 'Improvement metrics',
  caseMetrics: 'Improvement metrics',
  monthsUntilCocNoticed: 'Valuation',
  customerName: 'Deal',
};

// Products are compared per care type below (the community-wide monitoring / E-Call flags follow them).
const COMMUNITY_FIELDS: Record<keyof Omit<DraftCommunity, 'id' | 'beds' | 'roomTypes' | 'commonAreas' | 'products' | 'monitoring' | 'ecall' | 'commonAreaOff'>, Field> = {
  name: { label: 'Name', fmt: 'text' },
  city: { label: 'City', fmt: 'text' },
  market: { label: 'State', fmt: 'text' },
  ilBeds: { label: 'IL beds', fmt: 'num' },
  alBeds: { label: 'AL beds', fmt: 'num' },
  mcBeds: { label: 'MC beds', fmt: 'num' },
  snfBeds: { label: 'SNF beds', fmt: 'num' },
  coverage: { label: 'Coverage', fmt: 'text' },
  pilot: { label: 'Pilot', fmt: 'bool' },
  pilotUnits: { label: 'Pilot units', fmt: 'num' },
  occupancy: { label: 'Occupancy', fmt: 'pct' },
  goLiveMonth: { label: 'Go-live month', fmt: 'text' },
  roiDelayMonths: { label: 'ROI delay (months)', fmt: 'num' },
  commonAreaSensors: { label: 'Common-area sensors', fmt: 'num' },
  commonAreaSensorsExtra: { label: 'Extra common-area sensors', fmt: 'num' },
  additionalSensors: { label: 'Additional sensors', fmt: 'num' },
  sensorAllowancePct: { label: 'Sensor allowance', fmt: 'pct' },
  pendantAllowancePct: { label: 'Pendant / pull-cord contingency', fmt: 'pct' },
};

const TEXT: Record<string, string> = {
  rooms_only: 'Rooms only',
  full_facility: 'Full facility',
  none: 'None',
  ble: 'Bluetooth',
  inovonics: 'Inovonics',
  opex: 'Subscription',
  capex: 'Equipment purchase',
  both: 'Both',
  stretch: 'Stretch',
  target: 'Target',
  base: 'Base',
  underperforming: 'Underperforming',
};

export function fmtValue(v: unknown, fmt: Fmt, money: Money = USD): string {
  if (v === null || v === undefined || v === '') return fmt === 'bool' ? 'No' : '—';
  switch (fmt) {
    case 'usd':
      return money(Number(v), { cents: 'upto' });
    case 'pct':
      return `${Number((Number(v) * 100).toFixed(2))}%`;
    case 'bool':
      return v ? 'Yes' : 'No';
    case 'mult':
      return `${v}×`;
    case 'products':
      return Array.isArray(v) && v.length ? v.map((x) => PRODUCT_LABEL[String(x)] ?? String(x)).join(', ') : '—';
    case 'num':
      return Number(v).toLocaleString('en-US', { maximumFractionDigits: 2 });
    default:
      return TEXT[String(v)] ?? String(v);
  }
}

function leaves(obj: unknown, prefix = ''): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
    for (const [k, v] of Object.entries(obj)) {
      const p = prefix ? `${prefix}.${k}` : k;
      if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(out, leaves(v, p));
      else out[p] = v;
    }
  }
  return out;
}

// An unset switch is the same as one that's off.
const same = (a: unknown, b: unknown) =>
  (a ?? null) === (b ?? null) ||
  (a === false && b == null) ||
  (b === false && a == null) ||
  (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) < 1e-9) ||
  // Lists (e.g. the deal's products) compare by what's in them, not by identity.
  (Array.isArray(a) && Array.isArray(b) && JSON.stringify(a) === JSON.stringify(b));

const CASE_LABEL: Record<string, string> = { stretch: 'Stretch', target: 'Target', base: 'Base', underperforming: 'Underperforming' };
const METRIC_LABEL: Record<string, string> = {
  fallReduction: 'fall reduction',
  locGapIdentifiedPerMonth: 'LOC gaps identified / mo',
  moveInUplift: 'move-in uplift',
  staffingAlignment: 'staffing alignment',
  techReplacement: 'tech replacement',
};

/** Changes from `before` to `after`. Communities are matched by their id, so a rename is a change, not a remove + add. */
export function diffDrafts(before: QuoteDraft, after: QuoteDraft, money: Money = USD): Change[] {
  const changes: Change[] = [];
  // (Proposal names are a saved version's snapshot of the price book, not an input: never a change.)
  const { communities: ca, implementationPlan: pa, terms: _ta, nextSteps: _na, resources: xa, lineup: lla, names: _nma, roiTags: rta, roiCustom: _rca, ...ra } = before;
  const { communities: cb, implementationPlan: pb, terms: _tb, nextSteps: _nb, resources: xb, lineup: llb, names: _nmb, roiTags: rtb, roiCustom: _rcb, ...rb } = after;
  // ROI component tags: one line per component and field (deal-only options alone aren't a change).
  for (const c of roiTagChanges(rta, rtb)) changes.push({ group: 'ROI Setup', ...c });

  // The core products line-up: one line (its version in the price book), not every item in it.
  const la0 = lineupOf({ lineup: lla });
  const lb0 = lineupOf({ lineup: llb });
  if (!sameLineup(la0, lb0)) changes.push({ group: 'Pricing', label: 'Core products (price book)', from: la0.version ? `version ${la0.version}` : 'standard', to: lb0.version ? `version ${lb0.version}` : 'standard' });

  // Implementation stages are compared as a plan (stages can be added, removed and reordered).

  const la = leaves(ra);
  const lb = leaves(rb);
  for (const path of Array.from(new Set([...Object.keys(la), ...Object.keys(lb)]))) {
    if (same(la[path], lb[path])) continue;
    const top = path.split('.')[0];
    let label: string;
    let fmt: Fmt;
    if (top === 'caseMetrics') {
      const [, c, m] = path.split('.');
      label = `${CASE_LABEL[c] ?? c} ${METRIC_LABEL[m] ?? m}`;
      fmt = 'pct';
    } else if (path.startsWith('commercial.pilotPrices.') || path.startsWith('commercial.pilotCredits.')) {
      // A generic item's pilot price or credit (blank = the price book's).
      const credit = path.startsWith('commercial.pilotCredits.');
      const sku = path.split('.').slice(2).join('.');
      const spec = [lb0, la0].flatMap((l) => l.cores.flatMap((c) => [...c.sides.subscription.items, ...c.sides.capex.items])).find((e) => e.sku === sku && e.item)?.item;
      const v = (x: unknown) => (x == null ? 'price book' : fmtValue(x, credit ? 'pct' : 'usd', money));
      changes.push({ group: 'Pricing', label: `${spec?.name ?? sku} ${credit ? 'pilot credit' : 'pilot price'}`, from: v(la[path]), to: v(lb[path]) });
      continue;
    } else if (path.startsWith('commercial.items.')) {
      // A generic item's deal price: named from the line-up (blank = its list price).
      const sku = path.slice('commercial.items.'.length);
      const spec = [lb0, la0].flatMap((l) => l.cores.flatMap((c) => [...c.sides.subscription.items, ...c.sides.capex.items])).find((e) => e.sku === sku && e.item)?.item;
      const v = (x: unknown) => (x == null ? `list (${fmtValue(spec?.list ?? null, 'usd', money)})` : fmtValue(x, 'usd', money));
      changes.push({ group: 'Pricing', label: `${spec?.name ?? sku} price`, from: v(la[path]), to: v(lb[path]) });
      continue;
    } else {
      const f = FIELDS[path] ?? { label: path, fmt: 'text' as Fmt };
      label = f.label;
      fmt = f.fmt;
    }
    changes.push({ group: GROUP[top] ?? 'Other', label, from: fmtValue(la[path], fmt, money), to: fmtValue(lb[path], fmt, money) });
  }

  const byId = (cs: DraftCommunity[]) => new Map(cs.map((c) => [c.id, c]));
  const ma = byId(ca ?? []);
  const mb = byId(cb ?? []);
  const units = (c: DraftCommunity) => bedsOf(c);
  for (const c of ca ?? []) {
    if (!mb.has(c.id)) changes.push({ group: 'Communities', label: `Removed ${c.name || 'community'}`, from: `${units(c)} beds`, to: '—' });
  }
  for (const c of cb ?? []) {
    const prev = ma.get(c.id);
    if (!prev) {
      changes.push({ group: 'Communities', label: `Added ${c.name || 'community'}`, from: '—', to: `${units(c)} beds${c.pilot ? ', pilot' : ''}` });
      continue;
    }
    for (const [k, f] of Object.entries(COMMUNITY_FIELDS) as Array<[keyof typeof COMMUNITY_FIELDS, Field]>) {
      if (!same(prev[k], c[k])) changes.push({ group: 'Communities', label: `${c.name || prev.name}: ${f.label}`, from: fmtValue(prev[k], f.fmt, money), to: fmtValue(c[k], f.fmt, money) });
    }
    const pp = productsOf(prev);
    const cp = productsOf(c);
    for (const k of BED_KEYS) {
      if (pp[k].monitoring !== cp[k].monitoring) changes.push({ group: 'Communities', label: `${c.name || prev.name}: ${k.toUpperCase()} Resident Monitoring`, from: fmtValue(pp[k].monitoring, 'bool', money), to: fmtValue(cp[k].monitoring, 'bool', money) });
      if (pp[k].ecall !== cp[k].ecall) changes.push({ group: 'Communities', label: `${c.name || prev.name}: ${k.toUpperCase()} E-Call`, from: fmtValue(pp[k].ecall, 'bool', money), to: fmtValue(cp[k].ecall, 'bool', money) });
    }
    if (JSON.stringify(prev.roomTypes ?? []) !== JSON.stringify(c.roomTypes ?? [])) {
      const n = (x: typeof c) => (x.roomTypes ?? []).length;
      changes.push({ group: 'Communities', label: `${c.name || prev.name}: Room types`, from: `${n(prev)} types`, to: `${n(c)} types` });
    }
    if (JSON.stringify(prev.commonAreas ?? []) !== JSON.stringify(c.commonAreas ?? [])) {
      const n = (x: typeof c) => (x.commonAreas ?? []).reduce((s, a) => s + a.count, 0);
      const t = (x: typeof c) => (x.commonAreas ?? []).filter((a) => a.mark).length;
      const say = (x: typeof c) => `${n(x)} area${n(x) === 1 ? '' : 's'}${t(x) ? ` (${t(x)} on the floor plans)` : ''}`;
      if (say(prev) !== say(c)) changes.push({ group: 'Communities', label: `${c.name || prev.name}: Common areas`, from: say(prev), to: say(c) });
      else changes.push({ group: 'Communities', label: `${c.name || prev.name}: Common areas`, from: '', to: 'edited' });
    }
  }
  // Stages and terms are lists: described item by item.
  for (const c of planChanges(pa, pb)) changes.push({ group: 'Implementation', label: 'Implementation stages', from: '', to: c });
  // Only edits to the terms themselves (a pricing change that adds a standard term isn't one).
  if (JSON.stringify(normalizeTerms(_ta)) !== JSON.stringify(normalizeTerms(_tb)))
    for (const c of termsChanges(before, after)) changes.push({ group: 'Terms / Notes', label: 'Terms / Notes', from: '', to: c });
  if (JSON.stringify(normalizeTerms(_na, 'nextSteps')) !== JSON.stringify(normalizeTerms(_nb, 'nextSteps')))
    for (const c of termsChanges(before, after, 'nextSteps')) changes.push({ group: 'Terms / Notes', label: 'Next steps', from: '', to: c });
  for (const c of resourcesChanges(xa, xb, pb)) changes.push({ group: 'Resource allocation', label: 'Estimated resource allocation', from: '', to: c });
  const order = ['Deal', 'Pricing', 'Communities', 'Implementation', 'Resource allocation', 'Terms / Notes', 'ROI Setup', 'ROI Assumptions', 'Improvement metrics', 'Client assumptions', 'CFO inputs', 'Valuation', 'Other'];
  return changes.sort((x, y) => order.indexOf(x.group) - order.indexOf(y.group));
}

/** One line per change: "Rate per bed / month: $99 → $89", or the change itself for list items. */
export const changeLines = (cs: Change[]) => cs.map((c) => (c.from ? `${c.label}: ${c.from} → ${c.to}` : c.to || c.label));
