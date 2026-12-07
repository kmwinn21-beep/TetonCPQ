/**
 * Element defaults: the company's starting content for each element in + Add (Templates → Default text → Elements).
 * A rep adding a table, a bulleted list or a case study card gets the company's version instead of the built-in
 * blank one. Elements already on a proposal never change: the starter is copied in when the element is added.
 *
 * Starters are edited on a page of their own in Default text (STARTER_PAGE, holding just the one element) with the
 * same controls as a deal, and read back off that page when it saves.
 */
import { blankElem, ELEM_KEY, ELEM_KINDS, ELEM_NAMES, newElemKey, newId, sanitizeElem, MAX_ELEMS_PER_PAGE, type Elem, type ElemKind } from './elems';
import { listScope, MAX_LISTS_PER_PAGE, newListKey, sanitizeLists, type BcList } from './bcLists';
import { sanitizeEdits, type TextEdits } from './text';
import type { ProposalLayout } from './layout';

/** A bulleted list's starter: its shape, its wording (by key suffix: "h", "t0", "t1", "i.<id>") and the parts removed (the heading). */
export interface ListStarter {
  list: Omit<BcList, 'key'>;
  text: Record<string, string>;
  hidden?: string[];
}
export type StarterKind = ElemKind | 'list';
export type ElementDefaults = Partial<Record<ElemKind, Elem>> & {
  list?: ListStarter;
};

export const STARTER_KINDS: readonly StarterKind[] = ['list', ...ELEM_KINDS];
/** The page starters are edited on in Default text, and the key the element has there. */
export const STARTER_PAGE = 'bcpage-starter';
export const STARTER_KEY = 'starter0';

/** How Default text lists the elements: like + Add. */
export const STARTER_GROUPS: Array<{
  id: string;
  name: string;
  kinds: StarterKind[];
}> = [
  {
    id: 'cards',
    name: 'Cards & figures',
    kinds: ['cards', 'tiles', 'counts', 'strip', 'options', 'hardware', 'callout'],
  },
  { id: 'tables', name: 'Tables', kinds: ['table', 'checks', 'prepared'] },
  {
    id: 'text',
    name: 'Text',
    kinds: ['list', 'text', 'eyebrow', 'note', 'quote', 'or'],
  },
  { id: 'case', name: 'Case study', kinds: ['impact', 'results', 'stats'] },
];
export const starterName = (k: StarterKind) => (k === 'list' ? 'Bulleted list' : ELEM_NAMES[k].name);
export const starterSub = (k: StarterKind) => (k === 'list' ? 'Heading, one or two columns, bullets' : ELEM_NAMES[k].sub);

const isKind = (k: string): k is StarterKind => (STARTER_KINDS as readonly string[]).includes(k);
const SUFFIX = /^(h|t0|t1|i\.[a-z0-9]{3,10})$/;

function sanitizeListStarter(v: unknown): ListStarter | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const box = sanitizeLists({ [STARTER_PAGE]: [{ ...(r.list as object), key: STARTER_KEY }] }, () => true)?.[STARTER_PAGE]?.[0];
  if (!box) return null;
  const ids = new Set([...box.items[0], ...box.items[1]]);
  const ok = (s: string) => SUFFIX.test(s) && (!s.startsWith('i.') || ids.has(s.slice(2)));
  const raw = r.text && typeof r.text === 'object' && !Array.isArray(r.text) ? (r.text as Record<string, unknown>) : {};
  const text = sanitizeEdits(Object.fromEntries(Object.entries(raw).filter(([k, x]) => ok(k) && typeof x === 'string')));
  const hidden = Array.isArray(r.hidden) ? r.hidden.filter((s): s is string => typeof s === 'string' && ok(s)).slice(0, 4) : [];
  const list: Omit<BcList, 'key'> = { items: box.items, ...(box.cols ? { cols: box.cols } : {}) };
  return { list, text, ...(hidden.length ? { hidden } : {}) };
}

