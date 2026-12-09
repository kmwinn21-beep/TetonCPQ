/**
 * Proposal layout a rep can change for one version: section order, removed
 * standard sections, removed figures, and added free-form sections. Stored
 * next to the wording edits; the numbers themselves never change.
 */
import { normalizeScenarios } from '@/lib/quote/scenarios';
import { sanitizeCopies, type BcCopy } from './bcCopies';
import { sanitizeLists, type BcList } from './bcLists';
import { sanitizeElems, type Elem } from './elems';
import { sanitizeImpacts, type ImpactItem } from './impacts';
import { isScopePage } from './scopePages';
import { sanitizeEdits, type TextEdits } from './text';


/** Most extra space above a business-case section, in px. */
export const MAX_BC_GAP = 240;
/** Each + / − step of that space, in px. */
export const BC_GAP_STEP = 8;

/** Standard sections, in their default order. The header and intro always stay on top. */
export const STANDARD_SECTIONS = ['scope', 'terms', 'implementation', 'resources', 'summary', 'roi', 'assumptions'] as const;

/** The default order before Nov 2026 (summary first). Saved layouts still in it move to the new default once. */
const OLD_DEFAULT = ['summary', 'scope', 'terms', 'implementation', 'resources', 'roi', 'assumptions'];
const LAYOUT_VERSION = 2;
export type StandardSection = (typeof STANDARD_SECTIONS)[number];

/** The proposal's format: the business case (the Standard format was retired; saved layouts open as a business case). */
export type ProposalFormat = 'businessCase';

export interface CustomSection {
  title: string;
  /** Sanitized rich text (bold, italic, underline, lists, indents, size, color). */
  html: string;
  /**
   * An added page with the standard page header (a blank page): its red eyebrow above the heading and subtext below
   * it (null: turned off; '' shows a placeholder while editing and nothing once shared).
   */
  header?: { eyebrow: string | null; lede: string | null };
}

