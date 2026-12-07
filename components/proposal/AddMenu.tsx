'use client';

/**
 * The business case's floating "+ Add" button (bottom right, while editing): it opens a list of everything that can
 * be added here (pages after the page in view; sections, elements and text onto it), searchable and grouped. Things
 * removed from a page or table come back from its options drawer instead. Adding one goes to it on the page and
 * selects it, so its options are ready in the options panel.
 */
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Collapse } from '@/components/form/fields';
import { PagePeek } from './AddPreview';
import { useNewPageId, useProposalText } from './EditableText';
import { useInspector } from './inspectorContext';
import { useAddables, type Addable } from './ProposalSections';
import type { OnePagerInfo } from '@/lib/proposal/onePager';
import { useBcRegistry, type BcRegistry } from './bcRegistry';
import { addCopy, copyBlockId, hasCopy, newCopyKey } from '@/lib/proposal/bcCopies';
import { listBlockId, newListKey } from '@/lib/proposal/bcLists';
import { addStarterElem, addStarterList, type ElementDefaults } from '@/lib/proposal/elementDefaults';
import { CASE_KINDS, elemBlockId, ELEM_KINDS, ELEM_NAMES, MAX_ELEMS_PER_PAGE, newElemKey } from '@/lib/proposal/elems';
import type { CustomSection, ProposalLayout } from '@/lib/proposal/layout';
import { ScopePicker, usePlanPageCounts, withScopePages, type ScopeInfo } from './ScopePicker';
import { useScopeData } from './ScopeData';
import { bcPagesOf, insertBcPage } from '@/lib/proposal/bcPages';
import { scopePageOrder, scopePlanId, scopeSumId, SCOPE_ALL } from '@/lib/proposal/scopePages';
import { defaultBcPages } from '@/lib/proposal/bcPages';
import { matchesTemplate } from '@/lib/proposal/templates';
import type { BcTemplate } from '@/lib/data/bcTemplates';
import { TemplatePreview, TemplateQuick, tplIcon, tplKey, useTemplates, useTemplateUse, type PreviewFn, type TplChoice } from './TemplatePicker';
import { personaTone, SaveTemplateDialog } from './TemplateMenu';

/** Opens + Add from elsewhere (the toolbar's Template button): window.dispatchEvent(new CustomEvent(ADD_OPEN, { detail: { group } })). */
export const ADD_OPEN = 'bc-add-open';
/** Set once someone has seen (or dismissed) the "Templates are in + Add now" tip. */
const TIP_KEY = 'bc-tpl-tip-seen';
const readTip = () => {
  try {
    return window.localStorage.getItem(TIP_KEY) === '1';
  } catch {
    return true;
  }
};
const markTip = () => {
  try {
    window.localStorage.setItem(TIP_KEY, '1');
  } catch {
    /* private window: the tip just shows again */
  }
};

/** The Templates group: the standard business case, then every template the viewer can use. */
function templateAddables(templates: BcTemplate[] | null, layout: ProposalLayout): Addable[] {
  if (!templates) return [];
  const stdPages = defaultBcPages(layout).length;
  const std: Addable = { key: tplKey('standard'), group: 'template', tpl: 'standard', opens: true, name: 'Standard', sub: `The default business case · ${stdPages} pages`, add: (l) => l, go: {} };
  return [
    std,
    ...templates.map((t): Addable => ({ key: tplKey(t), group: 'template', tpl: t, opens: true, name: t.name, sub: [t.persona, t.description, `${t.pages ?? stdPages} pages`].filter(Boolean).join(' · '), add: (l) => l, go: {} })),
  ];
}

/** The page "here" is: the one selected in the options panel, else the one in the middle of the screen. */
function pageHere(selected: string | null | undefined): string | null {
  if (selected) return selected;
  if (typeof document === 'undefined') return null;
  const mid = window.innerHeight / 2;
  let best: { id: string; d: number } | null = null;
  document.querySelectorAll<HTMLElement>('[data-bc-page]').forEach((el) => {
    const r = el.getBoundingClientRect();
    const d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid));
    if (!best || d < best.d) best = { id: el.dataset.bcPage ?? '', d };
  });
  return (best as { id: string } | null)?.id || null;
}

/**
 * Sections from other pages that can be copied onto `here`: not its own sections, and not one already copied there
 * (a section appears once per page). Only sections the deal has are in the registry.
 */
export function copyAddables(reg: BcRegistry, layout: Pick<ProposalLayout, 'bcCopies'>, here: string): Addable[] {
  const bp = reg.blocksOf[here]?.[0];
  if (!bp) return [];
  const mine = reg.blocksOf[here] ?? [];
  const out: Addable[] = [];
  reg.sections.forEach((sec, src) => {
    if (sec.page === here || mine.some((b) => hasCopy(layout, b, src))) return;
    const key = newCopyKey();
    out.push({
      key: `copy-${src}`,
      group: 'copy',
      name: sec.label,
      sub: `From ${reg.titleOf(sec.page)}`,
      add: (l) => addCopy(l, bp, src, key),
      go: { page: here, blocksPage: bp, block: copyBlockId(key) },
    });
  });
  return out;
}

