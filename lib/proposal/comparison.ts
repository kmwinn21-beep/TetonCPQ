/**
 * The options comparison (proposal pages cmp-1…3 or cmp-one): the deal and its scenarios side by side. Each option is
 * the deal priced as that scenario; every name on the pages (pills, rows, What's included) comes from the price book.
 */
import type { PriceBook } from '@/lib/pricing/catalog';
import type { EcallOption, QuoteDraft } from '@/lib/quote/draft';
import { optionFigures, optionKey, optionName, productLabel, scenarioDraft, shownOptions, standardIncluded, type IncludedRow, type OptionFigures, type Scenario, type ScenarioBuy } from '@/lib/quote/scenarios';
import { displayName, familyName } from './names';
import { purchaseTable, subscriptionTable, type OpRow, type OpTable } from './onePager';
import { CMP_FULL, CMP_ONE, type ProposalLayout } from './layout';

export interface CmpOption {
  id: string;
  /** Its What's included column ("mon-subscription" …). */
  key: string;
  ecall: EcallOption;
  buy: ScenarioBuy;
  deal: boolean;
  draft: QuoteDraft;
  /** The products' card name (the pill over its columns). */
  product: string;
  /** "Teton One · Subscription", or the rep's own name. */
  name: string;
  fig: OptionFigures;
  table: OpTable;
}

/** A pill over a run of columns: one product (same E-Call choice), how many columns it spans. */
export interface CmpGroup {
  ecall: EcallOption;
  product: string;
  span: number;
  tone: 'rm' | 'ec';
}

/** The scenarios a proposal shows: its own copy once edited there, else the version's. */
export const scenariosOf = (draft: QuoteDraft, layout: Pick<ProposalLayout, 'bcScenarios'>): Scenario[] => layout.bcScenarios ?? draft.scenarios ?? [];

/** Every option shown (the deal and the scenarios that are on), each priced. */
export function comparisonOptions(base: QuoteDraft, scenarios: Scenario[], book: PriceBook = {}): CmpOption[] {
  return shownOptions(base, scenarios).map((o) => {
    const d = scenarioDraft(base, o, book);
    return {
      id: o.id,
      key: optionKey(o),
      ecall: o.ecall,
      buy: o.buy,
      deal: o.deal,
      draft: d,
      product: productLabel(base, o.ecall),
      name: optionName(base, o),
      fig: optionFigures(d, book),
      table: o.buy === 'capex' ? purchaseTable(d, null) : subscriptionTable(d, null),
    };
  });
}

/**
 * The rep's column order: products in the order of their first column there, each product's options in their order
 * there; options not in it keep their standard place. A product's columns always stay together under its pill.
 */
export function orderOptions<T extends { id: string; ecall: EcallOption }>(opts: T[], order: string[] | undefined): T[] {
  if (!order?.length) return opts;
  const rank = (o: T, i: number) => {
    const at = order.indexOf(o.id);
    return at < 0 ? 1000 + i : at;
  };
  const ranked = opts.map((o, i) => ({ o, r: rank(o, i) }));
  const groupRank = (e: EcallOption) => Math.min(...ranked.filter((x) => x.o.ecall === e).map((x) => x.r));
  return [...ranked].sort((a, b) => groupRank(a.o.ecall) - groupRank(b.o.ecall) || a.r - b.r).map((x) => x.o);
}

/** Move a product's columns one place left (-1) or right (+1) among the products; returns the new column order. */
export function moveProduct(opts: Array<{ id: string; ecall: EcallOption }>, ecall: EcallOption, dir: -1 | 1): string[] {
  const groups: string[][] = [];
  for (const o of opts) {
    const last = groups[groups.length - 1];
    if (last && opts.find((x) => x.id === last[0])!.ecall === o.ecall) last.push(o.id);
    else groups.push([o.id]);
  }
  const i = groups.findIndex((g) => opts.find((x) => x.id === g[0])!.ecall === ecall);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= groups.length) return opts.map((o) => o.id);
  [groups[i], groups[j]] = [groups[j], groups[i]];
  return groups.flat();
}