export interface ProposalLayout {
  /** Every section id in display order: standard ids and custom ids ("custom-…"). */
  order: string[];
  /** Standard sections the rep removed (can be added back). */
  hiddenSections: string[];
  /** Figures the rep removed, by key (can be added back). */
  hiddenValues: string[];
  custom: Record<string, CustomSection>;
  /**
   * Printed pages chosen by the rep: the sections that start a new page (the
   * first section always starts page 1). Null = the browser breaks pages itself.
   */
  pageStarts?: string[] | null;
  /** Document style: the standard proposal, or the business-case layout (cover page, stat cards). */
  format?: ProposalFormat;
  /**
   * Business-case format: its pages in order (built-in page ids and added
   * pages). Null = the standard set, following the sections kept above.
   */
  bcPages?: string[] | null;
  /** Business-case format: pages the rep added (formatted text), by id ("bcpage-…"). */
  bcCustom?: Record<string, CustomSection>;
  /** Business-case format: the order of the sections within each page, by page. */
  bcBlocks?: Record<string, string[]>;
  /** Business-case format: sections removed from each page (page → section id → its name, to list it for adding back). */
  bcHiddenBlocks?: Record<string, Record<string, string>>;
  /** Business-case format: sections copied from other pages, by page (see bcCopies.ts). */
  bcCopies?: Record<string, BcCopy[]>;
  /** Business-case format: bulleted list boxes added to pages, by page (see bcLists.ts). */
  bcLists?: Record<string, BcList[]>;
  /** Blank elements the rep added (Add → Blank elements), by page; their content lives with them. */
  bcElems?: Record<string, Elem[]>;
  /** Business-case format: extra space above sections, in px (page → section id → px). The standard spacing is the minimum. */
  bcGaps?: Record<string, Record<string, number>>;
  /** Business-case format: the cash flow chart's style (standard bars by default). */
  bcChart?: 'bar' | 'stacked';
  /** Business-case format: the implementation stages as cards (default) or a Gantt chart with a description list. */
  bcImpl?: 'cards' | 'gantt';
  /** Business case, several pilot go-lives, cards view: dates in each card (default) or one schedule table above them. */
  bcImplWaves?: 'dates' | 'schedule';
  /** Business case, Gantt view: the "What happens in each stage" list under the chart (shown by default). */
  bcImplDesc?: 'show' | 'hide';
  /** Business case, Gantt view: calendar months and dates (default), or Month 1, Month 2… with no dates. */
  bcImplDates?: 'dates' | 'relative';
  /** Business-case format: the callout under the returns table, asset value (default) or fall risk. */
  bcRoiCallout?: 'asset' | 'fall';
  /** Business-case format: a customer quote at the bottom of that callout. */
  bcRoiQuote?: boolean;
  /** Business case 'What the program returns': the Impacts view (sources of value and who they benefit) instead of the annual benefits. */
  /** How the ROI page shows the sources of value: the table (default), with impacts, or the top drivers. */
  bcRoiView?: 'impacts' | 'drivers';
  /** That view's impacts as icon chips with a legend (labeled pills by default). */
  bcImpactStyle?: 'chips';
  /** Impacts per source of value (rows not listed use the defaults). */
  bcImpacts?: Record<string, ImpactItem[]>;
  /** Business-case format: Executive Summary cards that span both columns. */
  bcExecWide?: string[];
  /** Business case, both pricing options: show the 'Four years from go-live' row (off by default). */
  bcFourYears?: boolean;
  /** Business case, both pricing options: the cash flow comparison as bars (default) or lines. */
  bcCompareChart?: 'bar' | 'line';
  /** Business case, equipment purchase: the overview cards as the summary (default) or unit prices. */
  bcInvCards?: 'units';
  /** Business case Executive Summary: the investment card as its usual lines (default) or post-pilot unit costs. */
  bcExecInv?: 'units';
  /** Business case Executive Summary: the 'What gets installed' card added (off by default; listed in Removed until added). */
  bcExecHardware?: true;
  /** Business case scope table: care names in full or short (AL, MC…); unset = short when the E-Call columns show. */
  bcSiteCare?: 'full' | 'short';
  /** Business case scope table: common areas folded into one line instead of a row each. */
  bcSiteAreas?: 'fold';
  /** Business case scope table: by room type (unset) or one row per community. */
  bcSiteTable?: 'community';
  /** Business case scope table by community: the totals cards above it expanded or off (unset = condensed). */
  bcSiteCommCards?: 'expanded' | 'off';
  /** Scope page, Rooms by type: the total cards over the table (condensed by default). */
  bcSiteTypeCards?: 'expanded' | 'off';
  /** Scope section's total cards: the Residents card (first; shown by default). */
  bcSiteResidents?: 'show' | 'hide';
  /** Scope section: the "Scoped and approved" stamp (shown once approved, by default). */
  bcSiteStamp?: 'show' | 'hide';
  /** Scope page total cards: the E-Call device types as chips in the card (default) or a card each. */
  bcSiteDevTypes?: 'each';
  /** The options comparison: this proposal's own scenarios once edited here (unset: the version's). */
  bcScenarios?: import('@/lib/quote/scenarios').Scenario[];
  /** The options comparison: option cards to choose from (off by default), What's included on the one-page version (off by default). */
  bcCmpSelect?: true;
  /** The options comparison's column order (option ids: "deal" and scenario ids); each product's columns stay together. */
  bcCmpOrder?: string[];
  /** The full comparison: the page each section was moved to (unset: its standard page). */
  bcCmpPlace?: Record<string, (typeof CMP_FULL)[number]>;
  bcCmpInclOne?: true;
  /** The options comparison's What's included rows (unset: the standard ones): order, marks by option column, rows the rep added. */
  bcCmpIncl?: Array<{ id: string; marks?: Record<string, boolean>; added?: true }>;
  /** One pagers (Resident Monitoring) showing the pilot community table: their page ids (off by default). */
  bcOpPilotTable?: string[];
  /** One pagers: "What gets installed" pictures condensed or large, by page id (unset = what fits the page). */
  bcOpHw?: Record<string, 'condensed' | 'large'>;
  /** One pagers with E-Call: page ids showing a row per device type (one "E-Call devices" row by default). */
  bcOpDevices?: string[];
  /** ...of those, pages hiding the price book item names under the device rows / the room coverage note. */
  bcOpDevNames?: string[];
  bcOpDevCover?: string[];
  /** Business case scope table (rooms by type) / equipment purchase table / its unit price cards: a column, row or card per E-Call device type. */
  bcSiteDevices?: true;
  /** Scope pages added from + Add (floor plans & scope): their plan notes left off (shown by default). */
  bcScopeNotes?: 'off';
  bcInvDevices?: true;
  bcInvDevCards?: true;
  /** Business case pilot page: the 'Measuring pilot success' element in its light style (dark by default). */
  bcPilotMeasure?: 'light';
  /** Business case scope table (Resident Monitoring deals): totals as a strip above the table, condensed or expanded (unset = in the table). */
  bcSiteTotals?: 'condensed' | 'expanded';
  /** Business case scope page, both products: which figure cards show (unset = both). */
  bcSiteCards?: 'sensors' | 'ecall';
  /** Business case 'What gets installed', both products: names and lines beside each photo instead of above. */
  bcHwLayout?: 'beside';
  /** Business case Executive Summary 'By community': the cost column per bed per month instead of the total. */
  bcExecComm?: 'perBed';
  /** Business case Executive Summary, E-Call only: 'The system' card shows the E-Call App instead of the features. */
  bcExecSystem?: 'app';
  /** Business case Executive Summary post-pilot unit costs: which products (unset = what the deal has). */
  bcExecUnitsFor?: 'rm' | 'ecall' | 'all';
  /** Business case Executive Summary: the page numbers in the cards' corners removed (all of them). */
  bcExecNoPageRefs?: true;
  /** Business case, E-Call only comparison: the costs as one card per system (default) or one table. */
  bcCompareCosts?: 'table';
  /** Business case, E-Call only: the example E-Call dashboard added to the investment page (off by default). */
  bcEcDash?: true;
  /** Products shown across the proposal (none: follow the deal, "Auto"). Only mixes the deal prices take effect. */
  bcMix?: 'mon' | 'ecall' | 'both';
  /** Products shown on single pages, overriding the proposal's (page id → mix). */
  bcPageMix?: Record<string, 'mon' | 'ecall' | 'both'>;
  /** E-Call-only deals: the return, four cases and cash flow pages added back (they're off by default: no ROI benefits). */
  bcEcRoi?: true;
  /** Business case returns page: the four outcome cases (stretch / target / base / underperforming), added by the rep. */
  bcCases?: true;
  /** That block as four cards instead of the table (default). */
  bcCasesView?: 'cards';
  /** Cases the rep took out of it (at least one stays). */
  bcCasesHide?: Array<'stretch' | 'target' | 'base' | 'underperforming'>;
  /** "What if" page: cases taken out of the ROI sensitivity table (at least one stays). */
  bcSensHide?: Array<'stretch' | 'target' | 'base' | 'underperforming'>;
  /** That table by community: a row per community (opening to its sources), or a column per community for one case. */
  bcSensView?: 'community' | 'columns';
  /** The case the by-community columns show (unset: the deal's selected case). */
  bcSensCase?: 'stretch' | 'target' | 'base' | 'underperforming' | 'avg';
  /** Communities (ids) opened to their sources in the by-community rows. */
  bcSensOpen?: string[];
  /** The by-community rows show each community's return on cost instead of dollars. */
  bcSensFig?: 'roc';
  /**
   * The communities (ids) the ROI analysis covers: Return by ROI type, the stress tests, ROI sensitivity and the ROI
   * calculator (unset: every community, including ones added later).
   */
  bcRoiComms?: string[];
  /** Don't name the chosen communities under the page titles (they're named by default when it isn't every one). */
  bcRoiCommsLine?: false;
  /**
   * Products left out of the ROI analysis (E-Call, common area sensors): their cost comes off the cost of Teton the
   * return is set against (unset: every product). Resident Monitoring is always in. Pricing pages show every product.
   */
  bcRoiOut?: Array<'ecall' | 'commonArea'>;
  /** "What to expect" table: where it's condensed ("-" = on its own page, else a copy's key). */
  bcExpectCondensed?: string[];
  /** "What to expect" table: where it's expanded to fill most of a page (same tokens as bcExpectCondensed). */
  bcExpectExpanded?: string[];
  /** ROI component key: shown on the returns page (added by the rep; it can also be copied to any page). */
  bcRoiKey?: true;
  /** ROI component key: where its Impacts pills show ("-" = its own place, else a copy's key). */
  bcKeyPills?: string[];
  /** Business case, E-Call comparison: the unit price cards show the extras (devices, buying instead). */
  bcCmpCards?: 'extras';
  /** Business case: that dashboard in dark colors (light by default). */
  bcEcDashTheme?: 'dark';
  /** Business case: that dashboard at its original, taller size (compact by default). */
  bcEcDashSize?: 'full';
  /** Business case, subscription: the overview cards as unit prices (default) or the summary. */
  bcOpexCards?: 'overview';
  /** Business case unit price cards: the original price crossed out beside the discounted one (investment / pilot page). */
  bcUnitDisc?: true;
  /** Business case community tables: the second cost figure below the main one or beside it, by table id (unset = the table's default). */
  bcCostSide?: Record<string, 'below' | 'beside'>;
  bcPilotUnitDisc?: true;
  /** Business case scope page, scope cards removed: the rooms table at full row height instead of compact. */
  bcSiteRows?: 'full';
  /** Business case tables shown with compact rows (table id → true); full rows otherwise. */
  bcCompact?: Record<string, true>;
  /** Business case, paid pilot: the monthly fees row shows the total over the pilot instead of per month. */
  bcPilotFees?: 'total';
  /** Table rows the rep removed (row key → its name, to list it for adding back). Both formats. */
  hiddenRows?: Record<string, string>;
  /** Table columns the rep removed (table.column key → its name). Both formats. */
  hiddenCols?: Record<string, string>;
  /** Columns that start out removed (DEFAULT_HIDDEN_COLS) and were added back. */
  shownCols?: string[];
  /** Totals columns' width (px; pages are a fixed width) as it was before columns were removed, so they keep it. */
  colWidths?: Record<string, number>;
  /** Column order per table (column keys after the first column). */
  colOrder?: Record<string, string[]>;
  /** Row order per table (row keys within the table), for tables whose rows can be moved. */
  rowOrder?: Record<string, string[]>;
  /** Business case: the template it was last formatted from (name kept for display). */
  /**
   * Proposal pages the prospect doesn't see (the Share dialog's page list, or a page's "Show in the deal room" switch).
   * The rep still has them; the prospect's view and every proposal PDF leave them out.
   */
  bcHiddenPages?: string[];
  /**
   * The rep's other deliverables (an ROI analysis, a pricing summary): each its own pages and wording, built from this
   * version's figures. Kept with the version (and the next one), never shared with the prospect.
   */
  bcDocs?: BcDoc[];
  bcTemplate?: { id: number; name: string; /** Its wording was applied too (not just its layout). */ wording?: boolean };
  /** 2 = saved with the current default order in mind. */
  version?: number;
}