/** A bulleted list box for `here` (the page in view): one column to start, at the end of the page. */
export function textAddables(reg: BcRegistry, here: string, elements: ElementDefaults | null = null): Addable[] {
  const bp = reg.blocksOf[here]?.[0];
  if (!bp) return [];
  const key = newListKey();
  // The company's list (heading, columns, bullets) when Default text has one; its wording comes as edits.
  const edits = addStarterList({ bcLists: {}, hiddenValues: [] }, bp, elements, key).edits;
  return [{ key: 'text-list', group: 'text', name: 'Bulleted list', sub: `Adds to ${reg.titleOf(here)}`, add: (l) => addStarterList(l, bp, elements, key).layout, edits, company: !!elements?.list, go: { page: here, blocksPage: bp, block: listBlockId(key) } }];
}

/** Blank elements for `here` (the page in view): added at the end of the page, then moved like any section. */
export function blankAddables(reg: BcRegistry, layout: Pick<ProposalLayout, 'bcElems'>, here: string, elements: ElementDefaults | null = null): Addable[] {
  const bp = reg.blocksOf[here]?.[0];
  if (!bp || (layout.bcElems?.[bp]?.length ?? 0) >= MAX_ELEMS_PER_PAGE) return [];
  return ELEM_KINDS.map((kind) => {
    const key = newElemKey();
    return { key: `blank-${kind}`, group: CASE_KINDS.includes(kind) ? ('case' as const) : ('blank' as const), name: ELEM_NAMES[kind].name, sub: ELEM_NAMES[kind].sub, add: (l: ProposalLayout) => addStarterElem(l, bp, kind, elements, key), company: !!elements?.[kind], go: { page: here, blocksPage: bp, block: elemBlockId(key) } };
  });
}

/** A company page from Templates → Default text (published). */
export interface CompanyPageInfo {
  id: string;
  title: string;
  category: string | null;
  page: CustomSection | null;
}

/** Add `section` as page `id`, right after `here` (at the end when there's no page here). */
const addPageAfter = (here: string | null, id: string, section: CustomSection) => (l: ProposalLayout): ProposalLayout => {
  const pages = bcPagesOf(l);
  const i = here ? pages.indexOf(here) : -1;
  return { ...l, bcPages: insertBcPage(pages, i < 0 ? pages.length : i + 1, id), bcCustom: { ...(l.bcCustom ?? {}), [id]: structuredClone(section) } };
};

/**
 * New pages: a blank page with the standard header (eyebrow, heading, subtext), a page of text, and the company's
 * pages not already in the proposal (copied with their id, so one appears once).
 */
export function pageAddables(here: string | null, newId: () => string, company: CompanyPageInfo[], layout: Pick<ProposalLayout, 'bcCustom'>): Addable[] {
  const after = here ? 'after this page' : 'at the end';
  const blank = newId();
  const text = newId();
  const out: Addable[] = [
    { key: 'page-blank', group: 'page', name: 'Blank page', sub: `Logo, page name, eyebrow, heading and subtext · adds ${after}`, add: addPageAfter(here, blank, { title: '', html: '', header: { eyebrow: '', lede: '' } }), go: { page: blank } },
    { key: 'page-text', group: 'page', name: 'Page of text', sub: `A heading and formatted text · adds ${after}`, add: addPageAfter(here, text, { title: 'New page', html: '' }), go: { page: text } },
  ];
  for (const c of company) {
    if (!c.page || layout.bcCustom?.[c.id]) continue;
    out.push({ key: `page-co-${c.id}`, group: 'page', name: c.title, sub: `Company page${c.category ? ` · ${c.category}` : ''}`, add: addPageAfter(here, c.id, c.page), go: { page: c.id } });
  }
  return out;
}

const GROUPS: Array<{ key: Addable['group']; title: string; note?: string; chip: string; icon: string; tone: string }> = [
  { key: 'template', title: 'Templates', note: 'replace the layout, or add their pages', chip: 'Templates', icon: '▦', tone: 'bg-[#F1E9FB] text-[#6A3FB0]' },
  { key: 'onepager', title: 'One pagers', note: 'budgetary quotes', chip: 'One pagers', icon: '$', tone: 'bg-[#FDF0EE] text-[#A63A22]' },
  { key: 'page', title: 'Pages', chip: 'Pages', icon: '▤', tone: 'bg-[#EEF5FE] text-[#1F5FB5]' },
  { key: 'scope', title: 'Floor plans & scope', chip: 'Floor plans', icon: '⌗', tone: 'bg-[#E9F6F6] text-[#0F6B6E]' },
  { key: 'blank', title: 'Blank elements', note: 'your own cards, tables, boxes', chip: 'Blank', icon: '▢', tone: 'bg-[#FFF4D6] text-[#8A5A00]' },
  { key: 'case', title: 'Case study', note: 'results from Teton’s published case studies', chip: 'Case study', icon: '★', tone: 'bg-[#FDF0EE] text-[#A63A22]' },
  { key: 'copy', title: 'Sections from other pages', chip: 'From other pages', icon: '⧉', tone: 'bg-[#E9F6F6] text-[#0F6B6E]' },
  { key: 'text', title: 'Text', chip: 'Text', icon: '•', tone: 'bg-[#EEF4FD] text-[#1F5FB5]' },
];

