/**
 * ROI defaults per market: the money figures a new deal's business case starts from (night-shift wage, cost per
 * hospitalization, rent, …), in the market's currency. Rates and ratios (occupancy, falls per resident, staffing
 * ratios) are the same everywhere and stay on the deal's own defaults. Pure, safe in the browser.
 */
import { DEFAULT_CLIENT } from '@/lib/model/defaults';
import type { QuoteDraft } from '@/lib/quote/draft';

export type RoiKey =
  | 'avgRent'
  | 'careRevenuePerResident'
  | 'locGapUpliftPerTierStep'
  | 'costPerHospitalization'
  | 'nightHourlyWage'
  | 'supportiveTechSpendPerResident'
  | 'reimbursementPerOccupiedUnitMonth';

export interface RoiField {
  key: RoiKey;
  label: string;
  /** Shown after the amount. */
  unit: string;
  /** Where it lives on a deal. */
  on: 'client' | 'cfo';
}

export const ROI_FIELDS: RoiField[] = [
  { key: 'nightHourlyWage', label: 'Hourly wage, night staff', unit: '/ hr', on: 'client' },
  { key: 'costPerHospitalization', label: 'Cost per hospitalization', unit: '', on: 'client' },
  { key: 'avgRent', label: 'Avg rent', unit: '/ resident / mo', on: 'client' },
  { key: 'careRevenuePerResident', label: 'Care revenue', unit: '/ resident / mo', on: 'client' },
  { key: 'locGapUpliftPerTierStep', label: 'Level-of-care uplift per tier step', unit: '/ resident / mo', on: 'client' },
  { key: 'supportiveTechSpendPerResident', label: 'Supportive tech spend', unit: '/ resident / yr', on: 'client' },
  { key: 'reimbursementPerOccupiedUnitMonth', label: 'Reimbursement', unit: '/ occupied unit / mo', on: 'cfo' },
];
export const ROI_KEYS = ROI_FIELDS.map((f) => f.key);

export type RoiDefaults = Record<RoiKey, number>;

/** The US figures (what every deal used before markets had their own). */
export const US_ROI: RoiDefaults = {
  avgRent: DEFAULT_CLIENT.avgRent,
  careRevenuePerResident: DEFAULT_CLIENT.careRevenuePerResident,
  locGapUpliftPerTierStep: DEFAULT_CLIENT.locGapUpliftPerTierStep,
  costPerHospitalization: DEFAULT_CLIENT.costPerHospitalization,
  nightHourlyWage: DEFAULT_CLIENT.nightHourlyWage,
  supportiveTechSpendPerResident: DEFAULT_CLIENT.supportiveTechSpendPerResident,
  reimbursementPerOccupiedUnitMonth: 86,
};

/** Clean what's sent: every key, a number from 0 up (null when anything is missing or wrong). */
export function parseRoi(raw: unknown): RoiDefaults | null {
  if (!raw || typeof raw !== 'object') return null;
  const x = raw as Record<string, unknown>;
  const out = {} as RoiDefaults;
  for (const k of ROI_KEYS) {
    const t = typeof x[k] === 'string' ? String(x[k]).trim() : null;
    if (t === '') return null;
    const v = t != null ? Number(t.replace(',', '.')) : x[k];
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1e9) return null;
    out[k] = Math.round(v * 100) / 100;
  }
  return out;
}

/** A starting point: the US figures at the market's rate (whole numbers; someone still has to check them). */
export const convertRoi = (rate: number, us: RoiDefaults = US_ROI): RoiDefaults =>
  Object.fromEntries(ROI_KEYS.map((k) => [k, Math.round(us[k] * rate)])) as RoiDefaults;

/** Put a market's ROI figures on a deal's draft (its ROI money inputs start from them). */
export function applyRoiDefaults(d: QuoteDraft, roi: RoiDefaults): QuoteDraft {
  for (const f of ROI_FIELDS) {
    if (f.on === 'cfo') d.cfo = { ...d.cfo, [f.key]: roi[f.key] };
    else d.client = { ...d.client, [f.key]: roi[f.key] };
  }
  // The derived revenue per resident would mix currencies: it follows rent + care again.
  d.client = { ...d.client, avgRevenuePerResidentOverride: null };
  return d;
}