/** Move one option's column a place left or right within its product; returns the new column order. */
export function moveOption(opts: Array<{ id: string; ecall: EcallOption }>, id: string, dir: -1 | 1): string[] {
  const ids = opts.map((o) => o.id);
  const i = ids.indexOf(id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= ids.length || opts[j].ecall !== opts[i].ecall) return ids;
  [ids[i], ids[j]] = [ids[j], ids[i]];
  return ids;
}

/** Runs of options with the same products (they're ordered by product), for the pills over the columns. */
export function groupsOf(opts: Pick<CmpOption, 'ecall' | 'product'>[]): CmpGroup[] {
  const out: CmpGroup[] = [];
  for (const o of opts) {
    const last = out[out.length - 1];
    if (last && last.ecall === o.ecall) last.span++;
    else out.push({ ecall: o.ecall, product: o.product, span: 1, tone: o.ecall === 'none' ? 'rm' : 'ec' });
  }
  return out;
}

/** A line-items table's rows: every row any option has (in the first option's order), and each option's row. */
export function mergedRows(opts: CmpOption[]): Array<{ key: string; label: string; qty: number | null; note?: string; by: Array<OpRow | undefined> }> {
  // Each option's rows in its own order; a row only another option has goes after the row before it there.
  const keys: string[] = [];
  for (const o of opts) {
    const rows = o.table.rows.filter((r) => r.kind !== 'total');
    let at = -1;
    rows.forEach((r, j) => {
      const i = keys.indexOf(r.key);
      if (i >= 0) return void (at = i);
      // A row with nothing before it here goes just before the next row both have (else after the last one placed).
      const next = rows.slice(j + 1).map((x) => keys.indexOf(x.key)).find((x) => x >= 0);
      at = at < 0 && next != null ? next : at + 1;
      keys.splice(at, 0, r.key);
    });
  }
  return keys.map((k) => {
    const by = opts.map((o) => o.table.rows.find((r) => r.key === k));
    const first = by.find(Boolean)!;
    const qtys = Array.from(new Set(by.filter(Boolean).map((r) => r!.qty)));
    return { key: k, label: first.label, qty: qtys.length === 1 ? qtys[0] : null, ...(first.note ? { note: first.note } : {}), by };
  });
}

/** The standard What's included rows, named from the deal's price book and product families. */
export const standardIncludedOf = (d: QuoteDraft): IncludedRow[] =>
  standardIncluded(d, { mon: familyName(d, 'mon'), ecall: familyName(d, 'ecall'), display: (sku, fb) => displayName(d, sku, fb) });

/**
 * What's included as shown: the standard rows (or the rep's list: order, rows removed, rows added), each row's marks
 * (the standard ones, with the rep's switches on top).
 */
export function includedRows(d: QuoteDraft, layout: Pick<ProposalLayout, 'bcCmpIncl'>): IncludedRow[] {
  const std = standardIncludedOf(d);
  if (!layout.bcCmpIncl) return std;
  const out: IncludedRow[] = [];
  for (const r of layout.bcCmpIncl) {
    const s = std.find((x) => x.id === r.id);
    if (s) out.push({ ...s, marks: { ...s.marks, ...(r.marks ?? {}) } });
    else if (r.added) out.push({ id: r.id, text: 'New row', marks: { 'mon-subscription': true, 'mon-capex': true, 'ec-subscription': true, 'ec-capex': true, ...(r.marks ?? {}) }, added: true });
  }
  return out;
}

/** What's included on the one page, when added there before the rows were changed: the rows that tell the options apart. */
export const ONE_PAGE_INCLUDED = ['mon', 'ecall', 'devices', 'lease', 'owned', 'support'];

/** The rep's What's included list, starting from the standard rows the first time it changes. */
const inclList = (d: QuoteDraft, l: ProposalLayout): NonNullable<ProposalLayout['bcCmpIncl']> => l.bcCmpIncl ?? standardIncludedOf(d).map((r) => ({ id: r.id }));