/** The hover preview's width, and its picture's height: a whole page, or the part of one around a section. */
const PEEK_W = 300;
const PEEK_PAGE_H = 357;
const PEEK_PART_H = 220;
/** A template's quick preview is wider: its pages side by side. */
const TPL_PEEK_W = 340;
/** A mouse or trackpad (phones open previews with the eye button instead). */
const canHover = () => typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

const esc = (s: string) => (typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(s) : s);

/**
 * Floor plans & scope: the picker, the all-communities summary, and everything for one community (its summary and
 * every page of its plans), while some of it is still out.
 */
function scopeAddables(info: ScopeInfo | null, plans: Array<{ id: number; communityId: string; name: string; mime: string }>, counts: Record<number, number>, pages: string[]): Addable[] {
  if (!info || !info.communities.length) return [];
  const order = scopePageOrder(info.communities, plans, counts);
  const planPages = order.filter((id) => id.startsWith('sc-plan-')).length;
  const out: Addable[] = [
    {
      key: 'scope-pick',
      group: 'scope',
      opens: true,
      name: 'Choose scope pages…',
      sub: `${info.communities.length} communit${info.communities.length === 1 ? 'y' : 'ies'} · ${planPages} floor plan page${planPages === 1 ? '' : 's'} · ${info.communities.length + 1} summaries`,
      add: (l) => l,
      go: {},
    },
  ];
  if (!pages.includes(SCOPE_ALL)) out.push({ key: 'scope-all', group: 'scope', name: 'All communities summary', sub: 'One page · adds it straight away', add: (l) => ({ ...l, bcPages: withScopePages(bcPagesOf(l), [SCOPE_ALL], order) }), go: { page: SCOPE_ALL } });
  for (const c of info.communities) {
    const own = plans.filter((p) => p.communityId === c.id);
    const ids = [scopeSumId(c.id), ...own.flatMap((p) => Array.from({ length: counts[p.id] ?? 1 }, (_, i) => scopePlanId(p.id, i + 1)))];
    if (ids.every((id) => pages.includes(id))) continue;
    const n = ids.length - 1;
    out.push({ key: `scope-c-${c.id}`, group: 'scope', name: `Everything for ${c.name}`, sub: `Summary${n ? ` + ${n} floor plan page${n === 1 ? '' : 's'}` : ''}`, add: (l) => ({ ...l, bcPages: withScopePages(bcPagesOf(l), ids, order) }), go: { page: ids.find((id) => !pages.includes(id)) } });
  }
  return out;
}

