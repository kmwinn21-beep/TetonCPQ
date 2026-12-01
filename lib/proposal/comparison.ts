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
