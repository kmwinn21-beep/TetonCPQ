/**
 * Documents beside the proposal: an ROI analysis, a pricing summary, anything else a rep builds from the deal's
 * figures but doesn't share. Each is its own set of pages (a layout) with its own wording, kept in the proposal's
 * layout (so it carries to the next version and into templates). Only the Proposal reaches the prospect, minus the
 * pages the rep hides from them.
 */
import { bcPagesOf } from './bcPages';
import { DOC_ID, MAX_DOCS, type BcDoc, type DocType, type ProposalLayout } from './layout';
import type { TextEdits } from './text';

export interface DocTypeInfo {
  label: string;
  /** The tab's icon: a letter on a colored square. */
  letter: string;
  color: string;
  sub: string;
  /** The built-in pages it starts with (those the deal can show). */
  pages: string[];
  /** How the starter pages are described in the New document dialog. */
  pagesLabel: string;
}

export const DOC_TYPE_INFO: Record<DocType, DocTypeInfo> = {
  roi: { label: 'ROI', letter: 'R', color: '#2E9C6A', sub: 'Returns, sources of value, what if', pages: ['cover', 'roi', 'success', 'whatif', 'summary', 'assumptions'], pagesLabel: 'Return, measuring success, what if, year 1 summary and assumptions' },
  bc: { label: 'Business case', letter: 'B', color: '#3F8CEA', sub: 'Problem, outcomes, plan', pages: ['cover', 'execsum', 'pilot', 'roi', 'implementation', 'expect'], pagesLabel: 'Executive summary, pilot, return, implementation and what to expect' },
  pricing: { label: 'Pricing', letter: '$', color: '#E0715F', sub: 'Investment, options, terms', pages: ['cover', 'scope', 'summary', 'cashflow', 'terms'], pagesLabel: 'Investment, year 1 summary, cash flow and terms' },
  other: { label: 'Other', letter: '•', color: '#6B7380', sub: 'Anything else', pages: ['cover'], pagesLabel: 'A cover page' },
};

export type DocStart = 'starter' | 'blank' | 'copy' | 'template';

/** Layout parts kept per page (keyed by page id): what a page brings with it when copied. */
const PAGE_MAPS = ['bcCustom', 'bcBlocks', 'bcHiddenBlocks', 'bcCopies', 'bcLists', 'bcElems', 'bcGaps', 'bcPageMix'] as const;