/** Stored or submitted starters, checked (unknown kinds dropped; each element keeps its own kind). */
export function sanitizeElementDefaults(v: unknown): ElementDefaults {
  const out: ElementDefaults = {};
  if (!v || typeof v !== 'object' || Array.isArray(v)) return out;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (!isKind(k)) continue;
    if (k === 'list') {
      const s = sanitizeListStarter(x);
      if (s) out.list = s;
      continue;
    }
    const el = sanitizeElem({ ...(x as object), key: STARTER_KEY });
    if (el && el.kind === k) out[k] = el;
  }
  return out;
}

/* ---------- Editing a starter on its own page ---------- */

/** The page a starter is edited on: the starter (or the built-in element) alone. */
export function starterPage(
  kind: StarterKind,
  d: ElementDefaults,
): {
  layout: Pick<ProposalLayout, 'bcPages' | 'bcCustom' | 'bcElems' | 'bcLists' | 'hiddenValues'>;
  edits: TextEdits;
} {
  const base = {
    bcPages: [STARTER_PAGE],
    bcCustom: { [STARTER_PAGE]: { title: starterName(kind), html: '' } },
  };
  if (kind === 'list') {
    const s = d.list;
    const list: BcList = {
      key: STARTER_KEY,
      ...(s?.list ?? {
        items: [[newId(), newId(), newId()], [newId()]] as [string[], string[]],
      }),
    };
    const scope = listScope(STARTER_KEY);
    return {
      layout: {
        ...base,
        bcLists: { [STARTER_PAGE]: [list] },
        hiddenValues: (s?.hidden ?? []).map((x) => scope + x),
      },
      edits: Object.fromEntries(Object.entries(s?.text ?? {}).map(([k, x]) => [scope + k, x])),
    };
  }
  return {
    layout: {
      ...base,
      bcElems: { [STARTER_PAGE]: [d[kind] ?? blankElem(kind, STARTER_KEY)] },
      hiddenValues: [],
    },
    edits: {},
  };
}

/** The starter as edited on its page (null: the element was removed from the page). */
export function starterFromPage(kind: StarterKind, layout: Partial<ProposalLayout>, edits: TextEdits): Elem | ListStarter | null {
  if (kind === 'list') {
    const box = layout.bcLists?.[STARTER_PAGE]?.[0];
    if (!box) return null;
    const scope = listScope(box.key);
    const strip = (k: string) => k.slice(scope.length);
    const text = Object.fromEntries(
      Object.entries(edits)
        .filter(([k]) => k.startsWith(scope))
        .map(([k, x]) => [strip(k), x]),
    );
    const hidden = (layout.hiddenValues ?? []).filter((k) => k.startsWith(scope)).map(strip);
    return sanitizeListStarter({ list: box, text, hidden });
  }
  const el = layout.bcElems?.[STARTER_PAGE]?.find((x) => x.kind === kind);
  return el ? sanitizeElem({ ...el, key: STARTER_KEY }) : null;
}

/** Whether a starter is the same as the built-in element (ids aside), so it needn't be stored. */
export function isBuiltIn(kind: StarterKind, s: Elem | ListStarter | null): boolean {
  if (!s) return true;
  if (kind === 'list') {
    const l = s as ListStarter;
    return !Object.values(l.text).some((x) => x.trim()) && !l.hidden?.length && !l.list.cols && l.list.items[0].length === 3;
  }
  return shape(s as Elem) === shape(blankElem(kind as ElemKind, STARTER_KEY));
}
/** An element with its ids replaced by their positions, for comparing. */
function shape(el: Elem): string {
  const cols = new Map((el.cols ?? []).map((c, i) => [c.id, `c${i}`]));
  const re = (o: Record<string, unknown> | undefined) => (o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [cols.get(k) ?? k, v])) : o);
  return JSON.stringify({
    ...el,
    key: '',
    items: el.items?.map((x, i) => ({ ...x, id: i })),
    cols: el.cols?.map((c, i) => ({ ...c, id: i })),
    rows: el.rows?.map((r, i) => ({ ...r, id: i, c: re(r.c), m: re(r.m) })),
    totalCells: re(el.totalCells),
  });
}