/** What a document is for: sets its tab's icon and the pages it starts with. */
export const DOC_TYPES = ['roi', 'bc', 'pricing', 'other'] as const;
export type DocType = (typeof DOC_TYPES)[number];
/** A document beside the proposal: its own pages (a layout) and wording. */
export interface BcDoc {
  id: string;
  name: string;
  type: DocType;
  edits: TextEdits;
  layout: ProposalLayout;
}
export const DOC_ID = /^doc-[a-z0-9]{4,16}$/;
export const MAX_DOCS = 12;

export const DEFAULT_LAYOUT: ProposalLayout = { order: [...STANDARD_SECTIONS], hiddenSections: [], hiddenValues: [], custom: {}, pageStarts: null, format: 'businessCase', bcPages: null, bcCustom: {}, version: LAYOUT_VERSION };

/** The business-case format's built-in pages, in their standard order. */
/** One pagers (budgetary quotes): off until added; "op-{rm|ec|both}-{both|opex|capex}". */
export const ONE_PAGERS = (['rm', 'ec', 'both'] as const).flatMap((s) => (['both', 'opex', 'capex'] as const).map((m) => `op-${s}-${m}` as const));

/** The options comparison: three pages, or one. */
export const CMP_FULL = ['cmp-1', 'cmp-2', 'cmp-3'] as const;
export const CMP_ONE = 'cmp-one';
export const CMP_PAGES = [...CMP_FULL, CMP_ONE] as const;
export const isCmpPage = (id: string) => (CMP_PAGES as readonly string[]).includes(id);

