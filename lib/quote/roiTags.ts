/**
 * ROI Assumptions tags: for each benefit group on the Assumptions tab, the departments it impacts and its ROI type.
 * The standard options are fixed; custom ones are either saved for everyone (roi_tag_options) or kept on one deal
 * (draft.roiCustom). Valuation & margin and CFO inputs aren't benefits, so they carry no tags.
 */

export const ROI_TAG_GROUPS = [
  { key: 'metrics', title: 'Teton improvement metrics' },
  { key: 'revenue', title: 'Client — revenue' },
  { key: 'movein', title: 'Client — move-in impact' },
  { key: 'falls', title: 'Client — falls' },
  { key: 'staffing', title: 'Client — night staffing' },
] as const;
export type RoiGroupKey = (typeof ROI_TAG_GROUPS)[number]['key'];
export const ROI_GROUP_KEYS = ROI_TAG_GROUPS.map((g) => g.key) as RoiGroupKey[];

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
export type RoiTags = Partial<Record<RoiGroupKey, RoiTag>>;
/** Options made for one deal only. */
export type RoiCustom = { depts: string[]; types: string[] };

/** Suggested tags each group starts with (the rep can change them per deal). */
export const DEFAULT_ROI_TAGS: Record<RoiGroupKey, RoiTag> = {
  metrics: { depts: ['Clinical', 'Operations'], type: 'Risk Mitigation' },
  revenue: { depts: ['Revenue', 'Finance'], type: 'Revenue Growth' },
  movein: { depts: ['Sales', 'Revenue'], type: 'Revenue Growth' },
  falls: { depts: ['Clinical', 'Operations'], type: 'Cost Avoidance' },
  staffing: { depts: ['Staffing', 'Operations'], type: 'Cost Savings' },
};

export const roiTagOf = (tags: RoiTags | undefined, key: RoiGroupKey): RoiTag => tags?.[key] ?? DEFAULT_ROI_TAGS[key];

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

/** Keeps saved tags well-formed: known groups only, names tidied, no duplicates. */
export function sanitizeRoiTags(raw: unknown): RoiTags | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: RoiTags = {};
  for (const k of ROI_GROUP_KEYS) {
    const t = (raw as Record<string, unknown>)[k];
    if (!t || typeof t !== 'object') continue;
    const { depts, type } = t as { depts?: unknown; type?: unknown };
    const ty = cleanTagName(type);
    out[k] = { depts: uniqNames(depts, MAX_DEPTS), type: ty || null };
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

/** Version History lines for tag changes, e.g. "Client — falls: ROI type: Cost Avoidance → Risk Mitigation". */
export function roiTagChanges(a: RoiTags | undefined, b: RoiTags | undefined): Array<{ label: string; from: string; to: string }> {
  const out: Array<{ label: string; from: string; to: string }> = [];
  for (const g of ROI_TAG_GROUPS) {
    const x = roiTagOf(a, g.key);
    const y = roiTagOf(b, g.key);
    const dx = x.depts.join(', ') || 'none';
    const dy = y.depts.join(', ') || 'none';
    if (dx !== dy) out.push({ label: `${g.title}: Departments impacted`, from: dx, to: dy });
    if ((x.type ?? '') !== (y.type ?? '')) out.push({ label: `${g.title}: ROI type`, from: x.type ?? 'not set', to: y.type ?? 'not set' });
  }
  return out;
}
