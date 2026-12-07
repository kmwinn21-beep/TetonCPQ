/**
 * Default proposal text: the company's standard wording for every page and section, set in Templates → Default text
 * by roles with the "Set default proposal text" permission. On top of the wording built into the app:
 *
 *  - text: wording by key (the same keys as a deal's edits, mixes included: "key@mix");
 *  - pages: page names (shown to prospects) and the category each page sits in (internal);
 *  - blocks: section names, by "page/section" (internal: the options panel and the Add menu);
 *  - categories: the groups pages are listed in, in order (internal);
 *  - layout: the layout new deals start with, company pages (blank pages, "bcpage-co-…") included;
 *  - elements: the starting content of elements in + Add (a table, a bulleted list…), by kind (elementDefaults.ts).
 *
 * Published defaults are numbered revisions. Each proposal version records the revision it was made with, so a sent
 * proposal never changes; a deal's next version picks up the latest. Revision 0 is the built-in wording.
 */
import { sanitizeEdits, type TextEdits } from './text';
import { sanitizeElementDefaults, type ElementDefaults } from './elementDefaults';
import { BC_PAGES, DEFAULT_LAYOUT, isBcCustomId, sanitizeLayout, type ProposalLayout } from './layout';

export interface DefaultCategory {
  id: string;
  name: string;
}

export interface ProposalDefaults {
  text: TextEdits;
  pages: Record<string, { name?: string; category?: string }>;
  blocks: Record<string, string>;
  categories: DefaultCategory[];
  /** The layout new deals start with (null: the standard one). */
  layout: ProposalLayout | null;
  /** Starting content of elements added from + Add (none: the built-in blank ones). */
  elements: ElementDefaults;
}

export const COMPANY_PAGE_PREFIX = 'bcpage-co-';
export const isCompanyPageId = (id: string) => id.startsWith(COMPANY_PAGE_PREFIX);

/** The standard categories and the built-in pages in each. */
export const STANDARD_CATEGORIES: DefaultCategory[] = [
  { id: 'intro', name: 'Opening' },
  { id: 'offer', name: 'The offer' },
  { id: 'delivery', name: 'Delivery' },
  { id: 'extras', name: 'One pagers & options' },
];
const STANDARD_CATEGORY_OF: Record<string, string> = {
  cover: 'intro',
  execsum: 'intro',
  contents: 'intro',
  sitescope: 'offer',
  pilot: 'offer',
  scope: 'offer',
  roi: 'offer',
  success: 'offer',
  whatif: 'offer',
  impact: 'offer',
  summary: 'offer',
  cashflow: 'offer',
  expect: 'delivery',
  implementation: 'delivery',
  resources: 'delivery',
  roledesc: 'delivery',
  terms: 'delivery',
  assumptions: 'delivery',
};

export const EMPTY_DEFAULTS: ProposalDefaults = { text: {}, pages: {}, blocks: {}, categories: STANDARD_CATEGORIES, layout: null, elements: {} };

export const MAX_NAME = 80;
const MAX_TEXT_KEYS = 2000;
const CAT_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;
const PAGE_ID = /^[a-z0-9][a-z0-9_.-]{0,79}$/i;
const BLOCK_KEY = /^[a-z0-9][a-z0-9_.-]{0,79}\/[a-z0-9][a-z0-9_.-]{0,79}$/i;

const name = (v: unknown) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) : '');

/** The category a page is listed under. */
export function categoryOf(d: ProposalDefaults, page: string): string {
  const set = d.pages[page]?.category;
  if (set && d.categories.some((c) => c.id === set)) return set;
  const std = STANDARD_CATEGORY_OF[page] ?? (page.startsWith('op-') || page.startsWith('cmp-') ? 'extras' : null);
  if (std && d.categories.some((c) => c.id === std)) return std;
  return d.categories[0]?.id ?? 'intro';
}

/** A page's name from the defaults (null: its standard name). */
export const pageNameOf = (d: ProposalDefaults | null | undefined, page: string): string | null => d?.pages[page]?.name || null;
/** A section's name from the defaults (null: its standard name). */
export const blockNameOf = (d: ProposalDefaults | null | undefined, page: string, block: string): string | null => d?.blocks[`${page}/${block}`] || null;

/** Company pages: the blank pages in the default layout, in their order (included in new deals or not). */
export function companyPages(d: ProposalDefaults): Array<{ id: string; title: string; included: boolean }> {
  const l = d.layout;
  if (!l?.bcCustom) return [];
  const order = l.bcPages ?? [];
  return Object.entries(l.bcCustom)
    .filter(([id]) => isCompanyPageId(id))
    .map(([id, c]) => ({ id, title: d.pages[id]?.name || c.title || 'Company page', included: order.includes(id) }))
    .sort((a, b) => (a.included === b.included ? 0 : a.included ? -1 : 1));
}

