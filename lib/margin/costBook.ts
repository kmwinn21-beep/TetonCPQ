/**
 * The cost book: what it costs Teton to deliver (internal, never shown to customers). Sixteen inputs, each with its
 * value, where it comes from (measured, a partner's list price, derived, or an assumption) and the basis. Used only by
 * the internal deal margin. No values are built in: an admin enters them, or imports them from the pricing
 * workbook's "Cost analysis" sheet.
 */
import { unzipSync, strFromU8 } from 'fflate';
import { formatMoney, US_MONEY, type MoneyFormat } from '@/lib/money';

export const COST_KEYS = [
  'computeUnit',
  'sensor',
  'freight',
  'installRoom',
  'installSensor',
  'survey',
  'targetInstallRoom',
  'targetInstallSensor',
  'travel',
  'signToInstall',
  'paymentTerms',
  'cloud',
  'support',
  'hwReplaced',
  'removal',
  'hwReusable',
] as const;
export type CostKey = (typeof COST_KEYS)[number];
export type CostSource = 'measured' | 'partner' | 'derived' | 'assumption';
export const COST_SOURCES: Array<[CostSource, string]> = [
  ['measured', 'Measured'],
  ['partner', 'Partner list'],
  ['derived', 'Derived'],
  ['assumption', 'Assumption'],
];
export type CostKind = 'money' | 'pct' | 'months';

export interface CostDef {
  key: CostKey;
  label: string;
  unit: string;
  kind: CostKind;
  group: CostGroup;
  /** Teton's target rate: compared against, not the base case. */
  target?: boolean;
}
export type CostGroup = 'hardware' | 'installation' | 'delivery' | 'running' | 'exit';
export const COST_GROUPS: Array<{ key: CostGroup; label: string; note?: string }> = [
  { key: 'hardware', label: 'Hardware', note: 'per unit, landed' },
  { key: 'installation', label: 'Installation', note: 'partner rates, and Teton’s targets for comparison' },
  { key: 'delivery', label: 'Delivery & timing' },
  { key: 'running', label: 'Running costs', note: 'per bed, each month or over the term' },
  { key: 'exit', label: 'If a community stops' },
];

export const COST_DEFS: CostDef[] = [
  { key: 'computeUnit', label: 'Compute unit (Edge)', unit: 'per unit', kind: 'money', group: 'hardware' },
  { key: 'sensor', label: 'Sensor', unit: 'per sensor', kind: 'money', group: 'hardware' },
  { key: 'freight', label: 'Outbound freight', unit: 'per unit', kind: 'money', group: 'hardware' },
  { key: 'installRoom', label: 'Installation, room with compute unit and first sensor', unit: 'per room', kind: 'money', group: 'installation' },
  { key: 'installSensor', label: 'Installation, each further sensor', unit: 'per sensor', kind: 'money', group: 'installation' },
  { key: 'survey', label: 'Walkthrough and Wi-Fi survey', unit: 'per community', kind: 'money', group: 'installation' },
  { key: 'targetInstallRoom', label: 'Target installation, room with compute unit and first sensor', unit: 'per room', kind: 'money', group: 'installation', target: true },
  { key: 'targetInstallSensor', label: 'Target installation, each further sensor', unit: 'per sensor', kind: 'money', group: 'installation', target: true },
  { key: 'travel', label: 'Teton on-site travel', unit: 'per community', kind: 'money', group: 'delivery' },
  { key: 'signToInstall', label: 'Signing to install complete', unit: 'months', kind: 'months', group: 'delivery' },
  { key: 'paymentTerms', label: 'Payment terms', unit: 'months', kind: 'months', group: 'delivery' },
  { key: 'cloud', label: 'Cloud', unit: 'per bed per month', kind: 'money', group: 'running' },
  { key: 'support', label: 'Support and customer success', unit: 'per bed per month', kind: 'money', group: 'running' },
  { key: 'hwReplaced', label: 'Hardware replaced over the term', unit: 'of hardware cost', kind: 'pct', group: 'running' },
  { key: 'removal', label: 'Removal, if a community stops', unit: 'of installation labour', kind: 'pct', group: 'exit' },
  { key: 'hwReusable', label: 'Hardware reusable after removal', unit: 'of hardware cost', kind: 'pct', group: 'exit' },
];
export const COST_DEF: Record<CostKey, CostDef> = Object.fromEntries(COST_DEFS.map((d) => [d.key, d])) as Record<CostKey, CostDef>;