/* ---------- Adding a starter to a proposal ---------- */

/** A copy of a starter for a proposal: its own key and fresh ids (cells and ticks follow their columns). */
export function freshElem(el: Elem, key: string): Elem {
  const cols = new Map((el.cols ?? []).map((c) => [c.id, newId()]));
  const re = <T>(o: Record<string, T> | undefined) => (o ? Object.fromEntries(Object.entries(o).map(([k, v]) => [cols.get(k) ?? k, v])) : undefined);
  const out: Elem = structuredClone({ ...el, key });
  if (out.items) out.items = out.items.map((x) => ({ ...x, id: newId() }));
  if (out.cols) out.cols = out.cols.map((c) => ({ ...c, id: cols.get(c.id)! }));
  if (out.rows)
    out.rows = out.rows.map((r) => ({
      ...r,
      id: newId(),
      c: re(r.c) ?? {},
      ...(r.m ? { m: re(r.m) } : {}),
    }));
  if (out.totalCells) out.totalCells = re(out.totalCells);
  return out;
}

/** The company's element added to the end of a page (the built-in one when there's none). */
export function addStarterElem<T extends Pick<ProposalLayout, 'bcElems'>>(l: T, page: string, kind: ElemKind, d: ElementDefaults | null | undefined, key = newElemKey()): T {
  const list = l.bcElems?.[page] ?? [];
  const taken = Object.values(l.bcElems ?? {}).some((xs) => xs.some((x) => x.key === key));
  if (!ELEM_KEY.test(key) || taken || list.length >= MAX_ELEMS_PER_PAGE) return l;
  const s = d?.[kind];
  return {
    ...l,
    bcElems: {
      ...(l.bcElems ?? {}),
      [page]: [...list, s ? freshElem(s, key) : blankElem(kind, key)],
    },
  };
}

/** The company's bulleted list added to a page: its shape in the layout, its wording as the proposal's edits. */
export function addStarterList<T extends Pick<ProposalLayout, 'bcLists' | 'hiddenValues'>>(l: T, page: string, d: ElementDefaults | null | undefined, key = newListKey()): { layout: T; edits: TextEdits } {
  const list = l.bcLists?.[page] ?? [];
  const taken = Object.values(l.bcLists ?? {}).some((ls) => ls.some((x) => x.key === key));
  if (taken || list.length >= MAX_LISTS_PER_PAGE) return { layout: l, edits: {} };
  const s = d?.list;
  const box: BcList = s ? { key, ...structuredClone(s.list) } : { key, items: [[newId(), newId(), newId()], [newId()]] };
  const scope = listScope(key);
  const edits = Object.fromEntries(Object.entries(s?.text ?? {}).map(([k, x]) => [scope + k, x]));
  const hidden = (s?.hidden ?? []).map((x) => scope + x);
  return {
    layout: {
      ...l,
      bcLists: { ...(l.bcLists ?? {}), [page]: [...list, box] },
      ...(hidden.length ? { hiddenValues: [...l.hiddenValues, ...hidden] } : {}),
    },
    edits,
  };
}

/** The kinds with a company starter. */
export const starterKinds = (d: ElementDefaults | null | undefined): StarterKind[] => STARTER_KINDS.filter((k) => !!d?.[k]);

/** Live values in a starter's wording ({v_…}), for "3 live values · 1 only on some deals". */
export function starterTokens(s: Elem | ListStarter | null | undefined): string[] {
  if (!s) return [];
  const found = new Set<string>();
  const scan = (v: unknown): void => {
    if (typeof v === 'string') for (const m of v.matchAll(/\{(v_[a-zA-Z0-9_]+)\}/g)) found.add(m[1]);
    else if (v && typeof v === 'object') Object.values(v).forEach(scan);
  };
  scan(s);
  return [...found];
}