const rand = () => Math.random().toString(36).slice(2, 10).padEnd(6, '0');
export const newDocId = () => `doc-${rand()}`;
export const newPageId = () => `bcpage-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export const docsOf = (l: Pick<ProposalLayout, 'bcDocs'>): BcDoc[] => l.bcDocs ?? [];
export const hiddenOf = (l: Pick<ProposalLayout, 'bcHiddenPages'>): Set<string> => new Set(l.bcHiddenPages ?? []);

/** Drop per-page settings of pages not in the list (a cloned layout keeps only what its own pages use). */
function prune(l: ProposalLayout): ProposalLayout {
  const pages = new Set(bcPagesOf(l));
  const out = { ...l } as unknown as Record<string, unknown>;
  for (const k of PAGE_MAPS) {
    const m = out[k] as Record<string, unknown> | undefined;
    if (!m) continue;
    out[k] = Object.fromEntries(Object.entries(m).filter(([id]) => pages.has(id)));
  }
  return out as unknown as ProposalLayout;
}

/** A layout for a document, started from the proposal's: its table and view settings, none of its other documents. */
function baseLayout(proposal: ProposalLayout, pages: string[]): ProposalLayout {
  const l = structuredClone(proposal);
  delete l.bcDocs;
  delete l.bcHiddenPages;
  delete l.bcTemplate;
  l.bcPages = pages;
  return prune(l);
}

/**
 * A new document. 'template': a saved template's pages and wording; 'starter': the type's pages, filled from the deal; 'blank': a cover and one blank page;
 * 'copy': copies of the proposal pages picked (their sections and settings come along). The proposal's wording
 * comes along too, so the pages read as they do in the proposal.
 */
export function createDoc(proposal: { edits: TextEdits; layout: ProposalLayout }, opts: { name: string; type: DocType; start: DocStart; pick?: string[]; id?: string; content?: { edits: TextEdits; layout: ProposalLayout } }): BcDoc {
  const name = opts.name.replace(/\s+/g, ' ').trim().slice(0, 60) || `${DOC_TYPE_INFO[opts.type].label} document`;
  // 'template': the pages and wording a saved template makes (see templateDoc in templates.ts).
  if (opts.start === 'template' && opts.content) return { id: opts.id ?? newDocId(), name, type: opts.type, edits: { ...opts.content.edits }, layout: prune(structuredClone(opts.content.layout)) };
  let layout: ProposalLayout;
  if (opts.start === 'copy') {
    const have = bcPagesOf(proposal.layout);
    const pick = (opts.pick ?? []).filter((p) => have.includes(p));
    layout = baseLayout(proposal.layout, pick.length ? pick : ['cover']);
  } else if (opts.start === 'blank') {
    const blank = newPageId();
    layout = baseLayout(proposal.layout, ['cover']);
    layout.bcPages = ['cover', blank];
    layout.bcCustom = { ...(layout.bcCustom ?? {}), [blank]: { title: '', html: '', header: { eyebrow: '', lede: '' } } };
  } else {
    layout = baseLayout(proposal.layout, [...DOC_TYPE_INFO[opts.type].pages]);
  }
  return { id: opts.id ?? newDocId(), name, type: opts.type, edits: { ...proposal.edits }, layout };
}

export const canAddDoc = (l: Pick<ProposalLayout, 'bcDocs'>) => docsOf(l).length < MAX_DOCS;
/** A new document takes the version's ROI choice of communities and products (one choice for every page of the version). */
export const addDoc = (l: ProposalLayout, d: BcDoc): ProposalLayout => {
  if (!canAddDoc(l)) return l;
  const layout = { ...d.layout, bcRoiComms: l.bcRoiComms, bcRoiCommsLine: l.bcRoiCommsLine, bcRoiOut: l.bcRoiOut };
  if (!layout.bcRoiComms) delete layout.bcRoiComms;
  if (!layout.bcRoiOut) delete layout.bcRoiOut;
  if (layout.bcRoiCommsLine === undefined) delete layout.bcRoiCommsLine;
  return { ...l, bcDocs: [...docsOf(l), { ...d, layout }] };
};
export const removeDoc = (l: ProposalLayout, id: string): ProposalLayout => {
  const left = docsOf(l).filter((d) => d.id !== id);
  return { ...l, bcDocs: left.length ? left : undefined };
};
export const patchDoc = (l: ProposalLayout, id: string, patch: Partial<Omit<BcDoc, 'id'>>): ProposalLayout => ({ ...l, bcDocs: docsOf(l).map((d) => (d.id === id ? { ...d, ...patch } : d)) });
export const isDocId = (id: string) => DOC_ID.test(id);

/** Why a page can't go to a layout (null: it can). Built-in pages are there once per document. */
export function copyBlock(page: string, to: ProposalLayout): string | null {
  return bcPagesOf(to).includes(page) ? 'It’s already there' : null;
}

/**
 * A page copied from one set of pages to another, at the end: the page, its sections and settings, and wording
 * the target hasn't changed itself. Unchanged when the page is already there.
 */
export function copyPage(from: { edits: TextEdits; layout: ProposalLayout }, page: string, to: { edits: TextEdits; layout: ProposalLayout }): { edits: TextEdits; layout: ProposalLayout } {
  if (copyBlock(page, to.layout) || !bcPagesOf(from.layout).includes(page)) return to;
  const layout = { ...to.layout, bcPages: [...bcPagesOf(to.layout), page] } as unknown as Record<string, unknown>;
  const src = from.layout as unknown as Record<string, unknown>;
  for (const k of PAGE_MAPS) {
    const m = src[k] as Record<string, unknown> | undefined;
    if (m && m[page] !== undefined) layout[k] = { ...((layout[k] as Record<string, unknown>) ?? {}), [page]: structuredClone(m[page]) };
  }
  const edits = { ...from.edits, ...to.edits };
  return { edits, layout: layout as unknown as ProposalLayout };
}

/** A page taken out of a set of pages (moved elsewhere): its per-page settings go with it. */
export function dropPage(l: ProposalLayout, page: string): ProposalLayout {
  const out = { ...l, bcPages: bcPagesOf(l).filter((p) => p !== page) } as unknown as Record<string, unknown>;
  for (const k of PAGE_MAPS) {
    const m = out[k] as Record<string, unknown> | undefined;
    if (m && m[page] !== undefined) {
      const { [page]: _gone, ...rest } = m;
      void _gone;
      out[k] = rest;
    }
  }
  const hidden = (l.bcHiddenPages ?? []).filter((p) => p !== page);
  out.bcHiddenPages = hidden.length ? hidden : undefined;
  return out as unknown as ProposalLayout;
}

/** Pages the rep can't hide from the prospect: the cover, and the last page shown after it. */
export function canHide(l: ProposalLayout, page: string): boolean {
  if (page === 'cover') return false;
  const hidden = hiddenOf(l);
  return hidden.has(page) || bcPagesOf(l).filter((p) => !hidden.has(p) && p !== page && p !== 'cover').length > 0;
}

/** Show (true) or hide a proposal page from the prospect. */
export function setShown(l: ProposalLayout, page: string, shown: boolean): ProposalLayout {
  const hidden = hiddenOf(l);
  if (shown) hidden.delete(page);
  else if (canHide(l, page)) hidden.add(page);
  const list = bcPagesOf(l).filter((p) => hidden.has(p));
  return { ...l, bcHiddenPages: list.length ? list : undefined };
}

/**
 * What the prospect gets: the proposal's pages without the hidden ones, and none of the rep's documents (their
 * wording never leaves the server for a prospect).
 */
export function prospectLayout(l: ProposalLayout): ProposalLayout {
  const hidden = hiddenOf(l);
  const out = { ...l, bcPages: bcPagesOf(l).filter((p) => !hidden.has(p)) };
  delete out.bcDocs;
  delete out.bcHiddenPages;
  return out;
}

/** A document's file name part ("ROI analysis"), safe for a file name. */
export const docFileName = (name: string) => name.replace(/[\\/:*?"<>|]+/g, '-').trim() || 'Document';

/** Keys sorted, so two copies of the same content print the same. */
const stable = (v: unknown): unknown => (Array.isArray(v) ? v.map(stable) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, stable((v as Record<string, unknown>)[k])])) : v);
/** A short fingerprint of a document's pages and wording, to tell whether it changed between versions. */
export function docPrint(d: Pick<BcDoc, 'edits' | 'layout'>): string {
  const s = JSON.stringify(stable([d.edits, d.layout]));
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
}