/**
 * Validate stored or submitted defaults. `cleanHtml` sanitizes the rich text of company pages (sanitize-html on the
 * server; the identity on trusted reads).
 */
export function sanitizeDefaults(input: unknown, cleanHtml: (html: string) => string): ProposalDefaults {
  if (input == null) return structuredClone(EMPTY_DEFAULTS);
  if (typeof input !== 'object' || Array.isArray(input)) throw new Error('Defaults must be an object');
  const raw = input as Record<string, unknown>;

  const textIn = raw.text && typeof raw.text === 'object' && !Array.isArray(raw.text) ? (raw.text as Record<string, unknown>) : {};
  if (Object.keys(textIn).length > MAX_TEXT_KEYS) throw new Error('Too much default text');
  // Same rules as a deal's edits, in batches (sanitizeEdits caps one batch).
  const text: TextEdits = {};
  const entries = Object.entries(textIn);
  for (let i = 0; i < entries.length; i += 400) Object.assign(text, sanitizeEdits(Object.fromEntries(entries.slice(i, i + 400))));

  const categories: DefaultCategory[] = [];
  if (Array.isArray(raw.categories)) {
    for (const c of raw.categories.slice(0, 20)) {
      const o = c as Record<string, unknown>;
      if (!o || typeof o.id !== 'string' || !CAT_ID.test(o.id) || categories.some((x) => x.id === o.id)) continue;
      categories.push({ id: o.id, name: name(o.name) || 'Untitled category' });
    }
  }
  if (!categories.length) categories.push(...STANDARD_CATEGORIES);

  const pages: ProposalDefaults['pages'] = {};
  if (raw.pages && typeof raw.pages === 'object' && !Array.isArray(raw.pages)) {
    for (const [id, v] of Object.entries(raw.pages as Record<string, unknown>).slice(0, 200)) {
      if (!PAGE_ID.test(id) || !v || typeof v !== 'object') continue;
      const o = v as Record<string, unknown>;
      const p: { name?: string; category?: string } = {};
      if (name(o.name)) p.name = name(o.name);
      if (typeof o.category === 'string' && categories.some((c) => c.id === o.category)) p.category = o.category;
      if (p.name || p.category) pages[id] = p;
    }
  }

  const blocks: Record<string, string> = {};
  if (raw.blocks && typeof raw.blocks === 'object' && !Array.isArray(raw.blocks)) {
    for (const [k, v] of Object.entries(raw.blocks as Record<string, unknown>).slice(0, 500)) {
      if (BLOCK_KEY.test(k) && name(v)) blocks[k] = name(v);
    }
  }

  let layout: ProposalLayout | null = null;
  if (raw.layout != null) {
    layout = sanitizeLayout(raw.layout, cleanHtml);
    // Only company pages are kept as added pages here (a deal's own added pages have no place in the defaults).
    if (layout.bcCustom) {
      for (const id of Object.keys(layout.bcCustom)) if (!isCompanyPageId(id)) delete layout.bcCustom[id];
      if (layout.bcPages) layout.bcPages = layout.bcPages.filter((p) => !isBcCustomId(p) || isCompanyPageId(p));
    }
    // The standard layout is stored as none.
    if (layoutKey(layout) === layoutKey(null)) layout = null;
  }
  return { text, pages, blocks, categories, layout, elements: sanitizeElementDefaults(raw.elements) };
}

/** Number of differences between two sets of defaults (for "N unpublished changes"). */
export function countChanges(a: ProposalDefaults, b: ProposalDefaults): number {
  let n = 0;
  const diff = (x: Record<string, unknown>, y: Record<string, unknown>) => {
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (JSON.stringify(x[k]) !== JSON.stringify(y[k])) n++;
  };
  diff(a.text, b.text);
  diff(a.pages, b.pages);
  diff(a.blocks, b.blocks);
  if (JSON.stringify(a.categories) !== JSON.stringify(b.categories)) n++;
  if (layoutKey(a.layout) !== layoutKey(b.layout)) n++;
  diff(a.elements ?? {}, b.elements ?? {});
  return n;
}

/** A layout in a comparable form (null: the standard layout). */
const layoutKey = (l: ProposalLayout | null) => JSON.stringify(sanitizeLayout(l ?? DEFAULT_LAYOUT, (h) => h));

/** Every built-in page id, for listing (one pagers and option pages aside). */
export const DEFAULT_TEXT_PAGES: readonly string[] = BC_PAGES;
