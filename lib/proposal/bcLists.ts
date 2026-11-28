/**
 * Business case bulleted list boxes, added to any page from the Add panel. A box has a heading (removable), one or
 * two columns (each with its own title when there are two) and a bulleted list per column. The layout keeps the
 * structure (which bullets, in what order); the wording lives with the rest of the proposal's text, under the box's
 * own key prefix ("bc.ls.<key>."), so it is edited, reset and saved like any other wording.
 */
import type { ProposalLayout } from './layout';

export interface BcList {
  /** Short and unique within the business case: names the box's section ("l-<key>") and its wording. */
  key: string;
  /** Two columns (unset = one). The second column's bullets are kept while it's hidden. */
  cols?: 2;
  /** Bullet ids per column, in order. */
  items: [string[], string[]];
}

export const LIST_KEY = /^[a-z0-9]{4,12}$/;
const ITEM_ID = /^[a-z0-9]{3,10}$/;
export const MAX_LISTS_PER_PAGE = 8;
export const MAX_ITEMS = 40;

export const listBlockId = (key: string) => `l-${key}`;
export const listScope = (key: string) => `bc.ls.${key}.`;
/** Wording keys: the heading, a column's title, a bullet. */
export const listHeadingKey = (key: string) => `${listScope(key)}h`;
export const listTitleKey = (key: string, col: 0 | 1) => `${listScope(key)}t${col}`;
export const listItemKey = (key: string, id: string) => `${listScope(key)}i.${id}`;

const rid = (n: number) => Math.random().toString(36).slice(2, 2 + n).padEnd(n, '0');
export const newListKey = () => rid(8);
export const newItemId = () => rid(6);

/** A new box on `page`: one column, three empty bullets (unchanged when the page is full or the key is taken). */
export function addList<L extends Pick<ProposalLayout, 'bcLists'>>(l: L, page: string, key = newListKey()): L {
  const list = l.bcLists?.[page] ?? [];
  const taken = Object.values(l.bcLists ?? {}).some((ls) => ls.some((x) => x.key === key));
  if (!LIST_KEY.test(key) || taken || list.length >= MAX_LISTS_PER_PAGE) return l;
  return { ...l, bcLists: { ...(l.bcLists ?? {}), [page]: [...list, { key, items: [[newItemId(), newItemId(), newItemId()], [newItemId()]] }] } };
}

/** One box changed in place. */
export function updateList<L extends Pick<ProposalLayout, 'bcLists'>>(l: L, page: string, key: string, f: (x: BcList) => BcList): L {
  const list = l.bcLists?.[page];
  if (!list) return l;
  return { ...l, bcLists: { ...(l.bcLists ?? {}), [page]: list.map((x) => (x.key === key ? f(x) : x)) } };
}

/** A box taken off its page. */
export function removeList<L extends Pick<ProposalLayout, 'bcLists'>>(l: L, page: string, key: string): L {
  const list = (l.bcLists?.[page] ?? []).filter((x) => x.key !== key);
  const all = { ...(l.bcLists ?? {}) };
  if (list.length) all[page] = list;
  else delete all[page];
  return { ...l, bcLists: Object.keys(all).length ? all : undefined };
}

/** The boxes of some pages dropped (an added page deleted, a page reset). */
export function dropLists<L extends Pick<ProposalLayout, 'bcLists'>>(l: L, pages: (page: string) => boolean): L {
  if (!l.bcLists) return l;
  const all = Object.fromEntries(Object.entries(l.bcLists).filter(([p]) => !pages(p)));
  return { ...l, bcLists: Object.keys(all).length ? all : undefined };
}

/** Stored boxes, checked. */
export function sanitizeLists(v: unknown, isPage: (id: string) => boolean): Record<string, BcList[]> | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: Record<string, BcList[]> = {};
  const keys = new Set<string>();
  for (const [page, list] of Object.entries(v as Record<string, unknown>).slice(0, 40)) {
    if (!isPage(page) || !Array.isArray(list)) continue;
    const mine: BcList[] = [];
    for (const x of list.slice(0, MAX_LISTS_PER_PAGE)) {
      const b = x as Partial<BcList> | null;
      if (!b || typeof b.key !== 'string' || !LIST_KEY.test(b.key) || keys.has(b.key)) continue;
      const col = (a: unknown) => (Array.isArray(a) ? Array.from(new Set(a.filter((s): s is string => typeof s === 'string' && ITEM_ID.test(s)))).slice(0, MAX_ITEMS) : []);
      const items = Array.isArray(b.items) ? b.items : [];
      keys.add(b.key);
      mine.push({ key: b.key, ...(b.cols === 2 ? { cols: 2 as const } : {}), items: [col(items[0]), col(items[1])] });
    }
    if (mine.length) out[page] = mine;
  }
  return Object.keys(out).length ? out : undefined;
}
