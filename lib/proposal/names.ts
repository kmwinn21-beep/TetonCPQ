/**
 * Proposal names: what customers see for each price book item, set in the price book.
 *
 * - Display name: tables, line items, quotes, the executive summary. Unset: the item name.
 * - Card name: unit price cards. Unset: the item name.
 * - Product family names (Core products): Resident Monitoring and E-Call, on scope pills and summaries.
 *
 * A version takes a snapshot of the names when it's saved (`draft.names`), so a saved or sent proposal keeps the
 * names it was saved with; a new version picks up changes. Versions saved before names existed have no snapshot and
 * show the standard wording (the fallback each element passes). Words a rep types on a proposal win over all of it.
 */
import type { PriceBook } from '@/lib/pricing/catalog';

export interface ProductFamilies {
  mon: string;
  ecall: string;
}

export const DEFAULT_FAMILIES: ProductFamilies = { mon: 'AI Resident Monitoring & Fall Prevention/Detection', ecall: 'Teton E-Call / Nurse Call' };

export interface ProposalNames {
  /** By SKU: the item name and, when set, its display and card names. */
  items: Record<string, { name: string; display?: string; card?: string }>;
  families: ProductFamilies;
}

/** The names to snapshot into a version, from the price book as it is now. */
export function namesFromBook(book: PriceBook, families: ProductFamilies = DEFAULT_FAMILIES): ProposalNames {
  const items: ProposalNames['items'] = {};
  for (const [sku, p] of Object.entries(book)) {
    if (!p) continue;
    items[sku] = { name: p.name, ...(p.displayName ? { display: p.displayName } : {}), ...(p.cardName ? { card: p.cardName } : {}) };
  }
  return { items, families: { ...families } };
}

type WithNames = { names?: ProposalNames | null } | null | undefined;

/** The display name of an item on this proposal: its display name, else its item name; no snapshot: the fallback. */
export function displayName(d: WithNames, sku: string, fallback: string): string {
  const x = d?.names?.items?.[sku];
  return x ? x.display || x.name || fallback : fallback;
}

/** An item's own name in the price book (as saved with this proposal); no snapshot: the fallback. */
export function itemName(d: WithNames, sku: string, fallback: string): string {
  return d?.names?.items?.[sku]?.name || fallback;
}

/** The card name of an item on this proposal: its card name, else its item name; no snapshot: the fallback. */
export function cardName(d: WithNames, sku: string, fallback: string): string {
  const x = d?.names?.items?.[sku];
  return x ? x.card || x.name || fallback : fallback;
}

/** A product family's name on this proposal. */
export function familyName(d: WithNames, f: keyof ProductFamilies): string {
  return d?.names?.families?.[f] || DEFAULT_FAMILIES[f];
}