export interface CostInput {
  /** Percentages are fractions (0.25 = 25%). Null: not entered yet. */
  value: number | null;
  source: CostSource;
  basis: string;
}
export type CostInputs = Record<CostKey, CostInput>;

export const emptyCostInputs = (): CostInputs => Object.fromEntries(COST_KEYS.map((k) => [k, { value: null, source: 'assumption', basis: '' }])) as unknown as CostInputs;

/** Clean anything stored or sent: known keys, numbers ≥ 0 (percentages ≤ 1), a known source, a short basis. */
export function normalizeCostInputs(raw: unknown): CostInputs {
  const x = (raw && typeof raw === 'object' ? raw : {}) as Record<string, Partial<CostInput> | undefined>;
  const out = emptyCostInputs();
  for (const k of COST_KEYS) {
    const r = x[k];
    if (!r || typeof r !== 'object') continue;
    const n = r.value == null || (r.value as unknown) === '' ? null : Number(r.value);
    const v = n == null || !Number.isFinite(n) || n < 0 ? null : COST_DEF[k].kind === 'pct' ? Math.min(1, n) : n;
    out[k] = {
      value: v,
      source: COST_SOURCES.some(([s]) => s === r.source) ? (r.source as CostSource) : 'assumption',
      basis: String(r.basis ?? '').replace(/\s+/g, ' ').trim().slice(0, 300),
    };
  }
  return out;
}

/** Inputs still to enter (the margin needs all of them). */
export const missingCosts = (c: CostInputs): CostKey[] => COST_KEYS.filter((k) => c[k].value == null);
export const costValues = (c: CostInputs): Record<CostKey, number> => Object.fromEntries(COST_KEYS.map((k) => [k, c[k].value ?? 0])) as Record<CostKey, number>;
export const sourceCounts = (c: CostInputs) => {
  const n: Record<CostSource, number> = { measured: 0, partner: 0, derived: 0, assumption: 0 };
  for (const k of COST_KEYS) n[c[k].source]++;
  return n;
};

/** A cost input as text; amounts in the cost book's market format (the US by default). */
export function formatCost(k: CostKey, v: number | null, f: MoneyFormat = US_MONEY): string {
  if (v == null) return '—';
  const d = COST_DEF[k];
  if (d.kind === 'pct') return `${Math.round(v * 1000) / 10}%`;
  if (d.kind === 'months') return `${v} ${v === 1 ? 'month' : 'months'}`;
  return formatMoney(f, v, { cents: 'auto' });
}

// ---------- Import from the pricing workbook ("Cost analysis" sheet: label, value, unit … source in column J) ----------

/** Which input a row's label is (the workbook's wording). */
const LABELS: Array<[RegExp, CostKey]> = [
  [/^target installation,\s*room/i, 'targetInstallRoom'],
  [/^target installation,\s*each/i, 'targetInstallSensor'],
  [/^compute unit/i, 'computeUnit'],
  [/^sensor\b/i, 'sensor'],
  [/^outbound freight/i, 'freight'],
  [/^installation,\s*room/i, 'installRoom'],
  [/^installation,\s*each/i, 'installSensor'],
  [/^walkthrough/i, 'survey'],
  [/on-site travel/i, 'travel'],
  [/^cloud/i, 'cloud'],
  [/^support/i, 'support'],
  [/^hardware replaced/i, 'hwReplaced'],
  [/^signing to install/i, 'signToInstall'],
  [/^payment terms/i, 'paymentTerms'],
  [/^removal/i, 'removal'],
  [/^hardware reusable/i, 'hwReusable'],
];
/** The source, from how the basis text starts. */
export function sourceOf(basis: string): CostSource {
  const b = basis.trim().toLowerCase();
  if (b.startsWith('measured')) return 'measured';
  if (b.startsWith('derived')) return 'derived';
  if (b.startsWith('partner') || b.startsWith('teton’s target') || b.startsWith("teton's target") || b.includes('list price')) return 'partner';
  return 'assumption';
}