export function AddMenu({
  onePagers,
  scope = null,
  preview,
}: {
  onePagers: OnePagerInfo | null;
  /** The deal's communities, for the scope pages. */
  scope?: ScopeInfo | null;
  /** One page of the proposal drawn with this layout, read-only: the previews of what an item adds. */
  preview?: PreviewFn;
}) {
  const { editable, setLayout, versionId } = useProposalText();
  const insp = useInspector();
  const { layout } = useProposalText();
  const scopeData = useScopeData();
  const [picker, setPicker] = useState(false);
  const reg = useBcRegistry();
  // The page in view when the menu opens: new pages go after it, everything else onto it.
  const [here, setHere] = useState<string | null>(null);
  const own = useAddables({ onePagers, here });
  const copies = useMemo(() => (reg && here ? copyAddables(reg, layout, here) : []), [reg, here, layout]);
  const [open, setOpen] = useState(false);
  const newPageId = useNewPageId();
  // Company pages and element starters (Templates → Default text, published), read when the menu opens. A new
  // element starts from the latest published version; elements already on the proposal never change.
  const [company, setCompany] = useState<CompanyPageInfo[]>([]);
  const [elements, setElements] = useState<ElementDefaults | null>(null);
  const texts = useMemo(() => (reg && here ? textAddables(reg, here, elements) : []), [reg, here, elements]);
  const blanks = useMemo(() => (reg && here ? blankAddables(reg, layout, here, elements) : []), [reg, here, layout, elements]);
  useEffect(() => {
    if (!open || !editable) return;
    let gone = false;
    fetch('/api/proposal-defaults/company')
      .then((r) => (r.ok ? r.json() : { pages: [] }))
      .then((j: { pages?: CompanyPageInfo[]; elements?: ElementDefaults }) => {
        if (gone) return;
        setCompany(j.pages ?? []);
        setElements(j.elements ?? null);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [open, editable]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const newPages = useMemo(() => (editable ? pageAddables(here, newPageId, company, layout) : []), [editable, here, company, layout]);
  const plans = useMemo(() => scopeData?.plans ?? [], [scopeData]);
  const pageCounts = usePlanPageCounts(plans, scopeData?.fileUrl ?? null, open);
  const scoped = useMemo(() => (editable ? scopeAddables(scope, plans, pageCounts, bcPagesOf(layout)) : []), [editable, scope, plans, pageCounts, layout]);
  // Templates: read when the menu opens (and after one is saved or used).
  const { templates, reload } = useTemplates(open && editable);
  const tplItems = useMemo(() => (editable ? templateAddables(templates, layout) : []), [editable, templates, layout]);
  const [tpl, setTpl] = useState<{ t: TplChoice; here: string | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const tplUse = useTemplateUse(() => void reload());
  const applied = layout.bcTemplate;
  const appliedTpl = applied ? templates?.find((t) => t.id === applied.id) : undefined;
  const text = useProposalText();
  const { edits } = text;
  const edited = !!(applied && appliedTpl && !matchesTemplate({ edits, layout }, appliedTpl));
  // The one-time "Templates are in + Add now" tip (read after mount: it's per browser).
  const [tip, setTip] = useState(false);
  useEffect(() => setTip(editable && !readTip()), [editable]);
  const items = useMemo(() => [...tplItems, ...newPages, ...own, ...scoped, ...blanks, ...texts, ...copies], [tplItems, newPages, own, scoped, blanks, texts, copies]);
  const [closing, setClosing] = useState(false);
  const [q, setQ] = useState('');
  // The filters picked in the rail (none: everything).
  const [chips, setChips] = useState<Array<Addable['group']>>([]);
  const pick = (k: Addable['group'], several: boolean) =>
    setChips((c) => (several ? (c.includes(k) ? c.filter((x) => x !== k) : [...c, k]) : c.length === 1 && c[0] === k ? [] : [k]));
  // The row whose preview shows beside the panel (hover), and the one opened under its row (tap, on phones).
  const [hov, setHov] = useState<{ it: Addable; mid: number; right: number } | null>(null);
  const [peek, setPeek] = useState<string | null>(null);
  const hoverTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const root = useRef<HTMLDivElement>(null);
  const close = () => {
    if (!open) return;
    setHov(null);
    setPeek(null);
    setClosing(true);
    setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, 180);
  };
  const openOn = (group: Addable['group'] | null) => {
    setHere(pageHere(insp.sel?.page));
    setChips(group ? [group] : []);
    setQ('');
    setOpen(true);
    if (group === 'template') {
      setTip(false);
      markTip();
    }
  };
  // The toolbar's Template button opens + Add on Templates.
  useEffect(() => {
    const on = (e: Event) => openOn(((e as CustomEvent).detail?.group as Addable['group'] | undefined) ?? null);
    window.addEventListener(ADD_OPEN, on);
    return () => window.removeEventListener(ADD_OPEN, on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insp.sel?.page]);
  // Esc or a click elsewhere closes it.
  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    const down = (e: PointerEvent) => !root.current?.contains(e.target as Node) && !(e.target as HTMLElement)?.closest?.('[role="dialog"][aria-modal="true"]') && close();
    window.addEventListener('keydown', key);
    document.addEventListener('pointerdown', down);
    return () => {
      window.removeEventListener('keydown', key);
      document.removeEventListener('pointerdown', down);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return items.filter((it) => (!chips.length || chips.includes(it.group)) && (!t || `${it.name} ${it.sub}`.toLowerCase().includes(t)));
  }, [items, q, chips]);
  if (!editable) return null;

  // Add it, then go to it on the page and select it.
  const add = (it: Addable) => {
    if (it.tpl) {
      const t = it.tpl;
      close();
      setTpl({ t, here });
      return;
    }
    if (it.opens) {
      close();
      setPicker(true);
      return;
    }
    if (it.edits && Object.keys(it.edits).length) text.replace({ edits: { ...edits, ...it.edits }, layout: it.add(layout) }, true);
    else setLayout(it.add);
    close();
    setTimeout(() => {
      const g = it.go;
      const pageEl = g.page ? document.querySelector<HTMLElement>(`[data-bc-page="${esc(g.page)}"]`) : null;
      const target =
        (g.fig && document.querySelector<HTMLElement>(`[data-fig="${esc(g.fig)}"]`)) ||
        (g.table && document.querySelector<HTMLElement>(`table[data-rtable="${esc(g.table)}"]`)) ||
        (g.block && pageEl?.querySelector<HTMLElement>(`[data-bc-blocks="${esc(g.blocksPage ?? '')}"][data-bc-block="${esc(g.block)}"]`)) ||
        pageEl;
      if (!target) return;
      target.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: g.page && !g.block && !g.table && !g.fig ? 'start' : 'center' });
      const slot = target.closest<HTMLElement>('[data-bc-page]');
      if (!slot) return;
      const blockEl = target.closest<HTMLElement>('[data-bc-block]');
      const tableEl = g.table ? target : null;
      insp.select({
        tab: tableEl ? 'table' : blockEl ? 'section' : 'page',
        page: slot.dataset.bcPage ?? null,
        pageTitle: slot.dataset.bcTitle ?? 'Page',
        block: blockEl?.dataset.bcBlock ?? null,
        blocksPage: blockEl?.dataset.bcBlocks ?? null,
        blockLabel: blockEl?.dataset.bcLabel ?? null,
        table: tableEl?.dataset.rtable ?? null,
        tableName: tableEl ? (tableEl.dataset.rtableName && tableEl.dataset.rtableName !== slot.dataset.bcTitle ? tableEl.dataset.rtableName : 'Table') : null,
      });
    }, 220);
  };

  const counts = Object.fromEntries(GROUPS.map((g) => [g.key, items.filter((i) => i.group === g.key).length])) as Record<Addable['group'], number>;
  const isOpen = open && !closing;
  const filtered = chips.length > 0;
  const groupOf = (k: Addable['group']) => GROUPS.find((g) => g.key === k)!;
  const named = chips.map((k) => groupOf(k).chip);
  // The page a preview shows: where the item goes (the page in view for things added "here").
  const pageFor = (it: Addable): string | null => {
    if (it.opens) return null;
    if (it.go.page) return it.go.page;
    if (it.go.fig) return document.querySelector<HTMLElement>(`[data-fig="${esc(it.go.fig)}"]`)?.closest<HTMLElement>('[data-bc-page]')?.dataset.bcPage ?? null;
    return here;
  };
  const peekOf = (it: Addable, width: number, height: number) => {
    if (it.tpl) return <TemplateQuick t={it.tpl} preview={preview} width={width} />;
    const page = preview && pageFor(it);
    if (!page || !preview) return null;
    return <PagePeek page={preview(it.add(layout), page, it.edits && Object.keys(it.edits).length ? { ...edits, ...it.edits } : undefined)} go={it.go} width={width} height={height} />;
  };
  const whole = (it: Addable) => !it.go.block && !it.go.table && !it.go.fig;
  // Hover (or keyboard focus) on a row: its preview beside the panel, after a short pause.
  const hoverOn = (it: Addable, row: HTMLElement) => {
    if (!preview || !canHover()) return;
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => {
      const pop = row.closest<HTMLElement>('.bc-addpop')?.getBoundingClientRect();
      const r = row.getBoundingClientRect();
      // No room to the left of the panel: no preview.
      if (!pop || pop.left < (it.tpl ? TPL_PEEK_W : PEEK_W) + 24) return;
      setHov({ it, mid: r.top + r.height / 2, right: window.innerWidth - pop.left + 12 });
    }, hov ? 60 : 260);
  };
  const hoverOff = () => {
    if (hoverTimer.current) clearTimeout(hoverTimer.current);
    hoverTimer.current = setTimeout(() => setHov(null), 120);
  };
  const hovH = hov ? (hov.it.tpl ? 330 : (whole(hov.it) ? PEEK_PAGE_H : PEEK_PART_H) + 96) : 0;
  const hovTop = hov ? Math.max(72, Math.min(hov.mid - hovH / 2, window.innerHeight - hovH - 12)) : 0;
  return (
    <div ref={root} data-edit-ui className="no-print bc-addmenu" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      {scope && <ScopePicker open={picker} onClose={() => setPicker(false)} info={scope} />}
      {open && hov && (
        <div key={hov.it.key} className="bc-addpeek fixed z-[37] rounded-[14px] border border-teton-off-white bg-white p-3 text-teton-ink shadow-[0_18px_48px_rgba(15,23,32,.25)] pointer-events-none" style={{ top: hovTop, right: hov.right, width: hov.it.tpl ? TPL_PEEK_W : PEEK_W }} role="tooltip">
          <span className="absolute -right-[7px] h-3 w-3 rotate-45 border-r border-t border-teton-off-white bg-white" style={{ top: Math.max(16, Math.min(hov.mid - hovTop - 6, hovH - 28)) }} aria-hidden="true" />
          <span className={`inline-block rounded-full px-2 py-px text-[9px] font-extrabold uppercase tracking-[.8px] ${groupOf(hov.it.group).tone}`}>{hov.it.tpl ? 'Template' : groupOf(hov.it.group).chip}</span>
          <h4 className="mt-1.5 text-[12.5px] font-bold leading-tight">{hov.it.name}</h4>
          {hov.it.sub && <p className="mt-0.5 mb-2 text-[11px] leading-snug text-teton-ui-gray">{hov.it.sub}</p>}
          {hov.it.company && <p className="-mt-1 mb-2 text-[11px] font-semibold text-[#1F6B3A]">Your company’s version (Templates → Default text)</p>}
          {peekOf(hov.it, (hov.it.tpl ? TPL_PEEK_W : PEEK_W) - 24, whole(hov.it) ? PEEK_PAGE_H : PEEK_PART_H)}
          {hov.it.tpl && <p className="mt-2 text-[11px] text-teton-ui-gray">Click Use… for the full preview. Nothing changes until you confirm.</p>}
        </div>
      )}
      {open && (
        <div
          role="dialog"
          aria-label="Add to this proposal"
          className={`bc-addpop fixed z-[36] bg-white text-teton-ink flex overflow-hidden border border-teton-off-white shadow-[0_18px_48px_rgba(15,23,32,.22)] ${closing ? 'bc-addpop-out' : 'bc-addpop-in'}`}
        >
          <div className="flex flex-1 min-w-0 flex-col">
            <div className="sm:hidden mx-auto mt-2 h-1 w-10 rounded-full bg-teton-pale-gray" aria-hidden="true" />
            <div className="px-4 pt-3.5 pb-1">
              <div className="flex items-center gap-2">
                <h3 className="flex-1 text-[15px] font-bold">Add to this proposal</h3>
                <span className="text-[11.5px] text-teton-ui-gray">{filtered || q.trim() ? `${shown.length} of ${items.length}` : `${items.length} available`}</span>
                <button type="button" className="sm:hidden w-7 h-7 rounded-lg border border-teton-pale-gray text-teton-ui-gray text-xs" onClick={close} aria-label="Close">
                  ✕
                </button>
              </div>
              <label className="mt-3 flex items-center gap-2 h-[34px] rounded-[9px] border border-teton-pale-gray px-2.5 text-[12.5px] focus-within:border-[#3F8CEA]">
                <svg className="w-3.5 h-3.5 text-teton-light-gray" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true"><circle cx="9" cy="9" r="6" /><path d="M14 14l4 4" strokeLinecap="round" /></svg>
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search templates, pages, sections…" className="flex-1 min-w-0 outline-none bg-transparent placeholder:text-teton-light-gray" aria-label="Search what can be added" />
              </label>
              {/* Narrow screens: the filters as one "Show" list. */}
              <label className="bc-addsel mt-2 items-center gap-2 h-[34px] rounded-[9px] border border-teton-pale-gray px-2.5 text-[12.5px] font-semibold">
                <span className="text-teton-ui-gray font-medium">Show:</span>
                <select
                  className="flex-1 min-w-0 bg-transparent outline-none"
                  value={chips.length === 1 ? chips[0] : chips.length ? 'several' : 'all'}
                  onChange={(e) => setChips(e.target.value === 'all' ? [] : e.target.value === 'several' ? chips : [e.target.value as Addable['group']])}
                  aria-label="Show"
                >
                  <option value="all">Everything ({items.length})</option>
                  {chips.length > 1 && <option value="several">{named.join(', ')}</option>}
                  {GROUPS.filter((g) => counts[g.key] > 0).map((g) => (
                    <option key={g.key} value={g.key}>
                      {g.chip} ({counts[g.key]})
                    </option>
                  ))}
                </select>
              </label>
              <Collapse open={filtered}>
                <p className="bc-addcrumb mt-2 text-[11px] text-teton-ui-gray">
                  Showing {named.map((n, i) => (
                    <span key={n}>
                      {i > 0 && (i === named.length - 1 ? ' and ' : ', ')}
                      <b className="text-teton-ink">{n}</b>
                    </span>
                  ))}{' '}
                  ·{' '}
                  <button type="button" className="underline hover:text-teton-ink" onClick={() => setChips([])}>
                    clear
                  </button>
                </p>
              </Collapse>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-4 pb-[max(1rem,env(safe-area-inset-bottom))]" onScroll={() => hov && setHov(null)}>
              {items.length === 0 && <p className="py-8 text-center text-[13px] text-teton-ui-gray">Everything is in: nothing to add.</p>}
              {items.length > 0 && shown.length === 0 && <p className="py-8 text-center text-[13px] text-teton-ui-gray">{q.trim() ? `Nothing matches “${q}”.` : 'Nothing to add here.'}</p>}
              {GROUPS.map((g) => {
                const list = shown.filter((i) => i.group === g.key);
                if (!list.length) return null;
                const isFolded = !!folded[g.key];
                return (
                  <section key={g.key} className="py-2.5 border-b border-teton-off-white last:border-b-0">
                    <button type="button" className="w-full flex items-center gap-1.5 text-left text-[10.5px] font-bold uppercase tracking-[.8px] text-teton-ui-gray" aria-expanded={!isFolded} onClick={() => setFolded((f) => ({ ...f, [g.key]: !isFolded }))}>
                      {g.title}
                      {g.note && <span className="normal-case tracking-normal font-semibold text-teton-light-gray">{g.note}</span>}
                      {(g.key === 'blank' || g.key === 'case' || g.key === 'copy') && here && reg && <span className="normal-case tracking-normal font-semibold text-teton-light-gray truncate">adds to {reg.titleOf(here)}</span>}
                      <svg className={`ml-auto w-3 h-3 text-teton-light-gray transition-transform duration-300 motion-reduce:transition-none ${isFolded ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M5.2 12.8a.75.75 0 001.06 0L10 9.06l3.74 3.74a.75.75 0 101.06-1.06l-4.27-4.27a.75.75 0 00-1.06 0L5.2 11.74a.75.75 0 000 1.06z" /></svg>
                    </button>
                    <Collapse open={!isFolded}>
                      <ul className="pt-1">
                        {list.map((it) => {
                          const canPeek = !!it.tpl || (!!preview && !it.opens && (it.go.page || it.go.fig || here));
                          const inUse = it.tpl ? (it.tpl === 'standard' ? !applied : applied?.id === it.tpl.id) : false;
                          const peeking = peek === it.key;
                          const on = hov?.it.key === it.key || peeking;
                          return (
                            <li key={it.key} className="mt-1.5">
                              <div
                                className={`flex items-center gap-2.5 rounded-[10px] border px-2.5 py-2 transition-colors duration-200 ${on ? 'border-[#C9D8F2] bg-[#F7FAFF]' : 'border-teton-off-white'}`}
                                onMouseEnter={(e) => canPeek && hoverOn(it, e.currentTarget)}
                                onMouseLeave={hoverOff}
                                onFocus={(e) => canPeek && hoverOn(it, e.currentTarget)}
                                onBlur={hoverOff}
                              >
                                <span className={`w-[30px] h-[30px] flex-shrink-0 rounded-lg grid place-items-center text-[13px] ${it.tpl ? (it.tpl === 'standard' ? 'bg-teton-almost-white text-teton-ui-gray' : personaTone(it.tpl.persona)) : g.tone}`} aria-hidden="true">{it.tpl ? tplIcon(it.tpl) : g.icon}</span>
                                <span className="flex-1 min-w-0">
                                  <b className="flex items-center gap-1.5 min-w-0 text-[12.5px] font-semibold">
                                    <span className="truncate">{it.name}</span>
                                    {inUse && <span className="flex-none rounded-full bg-[#E5EEFC] px-1.5 text-[9.5px] font-bold uppercase text-[#1F5FB5]">{edited && it.tpl !== 'standard' ? 'In use · edited' : 'In use'}</span>}
                                    {it.company && <span className="flex-none rounded-full bg-[#EEF8F1] px-1.5 text-[9.5px] font-bold text-[#1F6B3A]" title="Starts from your company’s version (Templates → Default text)">Company default</span>}
                                    {it.tpl && it.tpl !== 'standard' && !it.tpl.shared && <span className="flex-none rounded-full bg-teton-almost-white px-1.5 text-[9.5px] font-bold text-teton-ui-gray">Just me</span>}
                                  </b>
                                  {it.sub && <small className="block truncate text-[11px] text-teton-ui-gray" title={it.sub}>{it.sub}</small>}
                                </span>
                                {canPeek && (
                                  <button type="button" className={`bc-addeye flex-shrink-0 w-8 h-8 -mx-1 rounded-lg grid place-items-center transition-colors duration-200 ${peeking ? 'text-[#3F8CEA]' : 'text-teton-light-gray'}`} aria-expanded={peeking} aria-label={`Preview ${it.name}`} onClick={() => setPeek(peeking ? null : it.key)}>
                                    <svg className="w-4 h-4" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth={1.7} aria-hidden="true"><path d="M1.8 10S4.8 4.5 10 4.5 18.2 10 18.2 10 15.2 15.5 10 15.5 1.8 10 1.8 10z" /><circle cx="10" cy="10" r="2.6" /></svg>
                                  </button>
                                )}
                                <button type="button" className="flex-shrink-0 inline-flex items-center h-7 px-2.5 rounded-lg bg-teton-ink text-white text-[12px] font-semibold hover:bg-black" onClick={() => add(it)} aria-label={`${it.tpl ? 'Preview and use' : it.opens ? 'Open' : 'Add'} ${it.name}${it.sub ? ` (${it.sub})` : ''}`}>
                                  {it.tpl ? 'Use…' : it.opens ? 'Open ›' : '+ Add here'}
                                </button>
                              </div>
                              {canPeek && (
                                <Collapse open={peeking}>
                                  {peeking &&
                                    (it.tpl ? (
                                      <div className="mt-1.5 rounded-[10px] border border-[#C9D8F2] bg-[#F7FAFF] p-2.5">
                                        <TemplateQuick
                                          t={it.tpl}
                                          preview={preview}
                                          width={PEEK_W - 24}
                                          action={
                                            <button type="button" className="mt-2.5 h-10 w-full rounded-lg bg-teton-ink text-[13px] font-semibold text-white" onClick={() => add(it)}>
                                              Preview and use…
                                            </button>
                                          }
                                        />
                                      </div>
                                    ) : (
                                      <div className="mt-1.5 grid place-items-center rounded-[10px] border border-[#C9D8F2] bg-[#F7FAFF] p-2">{peekOf(it, PEEK_W - 24, whole(it) ? PEEK_PAGE_H : PEEK_PART_H)}</div>
                                    ))}
                                </Collapse>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                      {g.key === 'template' && (
                        <>
                          {templates?.length === 0 && <p className="mt-2 text-[11.5px] text-teton-ui-gray">Save this layout as a template to reuse it on other deals.</p>}
                          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] font-semibold text-[#1F5FB5]">
                            <button type="button" className="py-1 hover:underline" onClick={() => (close(), setSaving(true))}>
                              + Save this layout as a template…
                            </button>
                            <Link href="/templates" className="py-1 hover:underline">
                              Manage →
                            </Link>
                          </div>
                        </>
                      )}
                    </Collapse>
                  </section>
                );
              })}
            </div>
          </div>
          {/* Wide screens: every filter at once, in a rail on the panel's right. Shift- or Cmd-click picks several. */}
          <nav className="bc-addrail flex-col gap-px border-l border-teton-off-white bg-[#FAF9F6] px-2 py-3 overflow-y-auto" aria-label="Show">
            <p className="mx-2 mb-1.5 text-[10px] font-extrabold uppercase tracking-[1.2px] text-teton-light-gray">Show</p>
            {(['all', ...GROUPS.map((g) => g.key)] as const).map((k, i) => {
              const g = k === 'all' ? null : groupOf(k);
              const n = g ? counts[g.key] : items.length;
              const sel = k === 'all' ? !filtered : chips.includes(k);
              return (
                <div key={k}>
                  <button
                    type="button"
                    aria-pressed={sel}
                    disabled={n === 0}
                    title={g ? `${g.title} · Shift-click to pick several` : 'Show everything'}
                    onClick={(e) => (k === 'all' ? setChips([]) : pick(k, e.shiftKey || e.metaKey || e.ctrlKey))}
                    className={`relative w-full flex items-center gap-2 rounded-[9px] px-2 py-1.5 text-left text-[12.5px] transition-[background-color,box-shadow,color] duration-200 motion-reduce:transition-none disabled:opacity-40 ${sel ? 'bg-white font-bold text-teton-ink shadow-[0_1px_3px_rgba(15,23,32,.1)]' : 'font-medium text-teton-dark-gray enabled:hover:bg-white/70'}`}
                  >
                    <span className={`absolute -left-2 top-[7px] bottom-[7px] w-[3px] rounded-r bg-teton-ink origin-center transition-transform duration-200 motion-reduce:transition-none ${sel ? 'scale-y-100' : 'scale-y-0'}`} aria-hidden="true" />
                    <span className={`w-5 h-5 flex-shrink-0 rounded-md grid place-items-center text-[11px] ${g ? g.tone : 'bg-[#F3F2EF] text-teton-ui-gray'}`} aria-hidden="true">{g ? g.icon : '∗'}</span>
                    <span className="flex-1 min-w-0 truncate">{g ? g.chip : 'All'}</span>
                    <span className={`text-[11px] tabular-nums ${sel ? 'text-teton-ink' : 'text-teton-light-gray'}`}>{n}</span>
                  </button>
                  {i === 0 && <hr className="mx-2 my-1.5 border-[#EEEBE4]" />}
                </div>
              );
            })}
            <p className="mx-2 mt-auto pt-3 text-[10.5px] leading-snug text-teton-light-gray">Shift-click to show several.</p>
          </nav>
        </div>
      )}
      {tpl && <TemplatePreview t={tpl.t} here={tpl.here} preview={preview} onClose={() => setTpl(null)} onUse={(t, mode, pages) => tplUse.use(t, mode, pages, tpl.here)} />}
      {saving && <SaveTemplateDialog versionId={versionId} onClose={() => setSaving(false)} onSaved={() => void reload()} />}
      {tplUse.bar}
      {tip && !open && (
        <div className="bc-addtip fixed z-[36] w-[min(300px,calc(100vw-32px))] rounded-xl bg-teton-ink px-3.5 py-3 text-[12.5px] leading-snug text-white shadow-[0_14px_34px_rgba(0,0,0,.3)] [animation:fadeUp_.25s_ease-out] motion-reduce:[animation:none]" role="status">
          <b className="block text-[13px]">Templates are in + Add now</b>
          Preview a template on this deal’s numbers before you use it.{' '}
          <button type="button" className="font-semibold text-[#8DB8F2] hover:underline" onClick={() => openOn('template')}>
            Show me
          </button>{' '}
          ·{' '}
          <button
            type="button"
            className="font-semibold hover:underline"
            onClick={() => {
              setTip(false);
              markTip();
            }}
          >
            Got it
          </button>
          <span className="absolute -bottom-1.5 right-10 h-3 w-3 rotate-45 bg-teton-ink" aria-hidden="true" />
        </div>
      )}
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        onClick={() => {
          if (open) return close();
          openOn(null);
        }}
        className={`bc-addfab fixed z-[36] inline-flex items-center gap-2 h-[46px] pl-3.5 pr-4 rounded-full bg-teton-ink text-white text-[14px] font-semibold shadow-[0_10px_28px_rgba(15,23,32,.28),0_2px_6px_rgba(15,23,32,.18)] hover:bg-black ${isOpen ? 'max-sm:hidden' : ''}`}
        title="Add pages after this one, or sections and elements onto it"
      >
        <span className={`w-6 h-6 rounded-full bg-white text-teton-ink grid place-items-center text-[17px] leading-none transition-transform duration-200 motion-reduce:transition-none ${isOpen ? 'rotate-45' : ''}`} aria-hidden="true">+</span>
        Add
        {own.length > 0 && <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-[#3F8CEA] text-[11px] font-bold grid place-items-center">{own.length}</span>}
      </button>
    </div>
  );
}
