/**
 * Where each Settings → Types list is used on a deal's draft, so Settings can count uses, list options made on deals,
 * and carry a rename or merge onto the drafts. A draft refers to an option by key (care settings, common area kinds)
 * or by name (departments, ROI types, roles; custom care settings by their name). Works on raw draft JSON.
 */
import { byKey, byName, slug, type ListKey, type TypeOption } from './lists';
import { LEGACY_GROUPS, ROI_COMPONENT_KEYS } from '@/lib/quote/roiTags';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Lists whose options appear inside a deal's draft. */
export const DRAFT_LISTS: ListKey[] = ['departments', 'roiTypes', 'careSettings', 'areaKinds', 'roles'];

/** A reference on a draft: the value as stored. */
type Visit = (value: string, set: (next: Ref) => void) => void;
/** What to write back: an option (by name or key, as the list stores it). */
export type Ref = { key: string; name: string; builtin: boolean };

function visit(list: ListKey, d: Obj, fn: Visit) {
  switch (list) {
    case 'departments':
    case 'roiTypes': {
      const tags = isObj(d.roiTags) ? d.roiTags : {};
      // The ROI components, plus the old Assumptions groups a draft saved before the move may still carry.
      for (const t of [...ROI_COMPONENT_KEYS, ...Object.keys(LEGACY_GROUPS)].map((k) => tags[k])) {
        if (!isObj(t)) continue;
        if (list === 'departments') {
          const depts = arr(t.depts);
          depts.forEach((v, i) => typeof v === 'string' && fn(v, (n) => (depts[i] = n.name)));
          // A merge can leave the same department twice.
          t.depts = depts.filter((v, i) => depts.findIndex((x) => String(x).toLowerCase() === String(v).toLowerCase()) === i);
        } else if (typeof t.type === 'string') fn(t.type, (n) => (t.type = n.name));
      }
      if (isObj(d.roiCustom)) {
        const k = list === 'departments' ? 'depts' : 'types';
        const names = arr(d.roiCustom[k]);
        names.forEach((v, i) => typeof v === 'string' && fn(v, (n) => (names[i] = n.name)));
        d.roiCustom[k] = names.filter((v, i) => names.findIndex((x) => String(x).toLowerCase() === String(v).toLowerCase()) === i);
      }
      break;
    }
    case 'careSettings':
      for (const c of arr(d.communities))
        for (const t of arr(isObj(c) ? c.roomTypes : null)) {
          if (!isObj(t)) continue;
          const v = t.care === 'custom' ? String(t.customCare ?? '').trim() : String(t.care ?? '');
          if (!v) continue;
          fn(v, (n) => {
            if (n.builtin) {
              t.care = n.key;
              delete t.customCare;
            } else {
              t.care = 'custom';
              t.customCare = n.name;
            }
          });
        }
      break;
    case 'areaKinds':
      for (const c of arr(d.communities))
        for (const a of arr(isObj(c) ? c.commonAreas : null)) if (isObj(a) && typeof a.kind === 'string') fn(a.kind, (n) => (a.kind = n.key));
      break;
    case 'roles':
      for (const r of arr(d.resources))
        if (isObj(r) && typeof r.role === 'string' && r.role.trim())
          fn(r.role, (n) => {
            r.role = n.name;
            r.custom = !n.builtin;
          });
      break;
    default:
      break;
  }
}

/** The option a stored value means: by key, then by name (ignoring case), then a built-in by its original name
 *  ("Clinical" still finds the built-in after it's renamed "Clinical Care"). */
export const optionOf = (opts: TypeOption[], value: string): TypeOption | null =>
  byKey(opts, value) ?? byName(opts, value) ?? opts.find((o) => o.builtin && o.key === slug(value)) ?? null;

/** Every value of this list on a draft (as stored). */
export function refsOn(list: ListKey, draft: unknown): string[] {
  if (!isObj(draft)) return [];
  const out: string[] = [];
  visit(list, draft, (v) => out.push(v));
  return out;
}

/** Rewrites the draft in place: each value `pick` maps to an option is replaced by it. Returns whether anything changed. */
export function rewriteRefs(list: ListKey, draft: unknown, pick: (value: string) => Ref | null): boolean {
  if (!isObj(draft)) return false;
  const before = JSON.stringify(draft);
  visit(list, draft, (v, set) => {
    const n = pick(v);
    if (n) set(n);
  });
  return JSON.stringify(draft) !== before;
}
