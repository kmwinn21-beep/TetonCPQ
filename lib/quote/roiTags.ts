/**
 * ROI component tags: for each ROI component in ROI Setup (the benefits the proposal shows), the departments it
 * impacts and its ROI type. The standard options are fixed; custom ones are either saved for everyone
 * (roi_tag_options) or kept on one deal (draft.roiCustom).
 *
 * Tags used to sit on four ROI Assumptions groups (revenue, movein, falls, staffing). Drafts saved then still carry
 * those keys; they're read as the components each group fed (see LEGACY_GROUPS) until the draft is saved again.
 */

export const ROI_COMPONENTS = [
  { key: 'careRevenueRecapture', title: 'Care Revenue Recapture' },
  { key: 'fallsHospitalization', title: 'Falls → Hospitalization' },
  { key: 'fallsDischarge', title: 'Falls → Discharge' },
  { key: 'staffingAlignment', title: 'Staffing Alignment' },
  { key: 'moveInImpact', title: 'Move-in Impact' },
  { key: 'techReplacement', title: 'Tech Replacement' },
] as const;
export type RoiComponentKey = (typeof ROI_COMPONENTS)[number]['key'];
export const ROI_COMPONENT_KEYS = ROI_COMPONENTS.map((g) => g.key) as RoiComponentKey[];
export const componentTitle = (k: RoiComponentKey) => ROI_COMPONENTS.find((c) => c.key === k)?.title ?? k;

/** The old Assumptions groups and the components each one's tags carry over to. */
export const LEGACY_GROUPS: Record<string, RoiComponentKey[]> = {
  revenue: ['careRevenueRecapture', 'fallsDischarge'],
  movein: ['moveInImpact'],
  falls: ['fallsHospitalization'],
  staffing: ['staffingAlignment'],
};

export const STD_DEPARTMENTS = ['Revenue', 'Sales', 'Clinical', 'Operations', 'Staffing', 'Corporate', 'Finance'] as const;
export const STD_ROI_TYPES = ['Cost Savings', 'Cost Avoidance', 'Revenue Growth', 'Risk Mitigation'] as const;
export const ROI_TYPE_HINT: Record<string, string> = {
  'Cost Savings': 'Costs that go down in the budget',
  'Cost Avoidance': 'Costs that would have happened and don’t',
  'Revenue Growth': 'New or recovered revenue',
  'Risk Mitigation': 'Lower chance of a costly event',
};

export type TagKind = 'dept' | 'type';
export type RoiTag = { depts: string[]; type: string | null };
export type RoiTags = Partial<Record<RoiComponentKey, RoiTag>>;
/** Options made for one deal only. */
export type RoiCustom = { depts: string[]; types: string[] };

/** Suggested tags each component starts with (the rep can change them per deal). */
export const DEFAULT_ROI_TAGS: Record<RoiComponentKey, RoiTag> = {
  careRevenueRecapture: { depts: ['Revenue', 'Clinical'], type: 'Revenue Growth' },
  fallsHospitalization: { depts: ['Clinical', 'Operations'], type: 'Cost Avoidance' },
  fallsDischarge: { depts: ['Clinical', 'Revenue'], type: 'Revenue Growth' },
  staffingAlignment: { depts: ['Staffing', 'Operations'], type: 'Cost Savings' },
  moveInImpact: { depts: ['Sales', 'Revenue'], type: 'Revenue Growth' },
  techReplacement: { depts: ['Operations', 'Finance'], type: 'Cost Savings' },
};

export const roiTagOf = (tags: RoiTags | undefined, key: RoiComponentKey): RoiTag => tags?.[key] ?? DEFAULT_ROI_TAGS[key];

export const MAX_NAME = 40;
const MAX_DEPTS = 12;
const MAX_CUSTOM = 30;

/** A typed option name, tidied: single spaces, no ends, at most 40 characters. Empty = not usable. */
export const cleanTagName = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME);

/** The existing option with this name, ignoring case ("finance" → "Finance"), if any. */
export function findOption(name: string, lists: ReadonlyArray<ReadonlyArray<string>>): string | null {
  const n = cleanTagName(name).toLowerCase();
  if (!n) return null;
  for (const l of lists) for (const o of l) if (o.toLowerCase() === n) return o;
  return null;
}

const uniqNames = (raw: unknown, max: number): string[] => {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const x of raw) {
    const n = cleanTagName(x);
    if (n && !out.some((o) => o.toLowerCase() === n.toLowerCase())) out.push(n);
    if (out.length >= max) break;
  }
  return out;
};

const cleanTag = (t: unknown): RoiTag | null => {
  if (!t || typeof t !== 'object' || Array.isArray(t)) return null;
  const { depts, type } = t as { depts?: unknown; type?: unknown };
  return { depts: uniqNames(depts, MAX_DEPTS), type: cleanTagName(type) || null };
};

/** Keeps saved tags well-formed: known components only, names tidied, no duplicates. Tags saved on the old
 *  Assumptions groups move to the components each group fed, unless that component has its own. */
export function sanitizeRoiTags(raw: unknown): RoiTags | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const out: RoiTags = {};
  for (const k of ROI_COMPONENT_KEYS) {
    const t = cleanTag(r[k]);
    if (t) out[k] = t;
  }
  for (const [g, comps] of Object.entries(LEGACY_GROUPS)) {
    const t = cleanTag(r[g]);
    if (t) for (const k of comps) out[k] ??= { depts: [...t.depts], type: t.type };
  }
  return Object.keys(out).length ? out : undefined;
}

export function sanitizeRoiCustom(raw: unknown): RoiCustom | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const r = raw as { depts?: unknown; types?: unknown };
  const out = { depts: uniqNames(r.depts, MAX_CUSTOM), types: uniqNames(r.types, MAX_CUSTOM) };
  return out.depts.length || out.types.length ? out : undefined;
}

/** Colour of an ROI type's tag: the four standard types have their own; custom ones are neutral. */
export function roiTypeLook(type: string): { ink: string; tint: string } {
  switch (type) {
    case 'Cost Savings': return { ink: '#1E7A4C', tint: '#E6F4EC' };
    case 'Cost Avoidance': return { ink: '#0E7470', tint: '#E0F3F1' };
    case 'Revenue Growth': return { ink: '#5B47C2', tint: '#EFEAFC' };
    case 'Risk Mitigation': return { ink: '#8A5A0E', tint: '#FBEFD9' };
    default: return { ink: '#4E5562', tint: '#EFEDE8' };
  }
}

/** Version History lines for tag changes, e.g. "Falls → Hospitalization: ROI type: Cost Avoidance → Risk Mitigation". */
export function roiTagChanges(a: RoiTags | undefined, b: RoiTags | undefined): Array<{ label: string; from: string; to: string }> {
  const out: Array<{ label: string; from: string; to: string }> = [];
  a = sanitizeRoiTags(a);
  b = sanitizeRoiTags(b);
  for (const g of ROI_COMPONENTS) {
    const x = roiTagOf(a, g.key);
    const y = roiTagOf(b, g.key);
    const dx = x.depts.join(', ') || 'none';
    const dy = y.depts.join(', ') || 'none';
    if (dx !== dy) out.push({ label: `${g.title}: Departments impacted`, from: dx, to: dy });
    if ((x.type ?? '') !== (y.type ?? '')) out.push({ label: `${g.title}: ROI type`, from: x.type ?? 'not set', to: y.type ?? 'not set' });
  }
  return out;
}