export const BC_PAGES = ['cover', 'execsum', 'contents', 'sitescope', 'pilot', 'scope', 'roi', 'success', 'whatif', 'impact', 'summary', 'cashflow', 'implementation', 'expect', 'resources', 'roledesc', 'terms', 'assumptions'] as const;
export const isBcCustomId = (id: string) => id.startsWith('bcpage-');

const ID = /^[a-z0-9][a-z0-9_.-]{0,79}$/i;
export const isCustomId = (id: string) => id.startsWith('custom-');
const MAX_HTML = 50_000;

/**
 * Validate a stored or submitted layout. `cleanHtml` sanitizes custom-section
 * bodies (sanitize-html on the server; the identity on trusted reads).
 */
export function sanitizeLayout(input: unknown, cleanHtml: (html: string) => string, depth = 0): ProposalLayout {
  if (input == null) return structuredClone(DEFAULT_LAYOUT);
  if (typeof input !== 'object' || Array.isArray(input)) throw new Error('Layout must be an object');
  const raw = input as Record<string, unknown>;
  const ids = (v: unknown, max: number) => {
    if (v == null) return [];
    if (!Array.isArray(v) || v.length > max) throw new Error('Bad layout list');
    return Array.from(new Set(v.map((x) => {
      if (typeof x !== 'string' || !ID.test(x)) throw new Error('Bad layout id');
      return x;
    })));
  };

  const parseCustom = (v: unknown, isId: (id: string) => boolean): Record<string, CustomSection> => {
    const out: Record<string, CustomSection> = {};
    if (v == null) return out;
    if (typeof v !== 'object' || Array.isArray(v)) throw new Error('Bad custom sections');
    const entries = Object.entries(v as Record<string, unknown>);
    if (entries.length > 30) throw new Error('Too many added sections');
    for (const [id, e] of entries) {
      if (!isId(id) || !ID.test(id)) throw new Error('Bad section id');
      const c = e as Record<string, unknown>;
      if (!c || typeof c.title !== 'string' || typeof c.html !== 'string') throw new Error('Bad added section');
      if (c.title.length > 200 || c.html.length > MAX_HTML) throw new Error('Added section is too long');
      out[id] = { title: c.title, html: cleanHtml(c.html) };
      const h = c.header as Record<string, unknown> | undefined;
      if (h && typeof h === 'object') {
        const part = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : null);
        out[id].header = { eyebrow: part(h.eyebrow, 200), lede: part(h.lede, 1000) };
      }
    }
    return out;
  };
  const custom = parseCustom(raw.custom, isCustomId);
  const bcCustom = parseCustom(raw.bcCustom, isBcCustomId);
  const bcKnown = new Set<string>([...BC_PAGES, ...ONE_PAGERS, ...CMP_PAGES, ...Object.keys(bcCustom)]);

  // Order: keep known ids once and drop unknown ones. A standard section missing from a saved order (e.g. one
  // added to the template later) goes in after the standard section it normally follows; custom ones go last.
  const known = new Set<string>([...STANDARD_SECTIONS, ...Object.keys(custom)]);
  const order = ids(raw.order, 60).filter((id) => known.has(id));
  STANDARD_SECTIONS.forEach((id, i) => {
    if (order.includes(id)) return;
    const before = STANDARD_SECTIONS.slice(0, i).reverse().find((p) => order.includes(p));
    order.splice(before ? order.indexOf(before) + 1 : 0, 0, id);
  });
  for (const id of Object.keys(custom)) if (!order.includes(id)) order.push(id);

  // A layout saved before the default order changed, and still in the old default order (never rearranged):
  // move it to the new default, keeping each added section after the standard section it followed.
  let finalOrder = order;
  if ((Number(raw.version) || 1) < LAYOUT_VERSION && order.filter((id) => !isCustomId(id)).join() === OLD_DEFAULT.join()) {
    const leading = order.slice(0, order.findIndex((id) => !isCustomId(id)));
    const after = (std: string) => {
      const i = order.indexOf(std);
      const out: string[] = [];
      for (let j = i + 1; j < order.length && isCustomId(order[j]); j++) out.push(order[j]);
      return out;
    };
    finalOrder = [...leading, ...STANDARD_SECTIONS.flatMap((id) => [id, ...after(id)])];
  }

  return {
    version: LAYOUT_VERSION,
    order: finalOrder,
    hiddenSections: ids(raw.hiddenSections, 10).filter((id) => (STANDARD_SECTIONS as readonly string[]).includes(id)),
    hiddenValues: ids(raw.hiddenValues, 200),
    custom,
    pageStarts: raw.pageStarts == null ? null : ids(raw.pageStarts, 60).filter((id) => finalOrder.includes(id)),
    format: 'businessCase',
    bcPages: raw.bcPages == null ? null : ids(raw.bcPages, 160).filter((id) => bcKnown.has(id) || isScopePage(id)),
    bcCustom,
    bcHiddenPages: (() => {
      const v = ids(raw.bcHiddenPages, 160);
      return v.length ? v : undefined;
    })(),
    bcDocs: (() => {
      const v = raw.bcDocs;
      if (v == null || depth > 0) return undefined;
      if (!Array.isArray(v) || v.length > MAX_DOCS) throw new Error('Bad documents');
      const seen = new Set<string>();
      const out: BcDoc[] = [];
      for (const d of v as Array<Record<string, unknown>>) {
        if (!d || typeof d !== 'object' || typeof d.id !== 'string' || !DOC_ID.test(d.id) || seen.has(d.id)) throw new Error('Bad document');
        seen.add(d.id);
        const name = String(d.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Untitled document';
        const type = (DOC_TYPES as readonly string[]).includes(String(d.type)) ? (d.type as DocType) : 'other';
        const layout = sanitizeLayout(d.layout ?? null, cleanHtml, 1);
        delete layout.bcDocs;
        delete layout.bcHiddenPages;
        out.push({ id: d.id, name, type, edits: sanitizeEdits(d.edits ?? {}), layout });
      }
      return out.length ? out : undefined;
    })(),
    bcBlocks: (() => {
      const v = raw.bcBlocks;
      if (v == null) return {};
      if (typeof v !== 'object' || Array.isArray(v)) throw new Error('Bad page sections');
      const out: Record<string, string[]> = {};
      for (const [page, list] of Object.entries(v as Record<string, unknown>).slice(0, 40)) {
        if (!ID.test(page)) throw new Error('Bad page id');
        out[page] = ids(list, 20);
      }
      return out;
    })(),
    bcChart: raw.bcChart === 'stacked' ? 'stacked' : undefined,
    bcImpl: raw.bcImpl === 'gantt' ? 'gantt' : undefined,
    bcImplWaves: raw.bcImplWaves === 'schedule' ? 'schedule' : undefined,
    bcImplDesc: raw.bcImplDesc === 'hide' ? 'hide' : undefined,
    bcImplDates: raw.bcImplDates === 'relative' ? 'relative' : undefined,
    bcRoiCallout: raw.bcRoiCallout === 'fall' ? 'fall' : undefined,
    bcRoiQuote: raw.bcRoiQuote === true ? true : undefined,
    bcRoiView: raw.bcRoiView === 'impacts' || raw.bcRoiView === 'drivers' ? raw.bcRoiView : undefined,
    bcImpactStyle: raw.bcImpactStyle === 'chips' ? 'chips' : undefined,
    bcImpacts: sanitizeImpacts(raw.bcImpacts),
    bcExecWide: raw.bcExecWide == null ? undefined : ids(raw.bcExecWide, 20),
    bcFourYears: raw.bcFourYears === true ? true : undefined,
    bcCompareChart: raw.bcCompareChart === 'line' ? 'line' : undefined,
    bcInvCards: raw.bcInvCards === 'units' ? 'units' : undefined,
    bcExecInv: raw.bcExecInv === 'units' ? 'units' : undefined,
    bcExecHardware: raw.bcExecHardware === true ? true : undefined,
    bcSiteCare: raw.bcSiteCare === 'full' || raw.bcSiteCare === 'short' ? raw.bcSiteCare : undefined,
    bcSiteAreas: raw.bcSiteAreas === 'fold' ? 'fold' : undefined,
    bcSiteTable: raw.bcSiteTable === 'community' ? 'community' : undefined,
    bcSiteCommCards: raw.bcSiteCommCards === 'expanded' || raw.bcSiteCommCards === 'off' ? raw.bcSiteCommCards : undefined,
    bcSiteTypeCards: raw.bcSiteTypeCards === 'expanded' || raw.bcSiteTypeCards === 'off' ? raw.bcSiteTypeCards : undefined,
    bcSiteResidents: raw.bcSiteResidents === 'hide' ? 'hide' : undefined,
    bcSiteStamp: raw.bcSiteStamp === 'hide' ? 'hide' : undefined,
    bcSiteDevTypes: raw.bcSiteDevTypes === 'each' ? 'each' : undefined,
    bcOpHw: (() => {
      const v = raw.bcOpHw;
      if (v == null || typeof v !== 'object' || Array.isArray(v)) return undefined;
      const out: Record<string, 'condensed' | 'large'> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>)) if ((ONE_PAGERS as readonly string[]).includes(k) && (x === 'condensed' || x === 'large')) out[k] = x;
      return Object.keys(out).length ? out : undefined;
    })(),
    bcScenarios: raw.bcScenarios == null ? undefined : normalizeScenarios(raw.bcScenarios),
    bcCmpSelect: raw.bcCmpSelect === true ? true : undefined,
    bcCmpOrder: raw.bcCmpOrder == null ? undefined : ids(raw.bcCmpOrder, 13),
    bcCmpPlace: (() => {
      const v = raw.bcCmpPlace;
      if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
      const out: Record<string, (typeof CMP_FULL)[number]> = {};
      for (const [k, p] of Object.entries(v as Record<string, unknown>)) if (ID.test(k) && (CMP_FULL as readonly unknown[]).includes(p)) out[k] = p as (typeof CMP_FULL)[number];
      return Object.keys(out).length ? out : undefined;
    })(),
    bcCmpInclOne: raw.bcCmpInclOne === true ? true : undefined,
    bcCmpIncl: (() => {
      const v = raw.bcCmpIncl;
      if (!Array.isArray(v)) return undefined;
      const KEYS = ['mon-subscription', 'mon-capex', 'ec-subscription', 'ec-capex'];
      const out: NonNullable<ProposalLayout['bcCmpIncl']> = [];
      for (const r of v.slice(0, 40)) {
        if (!r || typeof r !== 'object' || typeof (r as { id?: unknown }).id !== 'string' || !ID.test((r as { id: string }).id) || out.some((x) => x.id === (r as { id: string }).id)) continue;
        const x = r as { id: string; marks?: unknown; added?: unknown };
        const marks: Record<string, boolean> = {};
        if (x.marks && typeof x.marks === 'object') for (const k of KEYS) if (typeof (x.marks as Record<string, unknown>)[k] === 'boolean') marks[k] = (x.marks as Record<string, boolean>)[k];
        out.push({ id: x.id, ...(Object.keys(marks).length ? { marks } : {}), ...(x.added === true ? { added: true as const } : {}) });
      }
      return out;
    })(),
    bcOpPilotTable: raw.bcOpPilotTable == null ? undefined : ids(raw.bcOpPilotTable, 9).filter((id) => (ONE_PAGERS as readonly string[]).includes(id)),
    bcSiteDevices: raw.bcSiteDevices === true ? true : undefined,
    bcScopeNotes: raw.bcScopeNotes === 'off' ? 'off' : undefined,
    bcInvDevices: raw.bcInvDevices === true ? true : undefined,
    bcInvDevCards: raw.bcInvDevCards === true ? true : undefined,
    bcOpDevices: raw.bcOpDevices == null ? undefined : ids(raw.bcOpDevices, 9).filter((id) => (ONE_PAGERS as readonly string[]).includes(id)),
    bcOpDevNames: raw.bcOpDevNames == null ? undefined : ids(raw.bcOpDevNames, 9).filter((id) => (ONE_PAGERS as readonly string[]).includes(id)),
    bcOpDevCover: raw.bcOpDevCover == null ? undefined : ids(raw.bcOpDevCover, 9).filter((id) => (ONE_PAGERS as readonly string[]).includes(id)),
    bcPilotMeasure: raw.bcPilotMeasure === 'light' ? 'light' : undefined,
    bcSiteTotals: raw.bcSiteTotals === 'condensed' || raw.bcSiteTotals === 'expanded' ? raw.bcSiteTotals : undefined,
    bcSiteCards: raw.bcSiteCards === 'sensors' || raw.bcSiteCards === 'ecall' ? raw.bcSiteCards : undefined,
    bcHwLayout: raw.bcHwLayout === 'beside' ? 'beside' : undefined,
    bcExecComm: raw.bcExecComm === 'perBed' ? 'perBed' : undefined,
    bcExecSystem: raw.bcExecSystem === 'app' ? 'app' : undefined,
    bcExecNoPageRefs: raw.bcExecNoPageRefs === true ? true : undefined,
    bcCompareCosts: raw.bcCompareCosts === 'table' ? 'table' : undefined,
    bcEcDash: raw.bcEcDash === true ? true : undefined,
    bcMix: raw.bcMix === 'mon' || raw.bcMix === 'ecall' || raw.bcMix === 'both' ? raw.bcMix : undefined,
    bcPageMix: (() => {
      const v = raw.bcPageMix;
      if (!v || typeof v !== 'object') return undefined;
      const out: Record<string, 'mon' | 'ecall' | 'both'> = {};
      for (const [k, m] of Object.entries(v as Record<string, unknown>).slice(0, 60)) if (typeof k === 'string' && k.length <= 80 && (m === 'mon' || m === 'ecall' || m === 'both')) out[k] = m;
      return Object.keys(out).length ? out : undefined;
    })(),
    bcEcRoi: raw.bcEcRoi === true ? true : undefined,
    bcCases: raw.bcCases === true ? true : undefined,
    bcCasesView: raw.bcCasesView === 'cards' ? 'cards' : undefined,
    bcCasesHide: (() => {
      const all = ['stretch', 'target', 'base', 'underperforming'] as const;
      const h = Array.isArray(raw.bcCasesHide) ? all.filter((c) => (raw.bcCasesHide as unknown[]).includes(c)) : [];
      return h.length && h.length < all.length ? h : undefined;
    })(),
    bcSensHide: (() => {
      const all = ['stretch', 'target', 'base', 'underperforming'] as const;
      const h = Array.isArray(raw.bcSensHide) ? all.filter((c) => (raw.bcSensHide as unknown[]).includes(c)) : [];
      return h.length && h.length < all.length ? h : undefined;
    })(),
    bcSensView: raw.bcSensView === 'community' || raw.bcSensView === 'columns' ? raw.bcSensView : undefined,
    bcSensCase: (['stretch', 'target', 'base', 'underperforming', 'avg'] as const).find((c) => c === raw.bcSensCase),
    bcSensOpen: Array.isArray(raw.bcSensOpen) ? [...new Set(raw.bcSensOpen.filter((x): x is string => typeof x === 'string' && ID.test(x)))].slice(0, 60) : undefined,
    bcSensFig: raw.bcSensFig === 'roc' ? 'roc' : undefined,
    bcRoiComms: (() => {
      const ids = Array.isArray(raw.bcRoiComms) ? [...new Set(raw.bcRoiComms.filter((x): x is string => typeof x === 'string' && ID.test(x)))].slice(0, 200) : [];
      return ids.length ? ids : undefined;
    })(),
    bcRoiCommsLine: raw.bcRoiCommsLine === false ? false : undefined,
    bcRoiOut: (() => {
      const o = (['ecall', 'commonArea'] as const).filter((p) => Array.isArray(raw.bcRoiOut) && raw.bcRoiOut.includes(p));
      return o.length ? o : undefined;
    })(),
    bcExpectCondensed: scopeTokens(raw.bcExpectCondensed),
    bcExpectExpanded: scopeTokens(raw.bcExpectExpanded),
    bcRoiKey: raw.bcRoiKey === true ? true : undefined,
    bcKeyPills: scopeTokens(raw.bcKeyPills),
    bcCmpCards: raw.bcCmpCards === 'extras' ? 'extras' : undefined,
    bcEcDashTheme: raw.bcEcDashTheme === 'dark' ? 'dark' : undefined,
    bcEcDashSize: raw.bcEcDashSize === 'full' ? 'full' : undefined,
    bcExecUnitsFor: raw.bcExecUnitsFor === 'rm' || raw.bcExecUnitsFor === 'ecall' || raw.bcExecUnitsFor === 'all' ? raw.bcExecUnitsFor : undefined,
    bcOpexCards: raw.bcOpexCards === 'overview' ? 'overview' : undefined,
    bcUnitDisc: raw.bcUnitDisc === true ? true : undefined,
    bcCostSide: (() => {
      const v = raw.bcCostSide;
      if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
      const out: Record<string, 'below' | 'beside'> = {};
      for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 40)) if (/^[a-z0-9-]{1,40}$/i.test(k) && (x === 'below' || x === 'beside')) out[k] = x;
      return Object.keys(out).length ? out : undefined;
    })(),
    bcPilotUnitDisc: raw.bcPilotUnitDisc === true ? true : undefined,
    bcSiteRows: raw.bcSiteRows === 'full' ? 'full' : undefined,
    bcCompact: (() => {
      const v = raw.bcCompact;
      if (!v || typeof v !== 'object') return undefined;
      const out: Record<string, true> = {};
      for (const k of Object.keys(v as object).slice(0, 100)) if ((v as Record<string, unknown>)[k] === true) out[k.slice(0, 80)] = true;
      return Object.keys(out).length ? out : undefined;
    })(),
    bcPilotFees: raw.bcPilotFees === 'total' ? 'total' : undefined,
    bcTemplate: (() => {
      const t = raw.bcTemplate as { id?: unknown; name?: unknown } | null | undefined;
      if (!t || typeof t !== 'object' || !Number.isInteger(t.id) || Number(t.id) <= 0) return undefined;
      return { id: Number(t.id), name: String(t.name ?? '').slice(0, 80), wording: (t as { wording?: unknown }).wording === true ? true : undefined };
    })(),
    bcCopies: sanitizeCopies(raw.bcCopies, (id) => ID.test(id)),
    bcLists: sanitizeLists(raw.bcLists, (id) => ID.test(id)),
    bcElems: sanitizeElems(raw.bcElems, (id) => ID.test(id)),
    bcHiddenBlocks: (() => {
      const v = raw.bcHiddenBlocks;
      if (v == null) return {};
      if (typeof v !== 'object' || Array.isArray(v)) throw new Error('Bad removed sections');
      const out: Record<string, Record<string, string>> = {};
      for (const [page, m] of Object.entries(v as Record<string, unknown>).slice(0, 40)) {
        if (!ID.test(page) || !m || typeof m !== 'object' || Array.isArray(m)) throw new Error('Bad removed sections');
        const inner: Record<string, string> = {};
        for (const [id, label] of Object.entries(m as Record<string, unknown>).slice(0, 20)) {
          if (!ID.test(id) || typeof label !== 'string') throw new Error('Bad removed section');
          inner[id] = label.slice(0, 80);
        }
        if (Object.keys(inner).length) out[page] = inner;
      }
      return out;
    })(),
    bcGaps: (() => {
      const v = raw.bcGaps;
      if (v == null || typeof v !== 'object' || Array.isArray(v)) return undefined;
      const out: Record<string, Record<string, number>> = {};
      for (const [page, m] of Object.entries(v as Record<string, unknown>).slice(0, 40)) {
        if (!ID.test(page) || !m || typeof m !== 'object' || Array.isArray(m)) continue;
        const inner: Record<string, number> = {};
        for (const [id, px] of Object.entries(m as Record<string, unknown>).slice(0, 20)) {
          const n = Math.round(Number(px));
          if (ID.test(id) && Number.isFinite(n) && n > 0) inner[id] = Math.min(MAX_BC_GAP, n);
        }
        if (Object.keys(inner).length) out[page] = inner;
      }
      return Object.keys(out).length ? out : undefined;
    })(),
    hiddenRows: (() => {
      const v = raw.hiddenRows;
      if (v == null) return undefined;
      if (typeof v !== 'object' || Array.isArray(v)) throw new Error('Bad removed rows');
      const out: Record<string, string> = {};
      for (const [id, label] of Object.entries(v as Record<string, unknown>).slice(0, 200)) {
        if (!ID.test(id) || typeof label !== 'string') throw new Error('Bad removed row');
        out[id] = label.slice(0, 80);
      }
      return Object.keys(out).length ? out : undefined;
    })(),
    colOrder: (() => {
      const v = raw.colOrder;
      if (v == null || typeof v !== 'object' || Array.isArray(v)) return undefined;
      const out: Record<string, string[]> = {};
      for (const [t, keys] of Object.entries(v as Record<string, unknown>).slice(0, 60)) {
        if (!ID.test(t) || !Array.isArray(keys)) continue;
        const ks = keys.filter((k): k is string => typeof k === 'string' && ID.test(k)).slice(0, 30);
        if (ks.length) out[t] = ks;
      }
      return Object.keys(out).length ? out : undefined;
    })(),
    rowOrder: (() => {
      const v = raw.rowOrder;
      if (v == null || typeof v !== 'object' || Array.isArray(v)) return undefined;
      const out: Record<string, string[]> = {};
      for (const [t, keys] of Object.entries(v as Record<string, unknown>).slice(0, 60)) {
        if (!ID.test(t) || !Array.isArray(keys)) continue;
        const ks = keys.filter((k): k is string => typeof k === 'string' && ID.test(k)).slice(0, 40);
        if (ks.length) out[t] = ks;
      }
      return Object.keys(out).length ? out : undefined;
    })(),
    colWidths: (() => {
      const v = raw.colWidths;
      if (v == null || typeof v !== 'object' || Array.isArray(v)) return undefined;
      const out: Record<string, number> = {};
      for (const [id, w] of Object.entries(v as Record<string, unknown>).slice(0, 100)) if (ID.test(id) && typeof w === 'number' && w > 0 && w < 1000) out[id] = Math.round(w);
      return Object.keys(out).length ? out : undefined;
    })(),
    shownCols: Array.isArray(raw.shownCols) ? (raw.shownCols as unknown[]).filter((x): x is string => typeof x === 'string' && ID.test(x)).slice(0, 40) : undefined,
    hiddenCols: (() => {
      const v = raw.hiddenCols;
      if (v == null) return undefined;
      if (typeof v !== 'object' || Array.isArray(v)) throw new Error('Bad removed columns');
      const out: Record<string, string> = {};
      for (const [id, label] of Object.entries(v as Record<string, unknown>).slice(0, 100)) {
        if (!ID.test(id) || typeof label !== 'string') throw new Error('Bad removed column');
        out[id] = label.slice(0, 80);
      }
      return Object.keys(out).length ? out : undefined;
    })(),
  };
}

