/**
 * The content library's shapes and its search, shared by the server and the browser: items (with how the deals that
 * used them turned out), categories, and the filters the library page and the deal room picker use.
 */
export type LibraryKind = 'file' | 'video' | 'embed' | 'link';
export type LibraryProduct = 'rm' | 'ecall' | 'both';
export const PRODUCT_LABEL: Record<LibraryProduct, string> = { rm: 'Resident Monitoring', ecall: 'Nurse / E-Call', both: 'Both products' };
/** How a deal turned out: won, lost, still open, or closed without a decision (no decision, duplicate, other). */
export type Outcome = 'won' | 'lost' | 'open' | 'nd';

export interface Tally {
  rooms: number;
  won: number;
  lost: number;
  open: number;
  nd: number;
}
export const emptyTally = (): Tally => ({ rooms: 0, won: 0, lost: 0, open: 0, nd: 0 });
/** Won ÷ (won + lost), as a whole percent; null before any deal is decided. */
export const winRate = (t: Tally) => (t.won + t.lost ? Math.round((100 * t.won) / (t.won + t.lost)) : null);

export interface LibraryCategory {
  id: number;
  name: string;
  position: number;
  count: number;
}
export interface LibraryItem {
  id: number;
  kind: LibraryKind;
  title: string;
  categoryId: number | null;
  categoryName: string | null;
  product: LibraryProduct | null;
  tags: string[];
  url: string | null;
  /** An embed's provider (youtube, canva, …). */
  provider: string | null;
  file: { id: number; name: string; mime: string; size: number } | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
  archived: boolean;
  /** Every deal room it was added to, and only those where someone on the prospect's side opened it. */
  added: Tally;
  opened: Tally;
  /** The deals whose rooms use (or used) it, for search. */
  dealNames: string[];
}
export interface LibraryUse {
  resourceId: number;
  dealId: number;
  quoteId: number | null;
  dealName: string;
  ownerName: string | null;
  addedAt: string;
  addedBy: string | null;
  removedAt: string | null;
  outcome: Outcome;
  /** When it was won or lost (or archived), if known. */
  outcomeAt: string | null;
  openedBy: number;
  seconds: number;
}
export interface LibraryVersion {
  fileName: string;
  size: number;
  mode: 'everywhere' | 'new';
  replacedAt: string;
  replacedBy: string | null;
}
export interface LibraryItemDetail extends LibraryItem {
  uses: LibraryUse[];
  versions: LibraryVersion[];
}
export interface LibraryCan {
  add: boolean;
  edit: boolean;
  archive: boolean;
  categories: boolean;
}

export type LibrarySort = 'won' | 'used' | 'new' | 'unused';
export const SORTS: Record<LibrarySort, string> = { won: 'Most used in won deals', used: 'Most used', new: 'Newest', unused: 'Not used yet' };
export interface LibraryFilter {
  q?: string;
  categoryId?: number | null;
  tags?: string[];
  product?: LibraryProduct | null;
  sort?: LibrarySort;
  /** Count every deal room it was added to, or only where the prospect opened it. */
  basis?: 'added' | 'opened';
}

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();

/** Why an item matches the search (title, file name, tag, a deal it's in, product), or null when it doesn't. */
export function matchOf(it: LibraryItem, q: string): string | null {
  const s = norm(q);
  if (!s) return '';
  if (norm(it.title).includes(s)) return 'Title';
  if (it.file && norm(it.file.name).includes(s)) return `File: ${it.file.name}`;
  const tag = it.tags.find((t) => norm(t).includes(s));
  if (tag) return `Tag: ${tag}`;
  const deal = it.dealNames.find((d) => norm(d).includes(s));
  if (deal) return `Deal: ${deal}`;
  if (it.product && (norm(PRODUCT_LABEL[it.product]).includes(s) || (it.product === 'both' && (norm(PRODUCT_LABEL.rm).includes(s) || norm(PRODUCT_LABEL.ecall).includes(s))))) return `Product: ${PRODUCT_LABEL[it.product]}`;
  if (it.categoryName && norm(it.categoryName).includes(s)) return `Category: ${it.categoryName}`;
  if (it.url && norm(it.url).includes(s)) return 'Link';
  return null;
}

/** The library's filters: search, category, tags (all of them), product, then the sort. */
export function filterItems(items: LibraryItem[], f: LibraryFilter): Array<LibraryItem & { match: string }> {
  const tags = (f.tags ?? []).map(norm);
  const basis = f.basis ?? 'added';
  const out: Array<LibraryItem & { match: string }> = [];
  for (const it of items) {
    if (f.categoryId != null && it.categoryId !== f.categoryId) continue;
    if (f.product && !(it.product === f.product || it.product === 'both')) continue;
    if (tags.length && !tags.every((t) => it.tags.some((x) => norm(x) === t))) continue;
    const m = matchOf(it, f.q ?? '');
    if (m === null) continue;
    out.push({ ...it, match: m });
  }
  const t = (it: LibraryItem) => it[basis];
  const sort = f.sort ?? 'won';
  out.sort((a, b) =>
    sort === 'won'
      ? t(b).won - t(a).won || t(b).rooms - t(a).rooms || b.id - a.id
      : sort === 'used'
        ? t(b).rooms - t(a).rooms || b.id - a.id
        : sort === 'unused'
          ? t(a).rooms - t(b).rooms || b.id - a.id
          : b.createdAt.localeCompare(a.createdAt) || b.id - a.id,
  );
  return out;
}

/** Every tag with how many items have it (most used first). */
export function tagCounts(items: LibraryItem[]): Array<{ tag: string; count: number }> {
  const m = new Map<string, { tag: string; count: number }>();
  for (const it of items) for (const t of it.tags) {
    const k = norm(t);
    const e = m.get(k) ?? { tag: t, count: 0 };
    e.count += 1;
    m.set(k, e);
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

/** Tags as saved: trimmed, short, no repeats (ignoring case), at most 12. */
export function cleanTags(v: unknown): string[] {
  const out: string[] = [];
  for (const t of Array.isArray(v) ? v : String(v ?? '').split(',')) {
    const s = String(t ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
    if (s && !out.some((x) => norm(x) === norm(s))) out.push(s);
  }
  return out.slice(0, 12);
}

/** Deal room content that's specific to one deal is never offered to the library. */
export const libraryKind = (kind: string): kind is LibraryKind => kind === 'file' || kind === 'video' || kind === 'embed' || kind === 'link';