export function toggleMark(d: QuoteDraft, l: ProposalLayout, rowId: string, key: string): ProposalLayout {
  const now = includedRows(d, l).find((r) => r.id === rowId)?.marks[key] ?? false;
  return { ...l, bcCmpIncl: inclList(d, l).map((r) => (r.id === rowId ? { ...r, marks: { ...(r.marks ?? {}), [key]: !now } } : r)) };
}
export const removeIncluded = (d: QuoteDraft, l: ProposalLayout, rowId: string): ProposalLayout => ({ ...l, bcCmpIncl: inclList(d, l).filter((r) => r.id !== rowId) });
export function addIncluded(d: QuoteDraft, l: ProposalLayout, id: string): ProposalLayout {
  return { ...l, bcCmpIncl: [...inclList(d, l), { id, added: true }] };
}

/** The comparison's pages in a page list: the full three, or the one page. */
export const cmpMode = (pages: string[]): 'full' | 'one' | null => (pages.includes(CMP_ONE) ? 'one' : CMP_FULL.some((p) => pages.includes(p)) ? 'full' : null);

/** Put the comparison in (or switch it): after the investment page (or the last standard page before it), else at the end. */
export function withCmpPages(pages: string[], mode: 'full' | 'one' | null): string[] {
  const at0 = pages.findIndex((p) => p === CMP_ONE || (CMP_FULL as readonly string[]).includes(p));
  const rest = pages.filter((p) => p !== CMP_ONE && !(CMP_FULL as readonly string[]).includes(p));
  if (!mode) return rest;
  const ids: string[] = mode === 'one' ? [CMP_ONE] : [...CMP_FULL];
  let at = at0;
  if (at < 0) {
    const after = ['scope', 'pilot', 'sitescope', 'contents', 'execsum', 'cover'].find((p) => rest.includes(p));
    at = after ? rest.indexOf(after) + 1 : rest.length;
  }
  return [...rest.slice(0, at), ...ids, ...rest.slice(at)];
}

/** The full comparison's sections in their standard order, and the page each is on until moved. */
export const CMP_SECTIONS: Array<{ id: string; page: (typeof CMP_FULL)[number] }> = [
  { id: 'scope', page: 'cmp-1' },
  { id: 'installed', page: 'cmp-1' },
  { id: 'pilot', page: 'cmp-1' },
  { id: 'included', page: 'cmp-1' },
  { id: 'pricing', page: 'cmp-2' },
  { id: 'glance', page: 'cmp-3' },
  { id: 'years', page: 'cmp-3' },
  { id: 'select', page: 'cmp-3' },
  { id: 'fine', page: 'cmp-3' },
];
export const cmpPageOf = (l: Pick<ProposalLayout, 'bcCmpPlace'>, id: string) => l.bcCmpPlace?.[id] ?? CMP_SECTIONS.find((x) => x.id === id)?.page ?? 'cmp-1';

/** A page's sections in the order shown: the rep's order for the page, others after the nearest section before them. */
export function cmpPageOrder(l: Pick<ProposalLayout, 'bcCmpPlace' | 'bcBlocks'>, page: string, present: string[]): string[] {
  const ids = CMP_SECTIONS.map((x) => x.id).filter((id) => present.includes(id) && cmpPageOf(l, id) === page);
  const merged = (l.bcBlocks?.[page] ?? []).filter((id) => ids.includes(id));
  ids.forEach((id, k) => {
    if (merged.includes(id)) return;
    let at = 0;
    for (let j = k - 1; j >= 0; j--) {
      const i = merged.indexOf(ids[j]);
      if (i >= 0) {
        at = i + 1;
        break;
      }
    }
    merged.splice(at, 0, id);
  });
  return merged;
}

/** Carry a section onto the page before (it goes last there) or after (first there). */
export function moveCmpSection(l: ProposalLayout, id: string, dir: -1 | 1, present: string[]): ProposalLayout {
  const from = cmpPageOf(l, id);
  const to = CMP_FULL[CMP_FULL.indexOf(from) + dir];
  if (!to) return l;
  const there = cmpPageOrder(l, to, present).filter((x) => x !== id);
  const here = cmpPageOrder(l, from, present).filter((x) => x !== id);
  return {
    ...l,
    bcCmpPlace: { ...(l.bcCmpPlace ?? {}), [id]: to },
    bcBlocks: { ...(l.bcBlocks ?? {}), [from]: here, [to]: dir < 0 ? [...there, id] : [id, ...there] },
  };
}