const colOf = (ref: string) => ref.replace(/\d+/g, '');
const rowOf = (ref: string) => Number(ref.replace(/\D+/g, ''));
const unxml = (s: string) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** Read the cost inputs from an .xlsx workbook's "Cost analysis" sheet. Returns what it found (and what it didn't). */
export function importCostWorkbook(bytes: Uint8Array): { inputs: Partial<CostInputs>; found: CostKey[]; missing: CostKey[] } {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes);
  } catch {
    throw Object.assign(new Error('That isn’t an Excel workbook (.xlsx)'), { status: 400 });
  }
  const text = (p: string) => (files[p] ? strFromU8(files[p]) : '');
  const wb = text('xl/workbook.xml');
  const rels = text('xl/_rels/workbook.xml.rels');
  const sheet = Array.from(wb.matchAll(/<sheet\b[^>]*\bname="([^"]+)"[^>]*\br:id="([^"]+)"/g)).find((m) => /cost analysis/i.test(unxml(m[1])));
  if (!sheet) throw Object.assign(new Error('No “Cost analysis” sheet in that workbook'), { status: 400 });
  const target = new RegExp(`<Relationship\\b[^>]*\\bId="${sheet[2]}"[^>]*\\bTarget="([^"]+)"`).exec(rels)?.[1] ?? new RegExp(`<Relationship\\b[^>]*\\bTarget="([^"]+)"[^>]*\\bId="${sheet[2]}"`).exec(rels)?.[1];
  if (!target) throw Object.assign(new Error('The “Cost analysis” sheet couldn’t be read'), { status: 400 });
  const path = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  const shared = Array.from(text('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)).map((m) => unxml(Array.from(m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)).map((t) => t[1]).join('')));
  const cells = new Map<string, string>();
  for (const m of text(path).matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const ref = /\br="([A-Z]+\d+)"/.exec(m[1])?.[1];
    if (!ref || !m[2]) continue;
    const t = /\bt="([^"]+)"/.exec(m[1])?.[1];
    const v = /<v>([\s\S]*?)<\/v>/.exec(m[2])?.[1];
    const is = /<is>([\s\S]*?)<\/is>/.exec(m[2])?.[1];
    const val = t === 's' && v != null ? shared[Number(v)] ?? '' : t === 'inlineStr' && is ? unxml(Array.from(is.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)).map((x) => x[1]).join('')) : v != null ? unxml(v) : '';
    cells.set(ref, val);
  }
  // Rows: label in B, value in C, basis in J (the inputs block, above the "Cost to deliver" table).
  const inputs: Partial<CostInputs> = {};
  const rows = Array.from(new Set(Array.from(cells.keys()).filter((r) => colOf(r) === 'B').map(rowOf))).sort((a, b) => a - b);
  for (const r of rows) {
    const label = cells.get(`B${r}`) ?? '';
    if (/^cost to deliver\s*$/i.test(label.trim())) break;
    const key = LABELS.find(([re]) => re.test(label))?.[1];
    if (!key || inputs[key]) continue;
    const value = Number(cells.get(`C${r}`));
    if (!Number.isFinite(value)) continue;
    const basis = (cells.get(`J${r}`) ?? '').trim();
    inputs[key] = { value, source: sourceOf(basis), basis: basis.slice(0, 300) };
  }
  const found = COST_KEYS.filter((k) => inputs[k]);
  return { inputs, found, missing: COST_KEYS.filter((k) => !inputs[k]) };
}