/** Number of ways a layout differs from the standard one (for the toolbar). */
export function layoutChanges(l: ProposalLayout): number {
  const reordered = l.order.filter((id) => !isCustomId(id)).join() !== STANDARD_SECTIONS.join() ? 1 : 0;
  return reordered + l.hiddenSections.length + l.hiddenValues.length + Object.keys(l.custom).length + (l.pageStarts ? 1 : 0) + (l.bcPages ? 1 : 0) + Object.keys(l.bcCustom ?? {}).length + (Object.keys(l.bcBlocks ?? {}).length ? 1 : 0) + Object.values(l.bcHiddenBlocks ?? {}).reduce((n, m) => n + Object.keys(m).length, 0) + Object.values(l.bcCopies ?? {}).reduce((n, cs) => n + cs.length, 0) + Object.values(l.bcLists ?? {}).reduce((n, cs) => n + cs.length, 0) + Object.values(l.bcElems ?? {}).reduce((n, cs) => n + cs.length, 0) + Object.values(l.bcGaps ?? {}).reduce((n, m) => n + Object.keys(m).length, 0) + Object.keys(l.hiddenRows ?? {}).length + Object.keys(l.hiddenCols ?? {}).length + (l.shownCols?.length ?? 0) + Object.keys(l.colOrder ?? {}).length + Object.keys(l.rowOrder ?? {}).length;
}

/** Table columns that start out removed (table id + heading key → their name in the Removed list). */
export const DEFAULT_HIDDEN_COLS: Record<string, string> = {
  'opinv.bc.inv.convcredits': 'Conv. credits column · The investment',
  'pilotinv.bc.inv.convcredits': 'Conv. credits column · The pilot',
};

/** The columns removed from tables: the rep's, plus the ones that start out removed and weren't added back. */
/** A per-place switch list: "-" (a section in its own place) or copy keys. */
function scopeTokens(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = [...new Set(v.filter((x): x is string => typeof x === 'string' && /^(-|[a-z0-9]{4,12})$/.test(x)))].slice(0, 40);
  return out.length ? out : undefined;
}
/** The token of a section's place for those lists: "-" in its own place, else its copy's key. */
export const scopeToken = (scope: string) => (scope ? scope.slice(6, -1) : '-');

export function hiddenColsOf(l: Pick<ProposalLayout, 'hiddenCols' | 'shownCols'>): Record<string, string> {
  const shown = new Set(l.shownCols ?? []);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(DEFAULT_HIDDEN_COLS)) if (!shown.has(k)) out[k] = v;
  return { ...out, ...(l.hiddenCols ?? {}) };
}
