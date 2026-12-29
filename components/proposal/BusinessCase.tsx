'use client';
import { PageNoteSlot, PageNoteTool } from './PageNotes';
import { useTypes } from '@/lib/types/client';

/**
 * The business-case format: an alternative to the standard proposal with a
 * cover page and one full page per topic (the investment, the return, year 1,
 * cash flow, implementation, the customer's team, terms and assumptions), in
 * the style of a capital-request business case.
 *
 * Same figures as the standard proposal (buildProposalData); wording is
 * editable (<T>, keys prefixed "bc."), figures can be clicked to change their
 * inputs or removed (<V>, the same keys as the standard format). Pages follow
 * the sections the rep keeps: a removed section drops its page.
 */
import { useProposalScopeStamp } from './ScopeStampContext';
import { useScopeData } from './ScopeData';
import { AllScopeBody, CommunityScopeBody, PlanPageBody } from './ScopePages';
import { communityDevices, parseScopePage, scopeKey, sumDevices } from '@/lib/proposal/scopePages';
import type { PlanNote } from '@/lib/data/planNotes';
import { ScopeStamp } from '@/components/quote/ScopeApproval';
import { itemsOn } from '@/lib/pricing/items';
import { pricedDraft } from '@/lib/pricing/lineup';
import { Children, createContext, Fragment, isValidElement, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { lineTotal, pilotPhaseLines, postPilotLines, type PriceLine } from '@/lib/pricing/lines';
import { capexDeviceRows, deviceSkus } from '@/lib/proposal/devices';
import { capexSoftwareRows, capexUnitCards, deviceWords, mixOf, narrowDraft, viewOrOwn, viewsOf, MIX_SHORT, type Mix } from '@/lib/proposal/offer';
import { MixContext, useMix } from './mixContext';
import { downloadPagePdf, printPage } from '@/lib/client/pagePdf';
import { cardName, displayName, familyName } from '@/lib/proposal/names';
import { computeOutputs } from '@/lib/quote/outputs';
import { devicePricesOf } from '@/lib/quote/devicePrices';
import { basePackageRows, conversionCreditOf, conversionNoteParts, sensorConversionCreditOf, sensorCreditDiffers, ecallDeviceNote, grossBaseRows, partsOf, grossSensorRow, perUnitText, sensorRows, unitPriceText } from '@/lib/pricing/capex';
import { capexCashFlow } from '@/lib/pricing/capexCashFlow';
import { rangeText } from '@/lib/pricing/finish';
import { priceBook, SEED_PRODUCTS, SKU } from '@/lib/pricing/catalog';
import type { StoredOutputs } from '@/lib/data/quotes';
import { extraDevicePrice, installCreditPhases, sensorCreditPhases, hasEcall, isEcallOnlyDeal, monitors, productsOf, scopeOf, type QuoteDraft } from '@/lib/quote/draft';
import { count, dateLabel, monthName, multiple } from '@/lib/format';
import { useMoney } from '@/components/money';
import { weekLabel } from '@/lib/quote/implementationPlan';
import { allocationTable } from '@/lib/quote/resources';
import { stageColor, longDate } from '@/components/implementation/ImplementationGantt';
import { buildCashFlow } from '@/lib/model';
import { deviceNames, type CareProducts, areaKindName, bedKeyOf, caSensorScope, CARE_SHORT, careLabel, monitoredTypes, normalizeAllowance, normalizeCommonAreas, normalizePendantAllowance, normalizeRoomTypes, pendantScope, pendantsPerRoom, wallPerRoom, residentsOf, roomScope, sharedResidents, communityEdges, typeEdges, edgesOf, typeSensors, typeResidents } from '@/lib/quote/roomTypes';
import { CrumbNameContext, useNewPageId, DealVarsContext, KeyScopeContext, ProposalTextPreview, T, useProposalText } from './EditableText';
import { blockNameOf, pageNameOf, type ProposalDefaults } from '@/lib/proposal/defaults';
import { BcRegistryContext, useBcRegistry, type BcRegistry, type BcSection } from './bcRegistry';
import { copyBlockId, copyScope, dropCopies, removeCopy } from '@/lib/proposal/bcCopies';
import { dropLists, listBlockId, listHeadingKey, listScope, removeList } from '@/lib/proposal/bcLists';
import { dropElems, elemBlockId, elemLabel, removeElem } from '@/lib/proposal/elems';
import { ElemBody, ElemOptions, ValuePicker } from './CustomElems';
import { useAlignedTables } from './alignTables';
import { proposalVariables, variableValues } from '@/lib/proposal/variables';
import { scenariosOf } from '@/lib/proposal/comparison';
import { BulletBox } from './BulletBox';
import { CustomTitle, patchCustom, RichBody, RTable, RTbody, V } from './ProposalSections';
import { CASE_LABEL, FourCases, type CaseBasis } from './FourCases';
import { byCommunity, CRED_CASES, groupsByType, sensitivity, sourceRows, SOURCES, stressTests } from '@/lib/proposal/credibility';
import { DealImpactContext, type DealImpact } from './CaseStudyElems';
import { SensColumns, SensRows, type SensCase } from './SensByCommunity';
import { totalOccupiedUnits } from '@/lib/model/annual';
import { hiddenColsOf } from '@/lib/proposal/layout';
import { paginate, textRowHeight } from '@/lib/proposal/paginate';
import { dealVars } from '@/lib/proposal/templates';
import { CommentHere, CommentPageContext, CommentPin, useComments } from './Comments';
import { bcPageTitle, bcPagesOf, insertBcPage, moveBcPage, removeBcPage } from '@/lib/proposal/bcPages';
import { BC_GAP_STEP, MAX_BC_GAP, type ProposalLayout } from '@/lib/proposal/layout';
import { QuarterlyWaterfall } from './QuarterlyWaterfall';
import { TermsList } from './TermControls';
import { resolveTerms } from '@/lib/quote/terms';
import { renderText, type TextEdits } from '@/lib/proposal/text';
import { useStakeholderVars } from './stakeholderVars';
import { commonAreaColumns, deviceColumns, installColumns, installMath, sensorColumns, sensorMath } from '@/lib/proposal/costMath';
import { buildProposalData } from './proposalData';
import { useWhatIf } from './WhatIf';
import { useDocs } from './Documents';
import { MissingPlanPill } from './FloorPlanStatus';
import { CallOut } from './CallOut';
import { ViewSwitch } from './ViewSwitch';
import { RoiCommsPicker, RoiScopeLine, type RoiComm } from './RoiComms';
import { costShare, roiMask } from '@/lib/proposal/roiScope';
import { roiCostBasis, roiOptional, roiProductNames, roiProductWords } from '@/lib/proposal/roiProducts';
import { Collapse } from '@/components/form/fields';
import { scopeByCommunity } from '@/lib/proposal/scopeByCommunity';
import { UnitCard, unitPriceOf } from './UnitPriceCards';
import { ImpactLegend, ImpactsCell } from './Impacts';
import { ExpectSizeSwitch, ExpectTable, PlaceSwitch, RoiKey } from './Expectations';
import { impactsFor } from '@/lib/proposal/impacts';
import { CompareChart } from './CompareChart';
import { ImplementationTimeline } from './ImplementationTimeline';
import { ImplementationWeeks } from './ImplementationWeeks';
import { canAutoFocus } from '@/lib/client/focus';
import { createPortal } from 'react-dom';
import { BlockDisplayCtx, InPanelCtx, InspectorProvider, InspGroup, InspRow, InspSeg, InspStepper, InspToggle, inspBtn, inspDanger, inspFootBtn, inspIconBtn, useInspector } from './Inspector';
import { OnePagerBody } from './OnePager';
import { ComparisonPage } from './ComparisonPages';
import { useBook } from './bookContext';
import { CMP_PAGES, isCmpPage } from '@/lib/proposal/layout';
import { AddMenu } from './AddMenu';
import { ONE_PAGERS, onePagerInfo, onePagerParts } from '@/lib/proposal/onePager';

const Logo = () => (
  <span className="bc-logo">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/TetonLogoWordmark.png" alt="Teton" width={3037} height={686} />
  </span>
);

/** "four" for 4 (small whole numbers in words, as written in a sentence). */
const numberWord = (n: number) => ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] ?? String(n);
const sum = (xs: number[]) => xs.reduce((s, x) => s + x, 0);
const pctOf = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–');

function Page({ crumb, no, children }: { crumb: React.ReactNode; no: number; children: React.ReactNode }) {
  const mix = useMix();
  // The page's name from the company's default text is the standard wording of its top-right name.
  const slot = useContext(CommentPageContext);
  const { defaults, layout } = useProposalText();
  const crumbName = slot && !layout.bcCustom?.[slot.id] ? pageNameOf(defaults, slot.id) : null;
  return (
    <section className="bc-page group/page">
      <div className="bc-pad">
        <div className="bc-top">
          <Logo />
          <span className="bc-crumb">
            {mix?.pageOverride && (
              <span data-edit-ui className="no-print mr-2 inline-block rounded-full bg-[#EFEAFB] px-2 py-0.5 align-middle text-[10.5px] font-bold normal-case tracking-normal text-[#5B3FA8]" title="This page shows different products from the rest of the proposal (options panel)">
                This page: {MIX_SHORT[mix.mix]}
              </span>
            )}
            <CrumbNameContext.Provider value={crumbName}>{crumb}</CrumbNameContext.Provider>
          </span>
        </div>
        {children}
      </div>
      <div className="bc-foot">
        <span>TETON.AI</span>
        <span>{String(no).padStart(2, '0')}</span>
      </div>
    </section>
  );
}

function Stat({ value, children, ck }: { value: React.ReactNode; children: React.ReactNode; /** Names the figure for a custom value (else its figure key). */ ck?: string }) {
  // A figure (V) or a named value can be replaced with a custom one; wording (T) is already editable.
  const k = ck ?? (isValidElement(value) && value.type === V ? (value.props as { k: string }).k : null);
  return (
    <div className="bc-dark">
      <b>{k ? <CallOut k={k}>{value}</CallOut> : value}</b>
      <span>{children}</span>
    </div>
  );
}

/** Icons for the E-Call dashboard tiles (drawn, so they print sharp). */
const DashIcon = ({ name }: { name: 'alerts' | 'response' | 'resolution' | 'staff' }) => (
  <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === 'alerts' && <path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1zM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12" />}
    {name === 'response' && <path d="M13 2 4 14h7l-1 8 9-12h-7z" />}
    {name === 'resolution' && <><circle cx="12" cy="13" r="8" /><path d="M12 9v4l2 2M9 2h6" /></>}
    {name === 'staff' && <><rect x="3" y="7" width="18" height="13" rx="2" /><circle cx="12" cy="13" r="2.5" /><path d="M9 7V4h6v3" /></>}
  </svg>
);

const DASH_REASONS: Array<[string, string, number, number, string]> = [
  ['hygiene', 'Hygiene', 82, 25, '#4E9BFF'],
  ['transfer', 'Transfer / Mobility', 66, 20, '#FF8A1F'],
  ['convenience', 'Convenience', 51, 15, '#F5B70A'],
  ['medication', 'Medication', 44, 13, '#B46BF2'],
  ['social', 'Social', 42, 12, '#22C766'],
  ['emergency', 'Emergency', 34, 10, '#F25F5F'],
  ['unknown', 'Unknown', 17, 5, '#9AA0A8'],
];

/** The E-Call dashboard, recreated with example data (every label and figure can be reworded). */
function EcallDashboard({ dark, full = false }: { dark: boolean; /** The original, taller layout (compact by default). */ full?: boolean }) {
  const tiles: Array<[string, 'alerts' | 'response' | 'resolution' | 'staff', string, string, 'up' | 'ok' | 'n', string]> = [
    ['alerts', 'alerts', 'Total alerts', '319', 'up', '↗ +8% vs last week'],
    ['response', 'response', 'Avg response time', '0:48', 'ok', '↘ 12s faster'],
    ['resolution', 'resolution', 'Avg resolution time', '3:12', 'ok', '↘ 14s faster'],
    ['staff', 'staff', 'Staff logged in', '14 / 18', 'n', '9 claiming alerts'],
  ];
  const max = Math.max(...DASH_REASONS.map((r) => r[2]));
  return (
    <div className={`bc-ecd ${dark ? 'bc-ecd-dark' : ''} ${full ? 'bc-ecd-full' : ''}`}>
      <div className="bc-ecd-kpis">
        {tiles.map(([k, icon, label, value, tone, chip]) => (
          <div key={k} className="bc-ecd-kpi">
            <div className="bc-ecd-kt">
              <T k={`bc.ecdash.${k}`} d={label} />
              <span className="bc-ecd-ic"><DashIcon name={icon} /></span>
            </div>
            <b><T k={`bc.ecdash.${k}.v`} d={value} /></b>
            <span className={`bc-ecd-chip bc-ecd-${tone}`}><T k={`bc.ecdash.${k}.chip`} d={chip} /></span>
          </div>
        ))}
      </div>
      <div className="bc-ecd-reasons">
        <h5><T k="bc.ecdash.reasons" d="Calls by reason" /></h5>
        <p><T k="bc.ecdash.reasons.sub" d="336 calls · what residents called about" /></p>
        <div className="bc-ecd-rows">
        {DASH_REASONS.map(([k, label, calls, pct, color]) => (
          <div key={k} className="bc-ecd-row">
            <span className="bc-ecd-dot" style={{ background: color }} />
            <span><T k={`bc.ecdash.r.${k}`} d={label} /></span>
            <span className="bc-ecd-bar"><i style={{ width: `${(calls / max) * 100}%`, background: color }} /></span>
            <span className="bc-ecd-calls"><T k={`bc.ecdash.r.${k}.calls`} d={`${calls} calls`} /></span>
            <span className="bc-ecd-pct"><T k={`bc.ecdash.r.${k}.pct`} d={`${pct}%`} /></span>
          </div>
        ))}
        </div>
      </div>
    </div>
  );
}

/** A movable section of a business-case page (rendered by Blocks, in the page's saved order). */
interface BProps {
  id: string;
  /** Names the section in its move controls. */
  label: string;
  /** Spans both columns (sections laid out in a two-column grid). */
  wide?: boolean;
  /** Adds a ⇔ to the controls that toggles `wide`. */
  onWide?: () => void;
  /** Adds a "+" to the section's controls (e.g. add a community). */
  onAdd?: () => void;
  addLabel?: string;
  /** A view switch shown in the section's controls bar (kept off the content, where it would cover other buttons). */
  view?: React.ReactNode;
  /** Replaces the usual ✕ (to the Removed list), e.g. for a section that is off by default. */
  onRemove?: () => void;
  /** Not shown on its page (off until added), but can still be copied onto other pages. */
  off?: boolean;
  children: React.ReactNode;
}
/** The "Selected" pill over the selected case's column (a component, so the column keeps its name when the selection moves). */
function SelPill() {
  return <span className="bc-cr-pill"><T k="bc.cr.wi.selected" d="Selected" /></span>;
}

function B(_props: BProps): null {
  return null;
}

/**
 * The sections of one page, in the order the rep chose (new sections go after the saved ones, in their
 * default order). Hover a section for ↑ / ↓ to move it within the page.
 */
/** At the first or last section of a page: carry it onto the page before or after (pages that share their sections). */
export interface BlocksEdge {
  up?: (id: string) => void;
  down?: (id: string) => void;
}

function Blocks({ page, children, edge }: { page: string; children: React.ReactNode; edge?: BlocksEdge }) {
  const { editable, layout, setLayout, set, edits, defaults } = useProposalText();
  const slot = useContext(CommentPageContext);
  const comments = useComments();
  const own = Children.toArray(children).filter((c): c is ReactElement<BProps> => isValidElement(c) && c.type === B && !(c.props as BProps).off);
  // Sections copied here from other pages: live, with their own wording; a copy of a section the deal doesn't have
  // (or that its page no longer builds) isn't shown. Taking one off deletes it (it can be added again).
  const reg = useBcRegistry();
  const copies = reg
    ? (layout.bcCopies?.[page] ?? []).flatMap((cp) => {
        const src = reg.sections.get(cp.src);
        if (!src) return [];
        const from = reg.titleOf(src.page);
        const bid = copyBlockId(cp.key);
        return [
          <B
            key={bid}
            id={bid}
            label={`${src.label} (from ${from})`}
            wide={src.el.props.wide}
            view={src.el.props.view ? <KeyScopeContext.Provider value={copyScope(cp.key)}>{src.el.props.view}</KeyScopeContext.Provider> : undefined}
            onRemove={() => {
              // Its own wording and removed figures go with it.
              const own = copyScope(cp.key);
              for (const k of Object.keys(edits)) if (k.startsWith(own)) set(k, null);
              setLayout((l) => ({ ...removeCopy(l, page, cp.key), hiddenValues: l.hiddenValues.filter((k) => !k.startsWith(own)) }));
            }}
          >
            <KeyScopeContext.Provider value={copyScope(cp.key)}>
              {editable && (
                <span data-edit-ui className="no-print bc-copy-tag" title={`A live copy of ${src.label} from ${from}: same figures, its own wording`}>
                  From {from}
                </span>
              )}
              {src.el.props.children}
            </KeyScopeContext.Provider>
          </B>,
        ];
      })
    : [];
  // Bulleted list boxes added to this page (named by their heading in the section list).
  const lists = (layout.bcLists?.[page] ?? []).map((box) => {
    const bid = listBlockId(box.key);
    const heading = (edits[listHeadingKey(box.key)] ?? 'Key points').trim();
    return (
      <B
        key={bid}
        id={bid}
        label={heading ? `${heading} (list)` : 'Bulleted list'}
        onRemove={() => {
          const scope = listScope(box.key);
          for (const k of Object.keys(edits)) if (k.startsWith(scope)) set(k, null);
          setLayout((l) => ({ ...removeList(l, page, box.key), hiddenValues: l.hiddenValues.filter((k) => !k.startsWith(scope)) }));
        }}
      >
        <BulletBox page={page} box={box} />
      </B>
    );
  });
  // Blank elements added to this page (Add → Blank elements).
  const elems = (layout.bcElems?.[page] ?? []).map((el) => (
    <B key={elemBlockId(el.key)} id={elemBlockId(el.key)} label={elemLabel(el)} view={<ElemOptions page={page} el={el} />} onRemove={() => setLayout((l) => removeElem(l, page, el.key))}>
      <ElemBody page={page} el={el} />
    </B>
  ));
  const items = [...own, ...copies, ...lists, ...elems];
  const ids = items.map((c) => c.props.id);
  const hidden = layout.bcHiddenBlocks?.[page] ?? {};
  const saved = (layout.bcBlocks?.[page] ?? []).filter((id) => ids.includes(id));
  // Sections not in the saved order (new ones, or ones added back) go to their usual place: after the nearest section before them.
  const merged = [...saved];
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
  const order = merged.filter((id) => !(id in hidden));
  const byId = new Map(items.map((c) => [c.props.id, c]));
  const move = (id: string, dir: -1 | 1) => {
    const i = order.indexOf(id);
    const j = i + dir;
    if (j < 0) return edge?.up?.(id);
    if (j >= order.length) return edge?.down?.(id);
    const next = [...order];
    [next[i], next[j]] = [next[j], next[i]];
    setLayout((l) => ({ ...l, bcBlocks: { ...(l.bcBlocks ?? {}), [page]: next } }));
  };
  const remove = (id: string, label: string) =>
    setLayout((l) => ({ ...l, bcHiddenBlocks: { ...(l.bcHiddenBlocks ?? {}), [page]: { ...(l.bcHiddenBlocks?.[page] ?? {}), [id]: label } } }));
  const btn = 'w-6 h-6 flex items-center justify-center rounded-md text-[12px] hover:bg-white/15 disabled:opacity-30';
  // Options panel: a selected section's options (and on its page's tab, the list of sections) go to the panel.
  const insp = useInspector();
  const panelMode = insp.on;
  const [displayEl, setDisplayEl] = useState<HTMLElement | null>(null);
  const [dragSec, setDragSec] = useState<string | null>(null);
  const onThisPage = !!slot && insp.sel?.page === slot.id;
  const selId = panelMode && onThisPage && insp.sel?.tab === 'section' && insp.sel.blocksPage === page ? insp.sel.block : null;
  const blockEl = (id: string) => (slot ? document.querySelector<HTMLElement>(`[data-bc-page="${CSS.escape(slot.id)}"] [data-bc-blocks="${CSS.escape(page)}"][data-bc-block="${CSS.escape(id)}"]`) : null);
  const resetBlock = (id: string, label: string) => {
    const el = blockEl(id);
    if (!el || !window.confirm(`Reset ${label} to its standard wording and layout?`)) return;
    const parts = customisedIn(el);
    for (const k of parts.edits) set(k, null);
    setLayout((l) => resetLayoutParts(l, parts));
    setGap(id, 0);
  };
  const removeBlock = (id: string) => {
    const c = byId.get(id);
    if (!c) return;
    if (c.props.onRemove) c.props.onRemove();
    else remove(id, c.props.label);
  };
  const showBlock = (id: string) =>
    setLayout((l) => {
      const all = { ...(l.bcHiddenBlocks ?? {}) };
      const m = { ...(all[page] ?? {}) };
      delete m[id];
      if (Object.keys(m).length) all[page] = m;
      else delete all[page];
      return { ...l, bcHiddenBlocks: all };
    });
  // Drag and drop (the Executive summary's grid): drag a card by its ⠿ handle onto another card's left / right half
  // (top / bottom half of a full-width card). A widened card dropped beside a one-column card goes back to one column.
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<{ id: string; side: 'before' | 'after'; beside: boolean } | null>(null);
  const dropAt = (from: string, to: string, side: 'before' | 'after') => {
    if (from === to) return;
    const next = order.filter((x) => x !== from);
    const at = next.indexOf(to) + (side === 'after' ? 1 : 0);
    next.splice(at, 0, from);
    setLayout((l) => ({ ...l, bcBlocks: { ...(l.bcBlocks ?? {}), [page]: next } }));
    const a = byId.get(from)?.props;
    const b = byId.get(to)?.props;
    // Beside a one-column card: a wide card can't sit next to it, so it goes to one column.
    if (a?.wide && b && !b.wide && a.onWide) a.onWide();
  };
  const gaps = layout.bcGaps?.[page] ?? {};
  const setGap = (id: string, px: number) =>
    setLayout((l) => {
      const all = { ...(l.bcGaps ?? {}) };
      const mine = { ...(all[page] ?? {}) };
      if (px > 0) mine[id] = Math.min(MAX_BC_GAP, px);
      else delete mine[id];
      if (Object.keys(mine).length) all[page] = mine;
      else delete all[page];
      return { ...l, bcGaps: Object.keys(all).length ? all : undefined };
    });
  return (
    <>
      {order.map((id, i) => {
        const c = byId.get(id)!;
        // The Executive summary is a grid with even gaps: no extra space control there.
        const grid = page === 'execsum';
        const gap = grid ? 0 : gaps[id] ?? 0;
        return (
          <div
            key={id}
            data-bc-blocks={page}
            data-bc-label={blockNameOf(defaults, page, id) ?? c.props.label}
            data-bc-label0={c.props.label}
            className={`bc-block group/bcb ${c.props.wide ? 'bc-wide' : ''} ${dragId === id ? 'bc-dragging' : ''} ${over?.id === id ? `bc-drop-${over.beside ? (over.side === 'before' ? 'left' : 'right') : over.side === 'before' ? 'top' : 'bottom'}` : ''} transition-[padding] duration-200 motion-reduce:transition-none`}
            data-bc-block={id}
            style={gap ? { paddingTop: gap } : undefined}
            {...(grid && editable
              ? {
                  onDragOver: (e: React.DragEvent<HTMLDivElement>) => {
                    if (!dragId || dragId === id) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    const r = e.currentTarget.getBoundingClientRect();
                    const beside = !c.props.wide;
                    const side = beside ? (e.clientX < r.left + r.width / 2 ? 'before' : 'after') : e.clientY < r.top + r.height / 2 ? 'before' : 'after';
                    setOver((o) => (o?.id === id && o.side === side && o.beside === beside ? o : { id, side, beside }));
                  },
                  onDragLeave: (e: React.DragEvent<HTMLDivElement>) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver((o) => (o?.id === id ? null : o));
                  },
                  onDrop: (e: React.DragEvent<HTMLDivElement>) => {
                    e.preventDefault();
                    if (dragId && over?.id === id) dropAt(dragId, id, over.side);
                    setDragId(null);
                    setOver(null);
                  },
                }
              : {})}
          >
            {editable && !grid && !panelMode && <GapControl gap={gap} label={c.props.label} onChange={(px) => setGap(id, px)} />}
            {slot && <CommentPin page={slot.id} block={id} kind="block" />}
            {!editable && comments.enabled && slot && (
              <div data-edit-ui className="no-print bc-block-controls opacity-0 group-hover/bcb:opacity-100 focus-within:opacity-100 transition-opacity">
                <CommentHere className={btn} target={{ page: slot.id, block: id, label: `${slot.title} · ${c.props.label}` }} />
              </div>
            )}
            {editable && !panelMode && (
              <div data-edit-ui className="no-print bc-block-controls opacity-0 group-hover/bcb:opacity-100 focus-within:opacity-100 transition-opacity">
                {grid && (
                  <button
                    type="button"
                    draggable
                    className={`${btn} cursor-grab active:cursor-grabbing`}
                    title={`Drag ${c.props.label} to another place on the page`}
                    aria-label={`Drag ${c.props.label}`}
                    onDragStart={(e) => {
                      const el = e.currentTarget.closest<HTMLElement>('[data-bc-block]');
                      e.dataTransfer.effectAllowed = 'move';
                      e.dataTransfer.setData('text/plain', id);
                      if (el) e.dataTransfer.setDragImage(el, 24, 16);
                      setDragId(id);
                    }}
                    onDragEnd={() => {
                      setDragId(null);
                      setOver(null);
                    }}
                  >
                    ⠿
                  </button>
                )}
                {slot && <CommentHere className={btn} target={{ page: slot.id, block: id, label: `${slot.title} · ${c.props.label}` }} />}
                {c.props.onAdd && (
                  <button type="button" className={`${btn} text-[15px]`} onClick={c.props.onAdd} aria-label={c.props.addLabel ?? 'Add'} title={c.props.addLabel ?? 'Add'}>
                    +
                  </button>
                )}
                <button type="button" className={btn} disabled={i === 0 && !edge?.up} onClick={() => move(id, -1)} aria-label={`Move ${c.props.label} up`} title={`Move ${c.props.label} up`}>
                  ↑
                </button>
                <button type="button" className={btn} disabled={i === order.length - 1 && !edge?.down} onClick={() => move(id, 1)} aria-label={`Move ${c.props.label} down`} title={`Move ${c.props.label} down`}>
                  ↓
                </button>
                <CompactRowsButton className={btn} />
                {c.props.view}
                {c.props.onWide && (
                  <button type="button" className={`${btn} ${c.props.wide ? 'bg-white/20' : ''}`} onClick={c.props.onWide} aria-pressed={!!c.props.wide} aria-label={`${c.props.wide ? 'Narrow' : 'Widen'} ${c.props.label}`} title={c.props.wide ? 'One column' : 'Span both columns'}>
                    ⇔
                  </button>
                )}
                <button
                  type="button"
                  className={btn}
                  onClick={(e) => {
                    const el = e.currentTarget.closest<HTMLElement>('[data-bc-block]');
                    if (!el || !window.confirm(`Reset ${c.props.label} to its standard wording and layout?`)) return;
                    const parts = customisedIn(el);
                    for (const k of parts.edits) set(k, null);
                    setLayout((l) => resetLayoutParts(l, parts));
                    setGap(id, 0);
                  }}
                  aria-label={`Reset ${c.props.label}`}
                  title={`Reset ${c.props.label} to its standard wording and layout`}
                >
                  <ResetIcon />
                </button>
                <button type="button" className={btn} onClick={() => (c.props.onRemove ? c.props.onRemove() : remove(id, c.props.label))} aria-label={`Remove ${c.props.label}`} title={`Remove ${c.props.label} (you can add it back)`}>
                  ✕
                </button>
              </div>
            )}
            {panelMode ? <BlockDisplayCtx.Provider value={{ el: id === selId ? displayEl : null }}>{c.props.children}</BlockDisplayCtx.Provider> : c.props.children}
          </div>
        );
      })}
      {selId && byId.has(selId) && insp.main &&
        createPortal(
          <InPanelCtx.Provider value={true}>
            <BlockOptions
              key={selId}
              c={byId.get(selId)!.props}
              index={order.indexOf(selId)}
              count={order.length}
              canUp={order.indexOf(selId) > 0 || !!edge?.up}
              canDown={order.indexOf(selId) < order.length - 1 || !!edge?.down}
              gap={page === 'execsum' ? null : gaps[selId] ?? 0}
              el={blockEl(selId)}
              setDisplayEl={setDisplayEl}
              onMove={(dir) => move(selId, dir)}
              onGap={(px) => setGap(selId, px)}
              comment={slot && comments.enabled ? { page: slot.id, block: selId, label: `${slot.title} · ${byId.get(selId)!.props.label}` } : null}
              list={sectionList()}
            />
          </InPanelCtx.Provider>,
          insp.main,
        )}
      {selId && byId.has(selId) && insp.foot &&
        createPortal(
          <>
            <button type="button" className={inspFootBtn} onClick={() => resetBlock(selId, byId.get(selId)!.props.label)}>
              <ResetIcon /> Reset section
            </button>
            <button type="button" className={inspDanger} onClick={() => removeBlock(selId)}>
              ✕ Remove section
            </button>
          </>,
          insp.foot,
        )}
      {panelMode && onThisPage && insp.sel?.tab === 'page' && insp.sections && createPortal(sectionList(), insp.sections)}
    </>
  );

  /** Every section of this page, in order (removed ones switched off): drag to reorder, switch to remove / add back, click to select. */
  function sectionList() {
    const drag = dragSec;
    const setDrag = setDragSec;
    const all = merged;
    const reorder = (from: string, to: string) => {
      if (from === to) return;
      const next = all.filter((x) => x !== from);
      next.splice(next.indexOf(to) + (all.indexOf(from) < all.indexOf(to) ? 1 : 0), 0, from);
      setLayout((l) => ({ ...l, bcBlocks: { ...(l.bcBlocks ?? {}), [page]: next.filter((x) => !(x in hidden)) } }));
    };
    return (
      <ul className="rounded-xl border border-teton-off-white overflow-hidden">
        {all.map((id) => {
          const c = byId.get(id);
          if (!c) return null;
          const off = id in hidden;
          const cur = id === selId;
          return (
            <li
              key={id}
              draggable={!off}
              onDragStart={(e) => {
                setDrag(id);
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', id);
              }}
              onDragOver={(e) => {
                if (drag && drag !== id) e.preventDefault();
              }}
              onDrop={(e) => {
                e.preventDefault();
                if (drag) reorder(drag, id);
                setDrag(null);
              }}
              onDragEnd={() => setDrag(null)}
              className={`flex items-center gap-2 px-2.5 py-1.5 text-[12.5px] border-t border-teton-off-white first:border-t-0 transition-colors ${cur ? 'bg-[#EEF5FE]' : ''} ${drag === id ? 'opacity-50' : ''}`}
            >
              <span className={`text-[12px] ${off ? 'text-transparent' : 'text-teton-light-gray cursor-grab'}`} aria-hidden="true">⠿</span>
              <button
                type="button"
                disabled={off}
                className={`flex-1 min-w-0 truncate text-left ${off ? 'text-teton-light-gray line-through' : cur ? 'font-semibold text-[#1F5FB5]' : 'hover:text-[#1F5FB5]'}`}
                onClick={() => slot && insp.select({ tab: 'section', page: slot.id, pageTitle: slot.title, block: id, blocksPage: page, blockLabel: c.props.label, table: null, tableName: null })}
                title={off ? undefined : `Select ${c.props.label}`}
              >
                {c.props.label}
              </button>
              <InspToggle on={!off} label={off ? `Add back ${c.props.label}` : `Remove ${c.props.label}`} onChange={(on) => (on ? showBlock(id) : removeBlock(id))} />
            </li>
          );
        })}
      </ul>
    );
  }
}

/** A selected section's options: its display switches, place on the page, comments. */
function BlockOptions({ c, index, count, canUp, canDown, gap, el, setDisplayEl, onMove, onGap, comment, list }: { c: BProps; index: number; count: number; canUp: boolean; canDown: boolean; gap: number | null; el: HTMLElement | null; setDisplayEl: (e: HTMLElement | null) => void; onMove: (dir: -1 | 1) => void; onGap: (px: number) => void; comment: { page: string; block: string; label: string } | null; list: React.ReactNode }) {
  const { layout, setLayout } = useProposalText();
  // Tables in the section (for their row height), and the room left on the page (for more space above).
  const [tables, setTables] = useState<string[]>([]);
  const [room, setRoom] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const found = el ? Array.from(el.querySelectorAll('table[data-rtable]')).map((t) => t.getAttribute('data-rtable')!).filter((id) => id && id !== 'site') : [];
    setTables((prev) => (prev.join() === found.join() ? prev : found));
    const pg = el?.closest<HTMLElement>('.bc-page');
    const foot = pg?.querySelector<HTMLElement>('.bc-foot');
    if (!pg || !foot) return;
    const scale = pg.getBoundingClientRect().width / (pg.offsetWidth || 1) || 1;
    let bottom = 0;
    pg.querySelectorAll<HTMLElement>('.bc-block, .bc-lede, .bc-h1').forEach((x) => (bottom = Math.max(bottom, x.getBoundingClientRect().bottom)));
    const free = (foot.getBoundingClientRect().top - bottom) / scale;
    setRoom(free >= BC_GAP_STEP + 12);
  });
  const compact = tables.length > 0 && tables.every((id) => layout.bcCompact?.[id]);
  const comments = useComments();
  return (
    <>
      <InspGroup title="Display" hideEmpty>
        <div ref={setDisplayEl} className="insp-slot space-y-1">
          {c.view}
          {c.onWide && (
            <InspRow label="Width">
              <InspSeg label="Width" options={[['one', 'One column'], ['both', 'Both columns']] as const} value={c.wide ? 'both' : 'one'} onChange={(v) => (v === 'both') !== !!c.wide && c.onWide!()} />
            </InspRow>
          )}
          {tables.length > 0 && (
            <InspRow label="Table rows">
              <InspSeg
                label="Table rows"
                options={[['full', 'Full'], ['compact', 'Compact']] as const}
                value={compact ? 'compact' : 'full'}
                onChange={(v) =>
                  setLayout((l) => {
                    const next = { ...(l.bcCompact ?? {}) };
                    for (const id of tables) {
                      if (v === 'compact') next[id] = true;
                      else delete next[id];
                    }
                    return { ...l, bcCompact: Object.keys(next).length ? next : undefined };
                  })
                }
              />
            </InspRow>
          )}
        </div>
      </InspGroup>
      <InspGroup title="Position on the page">
        <InspRow label="Order" sub={`${index + 1} of ${count} sections`}>
          <button type="button" className={inspIconBtn} disabled={!canUp} onClick={() => onMove(-1)} aria-label={`Move ${c.label} up`} title="Move up">↑</button>
          <button type="button" className={inspIconBtn} disabled={!canDown} onClick={() => onMove(1)} aria-label={`Move ${c.label} down`} title="Move down">↓</button>
        </InspRow>
        {gap != null && (
          <InspRow label="Space above">
            <InspStepper
              value={gap ? `+${gap}px` : 'Standard'}
              lessDisabled={gap <= 0}
              moreDisabled={!room || gap >= MAX_BC_GAP}
              onLess={() => onGap(Math.max(0, gap - BC_GAP_STEP))}
              onMore={() => onGap(gap + BC_GAP_STEP)}
              lessLabel={`Less space above ${c.label}`}
              moreLabel={room ? `More space above ${c.label}` : 'No room left on this page'}
            />
          </InspRow>
        )}
        {c.onAdd && (
          <InspRow label={c.addLabel ?? 'Add'}>
            <button type="button" className={inspBtn} onClick={c.onAdd}>+ Add</button>
          </InspRow>
        )}
      </InspGroup>
      <InspGroup title="Sections on this page">
        {list}
        <p className="mt-2 text-[11.5px] leading-snug text-teton-ui-gray">Drag to reorder. Switch a section off to remove it; switch it on to add it back.</p>
      </InspGroup>
      {comment && comments.enabled && (
        <InspGroup title="Comments">
          <InspRow label={<span className="text-teton-ui-gray text-[12px]">Comment on this section</span>}>
            <CommentHere className={inspIconBtn} target={comment} />
          </InspRow>
        </InspGroup>
      )}
    </>
  );
}

/**
 * Hover the space above a section for − / + to change it. The standard spacing is the minimum (extra 0);
 * + stops when the page has no room left above its footer.
 */
function GapControl({ gap, label, onChange }: { gap: number; label: string; onChange: (px: number) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(true);
  // Free space at the bottom of the page: footer top less the lowest content (scaled pages compared in page px).
  const measure = () => {
    const page = ref.current?.closest<HTMLElement>('.bc-page');
    const foot = page?.querySelector<HTMLElement>('.bc-foot');
    if (!page || !foot) return setRoom(true);
    const scale = page.getBoundingClientRect().width / (page.offsetWidth || 1) || 1;
    let bottom = 0;
    page.querySelectorAll<HTMLElement>('.bc-block, .bc-lede, .bc-h1').forEach((el) => (bottom = Math.max(bottom, el.getBoundingClientRect().bottom)));
    const free = (foot.getBoundingClientRect().top - bottom) / scale;
    setRoom(free >= BC_GAP_STEP + 12 && gap < MAX_BC_GAP);
  };
  const btn = 'w-6 h-6 flex items-center justify-center rounded-full text-[14px] leading-none hover:bg-white/15 disabled:opacity-30 disabled:hover:bg-transparent';
  return (
    <div ref={ref} data-edit-ui className="no-print bc-gap group/gap" style={{ top: -12, height: gap + 12 }} onPointerEnter={measure}>
      <div className="bc-gap-pill opacity-0 group-hover/gap:opacity-100 focus-within:opacity-100 transition-opacity duration-150">
        <button type="button" className={btn} disabled={gap <= 0} onClick={() => onChange(Math.max(0, gap - BC_GAP_STEP))} aria-label={`Less space above ${label}`} title={gap <= 0 ? 'Standard spacing (the minimum)' : 'Less space'}>
          −
        </button>
        <span className="px-1 tabular-nums">{gap ? `+${gap}px` : 'Space'}</span>
        <button
          type="button"
          className={btn}
          disabled={!room}
          onClick={() => {
            onChange(gap + BC_GAP_STEP);
            requestAnimationFrame(() => setTimeout(measure, 220));
          }}
          aria-label={`More space above ${label}`}
          title={room ? 'More space' : 'No room left on this page'}
        >
          +
        </button>
      </div>
    </div>
  );
}

/** "+ Add page" in the gap before a page (or after the last one): inserts a page of formatted text. */
function AddPageZone({ at }: { at: string | null }) {
  const { editable, setLayout } = useProposalText();
  const newPageId = useNewPageId();
  const insp = useInspector();
  // With the options panel, a page is added from its page options instead.
  if (!editable || insp.on) return null;
  return (
    <div data-edit-ui className="no-print bc-addzone group/add">
      <div className="bc-addband">
      <button
        type="button"
        className="opacity-0 group-hover/add:opacity-100 focus:opacity-100 transition-opacity rounded-full bg-white border border-teton-blue/60 text-teton-ink text-[11px] font-medium px-3 py-1 shadow-sm"
        onClick={() => {
          const id = newPageId();
          setLayout((l) => {
            const pages = bcPagesOf(l);
            const i = at ? pages.indexOf(at) : -1;
            return { ...l, bcPages: insertBcPage(pages, i < 0 ? pages.length : i, id), bcCustom: { ...(l.bcCustom ?? {}), [id]: { title: 'New page', html: '' } } };
          });
          setTimeout(() => {
            const el = document.querySelector<HTMLElement>(`[data-custom-title="${id}"]`);
            if (!el) return;
            el.scrollIntoView({ block: 'center' });
            if (!canAutoFocus()) return;
            el.focus();
            const r = document.createRange();
            r.selectNodeContents(el);
            getSelection()?.removeAllRanges();
            getSelection()?.addRange(r);
          }, 60);
        }}
      >
        + Add page
      </button>
      </div>
    </div>
  );
}


/** Section-layout keys of a page (Blocks) that belong to a page slot (data-bc-page). */
const BLOCKS_PAGE_OF: Record<string, string> = { 'scope-capex': 'scope', 'scope-both': 'scope', 'roi-both': 'roi', 'cashflow-both': 'cashflow' };

/** What's been customised inside an element: edited wording, its tables, removed figures, view switches. */
function customisedIn(el: HTMLElement) {
  const q = (sel: string, attr: string) => Array.from(el.querySelectorAll<HTMLElement>(sel)).map((e) => e.getAttribute(attr) ?? '').filter(Boolean);
  return { edits: q('[data-edit-key]', 'data-edit-key'), tables: q('table[data-rtable]', 'data-rtable'), figs: q('[data-fig-hidden]', 'data-fig-hidden'), fields: q('[data-layout-field]', 'data-layout-field') };
}

/** The layout with those parts back to standard: table rows, columns (order, widths, shown), compact rows, figures, switches. */
function resetLayoutParts(l: ProposalLayout, p: ReturnType<typeof customisedIn>): ProposalLayout {
  const tables = new Set(p.tables);
  const inTable = (k: string) => tables.has(k.split('.')[0]);
  const keep = <V,>(m: Record<string, V> | undefined) => {
    if (!m) return m;
    const n = Object.fromEntries(Object.entries(m).filter(([k]) => !inTable(k)));
    return Object.keys(n).length ? n : undefined;
  };
  const n: ProposalLayout = {
    ...l,
    hiddenRows: keep(l.hiddenRows),
    hiddenCols: keep(l.hiddenCols),
    colWidths: keep(l.colWidths),
    colOrder: keep(l.colOrder),
    rowOrder: keep(l.rowOrder),
    bcCompact: keep(l.bcCompact) as ProposalLayout['bcCompact'],
    shownCols: l.shownCols?.filter((k) => !inTable(k)),
    hiddenValues: l.hiddenValues.filter((k) => !p.figs.includes(k)),
  };
  const rec = n as unknown as Record<string, unknown>;
  for (const f of p.fields) {
    const [a, b] = f.split('.');
    if (!b) delete rec[a];
    else if (rec[a] && typeof rec[a] === 'object') {
      const m = { ...(rec[a] as Record<string, unknown>) };
      delete m[b];
      rec[a] = Object.keys(m).length ? m : undefined;
    }
  }
  return n;
}

/**
 * In a section's hover controls: compact or full rows for the tables in that section (it shows only when the section
 * has one). Here rather than on the table, where it covered the column headings' buttons.
 */
function CompactRowsButton({ className }: { className: string }) {
  const { layout, setLayout } = useProposalText();
  const ref = useRef<HTMLButtonElement>(null);
  const [ids, setIds] = useState<string[]>([]);
  // After every render (the section's tables can change); the equality check below stops it looping.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useLayoutEffect(() => {
    const block = ref.current?.closest('[data-bc-block]');
    const found = block ? Array.from(block.querySelectorAll('table[data-rtable]')).map((t) => t.getAttribute('data-rtable')!).filter((id) => id && id !== 'site') : [];
    setIds((prev) => (prev.join() === found.join() ? prev : found));
  });
  const on = ids.length > 0 && ids.every((id) => layout.bcCompact?.[id]);
  return (
    <button
      ref={ref}
      type="button"
      hidden={!ids.length}
      aria-pressed={on}
      // ("hidden" alone loses to the button's display class.)
      className={`${className} ${on ? 'bg-white/20' : ''} ${ids.length ? '' : '!hidden'}`}
      title={on ? 'Full rows' : 'Compact rows'}
      aria-label={on ? 'Show full table rows' : 'Show compact table rows'}
      onClick={() =>
        setLayout((l) => {
          const next = { ...(l.bcCompact ?? {}) };
          for (const id of ids) {
            if (on) delete next[id];
            else next[id] = true;
          }
          return { ...l, bcCompact: Object.keys(next).length ? next : undefined };
        })
      }
    >
      <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" aria-hidden="true">
        {on ? (
          <path d="M2.5 3.5h11M2.5 8h11M2.5 12.5h11" />
        ) : (
          <path d="M2.5 5h11M2.5 7.5h11M2.5 10h11M2.5 12.5h11" />
        )}
      </svg>
    </button>
  );
}

const ResetIcon = () => (
  <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M3 8a5 5 0 1 0 1.5-3.6" />
    <path d="M3 2.5v2.8h2.8" />
  </svg>
);

/** A page with its screen-only controls: move earlier / later, reset, remove. */
/**
 * The deal's sections, read from its pages as built (without rendering them): each page's sections lists ("Blocks")
 * and their sections. One pagers build theirs inside their own component, so they aren't offered.
 */
function buildRegistry(defs: Record<string, (no: number) => React.ReactNode>, custom: Record<string, { title: string }>, defaults: ProposalDefaults | null): BcRegistry {
  const sections = new Map<string, BcSection>();
  const blocksOf: Record<string, string[]> = {};
  const walk = (node: React.ReactNode, page: string, depth: number) => {
    if (depth > 40 || typeof node === 'function') return;
    Children.forEach(node, (c) => {
      if (!isValidElement(c)) return;
      const props = c.props as { page?: string; children?: React.ReactNode };
      if (c.type === Blocks && props.page) {
        const bp = props.page;
        (blocksOf[page] ??= []).push(bp);
        Children.forEach(props.children, (b) => {
          if (isValidElement(b) && b.type === B) {
            const bpr = b.props as BProps;
            sections.set(`${bp}:${bpr.id}`, { page, blocksPage: bp, id: bpr.id, label: blockNameOf(defaults, bp, bpr.id) ?? bpr.label, el: b as ReactElement<BProps> });
          }
        });
        return;
      }
      if (props.children !== undefined) walk(props.children, page, depth + 1);
    });
  };
  for (const [page, def] of Object.entries(defs)) {
    // One pagers keep their sections inside their own component (not read here); sections from other pages and added
    // text still go on them, in their own section area (named after the page).
    if (ONE_PAGERS.includes(page as (typeof ONE_PAGERS)[number]) || isCmpPage(page)) {
      blocksOf[page] = [page];
      continue;
    }
    try {
      walk(def(0), page, 0);
    } catch {
      // A page that can't be read here simply offers no sections.
    }
  }
  for (const id of Object.keys(custom)) blocksOf[id] = [id];
  return { sections, blocksOf, titleOf: (p) => (custom[p] ? custom[p].title || 'Added page' : pageNameOf(defaults, p) ?? bcPageTitle(p)) };
}

/** Scope pages' names (community and plan), for the page controls. */
const ScopeTitlesCtx = createContext<Record<string, string>>({});

/** The Proposal's pages as shown, for the document tabs and the Share dialog's page list (not previews, not documents). */
function ReportPages({ order, layout }: { order: string[]; layout: ProposalLayout }) {
  const docsApi = useDocs();
  const key = order.join();
  const report = docsApi && !docsApi.open && docsApi.proposal.layout === layout ? docsApi.reportProposalPages : null;
  useEffect(() => {
    report?.(key.split(','));
  }, [report, key]);
  return null;
}

function PageSlot({ id, index, order, last, children }: { id: string; index: number; order: string[]; /** The last page printed (hidden pages aren't). */ last: boolean; children: React.ReactNode }) {
  const { editable, layout, setLayout, versionId, saveNow, state: textState, defaults } = useProposalText();
  const docId = useDocs()?.open ?? null;
  // Hidden from the prospect (the Proposal only): faded and tagged here, left out of print and every PDF.
  const prospectHidden = !!layout.bcHiddenPages?.includes(id);
  const mixInfo = useMix();
  // This page on its own: printed, or a PDF file (after any wording still being saved, so the file matches the screen).
  const whatIfDirty = !!useWhatIf()?.dirty;
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const textStateRef = useRef(textState);
  textStateRef.current = textState;
  const pagePdf = async () => {
    setPdfBusy(true);
    setPdfError(null);
    try {
      if (textStateRef.current !== 'saved') {
        saveNow();
        for (let i = 0; i < 40 && (textStateRef.current as string) !== 'saved'; i++) await new Promise((r) => setTimeout(r, 100));
      }
      await downloadPagePdf(versionId, id, `Teton proposal - ${title}.pdf`, docId);
    } catch (e) {
      setPdfError(e instanceof Error ? e.message : 'Couldn’t make the PDF');
    } finally {
      setPdfBusy(false);
    }
  };
  const custom = layout.bcCustom?.[id];
  const scopeTitles = useContext(ScopeTitlesCtx);
  const title = custom ? custom.title || 'Added page' : scopeTitles[id] ?? pageNameOf(defaults, id) ?? bcPageTitle(id);
  const move = (dir: -1 | 1) => setLayout((l) => ({ ...l, bcPages: moveBcPage(bcPagesOf(l), id, dir, order) }));
  const remove = () => {
    if (custom && (custom.html.replace(/<[^>]*>/g, '').trim() || (custom.title && custom.title !== 'New page')) && !window.confirm('Delete this page and its text?')) return;
    setLayout((l) => {
      const bcCustom = { ...(l.bcCustom ?? {}) };
      delete bcCustom[id];
      // An added page's copied sections go with it (a standard page keeps them, for when it comes back).
      return { ...(custom ? dropElems(dropLists(dropCopies(l, (p) => p === id), (p) => p === id), (p) => p === id) : l), bcPages: removeBcPage(bcPagesOf(l), id), bcCustom };
    });
  };
  const btn = 'w-7 h-7 flex items-center justify-center rounded-md hover:bg-white/15 disabled:opacity-30 disabled:hover:bg-transparent';
  const { set } = useProposalText();
  // Back to standard: the page's wording, tables, figures and switches, and its sections (removed, order, spacing).
  const reset = (e: React.MouseEvent<HTMLButtonElement>, pageNode?: HTMLElement) => {
    const el = pageNode ?? e.currentTarget.closest<HTMLElement>('[data-bc-page]');
    if (!el || !window.confirm(`Reset “${title}” to its standard wording and layout?`)) return;
    const parts = customisedIn(el);
    for (const k of parts.edits) set(k, null);
    const mine = (k: string) => (BLOCKS_PAGE_OF[k] ?? k) === id;
    const keep = <V,>(m: Record<string, V> | undefined) => {
      if (!m) return m;
      const n = Object.fromEntries(Object.entries(m).filter(([k]) => !mine(k)));
      return Object.keys(n).length ? n : undefined;
    };
    setLayout((l) => ({ ...dropElems(dropLists(dropCopies(resetLayoutParts(l, parts), mine), mine), mine), bcHiddenBlocks: keep(l.bcHiddenBlocks) ?? {}, bcBlocks: keep(l.bcBlocks), bcGaps: keep(l.bcGaps) }));
    // Sections that were removed are back now: reset what's inside them too (their wording, tables and switches).
    setTimeout(() => {
      const again = customisedIn(el);
      for (const k of again.edits) set(k, null);
      setLayout((l) => resetLayoutParts(l, again));
    }, 150);
  };
  const comments = useComments();
  const slotCtx = useMemo(() => ({ id, title }), [id, title]);
  const insp = useInspector();
  const panelMode = insp.on;
  const pageSel = panelMode && insp.sel?.tab === 'page' && insp.sel.page === id;
  const pageEl = () => document.querySelector<HTMLElement>(`[data-bc-page="${CSS.escape(id)}"]`);
  const newPageId = useNewPageId();
  const addAfter = () => {
    const nid = newPageId();
    setLayout((l) => {
      const pages = bcPagesOf(l);
      const i = pages.indexOf(id);
      return { ...l, bcPages: insertBcPage(pages, i < 0 ? pages.length : i + 1, nid), bcCustom: { ...(l.bcCustom ?? {}), [nid]: { title: 'New page', html: '' } } };
    });
    setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-custom-title="${nid}"]`);
      el?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      insp.select({ tab: 'page', page: nid, pageTitle: 'New page', block: null, blocksPage: null, blockLabel: null, table: null, tableName: null });
    }, 80);
  };
  return (
    <CommentPageContext.Provider value={slotCtx}>
      <AddPageZone at={id} />
      <div className={`bc-slot group/bcp ${last ? 'bc-last' : ''}`} data-bc-page={id} data-bc-title={title} data-prospect-hidden={prospectHidden || undefined}>
        <CommentPin page={id} block={null} kind="page" />
        {prospectHidden && editable && (
          <span data-edit-ui className="no-print bc-hidden-tag" title="The prospect doesn’t see this page (Share, or the page’s options)">
            ◌ Hidden from prospect
          </span>
        )}
        {!editable && comments.enabled && (
          <div data-edit-ui className="no-print bc-controls opacity-0 group-hover/bcp:opacity-100 focus-within:opacity-100 transition-opacity">
            <span className="px-2 text-[11px] font-medium">
              Page {index + 1} · {title}
            </span>
            <CommentHere className={btn} target={{ page: id, block: null, label: title }} />
          </div>
        )}
        {editable && !panelMode && (
          <div data-edit-ui className="no-print bc-controls opacity-0 group-hover/bcp:opacity-100 focus-within:opacity-100 transition-opacity">
            <span className="px-2 text-[11px] font-medium">
              Page {index + 1} · {title}
            </span>
            <CommentHere className={btn} target={{ page: id, block: null, label: title }} />
            <PageNoteTool id={id} title={title} />
            <button type="button" className={btn} disabled={index === 0} onClick={() => move(-1)} aria-label={`Move ${title} earlier`} title="Move earlier">
              ↑
            </button>
            <button type="button" className={btn} disabled={index === order.length - 1} onClick={() => move(1)} aria-label={`Move ${title} later`} title="Move later">
              ↓
            </button>
            {!custom && (
              <button type="button" className={btn} onClick={reset} aria-label={`Reset ${title}`} title="Reset this page to its standard wording and layout">
                <ResetIcon />
              </button>
            )}
            <button type="button" className={btn} onClick={remove} aria-label={`Remove page ${title}`} title={custom ? 'Delete this page' : 'Remove this page (you can add it back)'}>
              ✕
            </button>
          </div>
        )}
        <PageNoteSlot id={id} title={title} editable={editable} />
        {children}
      </div>
      {pageSel && insp.main &&
        createPortal(
          <InspGroup title="Page">
            <InspRow label="Position" sub={`${index + 1} of ${order.length} pages`}>
              <button type="button" className={inspBtn} disabled={index === 0} onClick={() => move(-1)} aria-label={`Move ${title} earlier`}>↑ Earlier</button>
              <button type="button" className={inspBtn} disabled={index === order.length - 1} onClick={() => move(1)} aria-label={`Move ${title} later`}>↓ Later</button>
            </InspRow>
            {editable && (
              <InspRow label="Video or audio note" sub="The prospect plays it from this page or Contents">
                <span className="rounded-lg border border-[#D5D9DE] bg-white text-teton-ink">
                  <PageNoteTool id={id} title={title} dark={false} />
                </span>
              </InspRow>
            )}
            <InspRow label="Add a page after this one">
              <button type="button" className={inspBtn} onClick={addAfter}>+ Add page</button>
            </InspRow>
            <InspRow label="This page only" sub={whatIfDirty ? 'Save or discard the input changes first' : pdfError ?? 'Print it, or download it as a PDF'}>
              <button type="button" className={inspBtn} disabled={whatIfDirty} onClick={() => printPage(id)} title="Print or save as PDF, just this page">
                Print
              </button>
              <button type="button" className={inspBtn} disabled={whatIfDirty || pdfBusy || !versionId} onClick={() => void pagePdf()} title="A PDF file of just this page">
                {pdfBusy ? 'Making…' : '⤓ PDF'}
              </button>
            </InspRow>
            {!custom && mixInfo && (
              mixInfo.views.length > 1 ? (
                <InspRow label="Products on this page" sub="Follows the proposal unless set here">
                  <InspSeg
                    label="Products on this page"
                    options={[['inherit', 'Proposal'] as const, ...mixInfo.views.map((v) => [v, MIX_SHORT[v]] as const)]}
                    value={layout.bcPageMix?.[id] ?? 'inherit'}
                    onChange={(v) =>
                      setLayout((l) => {
                        const next = { ...(l.bcPageMix ?? {}) };
                        if (v === 'inherit') delete next[id];
                        else next[id] = v as Mix;
                        return { ...l, bcPageMix: Object.keys(next).length ? next : undefined };
                      })
                    }
                  />
                </InspRow>
              ) : (
                <InspRow label="Products on this page" sub={mixInfo.own === 'both' ? 'Bundle rooms are one price, shown together' : `This deal prices ${mixInfo.own === 'ecall' ? 'E-Call' : 'Resident Monitoring'} only`}>
                  <span className="text-[12px] font-semibold">{MIX_SHORT[mixInfo.own]}</span>
                </InspRow>
              )
            )}
            {comments.enabled && (
              <InspRow label={<span className="text-teton-ui-gray text-[12px]">Comment on this page</span>}>
                <CommentHere className={inspIconBtn} target={{ page: id, block: null, label: title }} />
              </InspRow>
            )}
          </InspGroup>,
          insp.main,
        )}
      {pageSel && insp.foot &&
        createPortal(
          <>
            {!custom && (
              <button type="button" className={inspFootBtn} onClick={(e) => reset(e, pageEl() ?? undefined)}>
                <ResetIcon /> Reset page
              </button>
            )}
            <button type="button" className={inspDanger} onClick={() => { remove(); insp.select(null); }}>
              ✕ {custom ? 'Delete page' : 'Remove page'}
            </button>
          </>,
          insp.foot,
        )}
    </CommentPageContext.Provider>
  );
}

/** The pilot's success criteria (from the pilot evaluation criteria): four cards and the ROI case across the bottom. All text editable. */
const PILOT_MEASURES: Array<{ k: string; tone: 'lav' | 'coral' | 'sky' | 'amber'; title: string; sub: string; icon: React.ReactNode }> = [
  {
    k: 'data',
    tone: 'lav',
    title: 'Integrated Data-Driven Decisions',
    sub: '% of care plan adjustments triggered · Insights used in incident review · Workflow integration with at-risk meetings and care conferences',
    icon: <><circle cx="6" cy="6" r="2.6" /><circle cx="6" cy="18" r="2.6" /><circle cx="18" cy="12" r="2.6" /><path d="M8.4 7.2l7.2 3.6M8.4 16.8l7.2-3.6" /></>,
  },
  {
    k: 'outcomes',
    tone: 'coral',
    title: 'Improved Resident Outcomes',
    sub: 'Reduction in falls · Staff response time · Accurate care plans · Visit time · Resident sleep and wake-ups',
    icon: <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  },
  {
    k: 'staff',
    tone: 'sky',
    title: 'Staff Performance & Engagement',
    sub: 'Pre- and post-pilot staff survey · Staff time to complete post-event documentation',
    icon: <><circle cx="9" cy="8" r="3.2" /><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" /><path d="M18 9v6M15 12h6" /></>,
  },
  {
    k: 'delivery',
    tone: 'amber',
    title: 'Consistent & Scalable Delivery',
    sub: 'Care huddle attendance · Fall clips viewed · Staff time in the system',
    icon: <><rect x="4" y="11" width="9" height="9" rx="2" /><path d="M11 4h9v9" strokeDasharray="2.5 2" /><path d="M13 11l6-6M15 5h4v4" /></>,
  },
];
const McIcon = ({ children, tone }: { children: React.ReactNode; tone: string }) => (
  <span className={`bc-msc-ic bc-msc-${tone}`} aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{children}</svg>
  </span>
);
function PilotMeasures({ light, switcher }: { light: boolean; switcher: React.ReactNode }) {
  return (
    <div className="relative group/view">
      {switcher}
      <p className="bc-eyebrow bc-gray"><T k="bc.pilot.msc.eyebrow" d="Measuring pilot success" /></p>
      <div className={`bc-msc ${light ? 'bc-msc-light' : 'bc-msc-dark'}`}>
        <div className="bc-msc-g">
          {PILOT_MEASURES.map((m) => (
            <div key={m.k} className="bc-msc-c">
              <div className="bc-msc-top">
                <McIcon tone={m.tone}>{m.icon}</McIcon>
                <b><T k={`bc.pilot.msc.${m.k}.title`} d={m.title} /></b>
              </div>
              <p className="bc-msc-sub"><T k={`bc.pilot.msc.${m.k}.sub`} d={m.sub} /></p>
            </div>
          ))}
        </div>
        <div className="bc-msc-c bc-msc-roi">
          <McIcon tone="mint"><rect x="4" y="4" width="16" height="16" rx="4" /><path d="M8 16v-3M12 16v-5M16 16v-7" /></McIcon>
          <div className="min-w-0">
            <b><T k="bc.pilot.msc.roi.title" d="Positive ROI case by month 3" /></b>
            <p className="bc-msc-sub">
              <T k="bc.pilot.msc.roi.sub" d="Teton data analytics evaluates ROI with you: hospitalizations, liability, staff time and falls. Measured by pre-pilot data and data gathered throughout the pilot." />
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

/** What's in scope, as pills: filled when included, dimmed when not. */
function ScopePills({ ecall, rates, monitoring = true }: { ecall: boolean; rates?: { monitoring: string; ecall: string; ecallUnit?: string }; monitoring?: boolean }) {
  const names = useMix()?.original?.draft;
  return (
    <div className="bc-pills">
      <span className="bc-pill-col">
        <span className={monitoring ? 'bc-pill-on bc-pill-lav' : 'bc-pill-off'}><T k="bc.scope.pill.monitoring" d={familyName(names, 'mon')} /></span>
        {rates && monitoring && <span className="bc-pill-rate"><T k="bc.scope.pill.monitoringRate" d="({rate} per bed, per month)" v={{ rate: rates.monitoring }} /></span>}
      </span>
      <span className="bc-pill-col">
        <span className={ecall ? 'bc-pill-on bc-pill-coral' : 'bc-pill-off'}>
          <T k="bc.scope.pill.ecall" d={familyName(names, 'ecall')} />
        </span>
        {rates && ecall && <span className="bc-pill-rate"><T k="bc.scope.pill.ecallRate" d="({rate} per {unit}, per month)" v={{ rate: rates.ecall, unit: rates.ecallUnit ?? 'room' }} /></span>}
      </span>
    </div>
  );
}

function ScopeRow({ ecall, rates, monitoring = true }: { ecall: boolean; rates?: { monitoring: string; ecall: string }; monitoring?: boolean }) {
  return (
    <div className="bc-req-row">
      <div className="bc-req-name"><T k="bc.scope.scope" d="Scope" /></div>
      <div className="bc-req-span"><ScopePills ecall={ecall} rates={rates} monitoring={monitoring} /></div>
    </div>
  );
}

/** A cost line: a name with an optional "(one-time)" under it, the math, and the amount. */
function CostRow({ name, sub, desc, amount, pct, total }: { name: React.ReactNode; sub?: React.ReactNode; desc: React.ReactNode; amount: React.ReactNode; pct?: string; total?: boolean }) {
  // Removable like a table row, keyed by its name's text key.
  const { editable, layout, setLayout } = useProposalText();
  const tk = isValidElement(name) ? (name.props as { k?: string }).k : undefined;
  const rk = tk ? `cost.${tk.replace(/[^a-z0-9_.-]+/gi, '_')}`.slice(0, 80) : null;
  if (rk && layout.hiddenRows && rk in layout.hiddenRows) return null;
  return (
    <div className={`bc-req-row ${total ? 'bc-req-total' : ''} ${rk && editable ? 'relative group/row' : ''}`}>
      {rk && editable && (
        <button
          type="button"
          data-edit-ui
          className="no-print absolute -left-2 top-1/2 -translate-y-1/2 hidden group-hover/row:flex items-center justify-center w-4 h-4 rounded-full bg-teton-near-black text-white shadow"
          title="Remove this row"
          aria-label="Remove this row"
          onClick={(e) => {
            const text = (e.currentTarget.parentElement?.querySelector('.bc-req-name') as HTMLElement | null)?.innerText.trim().split('\n')[0].replace(/\s+/g, ' ').trim() || 'Row';
            setLayout((l) => ({ ...l, hiddenRows: { ...(l.hiddenRows ?? {}), [rk]: `${text.slice(0, 60)} · cost table` } }));
          }}
        >
          <svg viewBox="0 0 16 16" className="w-2.5 h-2.5" fill="none" stroke="currentColor" strokeWidth={2.2} aria-hidden="true"><path d="M4 8h8" strokeLinecap="round" /></svg>
        </button>
      )}
      <div className="bc-req-name">
        {name}
        {sub && <span className="bc-req-sub">{sub}</span>}
      </div>
      <div className="bc-req-desc">{desc}</div>
      <div className="bc-req-amt">{amount}</div>
      <div className="bc-req-pct">{pct ?? ''}</div>
    </div>
  );
}

/** A community's name in a table: opens the community drawer when the proposal can be edited. */
function CommunityName({ index, children }: { index: number; children: React.ReactNode }) {
  const w = useWhatIf();
  const { editable } = useProposalText();
  if (!w || !editable) return <>{children}</>;
  return (
    <button type="button" className="bc-cname" onClick={() => w.editCommunity(index)} title="Edit this community">
      {children}
    </button>
  );
}

/** A community's priced beds by care type (beds with no product are left out). */
const bedsOf = (dc: QuoteDraft['communities'][number]) => scopeOf(dc).pricedByCare;
/** A community's monitored beds by care type (they get Edge units and sensors). */
const monBedsOf = (dc: QuoteDraft['communities'][number]) => scopeOf(dc).monitoredByCare;

/** A community's sensors: the one in each monitored room plus its additional sensors. */
const sensorsOf = (dc: QuoteDraft['communities'][number]) => {
  const n = scopeOf(dc).monitored;
  if (!n) return 0; // E-Call only: no sensors
  // One sensor per resident is included, plus the additional sensors.
  return n + Math.max(0, Number(dc.additionalSensors) || 0);
};

const ECALL_NAME = { ble: 'Teton E-Call', inovonics: 'Inovonics E-Call', none: '' } as const;

/** "p. 5": the sheet number of another business-case page, read from the document (blank when that page isn't in it). */
function PageRef({ page }: { page: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [no, setNo] = useState('');
  useEffect(() => {
    const doc = ref.current?.closest('.bc-doc');
    if (!doc) return;
    const read = () => {
      const t = doc.querySelector(`[data-bc-page="${page}"] .bc-foot span:last-child`)?.textContent?.trim() ?? '';
      setNo((prev) => (prev === t ? prev : t));
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(doc, { subtree: true, childList: true, characterData: true });
    return () => mo.disconnect();
  }, [page]);
  const { editable, layout, setLayout } = useProposalText();
  // Removing one removes them all (added back from the Removed list).
  if (layout.bcExecNoPageRefs) return null;
  return (
    <span ref={ref} className={`bc-exec-ref ${editable ? 'relative group/ref' : ''}`}>
      {no ? `p. ${Number(no)}` : ''}
      {editable && no && (
        <button
          type="button"
          data-edit-ui
          className="no-print absolute -right-3 -top-2 hidden group-hover/ref:flex items-center justify-center w-3.5 h-3.5 rounded-full bg-teton-near-black text-white shadow"
          title="Remove the page numbers from every card (you can add them back)"
          aria-label="Remove page numbers"
          onClick={() => setLayout((l) => ({ ...l, bcExecNoPageRefs: true }))}
        >
          <svg viewBox="0 0 10 10" className="w-2 h-2" aria-hidden="true"><path d="M2 5h6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" /></svg>
        </button>
      )}
    </span>
  );
}

interface TocEntry { id: string; title: string; sub: string; pages: string }

/**
 * The contents list. It reads each page's eyebrow, heading and sheet numbers
 * from the rendered document, so it follows removed, added, reordered and
 * reworded pages without keeping its own copy.
 */
function ContentsList() {
  const ref = useRef<HTMLOListElement>(null);
  const [entries, setEntries] = useState<TocEntry[]>([]);
  useEffect(() => {
    const doc = ref.current?.closest('.bc-doc');
    if (!doc) return;
    const text = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
    const read = () => {
      const next: TocEntry[] = [];
      doc.querySelectorAll<HTMLElement>('[data-bc-page]').forEach((slot) => {
        const id = slot.dataset.bcPage!;
        if (id === 'cover' || id === 'contents' || slot.dataset.prospectHidden != null) return;
        const eyebrow = text(slot.querySelector('.bc-eyebrow:not(.bc-gray)'));
        const h1 = text(slot.querySelector('.bc-h1'));
        const nos = Array.from(slot.querySelectorAll('.bc-foot span:last-child')).map((s) => text(s));
        if (!nos.length) return;
        next.push({ id, title: eyebrow || h1 || slot.dataset.bcTitle || 'Untitled page', sub: eyebrow ? h1 : '', pages: nos.length > 1 ? `${nos[0]}–${nos[nos.length - 1]}` : nos[0] });
      });
      setEntries((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    };
    read();
    const mo = new MutationObserver(read);
    mo.observe(doc, { subtree: true, childList: true, characterData: true });
    return () => mo.disconnect();
  }, []);
  return (
    <ol ref={ref} className={`bc-toc ${entries.length > 11 ? 'bc-toc-tight' : ''}`}>
      {entries.map((e, i) => (
        <li key={e.id}>
          <span className="bc-toc-i">{String(i + 1).padStart(2, '0')}</span>
          <span className="bc-toc-t">
            {e.title}
            {e.sub && <small>{e.sub}</small>}
          </span>
          <span className="bc-toc-p">{e.pages}</span>
        </li>
      ))}
    </ol>
  );
}

/** The document element's id: 'proposal' normally; a document read in the deal room uses its own, so lookups of the proposal's pages don't find it. */
export const ArticleIdContext = createContext('proposal');
export type BcProps = { draft: QuoteDraft; outputs: StoredOutputs; lines: PriceLine[]; versionNo: number; savedAt: string | null };
/** The business case; wording placeholders from templates ({customer}, {communities}, {beds}) show this deal's values. */
export function BusinessCaseDocument(props: BcProps) {
  const money = useMoney();
  // Settings → Types (departments, common area kinds) as the team has them.
  useTypes();
  const { layout } = useProposalText();
  // Products shown: the deal's own (Auto), or a part it prices separately.
  const own = mixOf(props.draft);
  const views = useMemo(() => viewsOf(props.draft), [props.draft]);
  const view = viewOrOwn(props.draft, layout.bcMix);
  const shown = useNarrowed(props, view);
  // Shown as the deal prices: items its line-up takes away are free (display only; never edited from here).
  const draft = useMemo(() => pricedDraft(shown.draft), [shown.draft]);
  // Every number the proposal knows, as {variables} for any wording or custom element (live with the deal).
  const book = useBook();
  const scenarios = scenariosOf(draft, layout);
  const varList = useMemo(() => proposalVariables(draft, shown.outputs, book, scenarios), [draft, shown.outputs, book, scenarios]);
  // The deal's stakeholders too ({signor_first}…), from Deal details.
  const stake = useStakeholderVars();
  const vars = useMemo(() => ({ ...dealVars(shown.draft), ...variableValues(varList, money), ...stake.values }), [shown.draft, varList, stake.values, money]);
  const entries = useMemo(() => [...varList.map((v) => ({ key: v.key, label: v.label, group: v.group, money: v.fmt === 'usd' || v.fmt === 'usd2' })), ...stake.entries], [varList, stake.entries]);
  const { editable: canEdit } = useProposalText();
  const mixInfo = useMemo(() => ({ mix: view, own, views, original: props }), [view, own, views, props]);
  const impact = useMemo(() => dealImpact(shown.outputs, draft.communities?.length ?? 0), [shown.outputs, draft.communities]);
  return (
    <MixContext.Provider value={mixInfo}>
      <DealVarsContext.Provider value={vars}>
        <DealImpactContext.Provider value={impact}>
          <BusinessCaseBody {...shown} draft={draft} />
        </DealImpactContext.Provider>
        {canEdit && <ValuePicker entries={entries} />}
      </DealVarsContext.Provider>
    </MixContext.Provider>
  );
}

/** For Impact cards' "This deal": the annual return in the deal's selected case and its sources (largest first). */
function dealImpact(outputs: StoredOutputs | null | undefined, communities: number): DealImpact | null {
  const t = outputs?.annual?.[outputs.roiCase]?.totals;
  if (!t) return null;
  const sources = SOURCES.map((s, idx) => ({ idx, key: s.key, label: s.label, value: Number(t[s.field]) || 0 }))
    .filter((s) => s.value > 0)
    .sort((a, b) => b.value - a.value);
  const gross = sources.reduce((sum, s) => sum + s.value, 0);
  return gross > 0 ? { gross, communities, sources } : null;
}

/** The deal as shown for a view: itself, or narrowed to one part and priced on its own. */
function useNarrowed(props: BcProps, view: Mix): BcProps {
  const money = useMoney();
  return useMemo(() => {
    if (view === mixOf(props.draft)) return props;
    const d = narrowDraft(props.draft, view);
    const c = computeOutputs(d, priceBook(), money);
    return { ...props, draft: d, outputs: c.outputs, lines: c.lines };
  }, [props, view, money]);
}

/** One page showing a different mix from the rest of the proposal (set on the page in the options panel). */
function AltMixPage({ id, no, view }: { id: string; no: number; view: Mix }) {
  const ctx = useMix();
  const base = ctx?.original as BcProps;
  const shown = useNarrowed(base, view);
  const draft = useMemo(() => pricedDraft(shown.draft), [shown.draft]);
  const stake = useStakeholderVars();
  const vars = useMemo(() => ({ ...dealVars(shown.draft), ...stake.values }), [shown.draft, stake.values]);
  const info = useMemo(() => (ctx ? { ...ctx, mix: view, pageOverride: true } : null), [ctx, view]);
  return (
    <MixContext.Provider value={info}>
      <DealVarsContext.Provider value={vars}>
        <BusinessCaseBody {...shown} draft={draft} only={id} onlyNo={no} />
      </DealVarsContext.Provider>
    </MixContext.Provider>
  );
}

/** The + Add panel's preview: one page as it would look with the item added (read-only). */
function AddPreviewPage({ props, layout, page, edits }: { props: BcProps; layout: ProposalLayout; page: string; edits?: TextEdits }) {
  return (
    <ProposalTextPreview layout={layout} edits={edits}>
      <BusinessCaseBody {...props} only={page} onlyNo={1} />
    </ProposalTextPreview>
  );
}

function BusinessCaseBody({ draft, outputs, lines, versionNo, savedAt, only, onlyNo }: BcProps & { /** Render just this page (a page showing another mix). */ only?: string; onlyNo?: number }) {
  const money = useMoney();
  const articleId = useContext(ArticleIdContext);
  // Filled columns line up from table to table on each page; pills span their columns' header text.
  useAlignedTables(articleId);
  const mixInfo = useMix();
  // Scope approved (and this version has the approved counts): the stamp on the Scope page.
  const scopeStamp = useProposalScopeStamp();
  const scopeData = useScopeData();
  const { layout, editable, setLayout, defaults } = useProposalText();
  const book = useBook();
  // The options comparison works from the deal as priced (not narrowed to the products shown).
  const cmpDraft = useMemo(() => (mixInfo?.original ? pricedDraft(mixInfo.original.draft) : draft), [mixInfo?.original, draft]);
  const whatIf = useWhatIf();
  // "+" on the community tables: add a community in the drawer (a pilot site from the pilot table).
  const addCommunity = whatIf && editable ? (pilot: boolean) => () => whatIf.addCommunity(pilot) : null;
  const d = buildProposalData(draft, outputs, lines, money);
  // After the pilot: pilot units carry their charge at conversion, not their pilot charge (only differs with a separate after-pilot credit).
  const postLines = postPilotLines(lines);
  const { finish, kp, cf, sel, capex, inputs, units, anyPilot, pilots, hasResources, costOfMoney, capRate, caseName, term } = d;
  // Edge units: one per room; residents sharing a room (companion suites, semi-private) share it.
  const edgeUnits = sum(draft.communities.filter((c) => monitors(c)).map((c) => communityEdges(c)));
  // Rooms: residents less those sharing a room.
  const roomUnits = units - sum(draft.communities.filter((c) => monitors(c)).map((c) => sharedResidents(c, draft.commercial.ecall !== 'none').monitored));
  // Until the rep arranges the pages, a removed standard section also drops its part of a page.
  const shown = (id: string) => !!layout.bcPages || !layout.hiddenSections.includes(id);
  const customer = draft.customerName || 'Customer';
  const site = inputs.communities.length === 1 ? inputs.communities[0].name || customer : customer;
  const sites = inputs.communities.length === 1 ? site : `${inputs.communities.length} communities`;
  const capexShown = draft.presentation !== 'opex';
  const vars = { customer, site, sites, beds: `${count(units)} beds`, case: caseName, costOfMoney, capRate };


  // The cash flow page covers the pilot plus the hardware's useful life (equipment purchase) or the service term
  // (subscription), so its last bar is the total value over the term.
  const pilotMonths = anyPilot ? inputs.schedule.pilotLengthMonths : 0;
  const termMonths = capexShown ? capex.ownershipMonths : term;
  const CHART_MONTHS = pilotMonths + termMonths;
  const cfAll = buildCashFlow(inputs, outputs.annual[outputs.roiCase], CHART_MONTHS);
  // An equipment purchase has its own cash flow: equipment paid at install (so it starts below zero), then software monthly.
  const capexCf = capexShown ? capexCashFlow(cfAll, capex) : null;
  const net = capexCf ? capexCf.discountedNet : cfAll.discountedNet;
  const horizon = net.length;
  // Year 1 figures on the business case, from whichever pricing it shows. Figure keys differ so their inputs drawers stay right.
  const y1 = capexCf
    ? { investment: capexCf.investment12, net: capexCf.net12, gross: capexCf.grossReturn12, payback: capexCf.discountedPaybackMonth, horizon, key: (k: string) => `bc.capex.${k}` }
    : { investment: kp.totalInvestment12, net: kp.netBenefit12, gross: kp.grossReturnPerDollar12, payback: kp.discountedPaybackMonth, horizon: kp.horizonMonths, key: (k: string) => `card.${k}` };
  const pilotLen = anyPilot ? inputs.schedule.pilotLengthMonths : 0;

  // Annual cost of Teton: equipment purchase spread over its useful life, or the run-rate subscription (so gross − cost = the Stabilized Net Benefit).
  const tetonAnnual = capexShown ? capex.ownershipTotal / (capex.ownershipMonths / 12) : sel.annualRoi - kp.runRateAnnualNetBenefit;
  // Stabilized net benefit: gross − the annual cost of Teton. Equals the model's run rate on a subscription; on an equipment purchase it
  // uses the cost of ownership, so the Year 1 page and the returns page show the same figure.
  const stabilizedNet = sel.annualRoi - tetonAnnual;
  // Stabilized return on cost: yearly gross benefit ÷ the annual cost of Teton (the cost of ownership per year on an equipment purchase).
  // (Both ways: the subscription's yearly fees once live, or the yearly cost of ownership; not the workbook's year-1 figure.)
  const stabilizedReturn = tetonAnnual > 0 ? sel.annualRoi / tetonAnnual : 0;
  const benefitRows: Array<{ key: string; label: string; value: number; means: string; sub: string; v?: Record<string, string> }> = [
    { key: 'roi.benefit.care', label: 'Care Revenue Capture', value: sel.recapturedCareRevenue, means: 'Identifying & correcting residents who are receiving care/services outside of their assessed LOC, earlier', sub: '' },
    { key: 'roi.benefit.moveIn', label: 'Move-in impact', value: sel.moveInImpact, means: 'Total annual move-ins attributed to Teton’s community presence', sub: '' },
    { key: 'roi.benefit.staffing', label: 'Staffing Alignment', value: sel.nightShiftSavings, means: 'Better visibility into the acuity and care needs of a resident, alongside increased caregiver capacity', sub: '' },
    { key: 'roi.benefit.los', label: 'Increased Length of Stay', value: sel.revenueFromLosIncrease, means: 'Preventing & reacting quicker to falls, resulting in less hospitalizations and increased Length of Stay', sub: '' },
    { key: 'roi.benefit.tech', label: 'Tech replacement', value: sel.techReplacement, means: 'Systems Teton replaces, and spend that no longer recurs', sub: '' },
    { key: 'roi.benefit.falls', label: 'Fall cost avoidance', value: sel.fallCostAvoidance, means: 'Overall reduction in falls with injury resulting in a decrease in ER visits and risk/litigation costs', sub: '' },
  ]
    .filter((b) => b.value !== 0)
    .sort((a, b) => b.value - a.value);

  const team = allocationTable(draft.resources ?? [], draft.implementationPlan);
  const stages = pilots[0]?.schedule.stages.filter((s) => s.weeks > 0) ?? [];
  const goLive = pilots[0] ? longDate(pilots[0].goLive) : null;
  const contractEnd = stages.find((s) => s.id === 'evaluation');

  // Each page, by id; a page with nothing to show (no implementation plan, no roles) has no entry.
  const defs: Record<string, (no: number) => React.ReactNode> = {};
  // Pages that print on more than one sheet, and how many (for page numbers).
  const spans: Record<string, number> = {};

  // ---------- E-Call devices: pendants (Bluetooth) or pull-cords (Inovonics), in rooms and in common areas ----------
  const ecallDeal = draft.commercial.ecall !== 'none';
  const inov = draft.commercial.ecall === 'inovonics';
  // Proposal names from the price book (the version's snapshot); no snapshot: the standard wording.
  const dn = (sku: string, fallback: string) => displayName(draft, sku, fallback);
  const cn = (sku: string, fallback: string) => cardName(draft, sku, fallback);
  const wallSku = inov ? SKU.ecallInoPullcord : SKU.ecallBleButton;
  const pendBy = draft.communities.map((c) => pendantScope(c, ecallDeal));
  // E-Call priced per room (default) or per device: the unit the proposal quotes.
  const ecPerRoom = draft.commercial.ecallBilling !== 'device';
  const ecUnitWord = ecPerRoom ? 'room' : 'device';
  const devTotal = sum(pendBy.map((p) => p.total));
  const hasEc = devTotal > 0;
  const hasMon = draft.communities.some((c) => monitors(c));
  /** Which products the deal's scope shows: Resident Monitoring, E-Call, or both. */
  const scopeMode: 'mon' | 'both' | 'ecall' = hasEc ? (hasMon ? 'both' : 'ecall') : 'mon';
  /** E-Call only, comparing Bluetooth and Inovonics: devices are named generically and both systems are shown. */
  const ecCompare = scopeMode === 'ecall' && !!draft.commercial.ecallCompare;
  // What the devices are called: pendants or pull-cords when there's one kind, "devices" when both (the Offer).
  const DEV = deviceWords(draft, ecCompare);
  type DevCard = { k: 'ble' | 'inov'; src: string; kind: string; name: string; short: string; bullets: string[] };
  const DEV_CARDS: Record<'ble' | 'inov', DevCard> = {
    inov: { k: 'inov', src: '/Inovonics_Pullcord.png', kind: 'Inovonics', name: 'Teton Inovonics pull-cord', short: 'UL Certified · Radio Network · Battery Backup', bullets: ['Own radio network, independent of Wi-Fi', 'Battery backup; UL 2560 certification expected Q1 2027', 'Can take over existing infrastructure in over 70% of senior living communities'] },
    ble: { k: 'ble', src: '/Bluetooth_Pendant.png', kind: 'Bluetooth', name: 'Teton Bluetooth pendant', short: 'Bluetooth Gateways · Not UL Certified', bullets: ['Lowest cost', 'Runs on Bluetooth gateways or Teton devices in the room. Not UL 2560 certified'] },
  };
  const devCard = inov ? DEV_CARDS.inov : DEV_CARDS.ble;
  const siteHidden = layout.bcHiddenBlocks?.sitescope ?? {};
  const ecallAppShown = !('ecallapp' in siteHidden);
  const bulletsOf = (c: DevCard) => (
    <ul className="bc-ecdev-ul">
      {c.bullets.map((b, n) => (
        <li key={n}><T k={`bc.site.hw.${c.k}.b${n + 1}`} d={b} /></li>
      ))}
    </ul>
  );
  const devBullets = bulletsOf(devCard);
  const hideSite = (key: string, label: string) => setLayout((l) => ({ ...l, bcHiddenBlocks: { ...(l.bcHiddenBlocks ?? {}), sitescope: { ...(l.bcHiddenBlocks?.sitescope ?? {}), [key]: label } } }));
  const removeBtn = (title: string, label: string, onClick: () => void, group: string) =>
    editable ? (
      <button
        type="button"
        data-edit-ui
        className={`no-print absolute -top-2.5 -right-2.5 z-[5] w-6 h-6 flex items-center justify-center rounded-full bg-teton-near-black text-white text-[11px] shadow opacity-0 ${group} focus:opacity-100 transition-opacity motion-reduce:transition-none`}
        title={title}
        aria-label={label}
        onClick={onClick}
      >
        ✕
      </button>
    ) : null;
  /** A device card: kind, name and bullets on the left, the picture on the right. In a comparison each can be removed. */
  const devFigure = (c: DevCard, cls: string, removable = false) => (
    <figure key={c.k} className={`bc-ecdev ${cls} ${removable ? 'group/dev relative' : ''}`}>
      {removable && removeBtn(`Remove ${c.kind} (you can add it back)`, `Remove ${c.kind}`, () => hideSite(c.k === 'ble' ? 'devble' : 'devinov', `${c.kind} device · Scope`), 'group-hover/dev:opacity-100')}
      <figcaption>
        <span className="bc-ecdev-kind"><T k={`bc.site.hw.${c.k}.kind`} d={c.kind} /></span>
        <b><T k={`bc.site.hw.${c.k}`} d={c.name} /></b>
        {bulletsOf(c)}
      </figcaption>
      <div className="bc-ecdev-img">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={c.src} alt={c.name} />
      </div>
    </figure>
  );

  // The hardware, each photo shown whole beside its caption (also an optional Executive Summary card).
  const hwFigure = (k: string, src: string, name: string, desc: string, contain = false) => (
    <figure key={k} className="bc-hw-card">
      <div className={`bc-hw-img ${contain ? 'bc-hw-contain' : ''}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={name} />
      </div>
      <figcaption>
        <b><T k={`bc.site.hw.${k}`} d={name} /></b>
        <span><T k={`bc.site.hw.${k}.desc`} d={desc} /></span>
      </figcaption>
    </figure>
  );
  const SENSOR_HW = ['sensor', '/Teton_Sensor.png', 'Teton Sensor', 'One per room or living area, more where a room needs it'] as const;
  const EDGE_HW = ['edge', '/Teton_ComputeUnit.png', 'Teton Edge Unit', 'One per resident room'] as const;
  const hardwareCards = (where: 'page' | 'exec' = 'page') => {
    if (scopeMode === 'mon') return <div className="bc-hw bc-hwset">{[hwFigure(...SENSOR_HW), hwFigure(...EDGE_HW)]}</div>;
    if (scopeMode === 'both') {
      // Three in a row: each name and line above its photo (default), or beside it.
      if (layout.bcHwLayout === 'beside') return <div className="bc-hw bc-hw-3 bc-hwset">{[hwFigure(...SENSOR_HW), hwFigure(...EDGE_HW), hwFigure(devCard.k, devCard.src, devCard.name, devCard.short, true)]}</div>;
      return (
        <div className="bc-hw3 bc-hwset">
          {(
            [
              [...SENSOR_HW, false],
              [...EDGE_HW, false],
              [devCard.k, devCard.src, devCard.name, devCard.short, true],
            ] as const
          ).map(([k, src, name, desc, contain]) => (
            <figure key={k} className="bc-hw3-card">
              <figcaption>
                <b><T k={`bc.site.hw.${k}`} d={name} /></b>
                <span><T k={`bc.site.hw.${k}.${k === devCard.k ? 'short' : 'desc'}`} d={desc} /></span>
              </figcaption>
              <div className={`bc-hw3-img ${contain ? 'bc-hw3-contain' : ''}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt={name} />
              </div>
            </figure>
          ))}
        </div>
      );
    }
    // E-Call only: the device(s) with their bullets, and the E-Call App on the left (removable; then the cards fit their text).
    const app = where === 'page' && ecallAppShown;
    const cards = ecCompare && where === 'page' ? [DEV_CARDS.ble, DEV_CARDS.inov].filter((c) => !((c.k === 'ble' ? 'devble' : 'devinov') in siteHidden)) : [devCard];
    const appCard = app && (
      <div className="bc-ecapp group/app relative">
        {removeBtn('Remove the E-Call App (you can add it back)', 'Remove Teton E-Call App', () => hideSite('ecallapp', 'Teton E-Call App'), 'group-hover/app:opacity-100')}
        <span className="bc-ecapp-lbl"><T k="bc.site.app" d="Teton E-Call App" /></span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/E-Call_App.png" alt="Teton E-Call App" />
      </div>
    );
    if (cards.length === 2) {
      // Both systems: side by side; with the app, stacked beside it so the section keeps its height.
      return app ? (
        <div className={`bc-ec bc-hwset bc-ec-page`}>
          {appCard}
          <div className="bc-ec-stack">{cards.map((c) => devFigure(c, 'bc-ecdev-tight', true))}</div>
        </div>
      ) : (
        <div className="bc-ec2 bc-hwset bc-ec-page">{cards.map((c) => devFigure(c, '', true))}</div>
      );
    }
    const one = cards[0] ?? devCard;
    return (
      <div className={`bc-ec bc-hwset ${where === 'page' ? 'bc-ec-page' : ''} ${app ? '' : 'bc-ec-solo'}`}>
        {appCard}
        {devFigure(one, app ? 'bc-ecdev-fill' : '', ecCompare && where === 'page')}
      </div>
    );
  };

  // ---------- Scope (from the floor plans) ----------
  // Shown when at least one community has room types with a product. Resident Monitoring room types get Edge units
  // and sensors; E-Call room types get pendants / pull-cords (and their community's common areas). E-Call
  // communities without room types are listed with one pendant per bed.
  const scopeSites = draft.communities
    .map((c, i) => {
      const all = normalizeRoomTypes(c.roomTypes);
      const p = productsOf(c);
      const types = all.filter((t) => p[bedKeyOf(t)].monitoring || (ecallDeal && p[bedKeyOf(t)].ecall));
      const pend = pendBy[i];
      // Common area sensors count where sensors are shown (a deal with Resident Monitoring).
      const ca = hasMon ? caSensorScope(c) : caSensorScope({ coverage: 'full_facility' });
      const caIds = new Set(ca.areas.map((a) => a.id));
      const areas = normalizeCommonAreas(c.commonAreas).filter((a) => a.count > 0 && ((pend.areas > 0 && a.pendants > 0) || caIds.has(a.id)));
      return { c, i, p, types, mon: roomScope(monitoredTypes(all, c), normalizeAllowance(c.sensorAllowancePct)), pend, ca, caIds, areas };
    })
    .filter((x) => x.types.length || (x.pend.total > 0 && !normalizeRoomTypes(x.c.roomTypes).length));
  // Scoped from floor plans (room types), or, without them, from the beds typed in: the Scope page shows the table by
  // community then (bed counts stand in for rooms).
  const fromPlans = scopeSites.some((x) => x.types.length);
  if (fromPlans || scopeByCommunity(draft).rows.length > 0) {
    const all = draft.communities.filter((c) => monitors(c));
    // Rooms (one Edge unit each): residents less those sharing a room.
    const roomsTotal = sum(all.map((c) => scopeOf(c).monitored - sharedResidents(c).monitored));
    // Edge units installed: one per room unless a room needs more.
    const edgeTotal = sum(all.map((c) => communityEdges(c)));
    const extraTotal = sum(all.map((c) => Number(c.additionalSensors) || 0));
    // Common area sensors: counted with the rooms' sensors, never folded into "additional sensors".
    const caAll = hasMon ? sum(draft.communities.map((c) => caSensorScope(c).total)) : 0;
    const caSpaces = sum(scopeSites.flatMap((x) => x.ca.areas.map((a) => a.count)));
    // One sensor per resident is included, plus the additional sensors.
    const roomSensors = sum(all.map((c) => scopeOf(c).monitored)) + extraTotal;
    const sensorsTotal = roomSensors + caAll;
    const monSites = scopeSites.filter((x) => x.mon.rooms > 0);
    const planTotal = sum(monSites.map((x) => x.mon.planSensors));
    const allowanceTotal = sum(monSites.map((x) => x.mon.allowance));
    const pctText = Array.from(new Set(monSites.map((x) => `${Math.round(normalizeAllowance(x.c.sensorAllowancePct) * 1000) / 10}%`))).join(' / ');
    const devPctText = Array.from(new Set(scopeSites.filter((x) => x.pend.total > 0).map((x) => `${Math.round(normalizePendantAllowance(x.c.pendantAllowancePct) * 1000) / 10}%`))).join(' / ');
    const mixOf = (beds: (c: (typeof draft.communities)[number]) => Record<'il' | 'al' | 'mc' | 'snf', number>, cs: typeof draft.communities) =>
      (['al', 'mc', 'il', 'snf'] as const)
        .map((k) => [k, sum(cs.map((c) => beds(c)[k]))] as const)
        .filter(([, n]) => n > 0)
        .map(([k, n]) => `${count(n)} ${CARE_SHORT[k].toLowerCase()}`);
    // With shared rooms the mix counts residents, not rooms: say so.
    const careMix = mixOf(monBedsOf, all).map((x) => (all.some((c) => sharedResidents(c).monitored > 0) ? `${x} residents` : x));
    const ecRooms = sum(pendBy.map((p) => p.rooms));
    const ecMix = mixOf((c) => {
      const p = productsOf(c);
      const b = bedsOf(c);
      return { il: p.il.ecall ? b.il : 0, al: p.al.ecall ? b.al : 0, mc: p.mc.ecall ? b.mc : 0, snf: p.snf.ecall ? b.snf : 0 };
    }, draft.communities.filter((c, i) => pendBy[i].total > 0));
    const devRooms = sum(pendBy.map((p) => p.roomPendants));
    const devAreas = sum(pendBy.map((p) => p.areaPendants));
    const nAreas = sum(pendBy.map((p) => p.areas));
    const nBaths = sum(scopeSites.flatMap((x) => x.areas.filter((a) => a.kind === 'bathroom').map((a) => a.count)));
    const devAllow = sum(pendBy.map((p) => p.allowance));
    const devPlan = sum(pendBy.map((p) => p.plan));
    const multi = draft.communities.length > 1;
    // The scope figure cards removed from the scope page (frees room for full-height table rows).
    const siteCardsHidden = !!layout.bcHiddenBlocks?.sitescope?.cards;
    // Care names in short (AL, MC…): by default when the E-Call columns make the table tight.
    const careShort = layout.bcSiteCare ? layout.bcSiteCare === 'short' : scopeMode === 'both';
    const careText = (t: Parameters<typeof careLabel>[0]) =>
      careShort ? (t.care === 'custom' ? (t.customCare?.trim() || 'Custom').split(/\s+/).map((w) => w[0]).join('').slice(0, 3).toUpperCase() : t.care.toUpperCase()) : careLabel(t);
    const foldAreas = layout.bcSiteAreas === 'fold';
    const areasShown = (x: (typeof scopeSites)[number]) => x.areas.length > 0 || x.ca.extra > 0 || x.ca.typed > 0;
    const anyAreas = scopeSites.some((x) => x.areas.length);
    const cardsMode = scopeMode === 'both' ? layout.bcSiteCards ?? 'both' : scopeMode;
    // With Resident Monitoring: one "Per room" column (sensor dots, then E-Call device dots) and a legend; the totals
    // sit in the table (default) or in a strip above it, condensed or expanded (split by community).
    const perRoomOne = hasMon;
    const totalsOut = hasMon && !!layout.bcSiteTotals;
    // E-Call devices by type: a column each (headed with the item's card name), in place of the devices-per-room column.
    const devSplit = hasEc && !!layout.bcSiteDevices;
    const devSku = deviceSkus(draft.commercial.ecall);
    const devCol = { wear: cn(devSku.wear, inov ? 'Pendants' : 'Wearables'), wall: cn(devSku.wall, inov ? 'Pull-cords' : 'Wall buttons') };
    const nCols = 3 + (perRoomOne ? 1 : (hasMon ? 1 : 0) + (hasEc && !devSplit ? 1 : 0)) + (devSplit ? 2 : 0) + (totalsOut ? 0 : (hasMon ? 2 : 0) + (hasEc ? 1 : 0));
    type Cells = { sp?: number; dp?: number; s?: number | null; e?: number | null; dv?: number | null; wr?: number | null; wl?: number | null; wpr?: number; lpr?: number; per?: string };
    const devCell = (n: number | null | undefined, each?: number, per = 'rm') => (
      <td className="bc-r">{n != null && n > 0 ? <>{count(n)}{each ? <small className="bc-quiet"> ({each}/{per})</small> : null}</> : '–'}</td>
    );
    const dots = (n: number, co = false) => (
      <>
        <span className={`bc-dots ${co ? 'bc-dots-co' : ''}`} aria-hidden="true">{'●'.repeat(Math.min(n, 6))}</span> {n}
      </>
    );
    const perRoomCell = (r: Cells) =>
      hasEc ? (
        <span className="bc-pr">
          <span>{r.sp ? dots(r.sp) : <span className="bc-quiet">–</span>}</span>
          <span className="bc-pr-sep" aria-hidden="true" />
          <span>{r.dp ? dots(r.dp, true) : <span className="bc-quiet">–</span>}</span>
        </span>
      ) : r.sp ? (
        dots(r.sp)
      ) : (
        '–'
      );
    const cells = (r: Cells) => (
      <>
        {perRoomOne ? (
          <td className="bc-r">{r.sp || r.dp ? perRoomCell(r) : '–'}</td>
        ) : (
          <>
            {hasMon && <td className="bc-r">{r.sp ? dots(r.sp) : '–'}</td>}
            {hasEc && !devSplit && <td className="bc-r">{r.dp ? dots(r.dp, true) : '–'}</td>}
          </>
        )}
        {devSplit && (
          <>
            {devCell(r.wr, r.wpr, r.per)}
            {devCell(r.wl, r.lpr, r.per)}
          </>
        )}
        {!totalsOut && (
          <>
            {hasMon && <td className={`bc-hl bc-r ${r.s != null ? 'bc-big' : ''}`}>{r.s != null ? count(r.s) : '–'}</td>}
            {hasMon && <td className={`bc-hl2 bc-r ${r.e != null ? 'bc-big' : ''}`}>{r.e != null ? count(r.e) : '–'}</td>}
            {hasEc && <td className={`bc-hl3 bc-r ${r.dv != null ? 'bc-big' : ''}`}>{r.dv != null ? count(r.dv) : '–'}</td>}
          </>
        )}
      </>
    );
    // Totals of what the table lists.
    const tot = { rooms: 0, s: 0, e: 0, dv: 0, wr: 0, wl: 0, r: 0 };
    // And by community, for the expanded totals strip.
    const siteTot = scopeSites.map((x) => {
      const st = { name: d.perCommunity[x.i]?.name || x.c.name, s: 0, e: 0, dv: 0, r: 0 };
      for (const t of x.types) {
        tot.rooms += t.rooms;
        st.r += typeResidents(t);
        if (x.p[bedKeyOf(t)].monitoring) {
          st.s += typeSensors(t);
          st.e += typeEdges(t);
        }
      }
      if (!x.types.length) {
        tot.rooms += x.pend.rooms;
        st.r += x.pend.residents;
      }
      st.s += x.mon.allowance + x.ca.total;
      st.dv += x.pend.total;
      tot.wr += x.pend.roomPendants;
      tot.wl += x.pend.roomWall + x.pend.areaPendants;
      tot.s += st.s;
      tot.e += st.e;
      tot.dv += st.dv;
      tot.r += st.r;
      return st;
    });
    // The total cards over either table: sensors, Edge units and E-Call devices, condensed, expanded (split by
    // community) or off. The E-Call card shows its device types (wearables and wall devices, by their card names)
    // as chips in the card, or (switch) a card each.
    const typeIcons = {
      r: <svg viewBox="0 0 24 24"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M4.5 20.5c1-4.4 3.9-6.5 7.5-6.5s6.5 2.1 7.5 6.5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>,
      s: <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="12" cy="12" r="3" fill="currentColor" /></svg>,
      e: <svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="16" rx="3" fill="none" stroke="currentColor" strokeWidth="2" /><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="2" /></svg>,
      dv: <svg viewBox="0 0 24 24"><path d="M12 3v9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /><circle cx="12" cy="16" r="4" fill="none" stroke="currentColor" strokeWidth="2" /></svg>,
      wr: <svg viewBox="0 0 24 24"><rect x="8" y="3" width="8" height="12" rx="4" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M12 15v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>,
      wl: <svg viewBox="0 0 24 24"><rect x="5" y="4" width="14" height="16" rx="3" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M12 9v7" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>,
    };
    type DevType = { k: 'wr' | 'wl' | 'al'; label: string; v: number; by: number[] };
    type TotCard = { k: 'r' | 's' | 'e' | 'dv'; label: React.ReactNode; v: number; by: Array<number | null>; types?: DevType[] };
    const devTypesEach = layout.bcSiteDevTypes === 'each';
    /** The device types behind the E-Call total, per community (none when there's only one kind, or comparing systems). */
    const devTypesOf = (ps: Array<{ roomPendants: number; roomWall: number; areaPendants: number; total: number }>, roomsOnly: boolean): DevType[] | undefined => {
      if (ecCompare) return undefined;
      const wr = ps.map((p) => p.roomPendants);
      const wl = ps.map((p) => p.roomWall + (roomsOnly ? 0 : p.areaPendants));
      const al = ps.map((p, i) => Math.max(0, p.total - (roomsOnly ? p.areaPendants : 0) - wr[i] - wl[i]));
      const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
      if (!(sum(wr) > 0 && sum(wl) > 0)) return undefined;
      return [
        { k: 'wr', label: devCol.wear, v: sum(wr), by: wr },
        { k: 'wl', label: devCol.wall, v: sum(wl), by: wl },
        ...(sum(al) > 0 ? [{ k: 'al' as const, label: 'allowance', v: sum(al), by: al }] : []),
      ];
    };
    // Residents lead the cards (switchable), when there's anything else to show.
    const showResidents = layout.bcSiteResidents !== 'hide';
    const withResidents = (items: TotCard[], v: number, by: Array<number | null>): TotCard[] =>
      items.length && showResidents && v > 0 ? [{ k: 'r', label: <T k="bc.site.tot.residents" d="Residents" />, v, by }, ...items] : items;
    const totalCards = (items: TotCard[], mode: 'condensed' | 'expanded' | 'off', names: string[]) => {
      if (!items.length) return null;
      const expanded = mode === 'expanded';
      // A card each: the device types follow the E-Call total as their own cards (the allowance stays in the total).
      const cards: Array<TotCard | (DevType & { type: true })> = devTypesEach
        ? items.flatMap((it) => [it, ...(it.types ?? []).filter((t) => t.k !== 'al').map((t) => ({ ...t, type: true as const }))])
        : items;
      const cols = cards.map((c) => (!devTypesEach && 'types' in c && c.types ? '1.5fr' : '1fr')).map((w) => `minmax(0, ${w})`).join(' ');
      return (
        <Collapse open={mode !== 'off'} className={mode === 'off' ? 'bc-print-closed' : ''}>
          <div className={`bc-sitetot ${expanded ? 'bc-sitetot-x' : ''}`} style={{ gridTemplateColumns: cols }}>
            {cards.map((c) => {
              const isType = 'type' in c;
              const chips = !isType && !devTypesEach ? (c as TotCard).types : undefined;
              return (
                <div key={c.k} className={`bc-sitetot-c bc-sitetot-${c.k}`}>
                  <div className="bc-sitetot-top">
                    <span className="bc-sitetot-ic" aria-hidden="true">{typeIcons[c.k as keyof typeof typeIcons]}</span>
                    <b className="bc-sitetot-v">{count(c.v)}</b>
                    <span className="bc-sitetot-k">{c.label}</span>
                  </div>
                  {chips && (
                    <div className="bc-sitetot-split">
                      {chips.map((t) => (
                        <span key={t.k} className={`bc-sitetot-chip bc-sitetot-chip-${t.k}`}>
                          {t.k !== 'al' && <i aria-hidden="true" />}
                          <b>{t.k === 'al' ? `+${count(t.v)}` : count(t.v)}</b> {t.label}
                        </span>
                      ))}
                    </div>
                  )}
                  <Collapse open={expanded} className={expanded ? '' : 'bc-print-closed'}>
                    <ul className="bc-sitetot-by">
                      {names.map((n, i) => {
                        const v = c.by[i];
                        const parts = chips?.filter((t) => t.k !== 'al').map((t) => count(t.by[i]));
                        return (
                          <li key={i}>
                            <span>{n}</span>
                            <b>
                              {v ? count(v) : '–'}
                              {v && parts ? <small className="bc-sitetot-parts"> · {parts.join(' / ')}</small> : null}
                            </b>
                          </li>
                        );
                      })}
                    </ul>
                  </Collapse>
                </div>
              );
            })}
          </div>
        </Collapse>
      );
    };
    // Rooms by type: its cards (condensed by default; with the totals taken out of the table they can't be switched off).
    const typeCardsRaw = layout.bcSiteTypeCards ?? (layout.bcSiteTotals === 'expanded' ? 'expanded' : 'condensed');
    const typeCards: 'condensed' | 'expanded' | 'off' = totalsOut && typeCardsRaw === 'off' ? 'condensed' : typeCardsRaw;
    const typeItems: TotCard[] = [
      ...(hasMon
        ? [
            { k: 's' as const, label: <T k="bc.site.tot.sensors" d="Sensors" />, v: tot.s, by: siteTot.map((st) => st.s) },
            { k: 'e' as const, label: <T k="bc.site.tot.edge" d="Edge units" />, v: tot.e, by: siteTot.map((st) => st.e) },
          ]
        : []),
      ...(hasEc
        ? [{ k: 'dv' as const, label: <T k={`bc.site.comm.tot.dev.${inov ? 'cords' : 'pend'}`} d={`E-Call ${DEV.many}`} />, v: tot.dv, by: siteTot.map((st) => st.dv), types: devTypesOf(scopeSites.map((x) => x.pend), false) }]
        : []),
    ];
    // The table by community (one row each): units by care setting, beds, sensors with their make-up, Edge units, E-Call.
    const byComm = layout.bcSiteTable === 'community' || !fromPlans;
    const commCards = layout.bcSiteCommCards ?? 'condensed';
    const comm = byComm ? scopeByCommunity(draft, { roomsOnly: foldAreas }) : null;
    type CommRow = ReturnType<typeof scopeByCommunity>['rows'][number];
    const commTable = () => {
      if (!comm) return null;
      const devHead = ecCompare ? 'Devices' : inov ? 'Pull-Cords' : 'Pendants';
      const commPend = comm.rows.map((r) => pendBy[draft.communities.findIndex((c) => c.id === r.id)] ?? { roomPendants: 0, roomWall: 0, areaPendants: 0, total: 0 });
      const items: TotCard[] = [
        ...(comm.anySensors
          ? [
              { k: 's' as const, label: <T k="bc.site.tot.sensors" d="Sensors" />, v: comm.total.sensors?.total ?? 0, by: comm.rows.map((r) => r.sensors?.total ?? null) },
              { k: 'e' as const, label: <T k="bc.site.tot.edge" d="Edge units" />, v: comm.total.edge ?? 0, by: comm.rows.map((r) => r.edge) },
            ]
          : []),
        ...(comm.anyDevices
          ? [{ k: 'dv' as const, label: <T k={`bc.site.comm.tot.dev.${inov ? 'cords' : 'pend'}`} d={`E-Call ${DEV.many}`} />, v: comm.total.devices ?? 0, by: comm.rows.map((r) => r.devices), types: devTypesOf(commPend, foldAreas) }]
          : []),
      ];
      const sensorCell = (sx: NonNullable<CommRow['sensors']>) => (
        <span className="bc-sx">
          <span className="bc-sx-b">{count(sx.total)}</span>
          <span className="bc-sx-s">
            <span>{count(sx.included)}</span><i>Incl.</i>
            <span>{count(sx.additional)}</span><i>Addl.</i>
            {sx.commonArea > 0 && (<><span>{count(sx.commonArea)}</span><i>CA</i></>)}
          </span>
        </span>
      );
      const row = (r: Omit<CommRow, 'id' | 'name'>) => (
        <>
          {comm.careCols.map((col) => <td key={col.key} className="bc-r">{r.units[col.key] ? count(r.units[col.key]) : '–'}</td>)}
          <td className="bc-r">{count(r.totalUnits)}</td>
          <td className="bc-r">{count(r.beds)}</td>
          {comm.anySensors && <td className="bc-hl bc-c">{r.sensors ? sensorCell(r.sensors) : '–'}</td>}
          {comm.anySensors && <td className={`bc-hl2 bc-r ${r.edge != null ? 'bc-big' : ''}`}>{r.edge != null ? count(r.edge) : '–'}</td>}
          {comm.anyDevices && <td className={`bc-hl3 bc-r ${r.devices != null ? 'bc-big' : ''}`}>{r.devices != null ? count(r.devices) : '–'}</td>}
        </>
      );
      return (
        <>
          {totalCards(withResidents(items, comm.total.beds, comm.rows.map((r) => r.beds)), commCards, comm.rows.map((r) => r.name))}
          {/* Its own key: switching tables replaces the table instead of reusing the other one's cells (which left stale headings). */}
          <div key="site-comm" className={`bc-card bc-tbl bc-pilot-tbl bc-site-tbl bc-comm-tbl ${siteCardsHidden && layout.bcSiteRows === 'full' ? 'bc-site-full' : ''}`}>
            <RTable>
              <thead>
                <tr>
                  <th>Community</th>
                  {comm.careCols.map((col) => <th key={col.key} className="bc-r">{col.label}<br />Units</th>)}
                  <th className="bc-r">Total<br />Units</th>
                  <th className="bc-r">Beds</th>
                  {comm.anySensors && <th className="bc-hl bc-c">Sensors</th>}
                  {comm.anySensors && <th className="bc-hl2 bc-r">Edge<br />Units</th>}
                  {comm.anyDevices && <th className="bc-hl3 bc-r">E-Call<br />{devHead}</th>}
                </tr>
              </thead>
              <RTbody id="sitecomm" name="Scope by community">
                {comm.rows.map((r) => (
                  <tr key={r.id}>
                    <td className="bc-m">{d.perCommunity[draft.communities.findIndex((c) => c.id === r.id)]?.name || r.name}</td>
                    {row(r)}
                  </tr>
                ))}
                <tr className="bc-tot">
                  <td className="bc-m">Total</td>
                  {row(comm.total)}
                </tr>
              </RTbody>
            </RTable>
          </div>
        </>
      );
    };
    const titleVars = { rooms: count(scopeMode === 'ecall' ? ecRooms : roomsTotal), sensors: count(sensorsTotal), devices: count(devTotal), dev: DEV.many, areas: count(caSpaces) };
    // With common area spaces tagged, the headline names them too.
    const caTitle = caSpaces > 0;
    defs.sitescope = (no) => (
      <Page key="sitescope" no={no} crumb={<T k="bc.site.crumb" d="Scope" />}>
        <p className="bc-eyebrow"><T k="bc.site.eyebrow" d="Scope" /></p>
        <h1 className="bc-h1">
          {scopeMode === 'mon' && caTitle ? (
            <T k={fromPlans ? 'bc.site.title.ca' : 'bc.site.title.ca.beds'} d={fromPlans ? 'Scoped from your floor plans: {rooms} rooms, {areas} common areas, {sensors} sensors.' : 'The scope: {rooms} rooms, {areas} common areas, {sensors} sensors.'} v={titleVars} />
          ) : scopeMode === 'mon' ? (
            <T k={fromPlans ? 'bc.site.title' : 'bc.site.title.beds'} d={fromPlans ? 'Scoped from your floor plans: {rooms} rooms, {sensors} sensors.' : 'The scope: {rooms} rooms, {sensors} sensors.'} v={titleVars} />
          ) : scopeMode === 'both' && caTitle ? (
            <T k={fromPlans ? 'bc.site.title.both.ca' : 'bc.site.title.both.ca.beds'} d={fromPlans ? 'Scoped from your floor plans: {rooms} rooms, {areas} common areas, {sensors} sensors, {devices} {dev}.' : 'The scope: {rooms} rooms, {areas} common areas, {sensors} sensors, {devices} {dev}.'} v={titleVars} />
          ) : scopeMode === 'both' ? (
            <T k={fromPlans ? 'bc.site.title.both' : 'bc.site.title.both.beds'} d={fromPlans ? 'Scoped from your floor plans: {rooms} rooms, {sensors} sensors, {devices} {dev}.' : 'The scope: {rooms} rooms, {sensors} sensors, {devices} {dev}.'} v={titleVars} />
          ) : ecCompare ? (
            <T k={fromPlans ? 'bc.site.title.compare' : 'bc.site.title.compare.beds'} d={fromPlans ? 'Scoped from your floor plans: {rooms} rooms, {devices} E-Call devices.' : 'The scope: {rooms} rooms, {devices} E-Call devices.'} v={titleVars} />
          ) : (
            <T k={fromPlans ? 'bc.site.title.ecall' : 'bc.site.title.ecall.beds'} d={fromPlans ? 'Scoped from your floor plans: {rooms} rooms, {devices} {dev}.' : 'The scope: {rooms} rooms, {devices} {dev}.'} v={titleVars} />
          )}
        </h1>
        <p className="bc-lede">
          {scopeMode === 'mon' ? (
            <T k="bc.site.lede" d="One sensor for each room or living area a resident uses. Quantities are confirmed at the site survey and trued up to what is installed." />
          ) : scopeMode === 'both' ? (
            <T k="bc.site.lede.both" d="One sensor for each room or living area a resident uses, and {dev} where residents call for help. Quantities are confirmed at the site survey and trued up to what is installed." v={{ dev: DEV.many }} />
          ) : ecCompare ? (
            <T k="bc.site.lede.compare" d="An E-Call device wherever residents need to call for help: in their rooms and in the shared bathrooms and spaces they use. Quantities are the same with either system and are confirmed at the site survey." />
          ) : (
            <T k="bc.site.lede.ecall" d="{Dev} wherever residents need to call for help: in their rooms and in the shared bathrooms and spaces they use. Quantities are confirmed at the site survey." v={{ Dev: DEV.Many }} />
          )}
        </p>
        <Blocks page="sitescope">
          <B id="cards" label="Scope figures">
            <div className="relative group/view">
            {editable && scopeMode === 'both' && (
              <ViewSwitch
                field="bcSiteCards"
                position="absolute right-1 top-1"
                label="Figure cards"
                options={[['sensors', 'Sensors'], ['ecall', 'E-Call'], ['both', 'Both']] as const}
                value={cardsMode as 'sensors' | 'ecall' | 'both'}
                onChange={(v) => setLayout((l) => ({ ...l, bcSiteCards: v === 'both' ? undefined : v }))}
              />
            )}
            <div className="bc-four">
              {cardsMode === 'mon' || cardsMode === 'sensors' ? (
                <>
                  <Stat ck="site.rooms" value={count(roomsTotal)}>
                    <T k="bc.site.rooms" d="resident rooms: {mix}" v={{ mix: careMix.join(' and ') }} />
                  </Stat>
                  <Stat ck="site.edge" value={count(edgeTotal)}>
                    <T k="bc.site.edge" d="Edge units, one in every resident room" />
                  </Stat>
                  <div className="bc-dark bc-dark-hot">
                    <b><CallOut k="site.sensors">{count(sensorsTotal)}</CallOut></b>
                    <span>
                      {caAll > 0 ? (
                        <T k="bc.site.sensors.ca" d="sensors: {rooms} in resident rooms (with a {pct} allowance) and {ca} in common areas" v={{ rooms: count(roomSensors), ca: count(caAll), pct: pctText }} />
                      ) : (
                        fromPlans ? <T k="bc.site.sensors" d="sensors: {plan} from the plan, plus a {pct} allowance for site conditions" v={{ plan: count(planTotal), pct: pctText }} /> : (extraTotal > 0 ? <T k="bc.site.sensors.beds" d="sensors: one for each resident, plus {extra} additional" v={{ extra: count(extraTotal) }} /> : <T k="bc.site.sensors.beds.one" d="sensors, one for each resident" />)
                      )}
                    </span>
                  </div>
                  {caAll > 0 ? (
                    <Stat ck="site.ca" value={count(caAll)}>
                      {caSpaces > 0 ? (
                        <T k="bc.site.ca" d="common area sensors, in {n} shared spaces" v={{ n: count(caSpaces) }} />
                      ) : (
                        <T k="bc.site.ca.typed" d="common area sensors in the shared spaces residents use" />
                      )}
                    </Stat>
                  ) : (
                    <Stat ck="site.extra" value={count(extraTotal)}>
                      fromPlans ? <T k="bc.site.extra" d="additional sensors beyond the first in each room, including the allowance of {allowance}" v={{ allowance: count(allowanceTotal) }} /> : <T k="bc.site.extra.beds" d="additional sensors beyond the first in each room" />
                    </Stat>
                  )}
                </>
              ) : cardsMode === 'both' ? (
                <>
                  <Stat ck="site.rooms" value={count(roomsTotal)}>
                    <T k="bc.site.rooms" d="resident rooms: {mix}" v={{ mix: careMix.join(' and ') }} />
                  </Stat>
                  <div className="bc-dark">
                    <b><CallOut k="site.sensors">{count(sensorsTotal)}</CallOut></b>
                    <span>
                      {caAll > 0 ? (
                        <T k="bc.site.sensors.both.ca" d="sensors: {rooms} in resident rooms, {ca} in common areas" v={{ rooms: count(roomSensors), ca: count(caAll) }} />
                      ) : (
                        fromPlans ? <T k="bc.site.sensors.both" d="sensors: {plan} from the plan, plus a {pct} allowance" v={{ plan: count(planTotal), pct: pctText }} /> : (extraTotal > 0 ? <T k="bc.site.sensors.both.beds" d="sensors: one for each resident, plus {extra} additional" v={{ extra: count(extraTotal) }} /> : <T k="bc.site.sensors.both.beds.one" d="sensors, one for each resident" />)
                      )}
                    </span>
                  </div>
                  <div className="bc-dark bc-dark-hot">
                    <b><CallOut k="site.devices">{count(devTotal)}</CallOut></b>
                    <span>{fromPlans ? <T k="bc.site.devices.both" d="{dev}: {plan} from the plan{areas}, plus a {pct} allowance" v={{ dev: DEV.many, plan: count(devPlan), areas: devAreas ? ` (${count(devAreas)} in common areas)` : '', pct: devPctText }} /> : <T k="bc.site.devices.both.beds" d="{dev} where residents call for help{areas}" v={{ dev: DEV.many, areas: devAreas ? `, ${count(devAreas)} of them in common areas` : '' }} />}</span>
                  </div>
                  <Stat ck="site.edge" value={count(edgeTotal)}>
                    <T k="bc.site.edge" d="Edge units, one in every resident room" />
                  </Stat>
                </>
              ) : (
                <>
                  <Stat ck="site.ecRooms" value={count(ecRooms)}>
                    <T k="bc.site.ecRooms" d="resident rooms: {mix}" v={{ mix: ecMix.join(' and ') }} />
                  </Stat>
                  <div className="bc-dark bc-dark-hot">
                    <b><CallOut k="site.devRooms">{count(devRooms)}</CallOut></b>
                    <span><T k="bc.site.devRooms" d="{dev} in resident rooms" v={{ dev: DEV.many }} /></span>
                  </div>
                  <div className="bc-dark bc-dark-hot">
                    <b><CallOut k="site.devAreas">{count(devAreas)}</CallOut></b>
                    <span><T k="bc.site.devAreas" d="{dev} in {n} common areas{baths}" v={{ dev: DEV.many, n: count(nAreas), baths: nBaths ? `, including ${count(nBaths)} communal bathroom${nBaths === 1 ? '' : 's'}` : '' }} /></span>
                  </div>
                  <Stat ck="site.devTotal" value={count(devTotal)}>
                    <T k="bc.site.devTotal" d="{dev} in all, with a {pct} allowance of {allowance}" v={{ dev: DEV.many, pct: devPctText, allowance: count(devAllow) }} />
                  </Stat>
                </>
              )}
            </div>
            </div>
          </B>
          <B id="types" label="Rooms by type">
            <div className="relative group/view">
            {editable && (
              <div className="absolute right-0 -top-1 z-[5] flex flex-wrap justify-end gap-1.5">
                {/* With the scope cards removed there's room for full-height rows. */}
                {fromPlans && <ViewSwitch
                  field="bcSiteTable"
                  position="relative"
                  label="Table"
                  options={[['type', 'Table: By room type'], ['community', 'By community']] as const}
                  value={byComm ? 'community' : 'type'}
                  onChange={(v) => setLayout((l) => ({ ...l, bcSiteTable: v === 'community' ? 'community' : undefined }))}
                />}
                {byComm ? (
                  <ViewSwitch
                    field="bcSiteCommCards"
                    position="relative"
                    label="Total cards"
                    options={[['condensed', 'Cards: Condensed'], ['expanded', 'Expanded'], ['off', 'Off']] as const}
                    value={commCards}
                    onChange={(v) => setLayout((l) => ({ ...l, bcSiteCommCards: v === 'condensed' ? undefined : v }))}
                  />
                ) : (
                  typeItems.length > 0 && (
                    <ViewSwitch
                      field="bcSiteTypeCards"
                      position="relative"
                      label="Total cards"
                      options={(totalsOut ? [['condensed', 'Cards: Condensed'], ['expanded', 'Expanded']] : [['condensed', 'Cards: Condensed'], ['expanded', 'Expanded'], ['off', 'Off']]) as ReadonlyArray<readonly ['condensed' | 'expanded' | 'off', string]>}
                      value={typeCards}
                      onChange={(v) => setLayout((l) => ({ ...l, bcSiteTypeCards: v === 'condensed' ? undefined : v }))}
                    />
                  )
                )}
                {(byComm ? commCards !== 'off' && (comm?.anySensors || comm?.anyDevices) : typeCards !== 'off' && typeItems.length > 0) && (
                  <ViewSwitch
                    field="bcSiteResidents"
                    position="relative"
                    label="Residents card"
                    options={[['show', 'Show'], ['hide', 'Hide']] as const}
                    value={showResidents ? 'show' : 'hide'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcSiteResidents: v === 'hide' ? 'hide' : undefined }))}
                  />
                )}
                {scopeStamp && (
                  <ViewSwitch
                    field="bcSiteStamp"
                    position="relative"
                    label="Approval stamp"
                    options={[['show', 'Show'], ['hide', 'Hide']] as const}
                    value={layout.bcSiteStamp === 'hide' ? 'hide' : 'show'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcSiteStamp: v === 'hide' ? 'hide' : undefined }))}
                  />
                )}
                {(byComm ? commCards !== 'off' && !!(comm?.anyDevices && devTypesOf(comm.rows.map((r) => pendBy[draft.communities.findIndex((c) => c.id === r.id)] ?? { roomPendants: 0, roomWall: 0, areaPendants: 0, total: 0 }), foldAreas)) : typeCards !== 'off' && !!typeItems.find((it) => it.types)) && (
                  <ViewSwitch
                    field="bcSiteDevTypes"
                    position="relative"
                    label="Device types"
                    options={[['in', 'Device types: In the card'], ['each', 'A card each']] as const}
                    value={devTypesEach ? 'each' : 'in'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcSiteDevTypes: v === 'each' ? 'each' : undefined }))}
                  />
                )}
                {siteCardsHidden && (
                  <ViewSwitch
                    field="bcSiteRows"
                    position="relative"
                    label="Table rows"
                    options={[['compact', 'Compact rows'], ['full', 'Full rows']] as const}
                    value={layout.bcSiteRows ?? 'compact'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcSiteRows: v === 'full' ? 'full' : undefined }))}
                  />
                )}
                {!byComm && (
                  <ViewSwitch
                    field="bcSiteCare"
                    position="relative"
                    label="Care names"
                    options={[['full', 'Care: Full'], ['short', 'Short']] as const}
                    value={careShort ? 'short' : 'full'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcSiteCare: v }))}
                  />
                )}
                {hasMon && !byComm && (
                  <ViewSwitch
                    field="bcSiteTotals"
                    position="relative"
                    label="Totals"
                    options={[['table', 'Totals: In table'], ['cards', 'Cards only']] as const}
                    value={totalsOut ? 'cards' : 'table'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcSiteTotals: v === 'table' ? undefined : l.bcSiteTotals ?? 'condensed', bcSiteTypeCards: v === 'cards' && l.bcSiteTypeCards === 'off' ? undefined : l.bcSiteTypeCards }))}
                  />
                )}
                {hasEc && !byComm && (
                  <ViewSwitch
                    field="bcSiteDevices"
                    position="relative"
                    label="E-Call devices"
                    options={[['one', 'One column'], ['each', 'Each type']] as const}
                    value={devSplit ? 'each' : 'one'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcSiteDevices: v === 'each' ? true : undefined }))}
                  />
                )}
                {(byComm ? !!comm?.anyCommonArea || (foldAreas && anyAreas) : anyAreas) && (
                  <ViewSwitch
                    field="bcSiteAreas"
                    position="relative"
                    label="Common areas"
                    options={[['rows', 'With common areas'], ['fold', 'Rooms only']] as const}
                    value={foldAreas ? 'fold' : 'rows'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcSiteAreas: v === 'fold' ? 'fold' : undefined }))}
                  />
                )}
              </div>
            )}
            <div className="bc-site-eb">
              <p className="bc-eyebrow bc-gray">{byComm ? <T k="bc.site.byComm" d="By community" /> : <T k="bc.site.byType" d="Rooms by type" />}</p>
              {perRoomOne && !byComm && (
                <span className="bc-site-leg">
                  <span><span className="bc-dots" aria-hidden="true">●</span> <T k="bc.site.leg.sensors" d="Sensors" /></span>
                  {hasEc && <span><span className="bc-dots bc-dots-co" aria-hidden="true">●</span> <T k={`bc.site.leg.dev.${inov ? 'cords' : 'pend'}`} d={DEV.Many} /></span>}
                </span>
              )}
            </div>
            {scopeStamp && (
              <Collapse open={layout.bcSiteStamp !== 'hide'} className={layout.bcSiteStamp === 'hide' ? 'bc-print-closed' : ''}>
                <div className="relative group/stamp mb-3 break-inside-avoid">
                  <ScopeStamp approval={{ approvedAt: scopeStamp.approvedAt, approvedBy: '' }} prospect />
                  {editable && (
                    <button
                      type="button"
                      data-edit-ui
                      className="no-print absolute right-2 top-1/2 -translate-y-1/2 rounded-md bg-[rgba(15,23,32,.88)] px-2 py-1 text-[11px] font-semibold text-white opacity-0 transition-opacity duration-200 group-hover/stamp:opacity-100 focus:opacity-100 motion-reduce:transition-none"
                      style={{ fontFamily: 'Inter, system-ui, sans-serif' }}
                      title="Hide the stamp here (bring it back from the section’s options)"
                      onClick={() => setLayout((l) => ({ ...l, bcSiteStamp: 'hide' }))}
                    >
                      × Remove
                    </button>
                  )}
                </div>
              </Collapse>
            )}
            {byComm ? commTable() : (<>
            {totalCards(withResidents(typeItems, tot.r, siteTot.map((st) => st.r)), typeCards, siteTot.map((st) => st.name))}
            <div key="site-type" className={`bc-card bc-tbl bc-pilot-tbl bc-site-tbl ${hasMon && hasEc && !totalsOut ? 'bc-site-8' : ''} ${siteCardsHidden && layout.bcSiteRows === 'full' ? 'bc-site-full' : ''}`}>
              <RTable>
                <thead>
                  <tr>
                    <th>Room type</th>
                    <th>Care</th>
                    <th className="bc-r">Rooms</th>
                    {perRoomOne ? (
                      <th className="bc-r"><T k="bc.site.perRoom" d="Per room" /></th>
                    ) : (
                      <>
                        {hasMon && <th className="bc-r">Sensors/rm</th>}
                        {hasEc && !devSplit && <th className="bc-r">{DEV.rm}</th>}
                      </>
                    )}
                    {devSplit && <th className="bc-r">{devCol.wear}</th>}
                    {devSplit && <th className="bc-r">{devCol.wall}</th>}
                    {!totalsOut && hasMon && <th className="bc-hl bc-r">Sensors</th>}
                    {!totalsOut && hasMon && <th className="bc-hl2 bc-r">Edge units</th>}
                    {!totalsOut && hasEc && <th className="bc-hl3 bc-r">{DEV.Many}</th>}
                  </tr>
                </thead>
                <RTbody id="site" name="Rooms by type">
                  {scopeSites.map((x) => (
                    <Fragment key={x.c.id}>
                      {multi && (
                        <tr className="bc-site-group" data-fixed>
                          <td colSpan={nCols}>{d.perCommunity[x.i]?.name || x.c.name}</td>
                        </tr>
                      )}
                      {x.types.map((t) => {
                        const sp = x.p[bedKeyOf(t)].monitoring ? t.sensors : 0;
                        // E-Call devices per room: wearables + wall devices.
                        const ecHere = ecallDeal && x.p[bedKeyOf(t)].ecall;
                        const dp = ecHere ? pendantsPerRoom(t, x.p, ecallDeal) + wallPerRoom(t, x.p) : 0;
                        return (
                          <tr key={t.id}>
                            <td className="bc-m">
                              {t.name || 'Room type'}
                              {(residentsOf(t) > 1 || (x.p[bedKeyOf(t)].monitoring && edgesOf(t) > 1)) && (
                                <small className="block text-[0.85em] opacity-70">{[residentsOf(t) > 1 ? `${residentsOf(t)} residents per room` : '', x.p[bedKeyOf(t)].monitoring && edgesOf(t) > 1 ? `${edgesOf(t)} Edge units per room` : ''].filter(Boolean).join(' · ')}</small>
                              )}
                            </td>
                            <td><span className={`bc-care bc-care-${t.care}`}>{careText(t)}</span></td>
                            <td className="bc-r">{count(t.rooms)}</td>
                            {cells({
                              sp,
                              dp,
                              s: sp ? typeSensors(t) : null,
                              e: sp ? typeEdges(t) : null,
                              dv: ecHere ? (t.pendants != null ? t.rooms * pendantsPerRoom(t, x.p, ecallDeal) : typeResidents(t)) + t.rooms * wallPerRoom(t, x.p) : null,
                              wr: ecHere ? (t.pendants != null ? t.rooms * pendantsPerRoom(t, x.p, ecallDeal) : typeResidents(t)) : null,
                              wl: ecHere ? t.rooms * wallPerRoom(t, x.p) : null,
                              wpr: ecHere ? pendantsPerRoom(t, x.p, ecallDeal) : undefined,
                              lpr: ecHere ? wallPerRoom(t, x.p) : undefined,
                            })}
                          </tr>
                        );
                      })}
                      {!x.types.length && (
                        <tr key="allbeds">
                          <td className="bc-m"><T k="bc.site.allBeds" d="All E-Call beds" /></td>
                          <td />
                          <td className="bc-r">{count(x.pend.rooms)}</td>
                          {cells({ dp: 1, dv: x.pend.roomPendants + x.pend.roomWall, wr: x.pend.roomPendants, wl: x.pend.roomWall })}
                        </tr>
                      )}
                      {areasShown(x) &&
                        (foldAreas
                          ? [
                              <tr key="areas-fold">
                                <td className="bc-m"><T k="bc.site.areas" d="Common areas" /></td>
                                <td>{x.areas.length > 0 && <small>{count(x.areas.length)} area{x.areas.length === 1 ? '' : 's'}</small>}</td>
                                <td className="bc-r">–</td>
                                {cells({ s: x.ca.total > 0 ? x.ca.total : null, dv: x.pend.areaPendants > 0 ? x.pend.areaPendants : null, wl: x.pend.areaPendants > 0 ? x.pend.areaPendants : null })}
                              </tr>,
                            ]
                          : [
                              <tr key="areas-sub" className="bc-site-sub" data-fixed>
                                <td colSpan={nCols}><T k="bc.site.areas" d="Common areas" /></td>
                              </tr>,
                              ...x.areas.map((a) => {
                                const sp = x.caIds.has(a.id) ? a.sensors ?? 0 : 0;
                                const dp = x.pend.areas > 0 ? a.pendants : 0;
                                return (
                                  <tr key={`area-${a.id}`}>
                                    <td className="bc-m">{a.name || areaKindName(a.kind)}</td>
                                    <td><span className="bc-care bc-care-common">{careShort ? 'CA' : 'Common'}</span></td>
                                    <td className="bc-r">{count(a.count)}</td>
                                    {cells({ sp, dp, s: sp ? a.count * sp : null, dv: dp ? a.count * dp : null, wl: dp ? a.count * dp : null, lpr: dp || undefined, per: 'area' })}
                                  </tr>
                                );
                              }),
                              ...(x.ca.extra > 0
                                ? [
                                    <tr key="ca-extra">
                                      <td className="bc-m">
                                        <T k="bc.site.caExtra" d="Extra common area sensors" />
                                        <small className="bc-site-note"><T k="bc.site.caExtra.note" d="Beyond the spaces tagged on the plans" /></small>
                                      </td>
                                      <td><span className="bc-care bc-care-common">{careShort ? 'CA' : 'Common'}</span></td>
                                      <td className="bc-r">–</td>
                                      {cells({ s: x.ca.extra })}
                                    </tr>,
                                  ]
                                : []),
                              ...(x.ca.typed > 0
                                ? [
                                    <tr key="ca-typed">
                                      <td className="bc-m">
                                        <T k="bc.site.caTyped" d="Common area sensors" />
                                        <small className="bc-site-note"><T k="bc.site.caTyped.note" d="Not on the plans" /></small>
                                      </td>
                                      <td><span className="bc-care bc-care-common">{careShort ? 'CA' : 'Common'}</span></td>
                                      <td className="bc-r">–</td>
                                      {cells({ s: x.ca.typed })}
                                    </tr>,
                                  ]
                                : []),
                            ])}
                      {!totalsOut && (x.mon.allowance > 0 || x.pend.allowance > 0) && (
                        <tr key="allow">
                          <td className="bc-m bc-quiet">
                            Site-conditions allowance
                            <small className="bc-site-note">
                              {[
                                x.mon.allowance > 0 ? `${Math.round(normalizeAllowance(x.c.sensorAllowancePct) * 1000) / 10}% of ${count(x.mon.planSensors)} sensors` : '',
                                x.pend.allowance > 0 ? `${Math.round(normalizePendantAllowance(x.c.pendantAllowancePct) * 1000) / 10}% of ${count(x.pend.plan)} ${DEV.many}` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                              , rounded up to a whole device
                            </small>
                          </td>
                          <td />
                          <td className="bc-r">–</td>
                          {cells({ s: x.mon.allowance > 0 ? x.mon.allowance : null, dv: x.pend.allowance > 0 ? x.pend.allowance : null })}
                        </tr>
                      )}
                    </Fragment>
                  ))}
                  <tr className="bc-tot">
                    <td className="bc-m">Total</td>
                    <td />
                    <td className="bc-r">{count(tot.rooms)}</td>
                    {perRoomOne ? <td /> : (
                      <>
                        {hasMon && <td />}
                        {hasEc && !devSplit && <td />}
                      </>
                    )}
                    {devSplit && <td className="bc-r bc-big">{count(tot.wr)}</td>}
                    {devSplit && <td className="bc-r bc-big">{count(tot.wl)}</td>}
                    {!totalsOut && hasMon && <td className="bc-hl bc-big bc-r">{count(tot.s)}</td>}
                    {!totalsOut && hasMon && <td className="bc-hl2 bc-big bc-r">{count(tot.e)}</td>}
                    {!totalsOut && hasEc && <td className="bc-hl3 bc-big bc-r">{count(tot.dv)}</td>}
                  </tr>
                </RTbody>
              </RTable>
            </div>
            </>)}
            </div>
          </B>
          <B id="hardware" label="What gets installed">
            <div className="relative group/view">
              {editable && scopeMode === 'both' && (
                <ViewSwitch
                  field="bcHwLayout"
                  position="absolute right-0 -top-1"
                  label="Hardware layout"
                  options={[['above', 'Text above'], ['beside', 'Text beside']] as const}
                  value={layout.bcHwLayout === 'beside' ? 'beside' : 'above'}
                  onChange={(v) => setLayout((l) => ({ ...l, bcHwLayout: v === 'beside' ? 'beside' : undefined }))}
                />
              )}
              <p className="bc-eyebrow bc-gray"><T k="bc.site.hardware" d="What gets installed" /></p>
              {hardwareCards()}
            </div>
          </B>
        </Blocks>
      </Page>
    );
  }

  // ---------- The pilot ----------
  // Pilot sites' costs from the price lines: pilot fees for the pilot months, and their installation net of credits.
  const pilotSites = draft.communities
    .map((dc, i) => ({ dc, i, row: d.perCommunity[i] }))
    .filter((x) => x.row?.pilot);
  // The pilot in brief, for the Executive Summary.
  let execPilot: { name: string; beds: number; total: number; months: number; install: number; monthly: number } | null = null;
  /** The pilot communities table (beds by care type, pilot per month, pilot cost). Each place has its own id, so columns are removed separately. */
  let pilotCommunityTable: ((id: string, name: string, heading?: React.ReactNode) => React.ReactNode) | null = null;
  let pilotCostsCard: ((heading?: React.ReactNode) => React.ReactNode) | null = null;
  if (pilotSites.length) {
    const pos = new Set(pilotSites.map((x) => x.i));
    const siteLines = pilotPhaseLines(lines).filter((l) => l.communityPosition != null && pos.has(l.communityPosition));
    const pilotFeeLines = siteLines.filter((l) => l.billing === 'monthly' && l.description.includes('— pilot'));
    const pilotFees = sum(pilotFeeLines.map(lineTotal));
    const pilotMonthlyTotal = sum(pilotFeeLines.map((l) => l.qty * l.unitNet));
    const pIns = installMath(siteLines, money);
    const pSen = sensorMath(siteLines, (pos) => pos != null && !!d.perCommunity[pos]?.pilot, money);
    const install = pIns.gross - pIns.credit;
    // Common-area sensor setup at the pilot sites, less its own pilot credit (like installation).
    const pCa = commonAreaColumns(siteLines);
    // Every one-time charge at the pilot sites, net of credits (installation, sensors, setup, E-Call devices, items).
    const pilotOneTime = sum(siteLines.filter((l) => l.billing === 'one_time').map(lineTotal));
    const pilotTotal = pilotFees + pilotOneTime;
    const pilotEcall = draft.commercial.ecall !== 'none' && pilotSites.some((x) => hasEcall(x.dc));
    const months = inputs.schedule.pilotLengthMonths;
    const beds = bedsOf;
    const pilotName = pilotSites.length === 1 ? d.perCommunity[pilotSites[0].i].name || customer : `${pilotSites.length} pilot communities`;
    execPilot = { name: pilotName, beds: sum(pilotSites.map((x) => { const b = beds(x.dc); return b.il + b.al + b.mc + b.snf; })), total: pilotTotal, months, install: pilotOneTime, monthly: pilotMonthlyTotal };
    const pvars = { ...vars, pilot: pilotName, months: String(months), term: String(term) };
    pilotCommunityTable = (id: string, name: string, heading?: React.ReactNode) => (
          <div className="relative group/view">
          {editable && sideSwitch(id, 'beside', heading ? 'absolute right-2 top-2' : 'absolute right-0 -top-8')}
          <div className={`bc-card bc-tbl bc-hrs bc-pilot-tbl bc-pilot-comm ${heading ? 'bc-tbl-headed' : ''}`}>
            {heading && <div className="bc-tbl-head">{heading}</div>}
            <RTable>
              <thead>
                <tr>
                  <th>Community</th>
                  <th>AL beds</th>
                  <th>MC beds</th>
                  <th>SNF beds</th>
                  <th>Pilot / month</th>
                  <th className={`bc-hl ${sideOf(id, 'beside') ? 'bc-cs-th' : ''}`}>Pilot cost</th>
                </tr>
              </thead>
              <RTbody id={id} name={name}>
                {pilotSites.map(({ dc, i }) => {
                  const b = beds(dc);
                  const ls = siteLines.filter((l) => l.communityPosition === i);
                  const fees = ls.filter((l) => l.billing === 'monthly' && l.description.includes('— pilot'));
                  const once = sum(ls.filter((l) => l.billing === 'one_time').map(lineTotal));
                  const cost = sum(fees.map(lineTotal)) + once;
                  return (
                    <tr key={dc.id}>
                      <td className="bc-m">
                        <CommunityName index={i}>{d.perCommunity[i].name}</CommunityName>
                        <span className="bc-csub">{d.perCommunity[i].detail && <small>{d.perCommunity[i].detail}</small>}<MissingPlanPill communityId={dc.id} name={d.perCommunity[i].name} /></span>
                      </td>
                      <td>{count(b.al)}</td>
                      <td>{count(b.mc)}</td>
                      <td>{count(b.snf)}</td>
                      <td>{money(sum(fees.map((l) => l.qty * l.unitNet)))}</td>
                      {/* The community's one-time charges (after credits): beside the pilot cost (default) or under it. */}
                      <td className="bc-hl bc-big">{costCell({ main: money(cost), sub: `(${money(once)} one-time)`, side: { v: money(once), l: 'incl. one-time' } }, sideOf(id, 'beside'), `bc.cs.${id}.${dc.id}`, `One-time cost · ${d.perCommunity[i].name}`)}</td>
                    </tr>
                  );
                })}
                <tr className="bc-tot">
                  <td className="bc-m">{pilotSites.length === 1 ? 'Total' : `${pilotSites.length} communities`}</td>
                  <td>{count(sum(pilotSites.map((x) => beds(x.dc).al)))}</td>
                  <td>{count(sum(pilotSites.map((x) => beds(x.dc).mc)))}</td>
                  <td>{count(sum(pilotSites.map((x) => beds(x.dc).snf)))}</td>
                  <td>{money(pilotMonthlyTotal)}</td>
                  <td className="bc-hl bc-big">{costCell({ main: money(pilotTotal), sub: `(${money(pilotOneTime)} one-time)`, side: { v: money(pilotOneTime), l: 'incl. one-time' } }, sideOf(id, 'beside'), `bc.cs.${id}.total`, 'One-time cost · pilot total')}</td>
                </tr>
              </RTbody>
            </RTable>
          </div>
          </div>
    );
    /** The pilot's scope and costs card (also on the Executive Summary, with its label inside and no view switches). */
    pilotCostsCard = (heading?: React.ReactNode) =>
      pilotTotal <= 0 ? (
          // A free pilot: what's included, and that nothing is billed. Rows full or compact (hover switch), like the tables.
          <div className={`bc-card bc-req relative group/tbl ${!heading && layout.bcCompact?.pilotfree ? 'bc-req-compact' : ''} ${heading ? 'bc-tbl-headed' : ''}`}>
            {heading && <div className="bc-tbl-head">{heading}</div>}
            {editable && !heading && (
              <ViewSwitch
                field="bcCompact.pilotfree"
                position="absolute right-2 top-1.5"
                hover="group-hover/tbl:opacity-100"
                label="Table rows"
                options={[['full', 'Full rows'], ['compact', 'Compact rows']] as const}
                value={layout.bcCompact?.pilotfree ? 'compact' : 'full'}
                onChange={(v) =>
                  setLayout((l) => {
                    const next = { ...(l.bcCompact ?? {}) };
                    if (v === 'compact') next.pilotfree = true;
                    else delete next.pilotfree;
                    return { ...l, bcCompact: Object.keys(next).length ? next : undefined };
                  })
                }
              />
            )}
            <ScopeRow ecall={pilotEcall} monitoring={pilotSites.some((x) => monitors(x.dc))} />
            <CostRow
              name={<T k="bc.pilot.install" d={dn(SKU.install, 'Installation')} />}
              sub={<T k="bc.oneTime" d="(one-time)" />}
              desc={<T k="bc.pilot.free.install" d="Installation + Additional Sensors" />}
              amount={<V k="bc.pilot.install.value" label="Pilot installation amount">{money(install + pSen.total)}</V>}
              pct="–"
            />
            {pCa.units > 0 && (
              <CostRow
                name={<T k="bc.pilot.caSetup" d={dn(SKU.commonAreaSetup, 'Common-area setup')} />}
                sub={<T k="bc.oneTime" d="(one-time)" />}
                desc={<T k="bc.pilot.caSetup.desc" d={pCa.creditUnits > 0 ? '{units} common-area sensors × {price}, less the pilot credit' : '{units} common-area sensors × {price}'} v={{ units: count(pCa.units), price: money(pCa.maxPer) }} />}
                amount={<V k="bc.pilot.caSetup.value" label="Pilot common-area setup amount">{money(pCa.total)}</V>}
                pct="–"
              />
            )}
            <CostRow
              name={<T k="bc.pilot.fees" d="Monthly Fees" />}
              desc={<T k="bc.pilot.free.fees" d="No monthly fees during pilot period" />}
              amount={<V k="bc.pilot.fees.value" label="Pilot fees amount">{money(pilotFees)}</V>}
              pct="–"
            />
            <div className="bc-req-row bc-req-total">
              <div className="bc-req-name"><T k="bc.pilot.total" d="Total pilot cost" /></div>
              <div className="bc-req-desc"><T k="bc.pilot.free.total" d="No one-time or monthly fees during pilot period" /></div>
              <div className="bc-req-amt"><V k="bc.pilot.total.value" label="Total pilot cost">{money(pilotTotal)}</V></div>
              <div className="bc-req-pct">100%</div>
            </div>
          </div>
        ) : (
          (() => {
            // A paid pilot: the same columns as the investment table.
            const ins = installColumns(siteLines);
            const sen = sensorColumns(siteLines);
            const exact = (n: number) => money(n, { cents: !Number.isInteger(Math.round(n * 100) / 100) });
            const range = (a: number, b: number) => (a === b ? exact(a) : `${exact(a)}–${exact(b)}`);
            const pilotBeds = sum(pilotFeeLines.filter((l) => l.sku === SKU.platform || l.sku === SKU.snf).map((l) => l.qty)) || ins.units;
            const perBed = pilotBeds > 0 ? pilotMonthlyTotal / pilotBeds : 0;
            const credit = (r: typeof ins, what: string) =>
              r.creditUnits > 0 ? (
                <td className="bc-neg">
                  {`−${range(r.creditMin, r.creditMax)}`}
                  <small>{`on ${count(r.creditUnits)} pilot ${what}`}</small>
                </td>
              ) : (
                <td>–</td>
              );
            return (
              <div className={`bc-card bc-tbl bc-hrs bc-inv ${heading ? 'bc-tbl-headed' : ''}`}>
                {heading && <div className="bc-tbl-head">{heading}</div>}
                <RTable>
                  <RTbody id={heading ? 'expilotinv' : 'pilotinv'} name={heading ? 'Executive summary · pilot scope' : 'The pilot'}>
                    <tr className="bc-inv-scope">
                      <td className="bc-m"><T k="bc.scope.scope" d="Scope" /></td>
                      <td colSpan={4}><ScopePills ecall={pilotEcall} monitoring={pilotSites.some((x) => monitors(x.dc))} /></td>
                    </tr>
                    <tr className="bc-inv-head" data-fixed>
                      <th><T k="bc.inv.item" d="Item" /></th>
                      <th><T k="bc.inv.unitPrice" d="Unit price" /></th>
                      <th><T k="bc.inv.quantity" d="Quantity" /></th>
                      <th><T k="bc.inv.convCredits" d="Conv. credits" /></th>
                      <th className="bc-hl"><T k="bc.inv.total" d="Total" /></th>
                    </tr>
                    <tr>
                      <td className="bc-m"><T k="bc.pilot.install" d={dn(SKU.install, 'Installation')} /><small><T k="bc.inv.oneTime" d="One-time" /></small></td>
                      <td>{range(ins.minPer, ins.maxPer)} per bed, one-time</td>
                      <td>{count(ins.units)}</td>
                      {credit(ins, 'beds')}
                      <td className="bc-hl bc-big"><V k="bc.pilot.install.value" label="Pilot installation amount">{money(ins.total)}</V></td>
                    </tr>
                    {sen.units > 0 && (
                      <tr>
                        <td className="bc-m"><T k="bc.sensors" d={dn(SKU.sensor, 'Additional Sensors')} /><small><T k="bc.inv.oneTime" d="One-time" /></small></td>
                        <td>{range(sen.minPer, sen.maxPer)} per sensor, one-time</td>
                        <td>{count(sen.units)}</td>
                        {credit(sen, 'sensors')}
                        <td className="bc-hl bc-big"><V k="bc.pilot.sensors.value" label="Pilot additional sensors amount">{money(sen.total)}</V></td>
                      </tr>
                    )}
                    {pCa.units > 0 && (
                      <tr>
                        <td className="bc-m"><T k="bc.pilot.caSetup" d={dn(SKU.commonAreaSetup, 'Common-area setup')} /><small><T k="bc.inv.oneTime" d="One-time" /></small></td>
                        <td>{range(pCa.minPer, pCa.maxPer)} per sensor, one-time</td>
                        <td>{count(pCa.units)}</td>
                        {credit(pCa, 'sensors')}
                        <td className="bc-hl bc-big"><V k="bc.pilot.caSetup.value" label="Pilot common-area setup amount">{money(pCa.total)}</V></td>
                      </tr>
                    )}
                    {(() => {
                      const dv = deviceColumns(siteLines);
                      return dv.units > 0 ? (
                        <tr>
                          <td className="bc-m"><T k="bc.devices" d={dn(wallSku, 'Extra E-Call devices')} /><small><T k="bc.inv.oneTime" d="One-time" /></small></td>
                          <td>{range(dv.minPer, dv.maxPer)} per device, one-time</td>
                          <td>{count(dv.units)}</td>
                          {credit(dv, 'devices')}
                          <td className="bc-hl bc-big">{money(dv.total)}</td>
                        </tr>
                      ) : null;
                    })()}
                    <tr>
                      <td className="bc-m">
                        <T k="bc.pilot.fees" d="Monthly Fees" />
                        <small><T k="bc.pilot.feesSub" d={pilotEcall ? 'Teton Resident Monitoring and E-Call' : 'Teton Resident Monitoring'} /></small>
                      </td>
                      <td>{exact(perBed)} per bed, per month</td>
                      <td>{count(months)} Months</td>
                      <td>–</td>
                      <td className="bc-hl bc-big">
                        {/* Per month by default; a hover switch shows the total over the pilot instead. */}
                        <div className="relative group/view">
                          {editable && !heading && (
                            <ViewSwitch
                field="bcPilotFees"
                              position="absolute right-0 bottom-full mb-1"
                              label="Monthly fees shown as"
                              options={[['monthly', 'Monthly'], ['total', 'Total']] as const}
                              value={layout.bcPilotFees ?? 'monthly'}
                              onChange={(v) => setLayout((l) => ({ ...l, bcPilotFees: v === 'total' ? 'total' : undefined }))}
                            />
                          )}
                          {layout.bcPilotFees === 'total' ? (
                            <V k="bc.pilot.fees.value" label="Pilot fees amount">{money(pilotFees)}</V>
                          ) : (
                            <V k="bc.pilot.fees.monthly" label="Pilot fees per month">{money(pilotMonthlyTotal)} / mo</V>
                          )}
                        </div>
                      </td>
                    </tr>
                    <tr className="bc-tot">
                      <td className="bc-m">
                        <T k="bc.pilot.total" d="Total pilot cost" />
                        <small><T k="bc.pilot.totalNote" d={pilotSites.length === 1 ? 'Everything paid during the {months}-month pilot. After it, the community converts to the {term}-month service term.' : 'Everything paid during the {months}-month pilot. After it, the communities convert to the {term}-month service term.'} v={pvars} /></small>
                      </td>
                      <td />
                      <td />
                      <td />
                      <td className="bc-hl bc-big"><V k="bc.pilot.total.value" label="Total pilot cost">{money(pilotTotal)}</V></td>
                    </tr>
                  </RTbody>
                </RTable>
              </div>
            );
          })()
        );
    defs.pilot = (no) => (
      <Page key="pilot" no={no} crumb={<T k="bc.pilot.crumb" d="The pilot" />}>
        <p className="bc-eyebrow"><T k="bc.pilot.eyebrow" d="The pilot" /></p>
        <h1 className="bc-h1">
          <T k="bc.pilot.title" d="{days}-Day Pilot Overview" v={{ ...pvars, days: String(months * 30) }} />
        </h1>
        <p className="bc-lede">
          <T k="bc.pilot.lede" d="Teton will provide a low-risk, {months}-month pilot to prove value & outcomes." v={pvars} />
        </p>
        <Blocks page="pilot">
        <B id="units" label="Pilot unit prices">
          {(() => {
            // The pilot's unit prices: the pilot rate per bed (vs the rate once in service), and installation and
            // additional sensors at the pilot sites after their credits, from the same price lines as the table.
            const um = (n: number) => money(n, { cents: !Number.isInteger(Math.round(n * 100) / 100) });
            const feeBeds = sum(pilotFeeLines.filter((l) => l.sku === SKU.platform || l.sku === SKU.snf).map((l) => l.qty));
            const perBedPilot = feeBeds > 0 ? pilotMonthlyTotal / feeBeds : 0;
            const service = siteLines.filter((l) => l.billing === 'monthly' && !l.description.includes('pilot') && !l.description.includes('introductory'));
            const serviceBeds = sum(service.filter((l) => l.sku === SKU.platform || l.sku === SKU.snf).map((l) => l.qty));
            const perBedService = serviceBeds > 0 ? sum(service.map((l) => l.qty * l.unitNet)) / serviceBeds : 0;
            const feeDisc = perBedService > perBedPilot + 0.005;
            const fees = { now: um(perBedPilot), was: feeDisc ? um(perBedService) : null, tag: feeDisc ? (perBedPilot === 0 ? 'Free pilot' : 'Pilot rate') : null, credit: feeDisc ? `Pilot rate, ${um(perBedService)} once in service` : null, qty: feeBeds, total: pilotFees };
            const ins = unitPriceOf(siteLines, (l) => l.sku === SKU.install && l.description !== 'E-Call installation', um, draft.commercial.installRate);
            const sen = unitPriceOf(siteLines, (l) => l.sku === SKU.sensor, um, draft.commercial.sensorPrice);
            const anyDisc = !!(fees.was || ins.was || sen.was);
            const disc = !!layout.bcPilotUnitDisc && anyDisc;
            return (
              <div className="relative group/view">
                {editable && anyDisc && (
                  <ViewSwitch
                    field="bcPilotUnitDisc"
                    position="absolute right-0 -top-1"
                    label="Prices"
                    options={[['actual', 'Prices: Actual'], ['disc', 'Show discount']] as const}
                    value={layout.bcPilotUnitDisc ? 'disc' : 'actual'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcPilotUnitDisc: v === 'disc' ? true : undefined }))}
                  />
                )}
                <p className="bc-eyebrow bc-gray"><T k="bc.pilotunit.eyebrow" d="Pilot unit prices" /></p>
                <div className="bc-unit-cards">
                  <UnitCard k="bc.pilotunit.fees" ck="pilotunit.fees" name="Pilot fees" figure="Pilot fee per bed per month" price={fees} freq={`per bed · per month · ${months} months`} desc="{beds} pilot beds: {monthly} / mo, {total} over the pilot" descVars={{ beds: count(feeBeds), monthly: money(pilotMonthlyTotal), total: money(pilotFees) }} showDiscount={disc} />
                  {ins.qty > 0 && <UnitCard k="bc.pilotunit.install" ck="pilotunit.install" name="Installation" figure="Pilot installation per bed" price={ins} freq="per bed · one-time" desc="{qty} pilot beds: {total}" descVars={{ qty: count(ins.qty), total: money(ins.total) }} showDiscount={disc} />}
                  {sen.qty > 0 && <UnitCard k="bc.pilotunit.sensors" ck="pilotunit.sensors" name="Additional Sensors" figure="Pilot additional sensor price" price={sen} freq="per sensor · one-time" desc="{qty} sensors at the pilot sites: {total}" descVars={{ qty: count(sen.qty), total: money(sen.total) }} showDiscount={disc} />}
                </div>
              </div>
            );
          })()}
        </B>
        <B id="costs" label="Pilot costs">
        {pilotCostsCard!()}
        </B>
        <B id="communities" label="Pilot communities" onAdd={addCommunity?.(true)} addLabel="Add a pilot community">
        <p className="bc-eyebrow bc-gray"><T k="bc.pilot.where" d={pilotSites.length === 1 ? 'Where the pilot runs' : 'Where the pilots run'} /></p>
        {/* Every pilot community in one table: beds by care type and what its pilot costs. */}
          {pilotCommunityTable!('pilot', 'The pilot')}
        </B>
        <B id="measure" label="Measuring pilot success">
          <PilotMeasures
            light={layout.bcPilotMeasure === 'light'}
            switcher={
              editable ? (
                <ViewSwitch
                  field="bcPilotMeasure"
                  position="absolute right-0 -top-1"
                  label="Measuring pilot success colors"
                  options={[['dark', 'Dark'], ['light', 'Light']] as const}
                  value={layout.bcPilotMeasure === 'light' ? 'light' : 'dark'}
                  onChange={(v) => setLayout((l) => ({ ...l, bcPilotMeasure: v === 'light' ? 'light' : undefined }))}
                />
              ) : null
            }
          />
        </B>
        </Blocks>
      </Page>
    );
  }

  // ---------- The investment ----------
  // Investment page (subscription): the math behind each line, and all-in cost per bed per month over each community's pilot and term.
  const allIns = installMath(postLines, money);
  const allSen = sensorMath(postLines, (pos) => pos != null && !!d.perCommunity[pos]?.pilot, money);
  const anyEcall = draft.commercial.ecall !== 'none' && draft.communities.some((c) => hasEcall(c));
  // Resident monitoring is in scope unless every community is E-Call only.
  const anyMonitoring = draft.communities.some((c) => monitors(c));
  const perBed = units > 0 ? d.serviceMonthly / units : 0;
  const perBedMonthly = money(perBed, { cents: !Number.isInteger(Math.round(perBed * 100) / 100) });
  // Unit price cards: what they pay per unit after the pilot credits (from the price lines, like the table below them).
  const unitMoney = (n: number) => money(n, { cents: !Number.isInteger(Math.round(n * 100) / 100) });
  const isMonInstall = (l: PriceLine) => l.sku === SKU.install && l.description !== 'E-Call installation';
  const isSensorLine = (l: PriceLine) => l.sku === SKU.sensor;
  const invUnit = {
    install: unitPriceOf(postLines, isMonInstall, unitMoney, draft.commercial.installRate),
    sensors: unitPriceOf(postLines, isSensorLine, unitMoney, draft.commercial.sensorPrice),
  };
  const invUnitDiscount = !!(invUnit.install.was || invUnit.sensors.was);
  const exact = (n: number) => money(n, { cents: !Number.isInteger(Math.round(n * 100) / 100) });
  // Year 1: one-time charges and monthly fees billed in the first 12 months (they add up to the Year 1 investment).
  const y1OneTime = sum(cf.install.slice(0, 12));
  const y1Monthly = kp.totalInvestment12 - y1OneTime;

  // Concealed installation: an optional add-on range per room (after the standard credit), outside the totals above.
  const finishRow = finish.concealed ? (
    <CostRow
      name={<T k="bc.finish" d="Concealed finish" />}
      sub={<T k="bc.finish.sub" d="(optional)" />}
      desc={
        <T
          k="bc.finish.math"
          d="{rooms} rooms × {net} after the {credit} standard credit. Pending site survey."
          v={{ rooms: count(finish.rooms), net: rangeText(finish.netLow, finish.netHigh, money), price: rangeText(finish.low, finish.high, money), credit: money(finish.credit) }}
        />
      }
      amount={<V k="finish.total.value" label="Concealed installation total"><span className="bc-range">{finish.totalLow === finish.totalHigh ? money(finish.totalLow) : `${money(finish.totalLow)}–${money(finish.totalHigh)}`}</span></V>}
    />
  ) : null;

  /** A cost cell's second figure: under the main one (as before), or beside it like the scope page's sensors. */
  type CostCell = { main: string; sub: string; side?: { v: string; l: string } };
  const sideOf = (sid: string, def: 'below' | 'beside') => (layout.bcCostSide?.[sid] ?? def) === 'beside';
  const sideSwitch = (sid: string, def: 'below' | 'beside', position = 'absolute right-0 -top-1') => (
    <ViewSwitch
      field="bcCostSide"
      position={position}
      label="Second figure"
      options={[['below', 'Below'], ['beside', 'Beside']] as const}
      value={sideOf(sid, def) ? 'beside' : 'below'}
      onChange={(v) =>
        setLayout((l) => {
          const m = { ...(l.bcCostSide ?? {}) };
          if (v === def) delete m[sid];
          else m[sid] = v;
          return { ...l, bcCostSide: Object.keys(m).length ? m : undefined };
        })
      }
    />
  );
  const labelKey = (l: string) => `bc.cs.l.${l.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}`;
  /** The cost cell's contents: main + (beside: the second figure with its label, removable; below: the small line). */
  const costCell = (c: CostCell, beside: boolean, vk: string, vlabel: string) =>
    beside && c.side ? (
      <span className="bc-cs">
        <span className="bc-cs-m">{c.main}</span>
        <V k={vk} label={vlabel}>
          <span className="bc-cs-s"><b>{c.side.v}</b><i><T k={labelKey(c.side.l)} d={c.side.l} /></i></span>
        </V>
      </span>
    ) : (
      <>
        {c.main}
        <small>{c.sub}</small>
      </>
    );

  /** Every community: beds by care type, and its total cost (a main figure with a smaller one under it). */
  // Columns: sensors where any community has Resident Monitoring, pendants / pull-cords where any has E-Call ("–" where a community has none).
  const communityTable = (cell: (i: number) => CostCell, total: CostCell, opts?: { id?: string; name?: string; heading?: React.ReactNode; side?: 'below' | 'beside'; noSwitch?: boolean }) => {
    const sid = opts?.id ?? 'comm';
    const beside = sideOf(sid, opts?.side ?? 'below') && !!total.side;
    // Common area sensors get their own column, only when some community has them.
    const caBy = draft.communities.map((c) => (hasMon ? caSensorScope(c).total : 0));
    const hasCa = caBy.some((n) => n > 0);
    return (
    <div className="relative group/view">
      {editable && !opts?.noSwitch && total.side && sideSwitch(sid, opts?.side ?? 'below')}
      {!opts?.heading && <p className="bc-eyebrow bc-gray"><T k="bc.scope.where" d={draft.communities.length === 1 ? 'The community' : 'By community'} /></p>}
      <div className={`bc-card bc-tbl bc-hrs bc-pilot-tbl ${hasMon && hasEc ? 'bc-site-8' : ''} ${opts?.heading ? 'bc-tbl-headed' : ''}`}>
        {opts?.heading && <div className="bc-tbl-head">{opts.heading}</div>}
        <RTable>
          <thead>
            <tr>
              <th>Community</th>
              <th>AL beds</th>
              <th>MC beds</th>
              <th>SNF beds</th>
              {hasMon && <th>{hasCa ? 'Room sensors' : 'Sensors'}</th>}
              {hasCa && <th>Common area</th>}
              {hasEc && <th>{DEV.Many}</th>}
              <th className={`bc-hl ${beside ? 'bc-cs-th' : ''}`}>Total cost</th>
            </tr>
          </thead>
          <RTbody id={opts?.id ?? 'comm'} name={opts?.name ?? 'By community'}>
            {draft.communities.map((dc, i) => {
              const b = bedsOf(dc);
              const c = cell(i);
              return (
                <tr key={dc.id}>
                  <td className="bc-m">
                    <CommunityName index={i}>{d.perCommunity[i].name}</CommunityName>
                    <span className="bc-csub">{d.perCommunity[i].detail && <small>{d.perCommunity[i].detail}</small>}<MissingPlanPill communityId={dc.id} name={d.perCommunity[i].name} /></span>
                  </td>
                  <td>{count(b.al)}</td>
                  <td>{count(b.mc)}</td>
                  <td>{count(b.snf)}</td>
                  {hasMon && <td>{monitors(dc) ? count(sensorsOf(dc)) : '–'}</td>}
                  {hasCa && <td>{caBy[i] ? count(caBy[i]) : '–'}</td>}
                  {hasEc && <td>{pendBy[i].total ? count(pendBy[i].total) : '–'}</td>}
                  <td className="bc-hl bc-big">{costCell(c, beside, `bc.cs.${sid}.${dc.id}`, `${c.side?.l ?? 'Second figure'} · ${d.perCommunity[i].name}`)}</td>
                </tr>
              );
            })}
            {draft.communities.length > 1 && (
              <tr className="bc-tot">
                <td className="bc-m">{`${draft.communities.length} communities`}</td>
                <td>{count(sum(draft.communities.map((c) => bedsOf(c).al)))}</td>
                <td>{count(sum(draft.communities.map((c) => bedsOf(c).mc)))}</td>
                <td>{count(sum(draft.communities.map((c) => bedsOf(c).snf)))}</td>
                {hasMon && <td>{count(sum(draft.communities.filter((c) => monitors(c)).map(sensorsOf)))}</td>}
                {hasCa && <td>{count(sum(caBy))}</td>}
                {hasEc && <td>{count(devTotal)}</td>}
                <td className="bc-hl bc-big">{costCell(total, beside, `bc.cs.${sid}.total`, `${total.side?.l ?? 'Second figure'} · total`)}</td>
              </tr>
            )}
          </RTbody>
        </RTable>
      </div>
    </div>
    );
  };
  {
    // ---------- E-Call only, comparing Bluetooth and Inovonics (subscription) ----------
    // The deal is priced with its chosen system; the other uses its comparison rate (or list). Each system's figures
    // come from the deal's price lines with the E-Call fee swapped, so both columns add up the same way.
    const compareOn = ecCompare && !capexShown;
    const SYS_NAME = { ble: 'Bluetooth', inov: 'Inovonics' } as const;
    const chosenSys: 'ble' | 'inov' = inov ? 'inov' : 'ble';
    const listEcall = (sys: 'ble' | 'inov') => SEED_PRODUCTS.find((x) => x.sku === (sys === 'ble' ? SKU.ecallBle : SKU.ecallInovonics))?.list ?? (sys === 'ble' ? 10 : 15);
    const rateFor = (sys: 'ble' | 'inov') => (sys === chosenSys ? draft.commercial.ecallRate : draft.commercial.ecallCompareRate ?? listEcall(sys));
    const isEcLine = (l: PriceLine) => l.sku === SKU.ecallBle || l.sku === SKU.ecallInovonics;
    // Per room: devices beyond the rooms, one-time, at each system's own device price.
    const isDevLine = (l: PriceLine) => l.sku === SKU.ecallBleButton || l.sku === SKU.ecallInoPullcord;
    const devFor = (sys: 'ble' | 'inov') => extraDevicePrice({ ...draft.commercial, ecall: sys === 'ble' ? 'ble' : 'inovonics' });
    const isPilotish = (l: PriceLine) => l.description.includes('pilot') || l.description.includes('introductory');
    const sysCalc = (sys: 'ble' | 'inov') => {
      const rate = rateFor(sys);
      let oneTime = 0;
      let y1 = 0;
      let termTotal = 0;
      let monthly = 0;
      const per = draft.communities.map(() => ({ monthly: 0, oneTime: 0 }));
      for (const l of postLines) {
        const chosenDev = devFor(chosenSys);
        const amt = l.qty * (isEcLine(l) && !l.description.includes('pilot') ? rate : isDevLine(l) && chosenDev > 0 ? (l.unitNet * devFor(sys)) / chosenDev : l.unitNet);
        const at = per[l.communityPosition];
        if (l.billing === 'one_time') {
          oneTime += amt;
          termTotal += amt;
          if (l.startMonth <= 12) y1 += amt;
          if (at) at.oneTime += amt;
        } else {
          const m = l.termMonths ?? 0;
          termTotal += amt * m;
          y1 += amt * Math.max(0, Math.min(12, l.startMonth + m - 1) - l.startMonth + 1);
          if (!isPilotish(l)) {
            monthly += amt;
            if (at) at.monthly += amt;
          }
        }
      }
      return { sys, rate, oneTime, y1, termTotal, monthly, per };
    };
    const cmp = { ble: sysCalc('ble'), inov: sysCalc('inov') };
    // Systems shown, and their order, follow the cost table's columns (removed or moved there, or as cards).
    // (The table's column keys: its headers are the editable system names, keyed by their text keys.)
    const COL_KEY = { ble: 'cmpcost.bc.cmp.sys.ble', inov: 'cmpcost.bc.cmp.sys.inov' } as const;
    const hiddenCmpCols = hiddenColsOf(layout);
    const cmpOrder: Array<'ble' | 'inov'> = layout.colOrder?.cmpcost?.[0] === COL_KEY.inov ? ['inov', 'ble'] : ['ble', 'inov'];
    const cmpVisible = cmpOrder.filter((x) => !(COL_KEY[x] in hiddenCmpCols));
    const cmpShown: Array<'ble' | 'inov'> = cmpVisible.length ? cmpVisible : [chosenSys];
    const removeSys = (sys: 'ble' | 'inov') => setLayout((l) => ({ ...l, hiddenCols: { ...(l.hiddenCols ?? {}), [COL_KEY[sys]]: `${SYS_NAME[sys]} column · Costs, both systems` } }));
    const swapSys = () => setLayout((l) => ({ ...l, colOrder: { ...(l.colOrder ?? {}), cmpcost: cmpOrder[0] === 'ble' ? [COL_KEY.inov, COL_KEY.ble] : [COL_KEY.ble, COL_KEY.inov] } }));
    // Rows: removable in either view (the same keys as the table's rows).
    const cmpRowHidden = (k: string) => `cmpcost.${k}` in (layout.hiddenRows ?? {});
    const removeCmpRow = (k: string, label: string) => setLayout((l) => ({ ...l, hiddenRows: { ...(l.hiddenRows ?? {}), [`cmpcost.${k}`]: `${label} · Costs, both systems` } }));
    const cardsView = layout.bcCompareCosts !== 'table';
    const ecMonthlyLines = postLines.filter((l) => isEcLine(l) && !isPilotish(l));
    void ecMonthlyLines;
    // The wording keeps beds and common areas; the fee is per device (devices × rate).
    const cmpBeds = sum(pendBy.map((x) => x.rooms));
    const cmpAreas = sum(pendBy.map((x) => x.areas));
    const cmpDevices = sum(pendBy.map((x) => x.plan));
    const cmpQtyText = ecPerRoom ? `${count(cmpBeds)} rooms${cmpAreas ? ` + ${count(cmpAreas)} common areas` : ''}` : `${count(cmpDevices)} devices`;
    const cmpInstallQty = sum(postLines.filter((l) => l.billing === 'one_time' && l.unitNet > 0).map((l) => l.qty));
    const sysHead = (sys: 'ble' | 'inov') => (
      <span className={`bc-sys bc-sys-${sys}`}><T k={`bc.cmp.sys.${sys}`} d={SYS_NAME[sys]} /></span>
    );
    // E-Call only: an example of the E-Call dashboard (off by default; added from Removed). Light or dark.
    const ecDashBlock = () =>
      scopeMode === 'ecall' && layout.bcEcDash ? (
        <B id="ecdash" label="E-Call dashboard" onRemove={() => setLayout((l) => ({ ...l, bcEcDash: undefined }))}>
          <div className="relative group/view">
            {editable && (
              <div className="absolute right-0 -top-1 z-[5] flex gap-1.5">
                <ViewSwitch
                  field="bcEcDashSize"
                  position="relative"
                  label="Dashboard size"
                  options={[['compact', 'Compact'], ['full', 'Full size']] as const}
                  value={layout.bcEcDashSize === 'full' ? 'full' : 'compact'}
                  onChange={(v) => setLayout((l) => ({ ...l, bcEcDashSize: v === 'full' ? 'full' : undefined }))}
                />
                <ViewSwitch
                  field="bcEcDashTheme"
                  position="relative"
                  label="Dashboard colors"
                  options={[['light', 'Light'], ['dark', 'Dark']] as const}
                  value={layout.bcEcDashTheme === 'dark' ? 'dark' : 'light'}
                  onChange={(v) => setLayout((l) => ({ ...l, bcEcDashTheme: v === 'dark' ? 'dark' : undefined }))}
                />
              </div>
            )}
            <p className="bc-eyebrow bc-gray"><T k="bc.ecdash.eyebrow" d="Trustworthy, powerful call analytics" /></p>
            <EcallDashboard dark={layout.bcEcDashTheme === 'dark'} full={layout.bcEcDashSize === 'full'} />
          </div>
        </B>
      ) : null;
    // The unit price cards, or (switch) the extras: extra or replacement devices and buying E-Call instead (shown only).
    type CmpCard = readonly [string, string, (sys: 'ble' | 'inov') => { value: string; sub?: string; none?: boolean }, string];
    const extrasView = layout.bcCmpCards === 'extras';
    const devs = { bleWearable: 75, bleButton: 75, inoPendant: 150, inoPullcord: 150, ...draft.commercial.ecallDevices };
    const unitCards: CmpCard[] = [
      ['recurring', 'Recurring costs', (sys) => ({ value: exact(rateFor(sys)) }), ecPerRoom ? 'per bed · per month (covers a wearable and a wall device; each common area counts as a bed)' : 'per device set · per month'],
      ['install', 'Installation', () => ({ value: exact(Number(draft.commercial.ecallInstallRate) || 0) }), 'per bed · one-time'],
      ['devices', 'Additional devices', (sys) => ({ value: exact(devFor(sys)), sub: sys === 'ble' ? 'button' : 'pull-cord' }), ecPerRoom ? 'per device beyond what each bed covers · one-time' : 'per device · one-time'],
    ];
    const ecSoftware = exact(capex.pricing.ecallSoftware ?? 5);
    const extraCards: CmpCard[] = [
      ['button', 'Wearable button / pendant', (sys) => (sys === 'ble' ? { value: exact(devs.bleWearable), sub: 'wearable' } : { value: exact(devs.inoPendant), sub: 'pendant' }), 'each · one-time · extra or replacement'],
      ['pullcord', 'Wall button / pull-cord', (sys) => (sys === 'ble' ? { value: exact(devs.bleButton), sub: 'wall button' } : { value: exact(devs.inoPullcord), sub: 'pull-cord station' }), 'each · one-time · extra or replacement'],
      ['buy', 'Buy instead (per bed)', (sys) => ({ value: exact((sys === 'ble' ? capex.pricing.ecallInstallBle : capex.pricing.ecallInstallInovonics) ?? (sys === 'ble' ? 115 : 170)), sub: `+ ${ecSoftware} / bed / mo` }), 'equipment purchase · upfront, then software and services'],
    ];
    const compareBlocks = () => (
      <Blocks page="scope-compare">
        <B id="overview" label="Unit prices">
          <div className="relative group/view">
            {editable && (
              <ViewSwitch
                field="bcCmpCards"
                position="absolute right-0 -top-1"
                label="Unit price cards"
                options={[['units', 'Unit prices'], ['extras', 'Extras']] as const}
                value={extrasView ? 'extras' : 'units'}
                onChange={(v) => setLayout((l) => ({ ...l, bcCmpCards: v === 'extras' ? 'extras' : undefined }))}
              />
            )}
            <p className="bc-eyebrow bc-gray">{extrasView ? <T k="bc.cmp.extras" d="Extras and options" /> : <T k="bc.scope.unitPrices" d="Unit prices" />}</p>
            <div className="bc-cmp-cards">
              {(extrasView ? extraCards : unitCards).map(([k, name, val, freq]) => (
                <div className="bc-dark bc-cmp-card" key={k}>
                  <span className="bc-unit-k"><T k={`bc.cmp.unit.${k}`} d={name} /></span>
                  <div className={`bc-cmp-vals ${cmpShown.length === 1 ? 'bc-cmp-one' : ''}`}>
                    {cmpShown.map((sys) => {
                      const v = val(sys);
                      return (
                        <div key={sys} className={`bc-cmp-v-${sys} ${v.none ? 'bc-cmp-none' : ''}`}>
                          <i><T k={`bc.cmp.sys.${sys}`} d={SYS_NAME[sys]} /></i>
                          <b><CallOut k={`cmp.unit.${k}.${sys}`}>{v.value}</CallOut></b>
                          {v.sub != null && <small><T k={`bc.cmp.unit.${k}.${sys}.sub`} d={v.sub} /></small>}
                        </div>
                      );
                    })}
                  </div>
                  <span className="bc-unit-f"><T k={`bc.cmp.unit.${k}.freq`} d={freq} /></span>
                </div>
              ))}
            </div>
          </div>
        </B>
        <B id="costs" label="Costs, both systems">
          <div className="relative group/view">
            {editable && (
              <ViewSwitch
                field="bcCompareCosts"
                position="absolute right-0 -top-1"
                label="Costs shown as"
                options={[['cards', 'Cards'], ['table', 'Table']] as const}
                value={cardsView ? 'cards' : 'table'}
                onChange={(v) => setLayout((l) => ({ ...l, bcCompareCosts: v === 'table' ? 'table' : undefined }))}
              />
            )}
            <p className="bc-eyebrow bc-gray"><T k="bc.cmp.costs" d="Costs" /></p>
            {cardsView ? (
              // One card per system: the monthly cost up top, then the same rows on each.
              <div className={`bc-cmpc-pair ${cmpShown.length === 1 ? 'bc-cmpc-one' : ''}`}>
                {cmpShown.map((sys) => {
                  const c = cmp[sys];
                  const rowsDef: Array<[string, React.ReactNode, React.ReactNode, React.ReactNode]> = [
                    ['install', <T key="l" k="bc.cmp.install" d="Installation" />, <T key="s" k="bc.inv.oneTime" d="One-time" />, money(c.oneTime)],
                    ['monthly', <T key="l" k="bc.cmp.monthly" d="Monthly subscription" />, ecPerRoom ? <T key="s" k="bc.cmp.monthlyQty" d="{beds} rooms{areas}" v={{ beds: count(cmpBeds), areas: cmpAreas ? ` + ${count(cmpAreas)} areas` : '' }} /> : <T key="s" k="bc.cmp.monthlyQtyDev" d="{devices} devices" v={{ devices: count(cmpDevices) }} />, `${exact(c.rate)} / ${ecUnitWord} / mo`],
                    ['y1', <T key="l" k="bc.cmp.year1" d="Total Year 1 Investment" />, <T key="s" k="bc.cmp.year1Short" d="One-time + first 12 months" />, money(c.y1)],
                    ['term', <T key="l" k="bc.cmp.term" d="Over the {term}-month term" v={{ term: String(term) }} />, null, money(c.termTotal)],
                  ];
                  return (
                    <div key={sys} className={`bc-cmpc bc-cmpc-${sys} ${editable ? 'group/cmpc relative' : ''}`}>
                      {editable && cmpShown.length > 1 && (
                        <div data-edit-ui className="no-print bc-cmpc-ctl opacity-0 group-hover/cmpc:opacity-100 focus-within:opacity-100 transition-opacity motion-reduce:transition-none">
                          <button type="button" onClick={swapSys} title="Swap the two systems" aria-label={`Move ${SYS_NAME[sys]} ${cmpShown[0] === sys ? 'right' : 'left'}`}>{cmpShown[0] === sys ? '→' : '←'}</button>
                          <button type="button" onClick={() => removeSys(sys)} title={`Remove ${SYS_NAME[sys]} (you can add it back)`} aria-label={`Remove ${SYS_NAME[sys]}`}>✕</button>
                        </div>
                      )}
                      <div className="bc-cmpc-hd">{sysHead(sys)}</div>
                      <div className="bc-cmpc-hero">
                        <span className="bc-cmpc-lbl"><T k="bc.cmp.heroLbl" d="Monthly cost after the pilot" /></span>
                        <b><CallOut k={`cmp.${sys}.hero`}>{money(c.monthly)} / mo</CallOut></b>
                      </div>
                      {rowsDef
                        .filter(([k]) => !cmpRowHidden(k))
                        .map(([k, label, sub, value]) => (
                          <div key={k} className={`bc-cmpc-row ${editable ? 'group/row relative' : ''}`}>
                            {editable && (
                              <button
                                type="button"
                                data-edit-ui
                                className="no-print absolute -left-2 top-1/2 -translate-y-1/2 hidden group-hover/row:flex items-center justify-center w-3.5 h-3.5 rounded-full bg-teton-near-black text-white shadow text-[10px] leading-none"
                                title="Remove this row (from both systems)"
                                aria-label="Remove this row"
                                onClick={(e) => removeCmpRow(k, ((e.currentTarget.parentElement?.querySelector('.bc-cmpc-name') as HTMLElement | null)?.innerText ?? k).split('\n')[0])}
                              >
                                −
                              </button>
                            )}
                            <span className="bc-cmpc-name">
                              {label}
                              {sub && <small>{sub}</small>}
                            </span>
                            <b><CallOut k={`cmp.${sys}.${k}`}>{value}</CallOut></b>
                          </div>
                        ))}
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="bc-card bc-tbl bc-cmp-tbl">
                <RTable>
                  <thead>
                    <tr>
                      <th>{cmpQtyText}</th>
                      {(['ble', 'inov'] as const).map((sys) => (
                        <th key={sys} className={`bc-r bc-cmp-${sys}`}>{sysHead(sys)}</th>
                      ))}
                    </tr>
                  </thead>
                  <RTbody id="cmpcost" name="Costs, both systems">
                    <tr key="install">
                      <td className="bc-m"><T k="bc.cmp.install" d="Installation" /><small><T k="bc.inv.oneTime" d="One-time" /></small></td>
                      {(['ble', 'inov'] as const).map((sys) => (
                        <td key={sys} className={`bc-r bc-big bc-cmp-${sys}`}><CallOut k={`cmp.${sys}.install`}>{money(cmp[sys].oneTime)}</CallOut><small>{exact(Number(draft.commercial.ecallInstallRate) || 0)} per bed</small></td>
                      ))}
                    </tr>
                    <tr key="monthly">
                      <td className="bc-m">
                        <T k="bc.cmp.monthly" d="Monthly subscription" />
                        <small><T k="bc.inv.monthlySub" d={anyPilot ? 'After the {pilot}-month pilot' : 'Billed monthly'} v={{ pilot: String(inputs.schedule.pilotLengthMonths) }} /></small>
                      </td>
                      {(['ble', 'inov'] as const).map((sys) => (
                        <td key={sys} className={`bc-r bc-big bc-cmp-${sys}`}><CallOut k={`cmp.${sys}.monthlyTotal`}>{`${money(cmp[sys].monthly)} / mo`}</CallOut><small>{exact(cmp[sys].rate)} per bed</small></td>
                      ))}
                    </tr>
                    <tr key="y1" className="bc-tot">
                      <td className="bc-m"><T k="bc.cmp.year1" d="Total Year 1 Investment" /></td>
                      {(['ble', 'inov'] as const).map((sys) => (
                        <td key={sys} className={`bc-r bc-big bc-cmp-${sys}`}><CallOut k={`cmp.${sys}.y1`}>{money(cmp[sys].y1)}</CallOut></td>
                      ))}
                    </tr>
                    <tr key="term">
                      <td className="bc-m"><T k="bc.cmp.term" d="Over the {term}-month term" v={{ term: String(term) }} /></td>
                      {(['ble', 'inov'] as const).map((sys) => (
                        <td key={sys} className={`bc-r bc-big bc-cmp-${sys}`}><CallOut k={`cmp.${sys}.term`}>{money(cmp[sys].termTotal)}</CallOut></td>
                      ))}
                    </tr>
                  </RTbody>
                </RTable>
              </div>
            )}
          </div>
        </B>
        <B id="communities" label="Communities" onAdd={addCommunity?.(false)} addLabel="Add a community">
          <p className="bc-eyebrow bc-gray"><T k="bc.scope.where" d={draft.communities.length === 1 ? 'The community' : 'By community'} /></p>
          <div className="bc-card bc-tbl bc-cmp-tbl">
            <table>
              <thead>
                <tr>
                  <th rowSpan={2}>Community</th>
                  <th rowSpan={2} className="bc-r">AL beds</th>
                  <th rowSpan={2} className="bc-r">MC beds</th>
                  <th rowSpan={2} className="bc-r">Devices</th>
                  {cmpShown.map((sys) => (
                    <th key={sys} className={`bc-cmp-grp bc-cmp-${sys}`}>{sysHead(sys)}</th>
                  ))}
                </tr>
                <tr>
                  {cmpShown.map((sys) => (
                    <th key={sys} className={`bc-r bc-cmp-${sys}`}>Total cost</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {draft.communities.map((dc, i) => {
                  const b = bedsOf(dc);
                  return (
                    <tr key={dc.id}>
                      <td className="bc-m">
                        <CommunityName index={i}>{d.perCommunity[i].name}</CommunityName>
                        <span className="bc-csub">{d.perCommunity[i].detail && <small>{d.perCommunity[i].detail}</small>}</span>
                      </td>
                      <td className="bc-r">{count(b.al)}</td>
                      <td className="bc-r">{count(b.mc)}</td>
                      <td className="bc-r">{pendBy[i].total ? count(pendBy[i].total) : '–'}</td>
                      {cmpShown.map((sys) => (
                        <td key={sys} className={`bc-r bc-big bc-cmp-${sys}`}>
                          {money(cmp[sys].per[i]?.monthly ?? 0)} / mo
                          <small>{money(cmp[sys].per[i]?.oneTime ?? 0)} one-time</small>
                        </td>
                      ))}
                    </tr>
                  );
                })}
                {draft.communities.length > 1 && (
                  <tr className="bc-tot">
                    <td className="bc-m">{`${draft.communities.length} communities`}</td>
                    <td className="bc-r">{count(sum(draft.communities.map((c) => bedsOf(c).al)))}</td>
                    <td className="bc-r">{count(sum(draft.communities.map((c) => bedsOf(c).mc)))}</td>
                    <td className="bc-r">{count(devTotal)}</td>
                    {cmpShown.map((sys) => (
                      <td key={sys} className={`bc-r bc-big bc-cmp-${sys}`}>
                        {money(cmp[sys].monthly)} / mo
                        <small>{money(cmp[sys].oneTime)} one-time</small>
                      </td>
                    ))}
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </B>
        {ecDashBlock()}
      </Blocks>
    );
    defs.scope = (no) => (
      <Page key="scope" no={no} crumb={<T k="bc.crumb" d="{customer} · Proposal" v={vars} />}>
        <p className="bc-eyebrow"><T k="bc.scope.eyebrow" d="The investment" /></p>
        {capexShown ? (
          <>
            <h1 className="bc-h1">
              <T k="bc.scope.title.capex" d="Post-Pilot Overview" />
            </h1>
            <p className="bc-lede">
              <T k="bc.scope.lede.capex" d="Cost breakdown of Teton post-pilot" mix />
            </p>
          </>
        ) : (
          <>
            <h1 className="bc-h1">
              <T k="bc.scope.title.opex" d="Post-Pilot Overview" />
            </h1>
            <p className="bc-lede">
              {compareOn ? (
                <T k="bc.scope.lede.compare" d="Two ways to run Teton E-Call. The rooms, devices and app are the same; the network underneath differs." />
              ) : (
                <T k="bc.scope.lede.opex" d="Cost breakdown of Teton post-pilot" mix />
              )}
            </p>
          </>
        )}
        {capexShown ? (() => {
          // E-Call devices: one row and card, or one per type (named from each type's price book item).
          const invDevices = !!layout.bcInvDevices && (capex.ecallDevices ?? 0) > 0;
          const invCards = capexUnitCards(capex, draft, { splitDevices: invDevices && !!layout.bcInvDevCards });
          return (
          <Blocks page="scope-capex">
            <B id="overview" label="Overview">
            <div className="relative group/view">
              {editable && (
                <ViewSwitch
                field="bcInvCards"
                  position="absolute right-0 -top-1"
                  label="Overview cards"
                  options={[['overview', 'Overview'], ['units', 'Unit prices']] as const}
                  value={layout.bcInvCards ?? 'overview'}
                  onChange={(v) => setLayout((l) => ({ ...l, bcInvCards: v === 'units' ? 'units' : undefined }))}
                />
              )}
              {layout.bcInvCards === 'units' ? (
                <>
                  <p className="bc-eyebrow bc-gray"><T k="bc.scope.unitPrices" d="Unit prices" /></p>
                  <div className={`bc-unit-cards ${invCards.length === 4 ? 'bc-unit-cards-4' : ''}`}>
                    {invCards.map((u) => (
                      <div className="bc-dark" key={u.k}>
                        <span className="bc-unit-k"><T k={`bc.unit.${u.k}`} d={u.name} /></span>
                        <b><CallOut k={`bc.unit.${u.k}`}><V k={`bc.unit.${u.k}.value`} label={`${u.name} unit price`}>{u.text ?? perUnitText({ minPer: u.min, maxPer: u.max }, (n) => money(n, { cents: !Number.isInteger(n) }))}</V></CallOut></b>
                        <span className="bc-unit-f"><T k={`bc.unit.${u.k}.freq`} d={u.freq} /></span>
                        <span className="bc-unit-e"><T k={`bc.unit.${u.k}.desc`} d={u.desc} mix /></span>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
              <>
              <p className="bc-eyebrow bc-gray"><T k="bc.scope.overview" d="Overview" /></p>
              <div className="bc-two bc-three-compact bc-stat-inline">
                <Stat value={<V k="capex.share.value" label="Share of the cost that is capitalized">{Math.round(capex.equipmentShare * 100)}%</V>}>
                  <T k="bc.overview.capitalized" d="of the total cost is capitalized & treated as a capital expenditure" />
                </Stat>
                <Stat value={<V k="capex.perUnit.value" label="Total cost per unit">{money(capex.beds ? capex.ownershipTotal / capex.beds : 0)}</V>}>
                  <T k="bc.overview.perUnit" d="Total Cost per Unit ({years}-year cost of ownership ÷ {units} units)" v={{ years: String(capex.ownershipMonths / 12), units: count(capex.beds) }} />
                </Stat>
              </div>
              </>
              )}
            </div>
            </B>
            <B
              id="costs"
              label="Equipment purchase"
              view={
                editable && (capex.ecallDevices ?? 0) > 0 ? (
                  <>
                    <ViewSwitch field="bcInvDevices" position="relative mx-0.5" hover="!opacity-100" label="E-Call devices" options={[['one', 'One row'], ['each', 'Each type']] as const} value={invDevices ? 'each' : 'one'} onChange={(v) => setLayout((l) => ({ ...l, bcInvDevices: v === 'each' ? true : undefined }))} />
                    {invDevices && <ViewSwitch field="bcInvDevCards" position="relative mx-0.5" hover="!opacity-100" label="Unit price cards" options={[['one', 'One device card'], ['each', 'A card per type']] as const} value={layout.bcInvDevCards ? 'each' : 'one'} onChange={(v) => setLayout((l) => ({ ...l, bcInvDevCards: v === 'each' ? true : undefined }))} />}
                  </>
                ) : null
              }
            >
            <div className="bc-card bc-tbl bc-hrs bc-inv">
              <RTable>
                <RTbody id="inv" name="The investment">
                  <tr className="bc-inv-scope">
                    <td className="bc-m"><T k="bc.scope.scope" d="Scope" /></td>
                    <td colSpan={3}><ScopePills ecall={anyEcall} monitoring={anyMonitoring} /></td>
                  </tr>
                  <tr className="bc-inv-head" data-fixed>
                    <th><T k="bc.inv.item" d="Item" /></th>
                    <th><T k="bc.inv.unitPrice" d="Unit price" /></th>
                    <th><T k="bc.inv.quantity" d="Quantity" /></th>
                    <th className="bc-hl"><T k="bc.inv.total" d="Total" /></th>
                  </tr>
                  {grossBaseRows(capex).map((r) => {
                    const takeover = r.key === 'ecallonly' && capex.communities.some((c) => c.parts?.some((p) => !p.monitoring && p.takeover));
                    return (
                    <tr key={r.key}>
                      <td className="bc-m">
                        <T k={`bc.capex.base.${r.key}.v3`} d={r.key === 'ecallonly' ? (takeover ? dn(SKU.capexEcallTakeover, 'Inovonics takeover') : dn(inov ? SKU.capexEcallInstallInovonics : SKU.capexEcallInstallBle, 'E-Call infrastructure & installation')) : r.key === 'none' ? dn(SKU.capexBase, 'Base packages') : dn(r.key === 'inovonics' ? SKU.capexBaseInovonics : SKU.capexBaseBle, 'Base packages + E-Call')} />
                        <small>
                          <T
                            k={`bc.capex.base.${r.key}.desc.v3`}
                            d={r.key === 'ecallonly' ? (takeover ? 'One-time · the Inovonics system already in the building' : `One-time · ${inov ? 'Inovonics' : 'Bluetooth'} E-Call network and installation, ${count(r.units)} E-Call beds`) : r.key === 'none' ? 'One-time · Edge unit + sensor, installed' : r.key === 'ble' ? 'One-time · Edge unit + sensor, installed, with a wearable and a wall button' : 'One-time · Edge unit + sensor, installed, with an Inovonics pendant and pull-cord'}
                          />
                        </small>
                      </td>
                      <td>{perUnitText(r, (n) => money(n))} per {r.key === 'ecallonly' ? 'bed' : 'room'}, one-time</td>
                      <td>{count(r.units)}</td>
                      <td className="bc-hl bc-big"><V k={`capex.base.${r.key}.value`} label="Base packages amount">{money(r.total)}</V></td>
                    </tr>
                    );
                  })}
                  {grossSensorRow(capex) && (() => {
                    const r = grossSensorRow(capex)!;
                    return (
                      <tr>
                        <td className="bc-m"><T k="bc.sensors" d={dn(SKU.capexSensor, 'Additional Sensors')} /><small><T k="bc.inv.oneTime" d="One-time" /></small></td>
                        <td>{perUnitText(r, (n) => money(n))} per sensor, one-time</td>
                        <td>{count(r.units)}</td>
                        <td className="bc-hl bc-big"><V k="capex.sensors.value" label="Additional sensors amount">{money(r.total)}</V></td>
                      </tr>
                    );
                  })()}
                  {(capex.items ?? []).filter((x) => x.billing !== 'monthly').map((x) => (
                    <tr key={x.sku}>
                      <td className="bc-m"><T k={`bc.capex.item.${x.sku}`} d={dn(x.sku, x.name)} /><small>{x.billing === 'years' ? <T k={`bc.capex.item.${x.sku}.desc`} d="One-time, then every {years} years" v={{ years: String(x.everyYears ?? 1) }} /> : <T k="bc.inv.oneTime" d="One-time" />}</small></td>
                      <td>{money(x.perUnit, { cents: !Number.isInteger(x.perUnit) })} each</td>
                      <td>{count(x.qty)}</td>
                      <td className="bc-hl bc-big"><V k={`capex.item.${x.sku}.value`} label={`${x.name} amount`}>{money(x.total)}</V></td>
                    </tr>
                  ))}
                  {invDevices && capexDeviceRows(capex).map((r) => (
                    <tr key={`dev-${r.t}`}>
                      <td className="bc-m"><T k={`bc.capex.dev.${r.t}`} d={dn(deviceSkus(draft.commercial.ecall)[r.t], r.t === 'wear' ? (inov ? 'Pendants' : 'Wearables') : inov ? 'Pull-cords' : 'Wall buttons')} /><small><T k={`bc.capex.dev.${r.t}.note`} d={r.t === 'wear' ? 'One-time · worn by residents' : 'One-time · in rooms and common areas'} /></small></td>
                      <td>{perUnitText({ minPer: r.min, maxPer: r.max }, (n) => money(n))} each</td>
                      <td>{count(r.qty)}</td>
                      <td className="bc-hl bc-big"><V k={`capex.dev.${r.t}.value`} label="E-Call devices amount">{money(r.total)}</V></td>
                    </tr>
                  ))}
                  {!invDevices && (capex.ecallDevices ?? 0) > 0 && (
                    <tr>
                      <td className="bc-m"><T k="bc.capex.ecallDevices" d={dn(SKU.capexEcallDevice, 'E-Call devices')} /><small><T k="bc.capex.ecallDevicesNote" d={`${ecallDeviceNote(capex, draft.commercial.ecall, money)} · one-time`} /></small></td>
                      <td>{capex.ecallDeviceSplit ? perUnitText({ minPer: Math.min(...[capex.ecallDeviceSplit.wear ? capex.ecallDeviceSplit.wearPrice : Infinity, capex.ecallDeviceSplit.wall ? capex.ecallDeviceSplit.wallPrice : Infinity]), maxPer: Math.max(capex.ecallDeviceSplit.wear ? capex.ecallDeviceSplit.wearPrice : 0, capex.ecallDeviceSplit.wall ? capex.ecallDeviceSplit.wallPrice : 0) }, (n) => money(n)) : money(Math.max(0, Number(capex.pricing.ecallDevice) || 0))} each</td>
                      <td>{count(capex.ecallDevices ?? 0)}</td>
                      <td className="bc-hl bc-big"><V k="capex.ecallDevices.value" label="E-Call devices amount">{money(capex.ecallDeviceCost ?? 0)}</V></td>
                    </tr>
                  )}
                  <tr className="bc-tot">
                    <td className="bc-m"><T k="capex.price" d="One-time equipment cost" /><small><T k="bc.capex.equipmentNote" d="Paid at install. No separate installation charge and no license fee." /></small></td>
                    <td />
                    <td />
                    <td className="bc-hl bc-big"><V k="capex.price.value" label="One-time equipment cost">{money(capex.equipment)}</V></td>
                  </tr>
                  {capexSoftwareRows(capex, draft, money).map((sw) => (
                    <tr key={sw.k}>
                      <td className="bc-m"><T k={sw.k === 'software' ? 'bc.capex.software' : 'bc.capex.ecsoftware'} d={sw.name} /><small>{capex.softwareBilling === 'upfront' ? <T k="bc.inv.paidUpfront" d="Paid upfront" /> : <T k="bc.inv.billedMonthly" d="Billed monthly" />}</small></td>
                      <td>{sw.unit}</td>
                      <td>{count(capex.ownershipMonths)} Months</td>
                      <td className="bc-hl bc-big">{capex.softwareBilling === 'upfront' ? <V k={`capex.${sw.k}Upfront.value`} label={`${sw.name}, upfront`}>{money(sw.amount)}</V> : <V k={`capex.${sw.k}.value`} label={`${sw.name} per month`}>{money(sw.amount)} / mo</V>}</td>
                    </tr>
                  ))}
                  {(capex.items ?? []).filter((x) => x.billing === 'monthly').map((x) => (
                    <tr key={x.sku}>
                      <td className="bc-m"><T k={`bc.capex.item.${x.sku}`} d={dn(x.sku, x.name)} /><small><T k="bc.inv.billedMonthly" d="Billed monthly" /></small></td>
                      <td>{money(x.perUnit, { cents: !Number.isInteger(x.perUnit) })} each, per month</td>
                      <td>{count(x.qty)}</td>
                      <td className="bc-hl bc-big"><V k={`capex.item.${x.sku}.value`} label={`${x.name} per month`}>{money(x.total)} / mo</V></td>
                    </tr>
                  ))}
                  {capex.renewals > 0 && (
                    <tr>
                      <td className="bc-m"><T k="capex.renewals" d={dn(inov ? SKU.capexInovonicsRenewal : SKU.capexBleRenewal, 'E-Call renewals')} /><small><T k="bc.capex.renewalsNote" d="Renewals that fall within the {years} years." v={{ years: String(capex.ownershipMonths / 12) }} /></small></td>
                      <td />
                      <td />
                      <td className="bc-hl bc-big"><V k="capex.renewals.value" label="E-Call renewals amount">{money(capex.renewals)}</V></td>
                    </tr>
                  )}
                  {(capex.itemsRenewals ?? 0) > 0 && (
                    <tr>
                      <td className="bc-m"><T k="capex.itemRenewals" d="Item renewals" /><small><T k="bc.capex.renewalsNote" d="Renewals that fall within the {years} years." v={{ years: String(capex.ownershipMonths / 12) }} /></small></td>
                      <td />
                      <td />
                      <td className="bc-hl bc-big"><V k="capex.itemRenewals.value" label="Item renewals amount">{money(capex.itemsRenewals ?? 0)}</V></td>
                    </tr>
                  )}
                  {(capex.pilotFees ?? 0) > 0 && (
                    <tr>
                      <td className="bc-m"><T k="capex.pilotFees" d="Pilot fees" /><small><T k="bc.capex.pilotFeesNote" d="Billed at pilot communities during the pilot, before the purchase." /></small></td>
                      <td />
                      <td />
                      <td className="bc-hl bc-big"><V k="capex.pilotFees.value" label="Pilot fees amount">{money(capex.pilotFees ?? 0)}</V></td>
                    </tr>
                  )}
                  <tr className="bc-tot">
                    <td className="bc-m">
                      <T k="bc.capex.ownership" d="{years}-year cost of ownership" v={{ years: capex.ownershipMonths === 48 ? 'Four' : String(capex.ownershipMonths / 12) }} />
                      <small><T k="bc.capex.ownershipNote" d="Equipment plus software over the hardware’s useful life." /></small>
                    </td>
                    <td />
                    <td />
                    <td className="bc-hl bc-big"><V k="capex.ownership.value" label="Cost of ownership">{money(capex.ownershipTotal)}</V></td>
                  </tr>
                  {finish.concealed && (
                    <tr>
                      <td className="bc-m"><T k="bc.finish" d="Concealed finish" /><small><T k="bc.inv.finish.sub" d="Optional · after the {credit} standard credit. Pending site survey." v={{ credit: money(finish.credit) }} /></small></td>
                      <td>{rangeText(finish.netLow, finish.netHigh, money)} per room, one-time</td>
                      <td>{count(finish.rooms)}</td>
                      <td className="bc-hl bc-big"><V k="finish.total.value" label="Concealed installation total"><span className="bc-range">{finish.totalLow === finish.totalHigh ? money(finish.totalLow) : `${money(finish.totalLow)}–${money(finish.totalHigh)}`}</span></V></td>
                    </tr>
                  )}
                </RTbody>
              </RTable>
            </div>
            {(conversionCreditOf(capex) > 0 || sensorConversionCreditOf(capex) > 0) && (
              <p className="bc-note bc-conv-note">
                {sensorCreditDiffers(capex) ? (
                  <T k="bc.inv.conversionNote2" d="Unit prices are after a {credit} conversion credit on each base package{sensors} at pilot communities." v={conversionNoteParts(capex, (n) => money(n))} />
                ) : (
                  <T k="bc.inv.conversionNote" d="Unit prices are after a {credit} conversion credit on each base package and additional sensor at pilot communities." v={{ credit: money(conversionCreditOf(capex)) }} />
                )}
              </p>
            )}
            {draft.presentation === 'both' && (
              <p className="bc-note">
                <T k="bc.scope.orSubscription" d="Or by subscription: {oneTime} one-time installation, then {monthly} a month, {total} over the {term}-month service term." v={{ oneTime: money(d.oneTime), monthly: money(d.serviceMonthly), total: money(d.termTotal), term: String(term) }} />
              </p>
            )}
            </B>
            <B id="communities" label="Communities" onAdd={addCommunity?.(false)} addLabel="Add a community">
              {communityTable(
                (i) =>
                  capex.softwareBilling === 'upfront'
                    ? { main: money(capex.communities[i]?.equipment ?? 0), sub: `(+ ${money(capex.communities[i]?.softwareUpfront ?? 0)} software)`, side: { v: money(capex.communities[i]?.softwareUpfront ?? 0), l: 'software, upfront' } }
                    : { main: money(capex.communities[i]?.equipment ?? 0), sub: `(${money(capex.communities[i]?.softwareMonthly ?? 0)} / mo)`, side: { v: `${money(capex.communities[i]?.softwareMonthly ?? 0)} / mo`, l: 'software' } },
                capex.softwareBilling === 'upfront'
                  ? { main: money(capex.equipment), sub: `(+ ${money(capex.softwareUpfront ?? 0)} software)`, side: { v: money(capex.softwareUpfront ?? 0), l: 'software, upfront' } }
                  : { main: money(capex.equipment), sub: `(${money(capex.softwareMonthly)} / mo)`, side: { v: `${money(capex.softwareMonthly)} / mo`, l: 'software' } },
                { id: 'commcx' },
              )}
            </B>
            {ecDashBlock()}
          </Blocks>
          );
        })() : compareOn ? (
          compareBlocks()
        ) : (
          <Blocks page="scope">
            <B id="overview" label="Overview">
            <div className="relative group/view">
            {editable && (
              <div className="absolute right-0 -top-1 z-[5] flex flex-wrap justify-end gap-1.5">
                {layout.bcOpexCards !== 'overview' && invUnitDiscount && (
                  <ViewSwitch
                    field="bcUnitDisc"
                    position="relative"
                    label="Prices"
                    options={[['actual', 'Prices: Actual'], ['disc', 'Show discount']] as const}
                    value={layout.bcUnitDisc ? 'disc' : 'actual'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcUnitDisc: v === 'disc' ? true : undefined }))}
                  />
                )}
                <ViewSwitch
                  field="bcOpexCards"
                  position="relative"
                  label="Overview cards"
                  options={[['overview', 'Overview'], ['units', 'Unit prices']] as const}
                  value={layout.bcOpexCards ?? 'units'}
                  onChange={(v) => setLayout((l) => ({ ...l, bcOpexCards: v === 'overview' ? 'overview' : undefined }))}
                />
              </div>
            )}
            {layout.bcOpexCards !== 'overview' ? (
              <>
                <p className="bc-eyebrow bc-gray"><T k="bc.scope.unitPrices" d="Unit prices" /></p>
                <div className="bc-unit-cards">
                  {(() => {
                    const card = (k: string, name: string, price: React.ReactNode, freq: string, desc: string, v?: Record<string, string>) => (
                      <div className="bc-dark" key={k}>
                        <span className="bc-unit-k"><T k={`bc.opunit.${k}`} d={name} /></span>
                        <b><CallOut k={`unit.${k}`}>{price}</CallOut></b>
                        <span className="bc-unit-f"><T k={`bc.opunit.${k}.freq`} d={freq} /></span>
                        <span className="bc-unit-e"><T k={`bc.opunit.${k}.desc`} d={desc} v={v} mix /></span>
                      </div>
                    );
                    // The products in scope, by name.
                    const products = [...(anyMonitoring ? [familyName(draft, 'mon')] : []), ...(anyEcall ? [familyName(draft, 'ecall')] : [])].join(' and ');
                    const k = draft.commercial;
                    return [
                      card('recurring', 'Recurring Costs', <V k="bc.overview.perBed.value" label="Total cost per bed per month">{perBedMonthly}</V>, 'per bed · per month', 'Monthly Costs for {products}', { products }),
                      ...(anyMonitoring
                        ? [
                            <UnitCard key="install" k="bc.opunit.install" ck="unit.install" name={cn(SKU.install, 'Installation')} figure="Installation per bed" price={invUnit.install} freq="per bed · one-time" desc="Edge unit and a sensor for each resident, installed in each resident room" showDiscount={!!layout.bcUnitDisc} />,
                            <UnitCard key="sensors" k="bc.opunit.sensors" ck="unit.sensors" name={cn(SKU.sensor, 'Additional Sensors')} figure="Price per additional sensor" price={invUnit.sensors} freq="per sensor · one-time" desc="For rooms that need more sensors than residents (multiple bedrooms, living areas)" showDiscount={!!layout.bcUnitDisc} />,
                          ]
                        : [
                            // E-Call only: its installation, and devices beyond what each bed's price covers.
                            <UnitCard key="ecinstall" k="bc.opunit.ecinstall" ck="unit.ecinstall" name="E-Call installation" figure="E-Call installation per bed" price={unitPriceOf(lines, (l) => l.description === 'E-Call installation', unitMoney, Number(k.ecallInstallRate) || 0)} freq="per bed · one-time" desc="E-Call set up and installed in each room" showDiscount={!!layout.bcUnitDisc} />,
                            <UnitCard key="ecdevices" k="bc.opunit.ecdevices" ck="unit.ecdevices" name={cn(wallSku, 'Additional E-Call devices')} figure="Price per additional E-Call device" price={unitPriceOf(lines, (l) => l.description.startsWith('Additional E-Call devices'), unitMoney, devicePricesOf(k).wall)} freq="each · one-time" desc={`Each bed's price covers a ${inov ? 'pendant and a pull-cord' : 'wearable and a wall button'}; more are charged once`} showDiscount={!!layout.bcUnitDisc} />,
                          ]),
                    ];
                  })()}
                </div>
              </>
            ) : (
            <>
            <p className="bc-eyebrow bc-gray"><T k="bc.scope.overview" d="Overview" /></p>
            <div className="bc-three bc-three-compact">
              <Stat value={<V k="scope.total.value" label="Total cost over the term">{money(d.termTotal)}</V>}>
                <T k="bc.overview.total" d="Total Cost Over {term}-month Term" v={{ term: String(term) }} />
              </Stat>
              <Stat value={<V k="bc.overview.perBed.value" label="Total cost per bed per month">{perBedMonthly}</V>}>
                <T k="bc.overview.perBed" d="Total Cost per Bed, Per Month" />
              </Stat>
              <Stat ck="bc.overview.term" value={<>{term} months</>}>
                <T k="bc.overview.term" d="Post-Pilot Term Length" />
              </Stat>
            </div>
            </>
            )}
            </div>
            </B>
            <B id="costs" label="Costs">
            {(() => {
              const ins = installColumns(postLines);
              const sen = sensorColumns(postLines);
              const ca = commonAreaColumns(postLines);
              const range = (a: number, b: number) => (a === b ? exact(a) : `${exact(a)}–${exact(b)}`);
              // Conversion credits: per unit, in red, with how many pilot units they cover; a dash when no pilot site gets one.
              const credit = (r: typeof ins, what: string) =>
                r.creditUnits > 0 ? (
                  <td className="bc-neg">
                    {`−${range(r.creditMin, r.creditMax)}`}
                    <small>{`on ${count(r.creditUnits)} pilot ${what}`}</small>
                  </td>
                ) : (
                  <td>–</td>
                );
              return (
                <>
                  <div className="bc-card bc-tbl bc-hrs bc-inv">
                    <RTable>
                      <RTbody id="opinv" name="The investment">
                        <tr className="bc-inv-scope">
                          <td className="bc-m"><T k="bc.scope.scope" d="Scope" /></td>
                          <td colSpan={4}><ScopePills ecall={anyEcall} monitoring={anyMonitoring} rates={{ monitoring: exact(draft.commercial.platformRate), ecall: exact(draft.commercial.ecallRate), ecallUnit: ecUnitWord }} /></td>
                        </tr>
                        <tr className="bc-inv-head" data-fixed>
                          <th><T k="bc.inv.item" d="Item" /></th>
                          <th><T k="bc.inv.unitPrice" d="Unit price" /></th>
                          <th><T k="bc.inv.quantity" d="Quantity" /></th>
                          <th><T k="bc.inv.convCredits" d="Conv. credits" /></th>
                          <th className="bc-hl"><T k="bc.inv.total" d="Total" /></th>
                        </tr>
                        <tr>
                          <td className="bc-m"><T k="bc.scope.install" d={dn(SKU.install, 'Installation')} /><small><T k="bc.inv.oneTime" d="One-time" /></small></td>
                          <td>{range(ins.minPer, ins.maxPer)} per bed, one-time</td>
                          <td>{count(ins.units)}</td>
                          {credit(ins, 'beds')}
                          <td className="bc-hl bc-big"><V k="scope.install.value" label="Installation amount">{money(ins.total)}</V></td>
                        </tr>
                        <tr>
                          <td className="bc-m"><T k="bc.sensors" d={dn(SKU.sensor, 'Additional Sensors')} /><small><T k="bc.inv.oneTime" d="One-time" /></small></td>
                          <td>{sen.units ? range(sen.minPer, sen.maxPer) : exact(draft.commercial.sensorPrice)} per sensor, one-time</td>
                          <td>{count(sen.units)}</td>
                          {credit(sen, 'sensors')}
                          <td className="bc-hl bc-big"><V k="scope.sensors.value" label="Additional sensors amount">{money(sen.total)}</V></td>
                        </tr>
                        {ca.units > 0 && (
                          <tr>
                            <td className="bc-m"><T k="bc.scope.caSetup" d={dn(SKU.commonAreaSetup, 'Common-area setup')} /><small><T k="bc.inv.oneTime" d="One-time" /></small></td>
                            <td>{range(ca.minPer, ca.maxPer)} per sensor, one-time</td>
                            <td>{count(ca.units)}</td>
                            {credit(ca, 'sensors')}
                            <td className="bc-hl bc-big"><V k="scope.caSetup.value" label="Common-area setup amount">{money(ca.total)}</V></td>
                          </tr>
                        )}
                        {(() => {
                          const dv = deviceColumns(postLines);
                          return dv.units > 0 ? (
                            <tr>
                              <td className="bc-m"><T k="bc.devices" d={dn(wallSku, 'Extra E-Call devices')} /><small><T k="bc.inv.oneTime" d="One-time" /></small></td>
                              <td>{range(dv.minPer, dv.maxPer)} per device, one-time</td>
                              <td>{count(dv.units)}</td>
                              {credit(dv, 'devices')}
                              <td className="bc-hl bc-big">{money(dv.total)}</td>
                            </tr>
                          ) : null;
                        })()}
                        {itemsOn(draft, 'subscription').filter((it) => it.spec.billing !== 'monthly').map((it) => {
                          const ls = postLines.filter((l) => l.sku === it.sku && l.billing === 'one_time');
                          const gross = ls.filter((l) => l.unitNet > 0);
                          const cr = ls.filter((l) => l.unitNet < 0);
                          if (!gross.length) return null;
                          const per = gross.map((l) => l.unitNet);
                          const units = gross.filter((l) => !l.description.endsWith('(renewal)')).reduce((t, l) => t + l.qty, 0);
                          const crUnits = cr.reduce((t, l) => t + l.qty, 0);
                          return (
                            <tr key={it.sku}>
                              <td className="bc-m"><T k={`bc.item.${it.sku}`} d={it.spec.name} /><small>{it.spec.billing === 'years' ? <T k={`bc.item.${it.sku}.freq`} d="One-time, then every {years} years" v={{ years: String(it.spec.everyYears ?? 1) }} /> : <T k="bc.inv.oneTime" d="One-time" />}</small></td>
                              <td>{range(Math.min(...per), Math.max(...per))} each</td>
                              <td>{count(units)}</td>
                              {crUnits > 0 ? <td className="bc-neg">{`−${exact(-cr[0].unitNet)}`}<small>{`on ${count(crUnits)} pilot units`}</small></td> : <td>–</td>}
                              <td className="bc-hl bc-big"><V k={`scope.item.${it.sku}.value`} label={`${it.spec.name} amount`}>{money(ls.reduce((t, l) => t + lineTotal(l), 0))}</V></td>
                            </tr>
                          );
                        })}
                        <tr>
                          <td className="bc-m">
                            <T k="bc.scope.subscription" d="Monthly Cost" />
                            <small><T k="bc.inv.monthlySub" d={anyPilot ? 'After the {pilot}-month pilot' : 'Billed monthly'} v={{ pilot: String(inputs.schedule.pilotLengthMonths) }} /></small>
                            {(() => {
                              // Items priced from their own details that bill monthly are in this figure: name them.
                              const its = itemsOn(draft, 'subscription').filter((it) => it.spec.billing === 'monthly');
                              return its.length ? <small><T k="bc.inv.monthlyItems" d="Includes {items}" v={{ items: its.map((it) => it.spec.name).join(', ') }} /></small> : null;
                            })()}
                          </td>
                          <td>{perBedMonthly} per bed, per month</td>
                          <td>{count(term)} Months</td>
                          <td>–</td>
                          <td className="bc-hl bc-big"><V k="scope.serviceMonthly.value" label="Monthly once in service amount">{money(d.serviceMonthly)} / mo</V></td>
                        </tr>
                        <tr className="bc-tot">
                          <td className="bc-m">
                            <T k="bc.scope.year1" d="Total Year 1 Investment" />
                            <small><T k="bc.scope.year1Note" d="{oneTime} one-time + {monthly} in monthly fees over the first 12 months." v={{ oneTime: money(y1OneTime), monthly: money(y1Monthly) }} /></small>
                          </td>
                          <td />
                          <td />
                          <td />
                          <td className="bc-hl bc-big"><V k="card.investment.value" label="Total Investment — Year 1 figure">{money(kp.totalInvestment12)}</V></td>
                        </tr>
                        {finish.concealed && (
                          <tr>
                            <td className="bc-m"><T k="bc.finish" d="Concealed finish" /><small><T k="bc.inv.finish.sub" d="Optional · after the {credit} standard credit. Pending site survey." v={{ credit: money(finish.credit) }} /></small></td>
                            <td>{rangeText(finish.netLow, finish.netHigh, money)} per room, one-time</td>
                            <td>{count(finish.rooms)}</td>
                            <td>–</td>
                            <td className="bc-hl bc-big"><V k="finish.total.value" label="Concealed installation total"><span className="bc-range">{finish.totalLow === finish.totalHigh ? money(finish.totalLow) : `${money(finish.totalLow)}–${money(finish.totalHigh)}`}</span></V></td>
                          </tr>
                        )}
                      </RTbody>
                    </RTable>
                  </div>
                  {(ins.creditUnits > 0 || sen.creditUnits > 0) && (
                    <p className="bc-note bc-conv-note">
                      <T k="bc.inv.convNote" d="Conversion Credits - If a community converts after the pilot, any additional sensor and installation credits applied during the pilot will be applied to the cost upon conversion." />
                    </p>
                  )}
                </>
              );
            })()}
            </B>
            <B id="communities" label="Communities" onAdd={addCommunity?.(false)} addLabel="Add a community">
              {communityTable(
                (i) => ({ main: `${money(d.perCommunity[i].monthly)} / mo`, sub: `(${money(d.perCommunity[i].oneTime)} one-time)`, side: { v: money(d.perCommunity[i].oneTime), l: 'one-time' } }),
                { main: `${money(d.serviceMonthly)} / mo`, sub: `(${money(d.oneTime)} one-time)`, side: { v: money(d.oneTime), l: 'one-time' } },
                { side: 'beside' },
              )}
            </B>
            {ecDashBlock()}
          </Blocks>
        )}
      </Page>
    );
  }

  // The asset value / fall risk callout under the returns table (single and Both pages), with its screen-only switches.
  // All four cases (added by the rep): the outcome cases side by side, as a table or cards; cases can be taken out.
  // Equipment purchase proposals cost them as a purchase (see CaseBasis); others as the subscription.
  const casesBasis: CaseBasis = (() => {
    if (draft.presentation !== 'capex') return { kind: 'subscription', annualCost: sel.annualRoi - kp.runRateAnnualNetBenefit };
    const yrs = capex.ownershipMonths / 12 || 1;
    const upfront = capex.softwareBilling === 'upfront';
    const items12 = (capex.itemsMonthly ?? 0) * 12;
    return {
      kind: 'capex',
      annualCost: capex.ownershipTotal / yrs,
      year1: capex.equipment + (upfront ? capex.softwareUpfront ?? 0 : capex.softwareMonthly * 12) + items12,
      running: (upfront ? (capex.softwareUpfront ?? 0) / yrs : capex.softwareMonthly * 12) + items12 + (capex.renewals + (capex.itemsRenewals ?? 0)) / yrs,
      occupied: totalOccupiedUnits(inputs),
      capRate: inputs.valuation.capRate,
    };
  })();
  const casesBlock = () =>
    layout.bcCases ? (
      <B
        id="cases"
        label="All four cases"
        onRemove={() => setLayout((l) => ({ ...l, bcCases: undefined, bcCasesView: undefined, bcCasesHide: undefined }))}
        view={
          editable ? (
            <>
              <ViewSwitch
                field="bcCasesView"
                position="relative mx-0.5"
                hover="!opacity-100"
                label="Cases shown as"
                options={[['table', 'Table'], ['cards', 'Cards']] as const}
                value={layout.bcCasesView === 'cards' ? 'cards' : 'table'}
                onChange={(v) => setLayout((l) => ({ ...l, bcCasesView: v === 'cards' ? 'cards' : undefined }))}
              />
              {(layout.bcCasesHide ?? []).map((rc) => (
                <button
                  key={rc}
                  type="button"
                  className="mx-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold hover:bg-white/15"
                  title={`Put ${CASE_LABEL[rc]} back`}
                  onClick={() => setLayout((l) => ({ ...l, bcCasesHide: (l.bcCasesHide ?? []).filter((x) => x !== rc).length ? (l.bcCasesHide ?? []).filter((x) => x !== rc) : undefined }))}
                >
                  + {CASE_LABEL[rc]}
                </button>
              ))}
            </>
          ) : null
        }
      >
        <p className="bc-eyebrow bc-gray"><T k="bc.cases.eyebrow" d="If outcomes land higher or lower" /></p>
        <FourCases
          outputs={outputs}
          capRate={capRate}
          cards={layout.bcCasesView === 'cards'}
          hidden={layout.bcCasesHide ?? []}
          basis={casesBasis}
          editable={editable}
          onHide={(rc) => setLayout((l) => ({ ...l, bcCasesHide: [...(l.bcCasesHide ?? []).filter((x) => x !== rc), rc] }))}
        />
      </B>
    ) : null;
  const roiCallout = () => (
        <div className="relative group/view">
          {editable && (
            // Screen only: asset value (default) or fall risk; saved with the proposal.
            <div className="no-print absolute right-3 top-3 z-[5] flex gap-1.5">
              <ViewSwitch
                field="bcRoiCallout"
                position="relative"
                label="Callout"
                options={[['asset', 'Asset Value'], ['fall', 'Fall Risk']] as const}
                value={layout.bcRoiCallout ?? 'asset'}
                onChange={(v) => setLayout((l) => ({ ...l, bcRoiCallout: v === 'fall' ? 'fall' : undefined }))}
              />
              <ViewSwitch
                field="bcRoiQuote"
                position="relative"
                label="Quote"
                options={[['off', 'No quote'], ['on', 'Quote']] as const}
                value={layout.bcRoiQuote ? 'on' : 'off'}
                onChange={(v) => setLayout((l) => ({ ...l, bcRoiQuote: v === 'on' ? true : undefined }))}
              />
            </div>
          )}
          {layout.bcRoiCallout === 'fall' ? (
            <div className="bc-fall">
              <div className="bc-fall-head">
                <span className="bc-chip"><T k="bc.roi.fall.chip" d="Decreased fall risk exposure" /></span>
                <p><T k="bc.roi.fall.lead" d="Falls are 41.0% of closed professional liability claims in aging services, the largest single category. Sagora Senior Living has seen:" /></p>
              </div>
              <div className="bc-fall-three">
                <div>
                  <b><T k="bc.roi.fall.v1" d="72.5%" /></b>
                  <span><T k="bc.roi.fall.l1" d="lower fall rate" /></span>
                </div>
                <div>
                  <b><T k="bc.roi.fall.v2" d="94%" /></b>
                  <span><T k="bc.roi.fall.l2" d="faster response to a fall" /></span>
                </div>
                <div>
                  <b><T k="bc.roi.fall.v3" d="88%" /></b>
                  <span><T k="bc.roi.fall.l3" d="less time on the floor" /></span>
                </div>
              </div>
              {layout.bcRoiQuote && (
                <div className="bc-quote">
                  <span className="bc-quote-mark" aria-hidden="true">“</span>
                  <div>
                    <p><T k="bc.roi.quote.text" d="We’re seeing real quality-of-life changes. It’s not just fall prevention. These tools give us the ability to help residents live longer and stay in the community longer, and they actually make our jobs easier once you start using them." /></p>
                    <div className="bc-quote-who">
                      <span className="bc-quote-av"><T k="bc.roi.quote.initials" d="MC" /></span>
                      <span>
                        <b><T k="bc.roi.quote.name" d="Michelle Cortez" /></b>
                        <small><T k="bc.roi.quote.title" d="Resident Services Director, Bristol Park at Cleburne" /></small>
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className={`bc-callout ${layout.bcRoiQuote ? 'bc-callout-q' : ''}`}>
              <div className="bc-callout-row">
              <b><CallOut k="roi.outcome.valuation.value"><V k="roi.outcome.valuation.value" label="Asset Value Impact figure">{money(sel.valuationImpact, { compact: true })}</V></CallOut></b>
                <div>
                  <span className="bc-chip"><T k="bc.roi.chip" d="Asset value · {capRate} cap" v={vars} /></span>
                  <p><T k="bc.roi.callout" d="of asset value from {noi} a year of added net operating income, capitalized once at a {capRate} cap rate: the figure an owner or REIT partner sees on the community’s valuation." v={{ ...vars, noi: money(sel.annualNetNoiImpact, { compact: true }) }} /></p>
                </div>
              </div>
              {layout.bcRoiQuote && (
                <div className="bc-quote">
                  <span className="bc-quote-mark" aria-hidden="true">“</span>
                  <div>
                    <p><T k="bc.roi.quote.text" d="We’re seeing real quality-of-life changes. It’s not just fall prevention. These tools give us the ability to help residents live longer and stay in the community longer, and they actually make our jobs easier once you start using them." /></p>
                    <div className="bc-quote-who">
                      <span className="bc-quote-av"><T k="bc.roi.quote.initials" d="MC" /></span>
                      <span>
                        <b><T k="bc.roi.quote.name" d="Michelle Cortez" /></b>
                        <small><T k="bc.roi.quote.title" d="Resident Services Director, Bristol Park at Cleburne" /></small>
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
  );

  // ROI component key (added by the rep): what each source of value means, with the table's Impacts pills behind a
  // switch. Always registered, so it can be copied onto any page even while it's off here.
  const roiKeyBlock = () => (
    <B
      id="key"
      label="ROI component key"
      off={!layout.bcRoiKey}
      onRemove={() => setLayout((l) => ({ ...l, bcRoiKey: undefined }))}
      view={editable ? <PlaceSwitch list="bcKeyPills" label="Impacts pills" off="No pills" on="Pills" /> : null}
    >
      <RoiKey rows={benefitRows} />
    </B>
  );

  // ---------- The return ----------
  {
    const impactsView = layout.bcRoiView === 'impacts';
    const driversView = layout.bcRoiView === 'drivers';
    const impactChips = layout.bcImpactStyle === 'chips';
    defs.roi = (no) => (
      <Page key="roi" no={no} crumb={<T k="bc.roi.crumb" d="What the program returns" />}>
        <p className="bc-eyebrow"><T k="bc.roi.eyebrow" d="What the program returns" /></p>
        <h1 className="bc-h1"><T k="bc.roi.title" d="Projected Return on Teton Investment" /></h1>
        <p className="bc-lede">
          <T k="bc.roi.lede" d="The sources of value, modeled for {customer}, based on real outcomes from existing Teton customers" v={vars} />
        </p>
        <Blocks page="roi">
        <B
          id="table"
          label="Sources of value"
          view={
            editable ? (
              <>
                <ViewSwitch
                  field="bcRoiView"
                  position="relative mx-0.5"
                  hover="!opacity-100"
                  label="Sources of value show"
                  options={[['benefit', 'Annual benefit'], ['drivers', 'Top drivers'], ['impacts', 'Impacts']] as const}
                  value={impactsView ? 'impacts' : driversView ? 'drivers' : 'benefit'}
                  onChange={(v) => setLayout((l) => ({ ...l, bcRoiView: v === 'benefit' ? undefined : v }))}
                />
                {impactsView && (
                  <ViewSwitch
                    field="bcImpactStyle"
                    position="relative mx-0.5"
                    hover="!opacity-100"
                    label="Impacts as"
                    options={[['pills', 'Pills'], ['chips', 'Chips']] as const}
                    value={impactChips ? 'chips' : 'pills'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcImpactStyle: v === 'chips' ? 'chips' : undefined }))}
                  />
                )}
              </>
            ) : null
          }
        >
        {impactsView ? (
          <>
            {impactChips && <ImpactLegend items={benefitRows.flatMap((b) => impactsFor(layout.bcImpacts, b.key))} />}
            <div className={`bc-card bc-tbl bc-roi-tbl bc-imp-tbl ${impactChips ? 'bc-imp-tbl-c' : ''}`}>
              <RTable>
                <thead>
                  <tr>
                    <th>Source of value</th>
                    <th>What it means each year</th>
                    <th>Impacts</th>
                  </tr>
                </thead>
                <RTbody id="roi" name="Sources of value">
                  {benefitRows.map((b) => (
                    <tr key={b.key}>
                      <td className="bc-m"><T k={`bc.${b.key}.label`} d={b.label} /></td>
                      <td>
                        <T k={`bc.${b.key}.means`} d={b.means} v={b.v} />
                        {b.sub && <small><T k={`bc.${b.key}.sub`} d={b.sub} /></small>}
                      </td>
                      <td>
                        <ImpactsCell
                          items={impactsFor(layout.bcImpacts, b.key)}
                          chip={impactChips}
                          onChange={editable ? (next) => setLayout((l) => ({ ...l, bcImpacts: { ...(l.bcImpacts ?? {}), [b.key]: next } })) : undefined}
                        />
                      </td>
                    </tr>
                  ))}
                </RTbody>
              </RTable>
            </div>
          </>
        ) : driversView ? (
          // Top drivers: the annual benefit up front, the three largest sources as cards, then the rest, then cost and net.
          // Same wording keys as the table, so a reworded source reads the same in every view.
          <div className="bc-drv">
            <div className="bc-dark bc-drv-hero">
              <p className="bc-drv-k"><T k="bc.roi.drv.eyebrow" d="Annual benefit" /></p>
              <b className="bc-drv-total"><V k="roi.total.value" label="Total annual benefit amount">{money(sel.annualRoi, { compact: sel.annualRoi >= 1e6 })}</V></b>
              <p className="bc-drv-lede"><T k="bc.roi.drv.lede" d="a year across {count} sources of value, based on real outcomes from existing Teton customers" v={{ count: String(benefitRows.length) }} /></p>
            </div>
            <div className={`bc-drv-cards bc-drv-n${Math.min(3, benefitRows.length)}`}>
              {benefitRows.slice(0, 3).map((b, i) => (
                <div key={b.key} className="bc-card bc-drv-card">
                  <span className="bc-drv-rank">{String(i + 1).padStart(2, '0')}</span>
                  <b className="bc-drv-name"><T k={`bc.${b.key}.label`} d={b.label} /></b>
                  <span className="bc-drv-v"><V k={`${b.key}.value`} label={`${b.label} amount`}>{money(b.value)}</V></span>
                  <p className="bc-drv-means"><T k={`bc.${b.key}.means`} d={b.means} v={b.v} /></p>
                </div>
              ))}
            </div>
            <div className="bc-card bc-drv-rest">
              {benefitRows.slice(3).map((b) => (
                <div key={b.key} className="bc-drv-row">
                  <span className="bc-drv-row-t">
                    <b><T k={`bc.${b.key}.label`} d={b.label} /></b>
                    <small><T k={`bc.${b.key}.means`} d={b.means} v={b.v} /></small>
                  </span>
                  <span className="bc-drv-row-v"><V k={`${b.key}.value`} label={`${b.label} amount`}>{money(b.value)}</V></span>
                </div>
              ))}
              <div className="bc-drv-sum">
                <span><T k="bc.roi.gross" d="Gross Annual Benefit" /> <b><V k="roi.total.value" label="Total annual benefit amount">{money(sel.annualRoi)}</V></b></span>
                <span><T k="bc.roi.cost" d="Cost of Teton" /> <b><V k="bc.roi.cost.value" label="Annual cost of Teton">−{money(tetonAnnual)}</V></b></span>
                <span className="bc-drv-net"><T k="bc.roi.net" d="Net Annual Benefit" /> <b><V k="bc.roi.net.value" label="Net annual benefit">{money(stabilizedNet)}</V></b></span>
              </div>
            </div>
          </div>
        ) : (
        <div className="bc-card bc-tbl bc-roi-tbl">

          <RTable>
            <thead>
              <tr>
                <th>Source of value</th>
                <th>What it means each year</th>
                <th>Share of the benefit</th>
                <th className="bc-hl bc-r">Annual benefit</th>
              </tr>
            </thead>
            <RTbody id="roi" name="Sources of value">
              {benefitRows.map((b) => (
                <tr key={b.key}>
                  <td className="bc-m"><T k={`bc.${b.key}.label`} d={b.label} /></td>
                  <td>
                    <T k={`bc.${b.key}.means`} d={b.means} v={b.v} />
                    {b.sub && <small><T k={`bc.${b.key}.sub`} d={b.sub} /></small>}
                  </td>
                  <td>
                    {pctOf(b.value, sel.annualRoi)}
                    <div className="bc-bar"><i style={{ width: pctOf(Math.max(0, b.value), sel.annualRoi) }} /></div>
                  </td>
                  <td className="bc-hl bc-big bc-r"><V k={`${b.key}.value`} label={`${b.label} amount`}>{money(b.value)}</V></td>
                </tr>
              ))}
              <tr className="bc-tot">
                <td className="bc-m"><T k="bc.roi.gross" d="Gross Annual Benefit" /></td>
                <td />
                <td>100%</td>
                <td className="bc-hl bc-big bc-r"><V k="roi.total.value" label="Total annual benefit amount">{money(sel.annualRoi)}</V></td>
              </tr>
              <tr>
                <td className="bc-m"><T k="bc.roi.cost" d="Cost of Teton" /></td>
                <td>
                  <T
                    k={capexShown ? 'bc.roi.costNote.capex' : 'bc.roi.costNote.opex'}
                    d={capexShown ? '{years}-year cost of ownership ÷ {years} years' : 'Annual subscription once every community is live'}
                    v={{ years: String(capex.ownershipMonths / 12) }}
                  />
                </td>
                <td />
                <td className="bc-hl bc-big bc-r"><V k="bc.roi.cost.value" label="Annual cost of Teton">−{money(tetonAnnual)}</V></td>
              </tr>
              <tr className="bc-tot">
                <td className="bc-m"><T k="bc.roi.net" d="Net Annual Benefit" /></td>
                <td />
                <td />
                <td className="bc-hl bc-big bc-r"><V k="bc.roi.net.value" label="Net annual benefit">{money(stabilizedNet)}</V></td>
              </tr>
            </RTbody>
          </RTable>
        </div>
        )}
        </B>
        {casesBlock()}
        {roiKeyBlock()}
        <B id="callout" label="Asset value / Fall risk">
        {roiCallout()}
        </B>
        </Blocks>
      </Page>
    );
  }

  // ---------- ROI credibility: Measuring success, What if, Staff & resident impact (off until added) ----------
  {
    // The communities the ROI covers (bcRoiComms; unset: every one): only their value counts, against only their
    // share of the cost of Teton (split by what each community pays). The deal's totals when it's every community.
    const roiComms: RoiComm[] = draft.communities.map((dc, i) => ({ id: dc.id, name: d.perCommunity[i]?.name || dc.name || `Community ${i + 1}`, sub: d.perCommunity[i]?.detail || undefined }));
    const roiSel = roiMask(draft.communities, layout.bcRoiComms);
    // The products the ROI covers (bcRoiOut: E-Call / common area sensors left out): their cost comes off, the value
    // stays (every benefit comes from Resident Monitoring). Every product: the cost of Teton as priced.
    const roiBasis = roiCostBasis(draft, outputs, layout.bcRoiOut, capexShown);
    const roiAnnual = roiBasis.out.length ? roiBasis.annual : tetonAnnual;
    const commPrice = roiBasis.weights;
    const roiCost = roiAnnual * costShare(commPrice, roiSel);
    const roiProd = { optional: roiOptional(draft), out: roiBasis.out, names: roiProductNames(draft) };
    const roiProdWords = roiProductWords(draft, roiBasis.out);
    const caseTotals = (c: (typeof CRED_CASES)[number]) => {
      const a = outputs.annual[c];
      if (!roiSel) return a.totals;
      const t = { ...a.totals } as Record<string, number>;
      for (const s of [...SOURCES.map((x) => x.field), 'annualRoi'] as const) t[s] = a.communities.reduce((n, cm, i) => n + (roiSel[i] ? Number(cm[s]) || 0 : 0), 0);
      return t as unknown as typeof a.totals;
    };
    const crRows = sourceRows({ stretch: caseTotals('stretch'), target: caseTotals('target'), base: caseTotals('base'), underperforming: caseTotals('underperforming') });
    const selCase = outputs.roiCase;
    const groups = groupsByType(crRows, selCase, draft.roiTags);
    const stress = stressTests(crRows, selCase, draft.roiTags, roiCost);
    const grossSel = groups.reduce((s, g) => s + g.total, 0);
    const pct0 = (n: number) => `${Math.round(n * 100)}%`;
    const x1 = (n: number) => `${n.toFixed(1)}×`;
    const GROUP_COLOR: Record<string, string> = { savings: '#58B985', growth: '#7FA9DA' };
    const OTHER_COLORS = ['#A99BE3', '#E8B36A', '#9AA4AF'];
    const colorOf = (id: string, i: number) => GROUP_COLOR[id] ?? OTHER_COLORS[i % OTHER_COLORS.length];
    const GROUP_WHAT: Record<string, string> = {
      savings: 'Lower costs you’ll see in your P&L, and costs that never happen. The most certain.',
      growth: 'Revenue from the residents you have and the ones Teton helps you win. You can track it in billing and census.',
    };
    const costLeft = grossSel > 0 ? Math.min(100, (roiCost / grossSel) * 100) : 0;
    const coversOnSavings = stress.savingsOnly >= 1;
    const MEASURES: Array<[string, string]> = [
      ['Falls and ER transfers', 'Falls per month over the last 12 months, and how many led to an ER transfer.'],
      ['Move-outs after a fall', 'Move-outs in the last 12 months that followed a fall or hospital stay.'],
      ['Occupancy and rate', 'Current occupancy and the average monthly rate per apartment.'],
      ['Length of stay', 'Average length of stay, so any change can be valued in resident-months.'],
      ['Night staffing', 'Night shift headcount, and annual agency and overtime spend.'],
      ['Level-of-care changes', 'Residents whose care level rose last year, and the average rate change.'],
    ];
    const STEPS: Array<[string, string, string]> = [
      ['Weeks 1–4', 'Baseline', 'Twelve months of history gathered for the six measures, from your incident, census and payroll records.'],
      ['Go-live', 'Teton active', 'Sensors live in every apartment in scope. Falls and response times are recorded from the first day.'],
      ['After go-live', 'Results against baseline', 'The same six measures, compared with your own starting point.'],
    ];
    defs.success = (no) => (
      <Page key="success" no={no} crumb={<T k="bc.cr.ms.crumb" d="Measuring success" />}>
        <p className="bc-eyebrow"><T k="bc.cr.ms.eyebrow" d="Measuring success" /></p>
        <h1 className="bc-h1">{coversOnSavings ? <T k="bc.cr.ms.title" d="Teton pays for itself on cost savings alone" /> : <T k="bc.cr.ms.title2" d="Where the return comes from" />}</h1>
        <p className="bc-lede" style={{ marginTop: 10 }}><T k="bc.cr.ms.lede" d="The return, sorted by how certain it is: costs you stop paying or never have to, then revenue that grows as your teams act on what Teton shows them." /></p>
        <RoiScopeLine comms={roiComms} mask={roiSel} prod={roiProdWords} />
        <RoiCommsPicker comms={roiComms} products={roiProd} />
        <Blocks page="success">
          <B id="ladder" label="Return by ROI type">
            <div className="bc-cr-ladder" style={{ ['--n' as string]: Math.min(3, Math.max(1, groups.length)) }}>
              {groups.map((g, i) => (
                <div key={g.id} className="bc-card bc-cr-rung" data-g={g.id}>
                  <span className="bc-cr-tag"><T k={`bc.cr.ms.g.${g.id}`} d={`${i + 1} · ${g.title}`} /></span>
                  <b><CallOut k={`cr.ms.g.${g.id}`}>{money(g.total)}</CallOut></b>
                  {g.types.length > 0 && <div className="bc-cr-types">{g.types.map((t) => <span key={t}>{t}</span>)}</div>}
                  <p className="bc-cr-what"><T k={`bc.cr.ms.g.${g.id}.what`} d={GROUP_WHAT[g.id] ?? ''} /></p>
                  <ul>
                    {g.items.map((it) => (
                      <li key={it.comp}><T k={`bc.${it.key}.label`} d={it.label} /><b>{money(it.value)}</b></li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
            <div className="bc-cr-bar" aria-hidden="true">
              {groups.map((g, i) => <span key={g.id} style={{ width: `${grossSel > 0 ? (g.total / grossSel) * 100 : 0}%`, background: colorOf(g.id, i) }} />)}
              <i className="bc-cr-cost" style={{ left: `${costLeft}%` }} />
            </div>
            <div className="bc-cr-barlbl">
              <span style={costLeft < 10 ? { visibility: 'hidden' } : undefined}>{money(0)}</span>
              {costLeft <= 60 ? (
                <span className="bc-cr-costlbl" style={{ left: `calc(${costLeft}% - 4px)` }}><i>▲</i><T k="bc.cr.ms.costLbl" d="Teton costs {cost} a year" v={{ cost: money(roiCost) }} /></span>
              ) : (
                <span className="bc-cr-costlbl" style={{ right: `calc(${100 - costLeft}% - 6px)` }}><T k="bc.cr.ms.costLbl" d="Teton costs {cost} a year" v={{ cost: money(roiCost) }} /><i>▲</i></span>
              )}
              <span><T k="bc.cr.ms.totalLbl" d="{total} a year" v={{ total: money(grossSel) }} /></span>
            </div>
          </B>
          <B id="measure" label="What and how we measure">
            <div className="bc-cr-two">
              <div>
                <p className="bc-eyebrow bc-gray"><T k="bc.cr.ms.what" d="What we measure" /></p>
                <div className="bc-cr-measure">
                  {MEASURES.map(([t, s], i) => (
                    <div key={i} className="bc-card bc-cr-m">
                      <i>{String(i + 1).padStart(2, '0')}</i>
                      <div><b><T k={`bc.cr.ms.m${i + 1}`} d={t} /></b><span><T k={`bc.cr.ms.m${i + 1}.sub`} d={s} /></span></div>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <p className="bc-eyebrow bc-gray"><T k="bc.cr.ms.how" d="How we measure" /></p>
                <div className="bc-cr-how">
                  {STEPS.map(([w, t, s], i) => (
                    <div key={i} className="bc-cr-step">
                      <em><T k={`bc.cr.ms.s${i + 1}.when`} d={w} /></em>
                      <b><T k={`bc.cr.ms.s${i + 1}`} d={t} /></b>
                      <span><T k={`bc.cr.ms.s${i + 1}.sub`} d={s} /></span>
                    </div>
                  ))}
                  <p className="bc-cr-fine"><T k="bc.cr.ms.fine" d="Until the baseline is in hand, the return rests on case-study averages and published benchmarks, each replaced by your own figure once collected." /></p>
                </div>
              </div>
            </div>
          </B>
        </Blocks>
      </Page>
    );

    // What if: the ROI sensitivity table. Removed rows (RTbody) and cases (bcSensHide) drop out of the totals and the average.
    const SENS = 'sens';
    // Case columns removed from the table (its usual column controls), or taken out before (bcSensHide); at least one stays.
    const hidCols = hiddenColsOf(layout);
    const sensHidden = new Set<(typeof CRED_CASES)[number]>([...(layout.bcSensHide ?? []), ...CRED_CASES.filter((c) => `${SENS}.bc.cr.wi.col.${c}` in hidCols)]);
    const sensCases = CRED_CASES.filter((c) => !sensHidden.has(c)).length ? CRED_CASES.filter((c) => !sensHidden.has(c)) : [selCase];
    const rowKey = (k: string) => `${SENS}.${k.replace(/[^a-z0-9_.-]+/gi, '_').replace(/^[_.-]+/, '').slice(0, 50)}`.slice(0, 80);
    const sensRows = crRows.filter((r) => !((layout.hiddenRows ?? {})[rowKey(r.key)] != null));
    const sens = sensitivity(sensRows, sensCases, roiCost);
    const COL_NAME: Record<string, string> = { stretch: 'Stretch', target: 'Target', base: 'Base', underperforming: 'Under Perform' };
    const selCls = (c: string) => `bc-cr-c${c === selCase ? ' bc-cr-sel' : ''}`;
    // Every case column the table writes (RTable drops the cells of removed columns).
    const sensCols = CRED_CASES.filter((c) => !layout.bcSensHide?.includes(c));
    // By community: each community's sources (the model's own per-community figures) and its share of the cost of
    // Teton, split by what it actually pays (its yearly subscription, or its cost of ownership on an equipment purchase).
    const sensView = layout.bcSensView;
    // (Each community's cost is its share of the whole deal's, so the chosen ones add up to roiCost.)
    const commSens = byCommunity(
      Object.fromEntries(CRED_CASES.map((c) => [c, outputs.annual[c].communities])) as unknown as Parameters<typeof byCommunity>[0],
      sensRows.map((r) => r.key),
      commPrice,
      roiAnnual,
    );
    const sensComms = draft.communities
      .map((dc, i) => ({
        id: dc.id,
        name: <CommunityName index={i}>{d.perCommunity[i]?.name || dc.name}</CommunityName>,
        sub: d.perCommunity[i]?.detail || undefined,
        cs: commSens[i] ?? { i, v: { stretch: 0, target: 0, base: 0, underperforming: 0 }, rows: [], cost: 0 },
      }))
      .filter((_, i) => !roiSel || roiSel[i]);
    const caseShown: SensCase = layout.bcSensCase === 'avg' || (layout.bcSensCase && sensCases.includes(layout.bcSensCase)) ? layout.bcSensCase : sensCases.includes(selCase) ? selCase : sensCases[0];
    const atCase = (v: Record<(typeof CRED_CASES)[number], number>) => (caseShown === 'avg' ? sensCases.reduce((t, c) => t + v[c], 0) / sensCases.length : v[caseShown]);
    const sensCostNote = (
      <T
        k={capexShown ? 'bc.cr.wi.costNote.capex' : 'bc.cr.wi.costNote.opex'}
        d={capexShown ? '{years}-yr ownership ÷ {years}' : 'Subscription once every community is live'}
        v={{ years: String(capex.ownershipMonths / 12) }}
      />
    );
    const srcLabel = (r: { key: string; label: string }) => <T k={`bc.${r.key}.label`} d={r.label} />;
    const showCase = (c: (typeof CRED_CASES)[number]) =>
      setLayout((l) => {
        const h = (l.bcSensHide ?? []).filter((x) => x !== c);
        return { ...l, bcSensHide: h.length ? h : undefined };
      });
    defs.whatif = (no) => (
      <Page key="whatif" no={no} crumb={<T k="bc.cr.wi.crumb" d="What if" />}>
        <p className="bc-eyebrow"><T k="bc.cr.wi.eyebrow" d="What if" /></p>
        <h1 className="bc-h1"><T k="bc.cr.wi.title" d="Planning for “What Happens IF…”" /></h1>
        <p className="bc-lede" style={{ marginTop: 10 }}><T k="bc.cr.wi.lede" d="How much room there is before Teton stops paying for itself, across every case we model." /></p>
        <RoiScopeLine comms={roiComms} mask={roiSel} prod={roiProdWords} />
        <RoiCommsPicker comms={roiComms} products={roiProd} />
        <Blocks page="whatif">
          <B id="stress" label="Stress test scenarios">
            <p className="bc-eyebrow bc-gray"><T k="bc.cr.wi.stress" d="Stress test scenarios (1.0× is break even)" /></p>
            <div className="bc-cr-stress">
              <div className="bc-card bc-cr-be">
                <span className="bc-crumb"><T k="bc.cr.wi.be" d="To break even" /></span>
                <b><CallOut k="cr.wi.be">{pct0(stress.breakevenShare)}</CallOut></b>
                <span><T k="bc.cr.wi.be.sub" d="of Teton’s projected value needs to be delivered." /></span>
              </div>
              <div className="bc-card bc-cr-s"><b><CallOut k="cr.wi.s1">{x1(stress.savingsOnly)}</CallOut></b><span><T k="bc.cr.wi.s1" d="return if Teton only generates cost savings and avoidance" /></span></div>
              <div className="bc-card bc-cr-s"><b><CallOut k="cr.wi.s2">{x1(stress.noStaffing)}</CallOut></b><span><T k="bc.cr.wi.s2" d="return if night staffing isn’t impacted at all" /></span></div>
              <div className="bc-card bc-cr-s"><b><CallOut k="cr.wi.s3">{x1(stress.half)}</CallOut></b><span><T k="bc.cr.wi.s3" d="return if every source of value is cut in half" /></span></div>
              <div className="bc-card bc-cr-s"><b><CallOut k="cr.wi.s4">{x1(stress.under)}</CallOut></b><span><T k="bc.cr.wi.s4" d="return if Teton underperforms" /></span></div>
            </div>
          </B>
          <B
            id="sens"
            label="ROI sensitivity"
            view={
              editable ? (
                <>
                  <ViewSwitch
                    field="bcSensView"
                    position="relative mx-0.5"
                    hover="!opacity-100"
                    label="Break down by"
                    options={[['src', 'Source'], ['community', 'Community'], ['columns', 'Columns']] as const}
                    value={sensView ?? 'src'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcSensView: v === 'src' ? undefined : v }))}
                  />
                  {sensView === 'community' && (
                    <ViewSwitch
                      field="bcSensFig"
                      position="relative mx-0.5"
                      hover="!opacity-100"
                      label="Show"
                      options={[['usd', 'Dollars'], ['roc', 'Return on cost']] as const}
                      value={layout.bcSensFig ?? 'usd'}
                      onChange={(v) => setLayout((l) => ({ ...l, bcSensFig: v === 'roc' ? 'roc' : undefined }))}
                    />
                  )}
                  {sensView === 'columns' && (
                    <ViewSwitch
                      field="bcSensCase"
                      position="relative mx-0.5"
                      hover="!opacity-100"
                      label="Case shown"
                      options={[...sensCases.map((c) => [c, CASE_LABEL[c]] as const), ['avg', 'Average'] as const]}
                      value={caseShown}
                      onChange={(v) => setLayout((l) => ({ ...l, bcSensCase: v === selCase ? undefined : v }))}
                    />
                  )}
                  {CRED_CASES.filter((c) => layout.bcSensHide?.includes(c)).map((c) => (
                    <button key={c} type="button" className="mx-0.5 rounded-md px-1.5 py-0.5 text-[11px] font-semibold hover:bg-white/15" title={`Put ${CASE_LABEL[c]} back`} onClick={() => showCase(c)}>
                      + {CASE_LABEL[c]}
                    </button>
                  ))}
                </>
              ) : null
            }
          >
            <p className="bc-eyebrow bc-gray" style={{ marginTop: 20 }}>
              {sensView ? <T k="bc.cr.wi.sensComm" d="ROI sensitivity by community" /> : <T k="bc.cr.wi.sens" d="ROI sensitivity" />}
              {sensView === 'columns' && <> · <T k={`bc.cr.wi.case.${caseShown}`} d={caseShown === 'avg' ? 'Average of the cases' : `${CASE_LABEL[caseShown]} case`} /></>}
            </p>
            {sensView === 'community' ? (
              <div className="bc-card bc-tbl bc-cr-sens bc-cs">
                <SensRows
                  id={SENS}
                  comms={sensComms}
                  money={money}
                  annualCost={roiCost}
                  costNote={sensCostNote}
                  cols={sensCols}
                  shown={sensCases}
                  selCls={selCls}
                  head={(c) => <>{c === selCase && <SelPill />}<T k={`bc.cr.wi.col.${c}`} d={COL_NAME[c]} /></>}
                  gross={(c) => sens.col(c).gross}
                  open={layout.bcSensOpen ?? []}
                  onToggle={(id) => setLayout((l) => {
                    const cur = l.bcSensOpen ?? [];
                    const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
                    return { ...l, bcSensOpen: next.length ? next : undefined };
                  })}
                  srcLabel={srcLabel}
                  fig={layout.bcSensFig}
                />
              </div>
            ) : sensView === 'columns' ? (
              <div className="bc-card bc-tbl bc-cr-sens bc-cs bc-cs-cols">
                <SensColumns id={SENS} comms={sensComms} money={money} annualCost={roiCost} costNote={<T k="bc.cr.wi.costNote.share" d="Each community’s share, by price" />} rows={sensRows} at={atCase} srcLabel={srcLabel} some={!!roiSel} />
              </div>
            ) : (
            <div className="bc-card bc-tbl bc-cr-sens">
              <RTable>
                <thead>
                  <tr>
                    <th><T k="bc.cr.wi.src" d="Source of value" /></th>
                    {sensCols.map((c) => (
                      <th key={c} className={selCls(c)}>
                        {c === selCase && <SelPill />}
                        <T k={`bc.cr.wi.col.${c}`} d={COL_NAME[c]} />
                      </th>
                    ))}
                    <th className="bc-cr-c bc-cr-avg"><T k="bc.cr.wi.avg" d="Average" /></th>
                  </tr>
                </thead>
                <RTbody id={SENS} name="ROI sensitivity" reorder>
                  {crRows.map((r) => (
                    <tr key={r.key}>
                      <td className="bc-m"><T k={`bc.${r.key}.label`} d={r.label} /></td>
                      {sensCols.map((c) => <td key={c} className={selCls(c)}>{money(r.v[c])}</td>)}
                      <td className="bc-cr-c bc-cr-avg">{money(sens.avgRow(r))}</td>
                    </tr>
                  ))}
                  <tr key="gross" className="bc-tot" data-pin>
                    <td className="bc-m"><T k="bc.roi.gross" d="Gross Annual Benefit" /></td>
                    {sensCols.map((c) => <td key={c} className={selCls(c)}>{money(sens.col(c).gross)}</td>)}
                    <td className="bc-cr-c bc-cr-avg">{money(sens.avg.gross)}</td>
                  </tr>
                  <tr key="cost" className="bc-cr-costrow" data-pin>
                    <td className="bc-m">
                      <T k="bc.roi.cost" d="Cost of Teton" />
                      <small>
                        <T
                          k={capexShown ? 'bc.cr.wi.costNote.capex' : 'bc.cr.wi.costNote.opex'}
                          d={capexShown ? '{years}-yr ownership ÷ {years}' : 'Subscription once every community is live'}
                          v={{ years: String(capex.ownershipMonths / 12) }}
                        />
                      </small>
                    </td>
                    {sensCols.map((c) => <td key={c} className={selCls(c)}>−{money(roiCost)}</td>)}
                    <td className="bc-cr-c bc-cr-avg">−{money(roiCost)}</td>
                  </tr>
                  <tr key="net" className="bc-tot" data-pin>
                    <td className="bc-m"><T k="bc.roi.net" d="Net Annual Benefit" /></td>
                    {sensCols.map((c) => <td key={c} className={selCls(c)}>{money(sens.col(c).net)}</td>)}
                    <td className="bc-cr-c bc-cr-avg">{money(sens.avg.net)}</td>
                  </tr>
                  <tr key="roc" className="bc-cr-roc" data-pin>
                    <td className="bc-m"><T k="bc.cr.wi.roc" d="Return on cost" /></td>
                    {sensCols.map((c) => (
                      <td key={c} className={selCls(c)}><b>{x1(sens.col(c).multiple)}</b><small>{pct0(sens.col(c).pct)}</small></td>
                    ))}
                    <td className="bc-cr-c bc-cr-avg"><b>{x1(sens.avg.multiple)}</b><small>{pct0(sens.avg.pct)}</small></td>
                  </tr>
                </RTbody>
              </RTable>
            </div>
            )}
            <p className="bc-cr-note"><T k="bc.cr.wi.note" d="Return on cost is the net annual benefit ÷ the annual cost of Teton. Average is the mean of the cases shown." /></p>
          </B>
        </Blocks>
      </Page>
    );

    // Staff & resident impact: the Sagora case study (published by Teton), all wording editable.
    const TOOK: Array<[string, string, string, string]> = [
      ['Community', 'Met staff where they already work', 'Teton’s team kept coming back on-site to see how caregivers work, then set up alerts and training to fit. Staff stuck with it because it made their day easier.', '#8E7FD8'],
      ['Operator', 'Steered the rollout, and got into the weeds', 'The corporate team set the priorities and got into the detail with Teton rather than hand it off. That steering is a large part of why the results held.', 'var(--bc-coral)'],
      ['Capital partner', 'A case an asset manager can underwrite', '$430K a year per community, built from a real community’s own numbers. A figure an owner or REIT can take to an investment committee.', '#23794A'],
    ];
    defs.impact = (no) => (
      <Page key="impact" no={no} crumb={<T k="bc.cr.si.crumb" d="Staff & resident impact" />}>
        <p className="bc-eyebrow"><T k="bc.cr.si.eyebrow" d="Staff & resident impact" /></p>
        <h1 className="bc-h1"><T k="bc.cr.si.title" d="Fewer falls, faster help, more time with residents." /></h1>
        <p className="bc-lede bc-cr-quote" style={{ marginTop: 10 }}><T k="bc.cr.si.quote" d="“Residents are safer and healthier, staff have more time for them, and the numbers hold up. That is what good technology looks like in senior living.”" /></p>
        <p className="bc-cr-attr"><T k="bc.cr.si.attr" d="— Sagora Senior Living, Bristol Park at Cleburne" /></p>
        <Blocks page="impact">
          <B id="stats" label="Case study results">
            <div className="bc-cr-grid">
              <div className="bc-cr-coral">
                <div><span className="bc-cr-k"><T k="bc.cr.si.c1.k" d="Fall rate" /></span><b><T k="bc.cr.si.c1" d="76%" /></b><span className="bc-cr-d"><T k="bc.cr.si.c1.d" d="reduction, held more than 70% below baseline in every one of the six months." /></span></div>
                <div><span className="bc-cr-k"><T k="bc.cr.si.c2.k" d="Fall response" /></span><b><T k="bc.cr.si.c2" d="~2 min" /></b><span className="bc-cr-d"><T k="bc.cr.si.c2.d" d="average time until a caregiver arrives." /></span></div>
                <div><span className="bc-cr-k"><T k="bc.cr.si.c3.k" d="Within 5 minutes" /></span><b><T k="bc.cr.si.c3" d="91%" /></b><span className="bc-cr-d"><T k="bc.cr.si.c3.d" d="of falls now reached in under five minutes." /></span></div>
              </div>
              <div className="bc-cr-lav">
                <div><span className="bc-cr-k"><T k="bc.cr.si.l1.k" d="Visits / resident / day" /></span><b><T k="bc.cr.si.l1" d="19 → 14" /></b><span className="bc-cr-d"><T k="bc.cr.si.l1.d" d="26% fewer routine interruptions." /></span></div>
                <div><span className="bc-cr-k"><T k="bc.cr.si.l2.k" d="Minutes / visit" /></span><b><T k="bc.cr.si.l2" d="2.1 → 3.3" /></b><span className="bc-cr-d"><T k="bc.cr.si.l2.d" d="Each visit runs 57% longer." /></span></div>
                <div><span className="bc-cr-k"><T k="bc.cr.si.l3.k" d="Direct care time" /></span><b><T k="bc.cr.si.l3" d="+17%" /></b><span className="bc-cr-d"><T k="bc.cr.si.l3.d" d="more time with each resident, same staffing." /></span></div>
                <div><span className="bc-cr-k"><T k="bc.cr.si.l4.k" d="Time reclaimed" /></span><b><T k="bc.cr.si.l4" d="10 min" /></b><span className="bc-cr-d"><T k="bc.cr.si.l4.d" d="per resident per day from hallway trips.*" /></span></div>
              </div>
              <div className="bc-cr-green">
                <div><b><T k="bc.cr.si.g1" d="79%" /></b><div><span className="bc-cr-k"><T k="bc.cr.si.g1.k" d="Staff-assisted recovery" /></span><span className="bc-cr-d"><T k="bc.cr.si.g1.d" d="of falls now end with a caregiver helping the resident up, up from 32%. Silent falls are no longer silent." /></span></div></div>
                <div><b><T k="bc.cr.si.g2" d="83%" /></b><div><span className="bc-cr-k"><T k="bc.cr.si.g2.k" d="Less as-needed medication" /></span><span className="bc-cr-d"><T k="bc.cr.si.g2.d" d="for one resident, after sleep data showed the team what was behind their poor sleep." /></span></div></div>
              </div>
            </div>
          </B>
          <B id="took" label="What it took">
            <p className="bc-eyebrow" style={{ marginTop: 18, marginBottom: 6 }}><T k="bc.cr.si.took" d="What it took" /></p>
            <p className="bc-cr-took-lede"><T k="bc.cr.si.took.lede" d="The technology on its own wouldn’t have done this. It worked because people at every level got behind it: the caregivers on the floor, the leaders setting direction, and the partners who own the buildings." /></p>
            <div className="bc-cr-took">
              {TOOK.map(([who, t, p, color], i) => (
                <div key={i} className="bc-card">
                  <em style={{ color }}>{String(i + 1).padStart(2, '0')}</em>
                  <span className="bc-cr-who" style={{ color }}><T k={`bc.cr.si.t${i + 1}.who`} d={who} /></span>
                  <b><T k={`bc.cr.si.t${i + 1}`} d={t} /></b>
                  <p><T k={`bc.cr.si.t${i + 1}.p`} d={p} /></p>
                </div>
              ))}
            </div>
          </B>
          <B id="fine" label="Source note">
            <p className="bc-cr-small"><T k="bc.cr.si.fine" d="The outcomes on this page come from the Teton case study performed at Sagora Senior Living, Bristol Park at Cleburne (Cleburne, Texas; assisted living and memory care; six months of use). Results at your communities will be measured against your own baseline. *Estimated from about five fewer visits per resident each day, at two minutes of transit saved per visit." /></p>
          </B>
        </Blocks>
      </Page>
    );
  }

  // ---------- What to expect (added by the rep): milestones after go-live ----------
  {
    const comp = draft.components;
    const expectRows = { q: true, f: !!(comp.fallsHospitalization || comp.fallsDischarge), s: !!comp.moveInImpact, c: !!comp.careRevenueRecapture };
    const expectGoLive = (pilots[0]?.goLive ? String(pilots[0].goLive) : draft.implementation?.desiredGoLive) || null;
    defs.expect = (no) => (
      <Page key="expect" no={no} crumb={<T k="bc.we.crumb" d="What to expect" />}>
        <p className="bc-eyebrow"><T k="bc.we.eyebrow" d="What to expect" /></p>
        <h1 className="bc-h1"><T k="bc.we.title" d="What to expect, and when, after go-live" /></h1>
        <p className="bc-lede"><T k="bc.we.lede" d="The return builds in steps. Here is what your teams should see at each milestone after a community goes live, so everyone knows what good looks like and when to look for it." /></p>
        <Blocks page="expect">
          <B id="table" label="What to expect" view={editable ? <ExpectSizeSwitch /> : null}>
            <ExpectTable goLive={expectGoLive} rows={expectRows} />
          </B>
          <B id="callout" label="First check-in">
            <div className="bc-we-call">
              <span className="bc-we-call-v"><T k="bc.we.call.v" d="90 days" /></span>
              <div>
                <span className="bc-we-call-t"><T k="bc.we.call.t" d="The first check-in is built into the plan." /></span>
                <span className="bc-we-call-d"><T k="bc.we.call.d" d="At three months we review these indicators together against your baseline, and agree what the next stage of scope looks like." /></span>
              </div>
            </div>
          </B>
          <B id="fine" label="Fine print">
            <p className="bc-we-fine"><T k="bc.we.fine" d="Milestones count from each community’s go-live date. Figures are typical results from Teton communities, not a guarantee; your results are measured against your own baseline." /></p>
          </B>
        </Blocks>
      </Page>
    );
  }

  // ---------- Year 1 and cash flow ----------
  {
    const basis = capexShown ? (
      <p className="bc-note"><T k="bc.y1.basis3" d="Year 1 figures and the cash flow use the equipment purchase: equipment paid at install, then software & services monthly after the pilot." /></p>
    ) : null;
    // The Year 1 table; the cash flow page shows it without the Net Benefit row.
    const y1Table = (withNet: boolean) => (
        <div className={`bc-card bc-tbl ${withNet ? '' : 'bc-tbl-tight'}`} style={{ marginTop: withNet ? 16 : 12 }}>
          <RTable>
            <thead>
              <tr>
                <th>Measure</th>
                <th>What it means</th>
                <th className="bc-hl bc-r">{withNet ? <T k="bc.y1.col" d="Year 1" /> : <T k="bc.cf.col" d="Totals" />}</th>
              </tr>
            </thead>
            <RTbody id={`y1${withNet ? 'n' : ''}`} name="Cash flow totals">
              <tr>
                <td className="bc-m"><T k="bc.y1.investment" d="Total investment" /></td>
                <td>
                  {capexCf ? (
                    capex.softwareBilling === 'upfront' ? (
                      <T k="bc.y1.investment.note.capexUpfront" d="The one-time equipment purchase and software & services ({software}, paid upfront), paid at install." v={{ software: money(capex.softwareUpfront ?? 0) }} />
                    ) : (
                      capex.pilotFees ? (
                        <T k="bc.y1.investment.note.capexPilot" d="The one-time equipment purchase, paid at install. Pilot fees ({pilot}) and software & services ({software} a month) are counted in the net benefit." v={{ software: money(capex.softwareMonthly), pilot: money(capex.pilotFees) }} />
                      ) : (
                        <T k="bc.y1.investment.note.capex" d="The one-time equipment purchase, paid at install. Software & services ({software} a month) are counted in the net benefit." v={{ software: money(capex.softwareMonthly) }} />
                      )
                    )
                  ) : (
                    <T k="card.investment.note" d="Everything paid to Teton in the first 12 months: installation plus monthly subscription." />
                  )}
                </td>
                <td className="bc-hl bc-big bc-r"><V k={y1.key('investment.value')} label="Total Investment — Year 1 figure">{withNet ? money(y1.investment) : <span className="bc-cost">{y1.investment > 0 ? '−' : ''}{money(y1.investment)}</span>}</V></td>
              </tr>
              {withNet && (
              <tr>
                <td className="bc-m"><T k="bc.y1.netRow" d="Net Benefit (Year 1)" /></td>
                <td><T k="card.net.note" d="How much better off your communities are in year one after paying for everything." /></td>
                <td className="bc-hl bc-big bc-r"><V k={y1.key('net.value')} label="Net Benefit — Year 1 figure">{money(y1.net)}</V></td>
              </tr>
              )}
              <tr>
                <td className="bc-m"><T k="bc.y1.runRate" d="Stabilized Net Benefit" /></td>
                <td>{capexShown ? <T k="bc.y1.runRateNote.capex" d="The yearly value once every community is live and fully ramped, after the annual cost of Teton (four-year cost of ownership ÷ 4)." /> : <T k="card.runRate.note" d="The yearly value once every community is live and fully ramped, after subscription fees." />}</td>
                <td className="bc-hl bc-big bc-r"><V k="card.runRate.value" label="Stabilized Annual Net Benefit figure">{money(stabilizedNet)}</V></td>
              </tr>
              <tr>
                <td className="bc-m"><T k="bc.y1.perUnit" d="REVPOR Impact" /></td>
                <td>
                  <T k="bc.y1.perUnitNote" d="Impact on Revenue Per Occupied Room" />
                  <small>{money(d.perUnit.perUnitMonth)} per unit across all {count(inputs.cfo.portfolioUnits)} units</small>
                </td>
                <td className="bc-hl bc-big bc-r"><V k={y1.key('perUnit.value')} label="Net Benefit per Unit per Month figure">{money(d.perUnit.perOccupiedUnitMonth)}</V></td>
              </tr>
            </RTbody>
          </RTable>
        </div>
    );
    defs.summary = (no) => (
      <Page key="summary" no={no} crumb={<T k="bc.y1.crumb" d="Year 1 financial summary" />}>
        <p className="bc-eyebrow"><T k="bc.y1.eyebrow" d="Year 1 financial summary" /></p>
        <h1 className="bc-h1"><T k="bc.y1.title" d="Teton - Year 1" /></h1>
        <p className="bc-lede"><T k="bc.y1.lede" d="The first twelve months at {site}: what goes in, what comes back, and how quickly it pays for itself, discounted at {customer}’s {costOfMoney} cost of money." v={vars} /></p>
        <Blocks page="summary">
        <B id="stats" label="Key figures">
        <div className="bc-three">
          <Stat value={<V k={y1.key('net.value')} label="Net Benefit — Year 1 figure">{money(y1.net)}</V>}>
            <T k="bc.y1.net" d="net benefit in year one, after everything paid to Teton" />
          </Stat>
          <Stat value={<V k={y1.key('gross.value')} label={`Gross Return per ${money.one} Invested (Year 1) figure`}>{multiple(y1.gross)}</V>}>
            <T k="bc.y1.gross" d="gross return per {one} invested in year one; {stabilized} once fully ramped" v={{ stabilized: multiple(stabilizedReturn, 1), one: money.one }} />
          </Stat>
          <Stat value={<V k={y1.key('payback.value')} label="Discounted Payback figure">{y1.payback ? `Month ${y1.payback}` : `> ${y1.horizon} mo`}</V>}>
            <T k="bc.y1.payback" d="discounted payback: when the program has paid for itself and stays paid for" />
          </Stat>
        </div>
        </B>
        <B id="table" label="Year 1 table">
        {y1Table(true)}
        </B>
        <B id="callout" label="Stabilized benefit callout">
        {y1.investment > 0 && (
          <div className="bc-callout">
            <b><CallOut k="card.runRate.value"><V k="card.runRate.value" label="Stabilized Annual Net Benefit figure">{money(stabilizedNet)}</V></CallOut></b>
            <div>
              <span className="bc-chip"><T k="bc.y1.chip" d="Every year once fully ramped" /></span>
              <p><T k="bc.y1.callout" d="Once {site} is fully ramped, the program returns this much a year after Teton’s fees: about {ratio} times the first year’s total investment." v={{ ...vars, ratio: (stabilizedNet / y1.investment).toFixed(1) }} /></p>
            </div>
          </div>
        )}
        </B>
        {basis && <B id="note" label="Pricing note">{basis}</B>}
        </Blocks>
      </Page>
    );
    defs.cashflow = (no) => (
      <Page key="cashflow" no={no} crumb={<T k="bc.cf.crumb" d="Cash flow summary" />}>
        <p className="bc-eyebrow"><T k="bc.cf.eyebrow" d="Cash flow summary" /></p>
        <h1 className="bc-h1">
          <T k="bc.cf.title" d="Teton Cost / Benefit Summary" />
        </h1>
        <p className="bc-lede"><T k="bc.cf.lede" d="Net discounted benefit after Teton fees." /></p>
        <Blocks page="cashflow">
        <B id="payback" label="Discounted payback">
          <div className="bc-two bc-stat-inline bc-three-compact bc-cf-cards">
            <Stat value={<V k={y1.key('payback.value')} label="Discounted Payback figure">{y1.payback ? `Month ${y1.payback}` : `> ${y1.horizon} mo`}</V>}>
              <T k="bc.cf.payback" d="discounted payback: paid for itself and stays paid for" />
            </Stat>
            <Stat value={<V k={capexShown ? 'bc.capex.returnOnCost.value' : 'bc.cf.returnOnCost.value'} label="Stabilized return on cost figure">{multiple(stabilizedReturn, 1)}</V>}>
              <T k="bc.cf.returnOnCost" d="stabilized return on cost: yearly gross benefit per {one} of {cost}" v={{ one: money.one, cost: capexShown ? 'annual cost of ownership' : 'subscription fees' }} />
            </Stat>
          </div>
        </B>
        <B id="table" label="Year 1 table">{y1Table(false)}</B>
        <B id="chart" label="Chart">
        <div className="bc-card bc-chart relative group/view">
          {editable && (
            // Screen only: pick the chart style; saved with the proposal.
            <ViewSwitch
                field="bcChart"
              label="Chart style"
              options={[['bar', 'Standard Bar'], ['stacked', 'Stacked Bar']] as const}
              value={layout.bcChart ?? 'bar'}
              onChange={(v) => setLayout((l) => ({ ...l, bcChart: v === 'stacked' ? 'stacked' : undefined }))}
            />
          )}
          <QuarterlyWaterfall
            cumulative
            stacked={layout.bcChart === 'stacked'}
            discountedNet={net}
            startDate={inputs.schedule.startDate}
            paybackMonth={y1.payback}
            pilotEndMonth={d.pilotEndMonth}
            labels={
              layout.bcChart === 'stacked'
                ? { gain: <T k="bc.cf.leg.gainToDate.stacked" d="Net Gain to Date" />, gainQ: <T k="bc.cf.leg.gainQ" d="90-day Net Gain" />, cost: <T k="bc.cf.leg.costToDate.stacked" d="Net Cost to Date" />, costQ: <T k="bc.cf.leg.costQ" d="90-Day Net Cost" /> }
                : { gain: <T k="bc.cf.leg.gainToDate" d="Net Gain to date" />, cost: <T k="bc.cf.leg.costToDate" d="Net Cost to date" /> }
            }
          />
        </div>
        </B>
        <B id="total" label="Total value callout">
          <div className="bc-callout bc-cf-total">
            <b><CallOut k="bc.cf.total.callout"><V k="bc.cf.total.value" label="Total value added over the term">{money(sum(net), { compact: true })}</V></CallOut></b>
            <div>
              <span className="bc-chip"><T k="bc.cf.total.chip" d="Total Value Added Over Term" /></span>
              <p>
                <T
                  k={capexShown ? 'bc.cf.total.text.capex' : 'bc.cf.total.text.opex'}
                  d={capexShown ? 'Discounted Cumulative Net Benefit over the pilot and the {years} year useful life' : 'Discounted Cumulative Net Benefit over the pilot and the {months} month term'}
                  v={{ years: numberWord(capex.ownershipMonths / 12), months: String(term) }}
                />
              </p>
            </div>
          </div>
        </B>
        </Blocks>
      </Page>
    );
  }

  // ---------- Implementation ----------
  // Several pilot go-lives ("waves"): the same plan at each, shifted to its go-live. One pilot keeps the single-plan views.
  const waves = pilots.length > 1 ? pilots : [];
  const shortDate = (iso: string) => longDate(iso).replace(/, \d{4}$/, '');
  const waveName = (w: (typeof pilots)[number]) => w.names.join(' · ');
  const WaveNo = ({ n }: { n: number }) => <span className="bc-wave-no">{n}</span>;
  const stageIn = (w: (typeof pilots)[number], id: string) => w.schedule.stages.find((x) => x.id === id && x.weeks > 0);
  const timingText = (st: (typeof stages)[number]) => `${st.weeks} ${st.weeks === 1 ? 'week' : 'weeks'} · ${weekLabel(st, true)}`;
  /** A stage card for several waves; with `dates`, a line per wave (Evaluation & Contracting: one line, a single agreement). */
  const waveCard = (st: (typeof stages)[number], i: number, dates: boolean | 'chips') => (
    <div key={st.id} className="bc-card bc-num bc-wave-card">
      <span className="bc-n">{String(i + 1).padStart(2, '0')}</span>
      <div>
        <h3>{st.name}</h3>
        <p className="bc-when">
          <V k={`impl.${st.id}.weeks`} label={`${st.name} timing`}>{timingText(st)}</V>
        </p>
        {st.description && <p><T k={`impl.${st.id}.note`} d={st.description} /></p>}
        {dates === 'chips' && (
          // Gantt view: the key under the chart names the waves, so each wave's dates are a numbered chip.
          <p className="bc-wave-chips">
            {st.standard === 'evaluation' ? (
              <span><T k="bc.impl.waves.allShort" d="All communities" />: {shortDate(st.start)} – {shortDate(st.end)}</span>
            ) : (
              waves.map((w, k) => {
                const ws = stageIn(w, st.id);
                return ws ? (
                  <span key={w.goLive}>
                    <WaveNo n={k + 1} />
                    {shortDate(ws.start)} – {shortDate(ws.end)}
                  </span>
                ) : null;
              })
            )}
          </p>
        )}
        {dates === true && (
          <RTable className="bc-wave-tbl">
            <RTbody id="waves" name="Go-live waves">
              {st.standard === 'evaluation' ? (
                <tr>
                  <td><T k="bc.impl.waves.allComm" d="All communities (one agreement)" /></td>
                  <td>{shortDate(st.start)} – {shortDate(st.end)}</td>
                </tr>
              ) : (
                waves.map((w, k) => {
                  const ws = stageIn(w, st.id);
                  return ws ? (
                    <tr key={w.goLive}>
                      <td><WaveNo n={k + 1} />{waveName(w)}</td>
                      <td>{shortDate(ws.start)} – {shortDate(ws.end)}</td>
                    </tr>
                  ) : null;
                })
              )}
            </RTbody>
          </RTable>
        )}
      </div>
    </div>
  );
  const kickoffOf = (w: (typeof pilots)[number]) => w.schedule.stages.find((x) => x.weeks > 0 && x.fromWeek <= 1 && x.toWeek >= 1) ?? null;
  const baselineOf = (w: (typeof pilots)[number]) => w.schedule.stages.find((x) => x.standard === 'baseline' && x.weeks > 0) ?? null;
  const waveSchedule = (
    <div className="bc-card bc-tbl bc-wave-sched">
      <RTable>
        <thead>
          <tr>
            <th><T k="bc.impl.waves.colWave" d="Wave" /></th>
            <th><T k="bc.impl.waves.colComm" d="Communities" /></th>
            <th><T k="bc.impl.waves.colKick" d="Kick-off" /></th>
            {waves.some(baselineOf) && <th><T k="bc.impl.waves.colBase" d="Baseline starts" /></th>}
            <th><T k="bc.impl.waves.colGo" d="Go-live" /></th>
          </tr>
        </thead>
        <RTbody id="wavesched" name="Go-live schedule">
          {waves.map((w, k) => {
            const ko = kickoffOf(w);
            const bl = baselineOf(w);
            return (
              <tr key={w.goLive}>
                <td className="bc-m"><WaveNo n={k + 1} />{waveName(w)}</td>
                <td>{w.names.length === 1 ? '1 community' : `${w.names.length} communities`}</td>
                <td>{ko ? shortDate(ko.start) : '–'}</td>
                {waves.some(baselineOf) && <td>{bl ? shortDate(bl.start) : '–'}</td>}
                <td className="bc-wave-go">{longDate(w.goLive)}</td>
              </tr>
            );
          })}
        </RTbody>
      </RTable>
    </div>
  );
  const waveKey = (
    <p className="bc-wave-key">
      {waves.map((w, k) => (
        <span key={w.goLive}>
          <WaveNo n={k + 1} />
          {waveName(w)} goes live {shortDate(w.goLive)}
          {k < waves.length - 1 ? ' · ' : '. '}
        </span>
      ))}
      <T k="bc.impl.waves.key" d="Every community follows this plan, counted back from its own go-live." />
    </p>
  );
  if (stages.length) {
    defs.implementation = (no) => (
      <Page key="implementation" no={no} crumb={<T k="bc.impl.crumb" d="Implementation · {site}" v={vars} />}>
        <p className="bc-eyebrow"><T k="bc.impl.eyebrow" d="Implementation" /></p>
        {waves.length ? (
          <>
            <h1 className="bc-h1"><T k="bc.impl.title.waves" d="Live in {n} waves, {first} to {last}." v={{ n: numberWord(waves.length), first: shortDate(waves[0].goLive), last: longDate(waves[waves.length - 1].goLive) }} /></h1>
            <p className="bc-lede"><T k="bc.impl.lede.waves" d="The same path at every pilot community, counted back from each one’s go-live. Teton’s implementation and customer success team leads each stage." /></p>
          </>
        ) : (
          <>
            <h1 className="bc-h1"><T k="bc.impl.title" d="Live at {site} on {goLive}." v={{ ...vars, goLive: goLive ?? '' }} /></h1>
            <p className="bc-lede"><T k="bc.impl.lede" d="A preliminary path from a signed order form to go-live. Teton’s implementation and customer success team leads each stage." /></p>
          </>
        )}
        <Blocks page="implementation">
        <B id="stages" label="Stages">
        <div className="relative group/view">
          {editable && (
            // Screen only: cards (default) or a Gantt chart; with several waves, the cards can also put the dates in one table.
            <div className="no-print absolute right-3 top-3 z-[5] flex gap-1.5">
              {waves.length > 0 && layout.bcImpl !== 'gantt' && (
                <ViewSwitch
                field="bcImplWaves"
                  position="relative"
                  label="Wave dates"
                  options={[['dates', 'Dates in cards'], ['schedule', 'Schedule table']] as const}
                  value={layout.bcImplWaves ?? 'dates'}
                  onChange={(v) => setLayout((l) => ({ ...l, bcImplWaves: v === 'schedule' ? 'schedule' : undefined }))}
                />
              )}
              <ViewSwitch
                field="bcImpl"
                position="relative"
                label="Stages view"
                options={[['cards', 'Cards'], ['gantt', 'Gantt']] as const}
                value={layout.bcImpl ?? 'cards'}
                onChange={(v) => setLayout((l) => ({ ...l, bcImpl: v === 'gantt' ? 'gantt' : undefined }))}
              />
              {!waves.length && layout.bcImpl === 'gantt' && (
                <>
                  <ViewSwitch
                    field="bcImplDates"
                    position="relative"
                    label="Chart dates"
                    options={[['dates', 'Dates'], ['relative', 'Month 1, 2…']] as const}
                    value={layout.bcImplDates ?? 'dates'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcImplDates: v === 'relative' ? 'relative' : undefined }))}
                  />
                  <ViewSwitch
                    field="bcImplDesc"
                    position="relative"
                    label="What happens in each stage"
                    options={[['show', 'Show'], ['hide', 'Hide']] as const}
                    value={layout.bcImplDesc ?? 'show'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcImplDesc: v === 'hide' ? 'hide' : undefined }))}
                  />
                </>
              )}
            </div>
          )}
          {waves.length > 0 ? (
            layout.bcImpl === 'gantt' ? (
              <>
                <div className="bc-card bc-gantt-card bc-wk-card">
                  <ImplementationWeeks
                    stages={stages}
                    order={draft.implementationPlan.order}
                    timing={(st) => <V k={`impl.${st.id}.weeks`} label={`${st.name} timing`}>{timingText(st)}</V>}
                  />
                </div>
                {waveKey}
                <p className="bc-eyebrow bc-gray"><T k="bc.impl.waves.cardsHead" d="The stages, with each wave’s dates" /></p>
                <div className="bc-grid2 bc-wave-grid">{stages.map((st, i) => waveCard(st, i, 'chips'))}</div>
              </>
            ) : layout.bcImplWaves === 'schedule' ? (
              <>
                {waveSchedule}
                <p className="bc-eyebrow bc-gray"><T k="bc.impl.waves.sameHead" d="The stages, the same at every community" /></p>
                <div className="bc-grid2 bc-wave-grid">{stages.map((st, i) => waveCard(st, i, false))}</div>
              </>
            ) : (
              <div className="bc-grid2 bc-wave-grid bc-wave-grid-top">{stages.map((st, i) => waveCard(st, i, true))}</div>
            )
          ) : layout.bcImpl === 'gantt' ? (
            <>
              <div className="bc-card bc-gantt-card">
                <ImplementationTimeline
                  stages={stages}
                  order={draft.implementationPlan.order}
                  goLive={pilots[0]?.goLive ?? null}
                  relative={layout.bcImplDates === 'relative'}
                  timing={(st) => (
                    <V k={`impl.${st.id}.weeks`} label={`${st.name} timing`}>
                      {st.weeks} {st.weeks === 1 ? 'week' : 'weeks'} · {weekLabel(st, true)}
                    </V>
                  )}
                />
              </div>
              <Collapse open={layout.bcImplDesc !== 'hide'}>
              <div className="relative group/desc">
              {editable && (
                <button
                  type="button"
                  data-edit-ui
                  className="no-print absolute right-0 top-0 z-[5] rounded-md bg-[rgba(15,23,32,.88)] px-2 py-1 text-[11px] text-white opacity-0 transition-opacity group-hover/desc:opacity-100 focus:opacity-100"
                  style={{ fontFamily: 'Inter, system-ui, sans-serif' }}
                  onClick={() => setLayout((l) => ({ ...l, bcImplDesc: 'hide' }))}
                  title="Remove this list (bring it back from the section's options)"
                >
                  × Remove
                </button>
              )}
              <p className="bc-eyebrow bc-gray"><T k="bc.impl.descHead" d="What happens in each stage" /></p>
              <div className="bc-desc">
                {stages.map((st, i) =>
                  st.description ? (
                    <div key={st.id}>
                      <span className="bc-n">{String(i + 1).padStart(2, '0')}</span>
                      <span>
                        <b>{st.name}.</b> <T k={`impl.${st.id}.note`} d={st.description} />
                      </span>
                    </div>
                  ) : null,
                )}
              </div>
              </div>
              </Collapse>
            </>
          ) : (
        <div className="bc-grid2">
            {stages.map((st, i) => (
              <div key={st.id} className="bc-card bc-num">
                <span className="bc-n">{String(i + 1).padStart(2, '0')}</span>
                <div>
                  <h3>{st.name}</h3>
                  <p className="bc-when">
                    <V k={`impl.${st.id}.weeks`} label={`${st.name} timing`}>
                      {st.weeks} {st.weeks === 1 ? 'week' : 'weeks'} · {weekLabel(st, true)} · {longDate(st.start).replace(/, \d{4}$/, '')} – {longDate(st.end).replace(/, \d{4}$/, '')}
                    </V>
                  </p>
                  {st.description && <p><T k={`impl.${st.id}.note`} d={st.description} /></p>}
                </div>
              </div>
            ))}
          </div>
          )}
        </div>
        </B>
        {waves.length === 0 && (
        <B id="band" label="Where the pilot sits">
        <p className="bc-eyebrow bc-gray"><T k="bc.impl.band" d="Where the pilot sits in the project" /></p>
        <div className="bc-phase">
          <div>
            <span className="bc-k"><T k="bc.impl.p1k" d="Pre-Kick Off" /></span>
            <h4><T k="bc.impl.p1" d="Order form signed" /></h4>
            <p><T k="bc.impl.p1note" d="Dates assume the order form is signed by {date}." v={{ date: contractEnd ? longDate(contractEnd.end) : 'the end of contracting' }} /></p>
          </div>
          <div>
            <span className="bc-k">{goLive}</span>
            <h4><T k="bc.impl.p2" d={anyPilot ? 'Go-live and pilot' : 'Go-live'} /></h4>
            <p>
              <T k="bc.impl.p2note" d={anyPilot ? 'A {pilot}-month pilot before the service term.' : 'Teton is live in every bed from day one.'} v={{ pilot: String(inputs.schedule.pilotLengthMonths) }} />
            </p>
          </div>
          <div>
            <span className="bc-k"><T k="bc.impl.p3k" d={anyPilot ? 'After the pilot' : 'After go-live'} /></span>
            <h4><T k="bc.impl.p3" d="{term}-month service term" v={{ term: String(term) }} /></h4>
            <p><T k="bc.impl.p3note" d="Results are measured against the baseline collected before go-live." /></p>
          </div>
        </div>
        </B>
        )}
        </Blocks>
      </Page>
    );
  }

  // ---------- The customer's team ----------
  if (hasResources) {
    defs.resources = (no) => (
      <Page key="resources" no={no} crumb={<T k="bc.team.crumb" d="Your team" />}>
        <p className="bc-eyebrow"><T k="bc.team.eyebrow" d="Estimated resource allocation" /></p>
        <h1 className="bc-h1"><T k="bc.team.title" d="{hours} hours from {customer}’s team." v={{ ...vars, hours: count(team.total) }} /></h1>
        <p className="bc-lede"><T k="resources.intro" d="Estimated hours from your team by stage. Teton’s implementation and customer success team leads each stage." /></p>
        <div className="bc-card bc-tbl bc-hrs">
          <RTable>
            <thead>
              <tr>
                <th>Role</th>
                {team.stages.map((s) => (
                  <th key={s.id}>
                    <span className="bc-dot" style={{ background: stageColor(s.id, draft.implementationPlan.order) }} />
                    {s.name}
                  </th>
                ))}
                <th className="bc-hl">Total</th>
              </tr>
            </thead>
            <RTbody id="res" name="Resource allocation">
              {team.rows.map((r) => (
                <tr key={r.id}>
                  <td className="bc-m">
                    {r.role}
                    {/* The role's description; without one, its stage notes (when no Role descriptions page carries them). */}
                    {!layout.hiddenValues.includes('roleNotes') && r.description ? (
                      <small className="bc-clamp">{r.description}</small>
                    ) : !layout.hiddenValues.includes('roleNotes') && !bcPagesOf(layout).includes('roledesc') && r.notes.some((n) => n.note) && (
                      <small className="bc-clamp">{r.notes.filter((n) => n.note).map((n) => `${n.stage}: ${n.note}`).join(' · ')}</small>
                    )}
                  </td>
                  {team.stages.map((s) => (
                    <td key={s.id}>{s.id in r.hours ? count(r.hours[s.id]) : '–'}</td>
                  ))}
                  <td className="bc-hl bc-big">{count(r.total)}</td>
                </tr>
              ))}
              <tr className="bc-tot">
                <td className="bc-m">Total hours</td>
                {team.stages.map((s) => (
                  <td key={s.id}>{count(team.stageTotals[s.id])}</td>
                ))}
                <td className="bc-hl bc-big">{count(team.total)}</td>
              </tr>
            </RTbody>
          </RTable>
        </div>
        {/* Room for sections copied from other pages and added text. */}
        <Blocks page="resources">{null}</Blocks>
      </Page>
    );
  }

  // ---------- Contents: built from the pages shown, read back from the document ----------
  defs.contents = (no) => (
    <Page key="contents" no={no} crumb={<T k="bc.toc.crumb" d="Contents" />}>
      <p className="bc-eyebrow"><T k="bc.toc.eyebrow" d="Contents" /></p>
      <h1 className="bc-h1"><T k="bc.toc.title" d="Proposal Contents" /></h1>
      <ContentsList />
      {/* Room for sections copied from other pages and added text. */}
      <Blocks page="contents">{null}</Blocks>
    </Page>
  );

  // ---------- What each role does, by stage (may run over several sheets) ----------
  {
    const stageIds = new Map(team.stages.map((st) => [st.name, st.id]));
    const items = team.stages.flatMap((st) =>
      team.rows.flatMap((r) => r.notes.filter((n) => n.stage === st.name).map((n) => ({ stageId: stageIds.get(n.stage) ?? st.id, stage: n.stage, role: r.role, hours: n.hours, note: n.note }))),
    );
    if (items.some((x) => x.note.trim())) {
      // Height budgets per sheet: the first holds the page heading; later sheets only the eyebrow.
      const hrs = (h: number) => `${count(h)} ${h === 1 ? 'hr' : 'hrs'}`;
      const chunks = paginate(items, (x) => textRowHeight(x.note, 42, 19, 28, 2), 640, 800);
      spans.roledesc = chunks.length;
      const order = draft.implementationPlan.order;
      defs.roledesc = (no) => (
        <>
          {chunks.map((chunk, ci) => (
            <Page key={`roledesc-${ci}`} no={no + ci} crumb={<T k="bc.roles.crumb" d="Your team · by stage" />}>
              <p className="bc-eyebrow"><T k="bc.roles.eyebrow" d="Estimated resource allocation – Descriptions" /></p>
              {ci === 0 && (
                <>
                  <h1 className="bc-h1"><T k="bc.roles.title" d="What your team does in each stage." /></h1>
                  <p className="bc-lede"><T k="bc.roles.lede" d="The hours from {customer}’s team, with what each role does in each stage. Teton’s implementation and customer success team leads every stage." v={vars} /></p>
                </>
              )}
              <div className="bc-card bc-tbl bc-roles-tbl" style={ci === 0 ? undefined : { marginTop: 8 }}>
                <RTable>
                  <thead>
                    <tr>
                      <th>Stage</th>
                      <th>Role</th>
                      <th>What they do</th>
                      <th className="bc-hl bc-r">Hours</th>
                    </tr>
                  </thead>
                  <RTbody id={`roles${ci}`} name="Role descriptions">
                    {chunk.map((x, k) => {
                      const firstOfStage = k === 0 || chunk[k - 1].stageId !== x.stageId;
                      const span = chunk.slice(k).findIndex((y) => y.stageId !== x.stageId);
                      const continued = k === 0 && ci > 0 && chunks[ci - 1][chunks[ci - 1].length - 1].stageId === x.stageId;
                      return (
                        <tr key={`${x.stageId}-${x.role}`}>
                          {firstOfStage && (
                            <td className="bc-m bc-roles-stage" rowSpan={span < 0 ? chunk.length - k : span}>
                              <span className="bc-dot" style={{ background: stageColor(x.stageId, order) }} />
                              {x.stage}
                              <small>{continued ? 'continued' : hrs(team.stageTotals[x.stageId] ?? 0)}</small>
                            </td>
                          )}
                          <td className="bc-m">{x.role}</td>
                          <td>{x.note || <span className="bc-quiet">–</span>}</td>
                          <td className="bc-hl bc-r" style={{ whiteSpace: 'nowrap' }}>{hrs(x.hours)}</td>
                        </tr>
                      );
                    })}
                  </RTbody>
                </RTable>
              </div>
              {/* Room for sections copied from other pages and added text (after the last sheet). */}
              {ci === chunks.length - 1 && <Blocks page="roledesc">{null}</Blocks>}
            </Page>
          ))}
        </>
      );
    }
  }

  // ---------- Terms and next steps ----------
  {
    defs.terms = (no) => (
      <Page key="terms" no={no} crumb={<T k="bc.terms.crumb2" d="Terms" />}>
        <p className="bc-eyebrow"><T k="bc.terms.eyebrow2" d="Terms" /></p>
        <h1 className="bc-h1"><T k="bc.terms.title2" d="Key Terms and Next Steps" /></h1>
        <Blocks page="terms">
          <B id="terms" label="Terms and notes">
            <p className="bc-eyebrow bc-gray"><T k="bc.terms.terms" d="Terms and notes" /></p>
            <div className="bc-card bc-terms">
              <TermsList draft={draft} />
            </div>
          </B>
          <B id="nextSteps" label="Next steps">
            <p className="bc-eyebrow bc-gray"><T k="bc.terms.next" d="Next steps" /></p>
            <div className="bc-card bc-terms">
              <TermsList draft={draft} kind="nextSteps" />
            </div>
          </B>
          {capexShown && (
            <B id="callout" label="Cost of ownership">
              <div className="bc-callout">
                <b><CallOut k="capex.ownership.callout"><V k="capex.ownership.value" label="Cost of ownership">{money(capex.ownershipTotal, { compact: capex.ownershipTotal >= 10_000_000 })}</V></CallOut></b>
                <div>
                  <span className="bc-chip"><T k="bc.terms.chip" d="Four-year cost of ownership" /></span>
                  <p><T k="bc.terms.callout" d="{equipment} of equipment paid once at install, plus {software} of software and services over four years, the useful life of the hardware. About {share} of it is equipment." v={{ equipment: money(capex.equipment), software: money(capex.software), share: `${Math.round(capex.equipmentShare * 100)}%` }} /></p>
                </div>
              </div>
            </B>
          )}
        </Blocks>
      </Page>
    );
  }

  // ---------- Assumptions ----------
  {
    defs.assumptions = (no) => (
      <Page key="assumptions" no={no} crumb={<T k="bc.assume.crumb" d="Assumptions" />}>
        <p className="bc-eyebrow"><T k="bc.assume.eyebrow" d="Assumptions" /></p>
        <h1 className="bc-h1"><T k="bc.assume.title" d="Key Assumptions" /></h1>
        <Blocks page="assumptions">
          <B id="assumptions" label="Assumptions">
            <div className="bc-card bc-assume" style={{ marginTop: 24 }}>
              {d.assumptions.map(([key, label, value]) => (
                <div key={key}>
                  <span><T k={key} d={label} /></span>
                  <b><V k={`${key}.value`} label={`${label} value`}>{value}</V></b>
                </div>
              ))}
            </div>
          </B>
          <B id="disclaimer" label="Disclaimer">
            <p className="bc-note">
              <T k="assume.disclaimer" d="Benefits are modeled estimates based on the assumptions above and the {case} case, not guaranteed results. Prices are in US dollars and exclude applicable taxes. Final pricing is set by the order form." v={{ case: caseName }} />
            </p>
          </B>
        </Blocks>
      </Page>
    );
  }

  defs.cover = () => (
    <section className="bc-page bc-cover">
      <div className="bc-blob1" />
      <div className="bc-blob2" />
      <div className="bc-cover-top">
        <Logo />
        <span className="bc-pill"><T k="bc.cover.pill" d="Prepared for {customer}" v={vars} /></span>
      </div>
      <div className="bc-cover-main">
        <p className="bc-kicker"><T k="bc.cover.kicker" d="Proposal" /></p>
        <h1 className="bc-title"><T k="customer" d={customer} /></h1>
        <p className="bc-sub">
          <T k="bc.cover.sub" d="Teton ambient monitoring for {site}’s {beds}: the investment, what it returns once live, and how quickly it pays for itself." v={vars} />
        </p>
      </div>
      <div className="bc-cover-bottom">
        <p className="bc-sig">
          <b>Proposal v{versionNo} · {sites}</b>
          <br />
          {dateLabel(savedAt)}
        </p>
        {/* The rep's own figure and caption (blank by default); the whole circle can be removed and added back. */}
        <V k="bc.cover.circle" label="Cover circle" block>
          <div className="bc-stat">
            <b><T k="bc.cover.circleValue" d="" placeholder="Add a figure" /></b>
            <span><T k="bc.cover.circleText" d="" placeholder="Add a caption" /></span>
          </div>
        </V>
      </div>
      <div className="bc-band"><T k="bc.cover.band" d="Prevention becomes measurable once the environment becomes observable." /></div>
    </section>
  );

  // ---------- Both pricing options: the investment, returns and cash flow pages compare OpEx and CapEx side by side ----------
  if (draft.presentation === 'both') {
    const annualCase = outputs.annual[outputs.roiCase];
    const opCf = buildCashFlow(inputs, annualCase, pilotMonths + term);
    const opNet = opCf.discountedNet;
    const cxNet = net; // capex: pilot + useful life
    const op = {
      upfront: d.oneTime,
      monthly: d.serviceMonthly,
      y1: kp.totalInvestment12,
      annualCost: sel.annualRoi - kp.runRateAnnualNetBenefit,
      netAnnual: kp.runRateAnnualNetBenefit,
      ret: sel.annualRoi - kp.runRateAnnualNetBenefit > 0 ? sel.annualRoi / (sel.annualRoi - kp.runRateAnnualNetBenefit) : 0,
      payback: kp.discountedPaybackMonth,
      revpor: kp.netBenefitPerOccupiedUnitMonth,
      total: sum(opNet),
      months: opNet.length,
    };
    const cx = {
      // Software billed upfront is paid with the equipment.
      upfront: capex.equipment + (capex.softwareUpfront ?? 0),
      // Software and services, plus generic items billed monthly.
      monthly: capex.softwareMonthly + (capex.itemsMonthly ?? 0),
      y1: capexCf?.investment12 ?? capex.equipment,
      annualCost: tetonAnnual,
      netAnnual: stabilizedNet,
      ret: stabilizedReturn,
      payback: y1.payback,
      revpor: d.perUnit.perOccupiedUnitMonth,
      total: sum(cxNet),
      months: cxNet.length,
    };
    // Four years from go-live, both ways: subscription fees and installation over the pilot + 48 months, against the cost of ownership.
    const years = capex.ownershipMonths / 12;
    const op4 = buildCashFlow(inputs, annualCase, pilotMonths + capex.ownershipMonths);
    const opFour = sum(op4.recurringFees) + sum(op4.install);
    const cxFour = capex.ownershipTotal;
    const perBed = (v: number) => (units > 0 ? v / units / capex.ownershipMonths : 0);
    const headRow = (first: string) => (
      <tr>
        <th>{first}</th>
        <th />
        <th className="bc-cmp-c">
          <div className="bc-cmp-pillrow"><span className="bc-cmp-pill bc-cmp-op">OpEx</span></div>
          <T k="bc.cmp.op" d="Subscription" />
        </th>
        <th className="bc-cmp-c">
          <div className="bc-cmp-pillrow"><span className="bc-cmp-pill bc-cmp-cx">CapEx</span></div>
          <T k="bc.cmp.cx" d="Purchase" />
        </th>
      </tr>
    );
    const head = headRow('Measure');
    const row = (k: string, name: string, means: string, a: React.ReactNode, b: React.ReactNode, cls = '', extra?: React.ReactNode) => (
      <tr className={cls}>
        <td className="bc-m">
          <T k={`bc.cmp.${k}`} d={name} />
          {extra}
        </td>
        <td>{means && <T k={`bc.cmp.${k}.note`} d={means} />}</td>
        <td className="bc-cmp-v bc-cmp-vop">{a}</td>
        <td className="bc-cmp-v bc-cmp-vcx">{b}</td>
      </tr>
    );
    const sec = (k: string, title: string) => (
      <tr className="bc-cmp-sec">
        <td colSpan={4}><T k={`bc.cmp.sec.${k}`} d={title} /></td>
      </tr>
    );
    const mo = <span className="bc-cmp-unit"> / mo</span>;
    const neg = (v: number) => <span className="bc-cost">−{money(v)}</span>;

    defs.scope = (no) => (
      <Page key="scope" no={no} crumb={<T k="bc.crumb" d="{customer} · Proposal" v={vars} />}>
        <p className="bc-eyebrow"><T k="bc.scope.eyebrow" d="The investment" /></p>
        <h1 className="bc-h1"><T k="bc.cmp.inv.title" d="Two ways to pay for Teton" /></h1>
        <p className="bc-lede"><T k="bc.cmp.inv.lede" d="The same program priced as a subscription (OpEx) or as an equipment purchase (CapEx), side by side." /></p>
        <Blocks page="scope-both">
          <B id="compare" label="Comparison">
            <div className="bc-card bc-tbl bc-cmp">
              <RTable>
                <thead>{head}</thead>
                <RTbody id="cmp" name="Two ways to pay">
                  {sec('pay', 'What you pay')}
                  {row('upfront', 'Upfront', capex.softwareBilling === 'upfront' ? 'Installation and sensors (OpEx), or the equipment and software & services (CapEx), net of pilot credits' : 'Installation and sensors (OpEx), or the equipment itself (CapEx), net of pilot credits', money(op.upfront), money(cx.upfront))}
                  {row('monthly', 'Monthly', `Subscription (OpEx) or software & services (CapEx), all ${count(units)} beds`, <>{money(op.monthly)}{mo}</>, <>{money(cx.monthly)}{mo}</>)}
                  {row('perBed', 'Per bed, per month', `Everything over ${numberWord(years)} years ÷ beds ÷ ${capex.ownershipMonths} months`, money(Math.round(perBed(opFour))), money(Math.round(perBed(cxFour))))}
                  {sec('time', 'Over time')}
                  {row('y1', 'Year 1 investment', 'Everything paid in the first 12 months', money(op.y1), money(cx.y1))}
                  {layout.bcFourYears &&
                    row(
                      'four',
                      'Four years from go-live',
                      `The pilot, then ${capex.ownershipMonths - pilotMonths} months of fees (OpEx, renewing at the same rate); equipment plus ${capex.ownershipMonths} months of software (CapEx)`,
                      money(opFour),
                      money(cxFour),
                      'bc-tot',
                      editable ? (
                        <button type="button" data-edit-ui className="no-print bc-cmp-x" onClick={() => setLayout((l) => ({ ...l, bcFourYears: undefined }))} aria-label="Remove Four years from go-live" title="Remove this row (you can add it back)">
                          ✕
                        </button>
                      ) : null,
                    )}
                  {sec('means', 'What it means')}
                  {row('own', 'Ownership', '', <T k="bc.cmp.own.op" d="Teton owns it" />, <T k="bc.cmp.own.cx" d="You own it" />, 'bc-cmp-text')}
                  {row('books', 'On the books', '', <T k="bc.cmp.books.op" d="Operating expense" />, <T k="bc.cmp.books.cx" d="{share} capitalized" v={{ share: `${Math.round(capex.equipmentShare * 100)}%` }} />, 'bc-cmp-text')}
                </RTbody>
              </RTable>
            </div>
          </B>
        </Blocks>
      </Page>
    );

    defs.roi = (no) => (
      <Page key="roi" no={no} crumb={<T k="bc.roi.crumb" d="What the program returns" />}>
        <p className="bc-eyebrow"><T k="bc.roi.eyebrow" d="What the program returns" /></p>
        <h1 className="bc-h1"><T k="bc.roi.title" d="Projected Return on Teton Investment" /></h1>
        <p className="bc-lede"><T k="bc.cmp.roi.lede" d="The sources of value, modeled for {site}. The benefit is the same under both pricing options; only the cost of Teton differs." v={vars} /></p>
        <Blocks page="roi-both">
          <B id="table" label="Returns">
            <div className="bc-card bc-tbl bc-cmp bc-roi-tbl">
              <RTable>
                <thead>
                  <tr>
                    <th>Source of value</th>
                    <th>What it means each year</th>
                    <th className="bc-r" colSpan={2}>Annual benefit</th>
                  </tr>
                </thead>
                <RTbody id="cmproi" name="Returns, both ways">
                  {benefitRows.map((b) => (
                    <tr key={b.key}>
                      <td className="bc-m"><T k={`${b.key}.label`} d={b.label} /></td>
                      <td colSpan={2}>
                        <T k={`${b.key}.means`} d={b.means} v={b.v} />
                      </td>
                      <td className="bc-cmp-v">{money(b.value)}</td>
                    </tr>
                  ))}
                  <tr className="bc-tot">
                    <td className="bc-m"><T k="bc.roi.gross" d="Gross Annual Benefit" /></td>
                    <td colSpan={2}><T k="bc.cmp.gross.note" d="The benefit doesn’t depend on how Teton is paid for" /></td>
                    <td className="bc-cmp-v">{money(sel.annualRoi)}</td>
                  </tr>
                  {headRow('')}
                  {row('cost', 'Cost of Teton', `OpEx: annual subscription once every community is live · CapEx: ${numberWord(years)}-year cost of ownership ÷ ${years}`, neg(op.annualCost), neg(cx.annualCost))}
                  {row('net', 'Net Annual Benefit', '', money(op.netAnnual), money(cx.netAnnual), 'bc-tot')}
                </RTbody>
              </RTable>
            </div>
          </B>
          {casesBlock()}
          {roiKeyBlock()}
          <B id="callout" label="Asset value / Fall risk">
            {roiCallout()}
          </B>
        </Blocks>
      </Page>
    );

    defs.cashflow = (no) => (
      <Page key="cashflow" no={no} crumb={<T k="bc.cf.crumb" d="Cash flow summary" />}>
        <p className="bc-eyebrow"><T k="bc.cf.eyebrow" d="Cash flow summary" /></p>
        <h1 className="bc-h1"><T k="bc.cf.title" d="Teton Cost / Benefit Summary" /></h1>
        <p className="bc-lede"><T k="bc.cmp.cf.lede" d="Net discounted benefit after Teton fees, for each pricing option." /></p>
        <Blocks page="cashflow-both">
          <B id="cards" label="Payback and return">
            <div className="bc-cmp-cards">
              {(
                [
                  ['op', 'OpEx · Subscription', op],
                  ['cx', 'CapEx · Purchase', cx],
                ] as const
              ).map(([k, label, o]) => (
                <div key={k} className={`bc-cmp-side bc-cmp-side-${k}`}>
                  <span className={`bc-cmp-pill bc-cmp-${k}`}><T k={`bc.cmp.card.${k}`} d={label} /></span>
                  <div className="bc-cmp-side-row">
                    <div><b>{o.payback ? `Month ${o.payback}` : `> ${o.months} mo`}</b><span><T k="bc.cmp.card.payback" d="discounted payback" /></span></div>
                    <div><b>{multiple(o.ret, 1)}</b><span><T k="bc.cmp.card.ret" d="stabilized return on cost" /></span></div>
                  </div>
                </div>
              ))}
            </div>
          </B>
          <B id="table" label="Totals">
            <div className="bc-card bc-tbl bc-cmp" style={{ marginTop: 12 }}>
              <RTable>
                <thead>{head}</thead>
                <RTbody id="cmptot" name="Totals, both ways">
                  {row('cf.inv', 'Total investment', 'Year 1: OpEx installation plus fees; CapEx the equipment, paid at install', neg(op.y1), neg(cx.y1))}
                  {row('cf.net', 'Stabilized Net Benefit', 'Each year, fully ramped, after the cost of Teton', money(op.netAnnual), money(cx.netAnnual))}
                  {row('cf.revpor', 'REVPOR Impact', 'Per occupied room, per month', money(op.revpor), money(cx.revpor))}
                  {row(
                    'cf.total',
                    'Total value added',
                    `Discounted cumulative net benefit over the pilot and the term (OpEx: ${term}-month term · CapEx: ${numberWord(years)}-year useful life)`,
                    <>{money(op.total, { compact: true })}<small>{op.months} months</small></>,
                    <>{money(cx.total, { compact: true })}<small>{cx.months} months</small></>,
                    'bc-tot',
                  )}
                </RTbody>
              </RTable>
            </div>
          </B>
          <B id="chart" label="Chart">
            <div className="bc-card bc-chart relative group/view">
              {editable && (
                <ViewSwitch
                field="bcCompareChart"
                  label="Chart style"
                  options={[['line', 'Line'], ['bar', 'Bar']] as const}
                  value={layout.bcCompareChart ?? 'bar'}
                  onChange={(v) => setLayout((l) => ({ ...l, bcCompareChart: v === 'line' ? 'line' : undefined }))}
                />
              )}
              <CompareChart
                opex={opNet}
                capex={cxNet}
                opexPayback={op.payback}
                capexPayback={cx.payback}
                kind={layout.bcCompareChart ?? 'bar'}
                startLabel={monthName(inputs.schedule.startDate, 1)}
                labels={{
                  opex: <T k="bc.cmp.leg.op" d="OpEx: where you stand each quarter" />,
                  capex: <T k="bc.cmp.leg.cx" d="CapEx: where you stand each quarter" />,
                  note: <T k="bc.cmp.leg.note" d="Discounted at {rate} · OpEx ends with its term" v={{ rate: costOfMoney }} />,
                }}
              />
            </div>
          </B>
        </Blocks>
      </Page>
    );
  }

  // ---------- Executive summary: one page over the whole case; its cards move, widen and come off one by one ----------
  {
    // E-Call only (and the ROI pages not added back): no ROI figures.
    const ecNoRoi = (mixInfo?.mix ?? scopeMode) === 'ecall' && !layout.bcEcRoi;
    const wide = new Set(layout.bcExecWide ?? []);
    const toggleWide = (id: string) => () =>
      setLayout((l) => {
        const w = new Set(l.bcExecWide ?? []);
        if (w.has(id)) w.delete(id);
        else w.add(id);
        return { ...l, bcExecWide: Array.from(w) };
      });
    const card = (id: string) => ({ wide: wide.has(id), onWide: editable ? toggleWide(id) : undefined });
    const company = customer;
    const structure = draft.presentation === 'both' ? 'OpEx or CapEx' : capexShown ? 'CapEx' : 'OpEx';
    const totalValue = sum(net);
    const allBeds = draft.communities.map(bedsOf);
    const careSplit = (
      [
        ['il', 'independent living'],
        ['al', 'assisted living'],
        ['mc', 'memory care'],
        ['snf', 'skilled nursing'],
      ] as const
    )
      .map(([k, label]) => [sum(allBeds.map((b) => b[k])), label] as const)
      .filter(([n]) => n > 0)
      .map(([n, label]) => `${count(n)} ${label}`);
    const careText = careSplit.length > 1 ? `${careSplit.slice(0, -1).join(', ')} and ${careSplit[careSplit.length - 1]}` : careSplit[0] ?? '';
    // Rooms' sensors plus common area sensors (shown split under the figure).
    const caExec = hasMon ? sum(draft.communities.map((c) => caSensorScope(c).total)) : 0;
    const sensorsTotal = sum(draft.communities.map(sensorsOf)) + caExec;
    const nComm = draft.communities.length;
    const head = (k: string, d0: string, page: string) => (
      <p className="bc-exec-lbl">
        <T k={k} d={d0} />
        <PageRef page={page} />
      </p>
    );
    const row = (label: React.ReactNode, value: React.ReactNode, cls = '') => (
      <tr className={cls}>
        <td>{label}</td>
        <td className="bc-r">{value}</td>
      </tr>
    );
    const gross = sel.annualRoi;
    // The terms in brief: the first sentence of each (the Terms page has them in full).
    const firstSentence = (t: string) => (t.match(/^.*?[.;](?=\s|$)/)?.[0] ?? t).trim();
    const termsText = resolveTerms(draft, 'terms', money).map((t) => firstSentence(renderText(t.template, t.vars))).filter(Boolean);
    const nextText = resolveTerms(draft, 'nextSteps', money).map((t) => renderText(t.template, t.vars).trim()).filter(Boolean);
    const execAreas = sum(pendBy.map((x) => x.areas));
    const systemImg = !(layout.bcHiddenBlocks?.execsum && 'systemimg' in layout.bcHiddenBlocks.execsum);
    // 'By community' cost: the term total (or equipment, for a purchase), or per bed.
    const perBedOn = layout.bcExecComm === 'perBed';
    const bedsAt = (i: number) => Math.max(1, inputs.communities[i]?.units ?? 0);
    const execCommCell = (i: number) => {
      if (capexShown) {
        const eq = capex.communities[i]?.equipment ?? 0;
        const sw = capex.communities[i]?.softwareMonthly ?? 0;
        const up = capex.communities[i]?.softwareUpfront ?? 0;
        if (capex.softwareBilling === 'upfront') return perBedOn ? { main: `${money(eq / bedsAt(i))} / bed`, sub: `(+ ${exact(up / bedsAt(i))} / bed software)`, side: { v: `${exact(up / bedsAt(i))} / bed`, l: 'software, upfront' } } : { main: money(eq), sub: `(+ ${money(up)} software)`, side: { v: money(up), l: 'software, upfront' } };
        return perBedOn ? { main: `${money(eq / bedsAt(i))} / bed`, sub: `(${exact(sw / bedsAt(i))} / bed / mo)`, side: { v: `${exact(sw / bedsAt(i))} / bed / mo`, l: 'software' } } : { main: money(eq), sub: `(${money(sw)} / mo)`, side: { v: `${money(sw)} / mo`, l: 'software' } };
      }
      const tot = sum(lines.filter((l) => l.communityPosition === i).map(lineTotal));
      const perBed = d.perCommunity[i].monthly / bedsAt(i);
      return perBedOn ? { main: `${exact(perBed)} / bed / mo`, sub: `(${money(tot)} over the term)`, side: { v: money(tot), l: 'over the term' } } : { main: money(tot), sub: `${exact(perBed)} per bed / mo`, side: { v: `${exact(perBed)} / bed / mo`, l: 'per bed' } };
    };
    const allBedsN = Math.max(1, sum(inputs.communities.map((c) => c.units)));
    const up0 = capex.softwareUpfront ?? 0;
    const execCommTotal = capexShown
      ? perBedOn
        ? capex.softwareBilling === 'upfront'
          ? { main: `${money(capex.equipment / allBedsN)} / bed`, sub: `(+ ${exact(up0 / allBedsN)} / bed software)`, side: { v: `${exact(up0 / allBedsN)} / bed`, l: 'software, upfront' } }
          : { main: `${money(capex.equipment / allBedsN)} / bed`, sub: `(${exact(capex.softwareMonthly / allBedsN)} / bed / mo)`, side: { v: `${exact(capex.softwareMonthly / allBedsN)} / bed / mo`, l: 'software' } }
        : capex.softwareBilling === 'upfront'
          ? { main: money(capex.equipment), sub: `(+ ${money(up0)} software)`, side: { v: money(up0), l: 'software, upfront' } }
          : { main: money(capex.equipment), sub: `(${money(capex.softwareMonthly)} / mo)`, side: { v: `${money(capex.softwareMonthly)} / mo`, l: 'software' } }
      : perBedOn
        ? { main: `${exact(d.serviceMonthly / allBedsN)} / bed / mo`, sub: `(${money(d.termTotal)} over the term)`, side: { v: money(d.termTotal), l: 'over the term' } }
        : { main: money(d.termTotal), sub: `${exact(d.serviceMonthly / allBedsN)} per bed / mo`, side: { v: `${exact(d.serviceMonthly / allBedsN)} / bed / mo`, l: 'per bed' } };
    // Post-pilot unit costs (the investment card's other view): the same unit prices as the investment page's cards.
    const execUnits = layout.bcExecInv === 'units';
    const unit = (() => {
      if (capexShown) {
        // Packages for monitored rooms (E-Call-only installation has its own row below).
        const base = grossBaseRows(capex).filter((r) => r.key !== 'ecallonly');
        const sensor = grossSensorRow(capex);
        const baseRange = { minPer: Math.min(...base.map((r) => r.minPer), Infinity), maxPer: Math.max(...base.map((r) => r.maxPer), 0) };
        return {
          install: base.length ? perUnitText(baseRange, (n) => money(n)) : money(capex.pricing.basePrice),
          sensor: sensor ? perUnitText(sensor, (n) => money(n)) : money(capex.pricing.sensorPrice),
          monthly: exact(capex.pricing.softwareRate),
        };
      }
      return { install: exact(draft.commercial.installRate), sensor: exact(draft.commercial.sensorPrice), monthly: perBedMonthly };
    })();
    // Which products the unit costs show: Resident Monitoring, E-Call, or both (by default, what the deal has).
    const unitsFor: 'rm' | 'ecall' | 'all' = !hasEc ? 'rm' : layout.bcExecUnitsFor ?? (scopeMode === 'ecall' ? 'ecall' : scopeMode === 'both' ? 'all' : 'rm');
    const ecUnit = capexShown
      ? {
          install: (() => {
            const r = grossBaseRows(capex).find((x) => x.key === 'ecallonly');
            return r ? perUnitText(r, (n) => money(n)) : exact((inov ? capex.pricing.ecallInstallInovonics : capex.pricing.ecallInstallBle) ?? (inov ? 170 : 115));
          })(),
          device: (() => {
            const sp = capex.ecallDeviceSplit;
            const ps = sp ? [...(sp.wear ? [sp.wearPrice] : []), ...(sp.wall ? [sp.wallPrice] : [])] : [];
            return ps.length ? perUnitText({ minPer: Math.min(...ps), maxPer: Math.max(...ps) }, (n) => money(n)) : exact(devicePricesOf(draft.commercial).wall);
          })(),
          monthly: exact(capex.pricing.ecallSoftware ?? 5),
        }
      : { install: exact(Number(draft.commercial.ecallInstallRate) || 0), device: exact(extraDevicePrice(draft.commercial)), monthly: exact(draft.commercial.ecallRate) };
    const unitRows = () => {
      const pre = unitsFor === 'all' ? 'E-Call ' : '';
      const k = unitsFor === 'all' ? 'all' : 'only';
      const rm = [
        row(<T k="bc.exec.unit.install" d="Installation" />, <T k="bc.exec.unit.install.v" d="{price} per bed, one-time" v={{ price: unit.install }} />),
        row(<T k="bc.exec.unit.sensors" d={dn(capexShown ? SKU.capexSensor : SKU.sensor, 'Additional Sensors')} />, <T k="bc.exec.unit.sensors.v" d="{price} per sensor, one-time" v={{ price: unit.sensor }} />),
        row(<T k="bc.exec.unit.monthly" d="Monthly Subscription" />, <T k="bc.exec.unit.monthly.v" d="{price} per bed, per month" v={{ price: unit.monthly }} />),
      ];
      const ecInstall = row(<T k={`bc.exec.unit.ec.${k}.install`} d={`${pre}Installation`.replace('E-Call Installation', 'E-Call installation')} />, <T k="bc.exec.unit.ec.install.v" d="{price} per bed, one-time" v={{ price: ecUnit.install }} />);
      const ecMonthly = row(<T k={`bc.exec.unit.ec.${k}.monthly`} d={unitsFor === 'all' ? 'E-Call subscription' : 'Monthly Subscription'} />, <T k="bc.exec.unit.ec.monthly.v" d={capexShown ? '{price} per bed, per month' : '{price} per {unit}, per month'} v={{ price: ecUnit.monthly, unit: ecUnitWord }} />);
      const ecDevice = row(<T k={`bc.exec.unit.ec.${k}.device`} d={dn(capexShown ? SKU.capexEcallDevice : wallSku, unitsFor === 'all' ? 'E-Call devices' : 'Per Device')} />, <T k="bc.exec.unit.ec.device.v" d="{price} per device, one-time" v={{ price: ecUnit.device }} />);
      // Subscription: installation, monthly, then devices. Equipment purchase: installation, devices, then software.
      const ec: Array<[string, React.ReactNode]> = capexShown ? [['ecinstall', ecInstall], ['ecdevice', ecDevice], ['ecmonthly', ecMonthly]] : [['ecinstall', ecInstall], ['ecmonthly', ecMonthly], ['ecdevice', ecDevice]];
      const volume = row(<T k="bc.exec.unit.volume" d="Volume Pricing" />, <T k="bc.exec.unit.volume.v" d="Available" />);
      const rmK: Array<[string, React.ReactNode]> = [['install', rm[0]], ['sensors', rm[1]], ['monthly', rm[2]]];
      // Keyed by name, so a row removed in one view stays tied to that row.
      return [...(unitsFor === 'ecall' ? [] : rmK), ...(unitsFor === 'rm' ? [] : ec), ['volume', volume] as [string, React.ReactNode]].map(([key, r]) => <Fragment key={key}>{r}</Fragment>);
    };
    defs.execsum = (no) => (
      <Page key="execsum" no={no} crumb={<T k="bc.exec.crumb" d="Executive summary" />}>
        <p className="bc-eyebrow"><T k="bc.exec.eyebrow" d="Executive summary" /></p>
        <h1 className="bc-h1 bc-exec-h1"><T k="bc.exec.title" d="Teton at {company} – Executive Summary" v={{ company }} /></h1>
        <p className="bc-lede"><T k="bc.exec.lede" d="A summary of what Teton would look like at {company}." v={{ company }} mix /></p>
        <div className="bc-exec-grid">
          <Blocks page="execsum">
            {!ecNoRoi && (
            <B id="kpis" label="Key figures" wide>
              <div className="bc-exec-kpis">
                <Stat value={<T k="bc.exec.k1" d={structure} />}><T k="bc.exec.k1note" d="proposed pricing structure" /></Stat>
                <Stat value={<V k={y1.key('payback.value')} label="Discounted Payback figure">{y1.payback ? `Month ${y1.payback}` : `> ${y1.horizon} mo`}</V>}><T k="bc.exec.k2note" d="discounted payback" /></Stat>
                <Stat value={<V k={capexShown ? 'bc.capex.returnOnCost.value' : 'bc.cf.returnOnCost.value'} label="Stabilized return on cost figure">{multiple(stabilizedReturn, 1)}</V>}><T k="bc.exec.k3note" d="stabilized return on cost" /></Stat>
                <Stat value={<V k="bc.cf.total.value" label="Total value added over the term">{money(totalValue, { compact: true })}</V>}><T k="bc.exec.k4note" d="total value added over the term" /></Stat>
              </div>
            </B>
            )}
            <B id="scope" label="Scope" {...card('scope')}>
              {/* Widened (⇔), it becomes the pilot page's scope table. */}
              {wide.has('scope') && pilotCostsCard ? (
                pilotCostsCard(head('bc.exec.scope', 'Scope', 'pilot'))
              ) : (
              scopeMode === 'ecall' ? (
                // E-Call only: the system, and its devices in rooms and common areas.
                <div className="bc-card bc-exec-card">
                  {head('bc.exec.scope', 'Scope', 'sitescope')}
                  <h4>
                    <T k="bc.exec.scope.ecall.h" d="Teton E-Call" />
                    <span className="bc-exec-badge">{devCard.kind}</span>
                  </h4>
                  <p>
                    <T
                      k="bc.exec.scope.ecall.p"
                      d="{devices} {dev} across {rooms} rooms{areas}, in {n}."
                      v={{ devices: count(devTotal), dev: DEV.many, rooms: count(sum(pendBy.map((x) => x.rooms))), areas: execAreas ? ` and ${count(execAreas)} common area${execAreas === 1 ? '' : 's'}` : '', n: nComm === 1 ? '1 community' : `${nComm} communities` }}
                    />
                  </p>
                  <div className="bc-exec-mini">
                    <div className="bc-exec-co"><b>{count(sum(pendBy.map((x) => x.roomPendants)))}</b><span>in rooms</span></div>
                    {execAreas > 0 && <div className="bc-exec-co"><b>{count(sum(pendBy.map((x) => x.areaPendants)))}</b><span>in common areas</span></div>}
                    <div><b>{count(devTotal)}</b><span>{DEV.many}</span></div>
                  </div>
                </div>
              ) : (
              <div className="bc-card bc-exec-card">
                {head('bc.exec.scope', 'Scope', 'sitescope')}
                <h4><T k="bc.exec.scope.h" d="{rooms} rooms across {n}" v={{ rooms: count(roomUnits), n: nComm === 1 ? '1 community' : `${nComm} communities` }} /></h4>
                <p>
                  {careText ? <T k="bc.exec.scope.p" d="{split}, from your floor plans." v={{ split: careText.charAt(0).toUpperCase() + careText.slice(1) }} /> : null}
                  {scopeMode === 'both' && <> <T k="bc.exec.scope.both" d="Resident Monitoring and {kind} E-Call." v={{ kind: devCard.kind }} /></>}
                </p>
                <div className="bc-exec-mini">
                  <div><b>{count(edgeUnits)}</b><span>Edge units</span></div>
                  <div><b>{count(sensorsTotal)}</b><span>{caExec > 0 ? `sensors, ${count(caExec)} in common areas` : 'sensors'}</span></div>
                  {scopeMode === 'both' && <div className="bc-exec-co"><b>{count(devTotal)}</b><span>{DEV.many}</span></div>}
                  <div><b>{nComm}</b><span>{nComm === 1 ? 'community' : 'communities'}</span></div>
                </div>
              </div>
              ))}
            </B>
            {layout.bcExecHardware && (
              // Off by default (added from Removed); full width by default (its ⇔ makes it one column).
              <B
                id="hardware"
                label="What gets installed"
                wide={!wide.has('hardware')}
                onWide={editable ? toggleWide('hardware') : undefined}
                onRemove={() => setLayout((l) => ({ ...l, bcExecHardware: undefined, bcExecWide: l.bcExecWide?.filter((x) => x !== 'hardware') }))}
              >
                <div className="bc-card bc-exec-card">
                  {head('bc.exec.hw', 'What gets installed', 'sitescope')}
                  {hardwareCards('exec')}
                </div>
              </B>
            )}
            {execPilot && (
              <B id="pilot" label="The pilot" {...card('pilot')}>
                <div className="bc-card bc-exec-card">
                  {head('bc.exec.pilot', 'The pilot', 'pilot')}
                  <h4><T k="bc.exec.pilot.h" d="{days} days at {name}, at {cost}" v={{ days: String(execPilot.months * 30), name: execPilot.name, cost: money(execPilot.total) }} /></h4>
                  <p><T k="bc.exec.pilot.p" d="{beds} beds go live {goLive}. After the pilot, the service term is {term} months." v={{ beds: count(execPilot.beds), goLive: goLive ?? '', term: String(term) }} /></p>
                  <div className="bc-exec-mini">
                    <div><b>{money(execPilot.install)}</b><span>installation</span></div>
                    <div><b>{money(execPilot.monthly)}</b><span>monthly</span></div>
                    <div><b>{money(execPilot.total)}</b><span>total cost</span></div>
                    <div><b>{execPilot.months} mo</b><span>pilot length</span></div>
                  </div>
                </div>
              </B>
            )}
            {pilotCommunityTable && (
              // Full width by default (its ⇔ makes it one column).
              <B id="pilotSites" label="Pilot communities" wide={!wide.has('pilotSites')} onWide={editable ? toggleWide('pilotSites') : undefined}>
                {/* Its label and page number inside the card, like the other cards. */}
                {pilotCommunityTable('expilot', 'Executive summary · pilot communities', head('bc.exec.sites', pilotSites.length === 1 ? 'The pilot community' : 'Pilot communities', 'pilot'))}
              </B>
            )}
            {scopeMode === 'ecall' && (
              <B
                id="system"
                label="The system"
                {...card('system')}
                view={
                  <ViewSwitch
                    field="bcExecSystem"
                    position="relative mx-0.5"
                    hover="!opacity-100"
                    label="The system shows"
                    options={[['features', 'Features'], ['app', 'App']] as const}
                    value={layout.bcExecSystem === 'app' ? 'app' : 'features'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcExecSystem: v === 'app' ? 'app' : undefined }))}
                  />
                }
              >
                <div className="bc-card bc-exec-card">
                  {head('bc.exec.system', 'The system', 'sitescope')}
                  {/* Widened: the device's picture beside the content, sized to the card (removable). */}
                  <div className={wide.has('system') && systemImg ? 'bc-exec-sys' : ''}>
                    <div className="min-w-0">
                      {layout.bcExecSystem === 'app' ? (
                        <div className="bc-exec-app">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src="/E-Call_App.png" alt="Teton E-Call App" />
                        </div>
                      ) : (
                        devBullets
                      )}
                    </div>
                    {wide.has('system') && systemImg && (
                      <div className="bc-exec-sys-img group/img relative">
                        {editable && (
                          <button
                            type="button"
                            data-edit-ui
                            className="no-print absolute -top-2 -right-2 z-[5] w-6 h-6 flex items-center justify-center rounded-full bg-teton-near-black text-white text-[11px] shadow opacity-0 group-hover/img:opacity-100 focus:opacity-100 transition-opacity motion-reduce:transition-none"
                            title="Remove the picture (you can add it back)"
                            aria-label="Remove the device picture"
                            onClick={() => setLayout((l) => ({ ...l, bcHiddenBlocks: { ...(l.bcHiddenBlocks ?? {}), execsum: { ...(l.bcHiddenBlocks?.execsum ?? {}), systemimg: `${devCard.kind} picture · The system` } } }))}
                          >
                            ✕
                          </button>
                        )}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={devCard.src} alt={devCard.name} />
                      </div>
                    )}
                  </div>
                </div>
              </B>
            )}
            {/* Every community: beds, sensors and / or pendants, and its cost (full width by default). */}
            <B
              id="bycomm"
              label="By community"
              wide={!wide.has('bycomm')}
              onWide={editable ? toggleWide('bycomm') : undefined}
              view={
                <>
                <ViewSwitch
                  field="bcExecComm"
                  position="relative mx-0.5"
                  hover="!opacity-100"
                  label="Cost shown as"
                  options={[['total', 'Total cost'], ['perBed', 'Per bed']] as const}
                  value={layout.bcExecComm === 'perBed' ? 'perBed' : 'total'}
                  onChange={(v) => setLayout((l) => ({ ...l, bcExecComm: v === 'perBed' ? 'perBed' : undefined }))}
                />
                {sideSwitch('excomm', 'below', 'relative mx-0.5')}
                </>
              }
            >
              {communityTable(execCommCell, execCommTotal, { id: 'excomm', name: 'Executive summary · by community', heading: head('bc.exec.comm', draft.communities.length === 1 ? 'The community' : 'By community', 'scope'), noSwitch: true })}
            </B>
            <B
              id="investment"
              label="The investment"
              {...card('investment')}
              view={
                <>
                  <ViewSwitch
                    field="bcExecInv"
                    position="relative mx-0.5"
                    hover="!opacity-100"
                    label="Investment shown as"
                    options={[['lines', 'Detail'], ['units', 'Unit costs']] as const}
                    value={execUnits ? 'units' : 'lines'}
                    onChange={(v) => setLayout((l) => ({ ...l, bcExecInv: v === 'units' ? 'units' : undefined }))}
                  />
                  {/* Unit costs on a deal with E-Call: which products they cover. */}
                  {execUnits && hasEc && (
                    <ViewSwitch
                      field="bcExecUnitsFor"
                      position="relative mx-0.5"
                      hover="!opacity-100"
                      label="Unit costs for"
                      options={[['ecall', 'E-Call only'], ['rm', 'RM only'], ['all', 'All']] as const}
                      value={unitsFor}
                      onChange={(v) => setLayout((l) => ({ ...l, bcExecUnitsFor: v }))}
                    />
                  )}
                </>
              }
            >
              {execUnits ? (
              <div className="bc-card bc-exec-card bc-exec-tbl">
                {head('bc.exec.inv.units', 'Post-Pilot', 'scope')}
                <RTable>
                  <RTbody id="exunit" name="Executive summary · post-pilot">
                    {unitRows()}
                  </RTbody>
                </RTable>
              </div>
              ) : (
              <div className="bc-card bc-exec-card bc-exec-tbl">
                {head('bc.exec.inv', 'The investment', 'scope')}
                <RTable>
                  <RTbody id="exinv" name="Executive summary · investment">
                    {capexShown ? (
                      <>
                        {basePackageRows(capex).map((r) => row(`${r.label} · ${count(r.beds)} beds × ${unitPriceText(r, (n) => money(n))}${r.credit ? '*' : ''}`, money(r.total)))}
                        {sensorRows(capex).map((r) => row(`Additional sensors · ${count(r.units)} × ${unitPriceText(r, (n) => money(n))}${r.credit ? '*' : ''}`, money(r.total)))}
                        {(capex.ecallDevices ?? 0) > 0 && row(`E-Call devices · ${ecallDeviceNote(capex, draft.commercial.ecall, money)}`, money(capex.ecallDeviceCost ?? 0))}
                        {(capex.items ?? []).filter((x) => x.billing !== 'monthly').map((x) => row(`${x.name} · ${count(x.qty)} × ${money(x.perUnit)}`, money(x.total)))}
                        {row('One-time equipment, paid at install', money(capex.equipment), 'bc-exec-tot')}
                        {row(capex.softwareBilling === 'upfront' ? 'Software & services, paid upfront' : 'Software & services', capex.softwareBilling === 'upfront' ? money(capex.softwareUpfront ?? 0) : `${money(capex.softwareMonthly)} / mo`)}
                        {(capex.items ?? []).filter((x) => x.billing === 'monthly').map((x) => row(x.name, `${money(x.total)} / mo`))}
                        {(capex.pilotFees ?? 0) > 0 && row('Pilot fees, before the purchase', money(capex.pilotFees ?? 0))}
                        {row(`${numberWord(capex.ownershipMonths / 12).replace(/^./, (c) => c.toUpperCase())}-year cost of ownership`, money(capex.ownershipTotal))}
                      </>
                    ) : (
                      <>
                        {row('One-time installation and sensors', money(d.oneTime))}
                        {row('Monthly subscription, once in service', `${money(d.serviceMonthly)} / mo`)}
                        {row('Per bed, per month', perBedMonthly)}
                        {row(`Total over the ${term}-month term`, money(d.termTotal), 'bc-exec-tot')}
                      </>
                    )}
                  </RTbody>
                </RTable>
                {capexShown && (conversionCreditOf(capex) > 0 || sensorConversionCreditOf(capex) > 0) && (
                  <p className="bc-exec-foot">
                    {sensorCreditDiffers(capex) ? (
                      <T k="bc.exec.conversionNote2" d="*Includes a {credit} conversion credit per pilot bed{sensors}." v={conversionNoteParts(capex, (n) => money(n))} />
                    ) : (
                      <T k="bc.exec.conversionNote" d="*Includes a {credit} conversion credit per pilot bed and sensor." v={{ credit: money(conversionCreditOf(capex)) }} />
                    )}
                  </p>
                )}
              </div>
              )}
            </B>
            {!ecNoRoi && (
            <B id="returns" label="What the program returns" {...card('returns')}>
              <div className="bc-card bc-exec-card bc-exec-tbl">
                {head('bc.exec.roi', 'What the program returns', 'roi')}
                {wide.has('returns') ? (
                  // Widened: each source's wording from the returns page in place of the bar; its Total column can be removed.
                  <RTable>
                    <thead>
                      <tr>
                        <th>Source of value</th>
                        <th>What it means each year</th>
                        <th className="bc-r">Total</th>
                      </tr>
                    </thead>
                    <RTbody id="exroiw" name="Executive summary · sources of value">
                      {benefitRows.map((b) => (
                        <tr key={b.key}>
                          <td className="bc-exec-src"><T k={`bc.${b.key}.label`} d={b.label} /></td>
                          <td className="bc-exec-means"><T k={`bc.${b.key}.means`} d={b.means} v={b.v} /></td>
                          <td className="bc-r">{money(b.value, { compact: true })}</td>
                        </tr>
                      ))}
                    </RTbody>
                  </RTable>
                ) : (
                <div className="bc-exec-bars">
                  {benefitRows.map((b) => (
                    <div key={b.key}>
                      <span>{b.label}</span>
                      <i style={{ width: `${gross > 0 ? Math.max(2, (b.value / gross) * 100) : 0}%` }} />
                      <em>{money(b.value, { compact: true })}</em>
                    </div>
                  ))}
                </div>
                )}
                <RTable>
                  <RTbody id="exroi" name="Executive summary">
                    {row('Gross annual benefit', money(gross), 'bc-exec-tot')}
                    {row(capexShown ? 'Cost of Teton (ownership ÷ 4)' : 'Cost of Teton (subscription)', <span className="bc-cost">−{money(tetonAnnual)}</span>)}
                    {row('Net annual benefit', money(stabilizedNet), 'bc-exec-tot')}
                  </RTbody>
                </RTable>
              </div>
            </B>
            )}
            {!ecNoRoi && (
            <B id="cashflow" label="Cash flow summary" {...card('cashflow')}>
              <div className="bc-card bc-exec-card bc-exec-tbl">
                {head('bc.exec.cf', 'Cash flow summary', 'cashflow')}
                <RTable>
                  <RTbody id="excf" name="Executive summary · cash flow">
                    {row(<><b>Total investment</b><small>{capexShown ? 'One-time equipment, paid at install' : 'Everything paid to Teton in the first 12 months'}</small></>, <span className="bc-cost">{y1.investment > 0 ? '−' : ''}{money(y1.investment)}</span>)}
                    {row(<><b>Stabilized Net Benefit</b><small>Each year, fully ramped, after the cost of Teton</small></>, money(stabilizedNet))}
                    {row(<><b>REVPOR Impact</b><small>Per occupied room, per month · {money(d.perUnit.perUnitMonth)} across all {count(inputs.cfo.portfolioUnits)} units</small></>, money(d.perUnit.perOccupiedUnitMonth))}
                  </RTbody>
                </RTable>
              </div>
            </B>
            )}
            <B id="terms" label="Key terms & next steps" {...card('terms')}>
              <div className="bc-card bc-exec-card">
                {head('bc.exec.terms', 'Key terms & next steps', 'terms')}
                <ul className="bc-exec-ul">
                  {termsText.slice(0, 3).map((t, i) => <li key={i}>{t}</li>)}
                </ul>
                {nextText.length > 0 && (
                  <>
                    <p className="bc-exec-next"><T k="bc.exec.next" d="Next" /></p>
                    <ol className="bc-exec-ul bc-exec-ol">
                      {nextText.slice(0, 4).map((t, i) => <li key={i}>{t}</li>)}
                    </ol>
                  </>
                )}
              </div>
            </B>
          </Blocks>
        </div>
      </Page>
    );
  }

  // ---------- One pagers (budgetary quotes): the three for the deal's products, shown once the rep adds them ----------
  {
    const opScope = scopeMode === 'mon' ? 'rm' : scopeMode === 'ecall' ? 'ec' : 'both';
    const quoteDate = savedAt ? new Date(savedAt).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : '';
    // The pilot's one-time charges: say how they're credited (installation and additional sensors have their own credits).
    const pilotNote = (() => {
      const ip = installCreditPhases(draft.commercial).pilot;
      const sp = sensorCreditPhases(draft.commercial).pilot;
      const pilotSensors = pilotSites.some((x) => (Number(x.dc.additionalSensors) || 0) > 0);
      if (pilotSensors && sp !== ip && (ip > 0 || sp > 0)) return 'one-time, after pilot credits';
      return ip > 0 ? `one-time, ${Math.round(ip * 100)}% credited` : 'one-time';
    })();
    const opPilot = execPilot ? { months: execPilot.months, install: execPilot.install, monthly: execPilot.monthly, total: execPilot.total, installNote: pilotNote } : null;
    for (const id of ONE_PAGERS) {
      if (onePagerParts(id).scope !== opScope) continue;
      defs[id] = (no) => (
        <Page key={id} no={no} crumb={<T k="bc.op.crumb" d="Budgetary quote" />}>
          <OnePagerBody
            id={id}
            draft={draft}
            customer={customer}
            community={sites}
            quoteDate={quoteDate}
            pilot={opPilot}
            pilotTable={pilotCommunityTable ? pilotCommunityTable(`${id}-pilot`, 'Pilot communities · One pager') : null}
            Blocks={Blocks}
            B={B}
          />
        </Page>
      );
    }
    // The options comparison (the deal and its scenarios): three pages, or one, once the rep adds it.
    for (const id of CMP_PAGES) {
      defs[id] = (no) => (
        <Page key={id} no={no} crumb={<T k="bc.cmp.crumb" d="Options" />}>
          <ComparisonPage id={id} draft={cmpDraft} book={book} customer={customer} community={sites} quoteDate={quoteDate} pilot={opPilot} Blocks={Blocks} B={B} />
        </Page>
      );
    }
  }

  // The communities the scope picker lists (only when the deal's plans are loaded, i.e. the rep's view).
  const scopeInfo = scopeData ? { communities: draft.communities.map((c) => ({ id: c.id, name: c.name || 'Community', cares: communityDevices(c, ecallDeal).cares.join(', ') })), approved: !!scopeStamp } : null;
  // ---------- Scope pages (+ Add → Floor plans & scope): community summaries, all communities, floor plan pages ----------
  const scopeTitles: Record<string, string> = {};
  {
    const names = deviceNames(draft.commercial.ecall === 'none' ? 'ble' : draft.commercial.ecall);
    const devNames = { wear: cn(inov ? SKU.ecallInoPendant : SKU.ecallBleWearable, names.wear), wall: cn(wallSku, names.wall) };
    const notesOn = layout.bcScopeNotes !== 'off';
    const plans = scopeData?.plans ?? [];
    const stamp = scopeStamp ? { approvedAt: scopeStamp.approvedAt } : null;
    const crumb = <T k="bc.sc.crumb" d="Scope" />;
    for (const id of bcPagesOf(layout)) {
      const sp = parseScopePage(id);
      if (!sp) continue;
      if (sp.kind === 'all') {
        const list = draft.communities.map((c) => communityDevices(c, ecallDeal)).filter((d) => d.rows.length || d.areas);
        const total = sumDevices(list);
        scopeTitles[id] = 'Scope summary · all communities';
        defs[id] = (no) => (
          <Page key={id} no={no} crumb={crumb}>
            <AllScopeBody list={list} total={total} names={devNames} stamp={stamp} approved={!!stamp} />
          </Page>
        );
      } else if (sp.kind === 'sum') {
        const c = draft.communities.find((x) => scopeKey(x.id) === sp.key);
        if (!c) continue;
        const own = plans.filter((p) => p.communityId === c.id);
        const notes = notesOn ? (scopeData?.notes ?? []).filter((x) => own.some((p) => p.id === x.planId)) : null;
        const d = communityDevices(c, ecallDeal);
        scopeTitles[id] = `${d.name} · scope summary`;
        defs[id] = (no) => (
          <Page key={id} no={no} crumb={crumb}>
            <CommunityScopeBody d={d} plans={own} notes={notes} names={devNames} stamp={stamp} />
          </Page>
        );
      } else {
        const plan = plans.find((p) => p.id === sp.planId);
        const c = plan && draft.communities.find((x) => x.id === plan.communityId);
        // A plan deleted since (or not in this version's communities): the page drops out.
        if (!plan || !c || !scopeData) continue;
        const p = productsOf(c);
        const products = (ecallDeal ? p : Object.fromEntries(Object.entries(p).map(([k, v]) => [k, { ...v, ecall: false }]))) as CareProducts;
        const title = `${c.name || 'Community'} · ${plan.name.replace(/\.[a-z0-9]+$/i, '')}${sp.page > 1 ? ` · page ${sp.page}` : ''}`;
        scopeTitles[id] = title;
        const args = {
          url: scopeData.fileUrl(plan.id),
          mime: plan.mime,
          planId: plan.id,
          planName: plan.name.replace(/\.[a-z0-9]+$/i, ''),
          communityName: c.name || 'Community',
          types: normalizeRoomTypes(c.roomTypes),
          allowancePct: normalizeAllowance(c.sensorAllowancePct),
          notes: notesOn ? (scopeData.notes.filter((x) => x.planId === plan.id) as unknown as PlanNote[]) : [],
          products,
          areas: normalizeCommonAreas(c.commonAreas),
          devices: ecallDeal && (['il', 'al', 'mc', 'snf'] as const).some((k) => products[k].ecall) ? 'devices' : null,
          stamp: stamp ? { approvedAt: stamp.approvedAt, approvedBy: '' } : null,
          stampProspect: true,
          onlyPage: sp.page,
        };
        defs[id] = (no) => (
          <Page key={id} no={no} crumb={<>{crumb} · {c.name || 'Community'}</>}>
            <PlanPageBody args={args} title={title} />
          </Page>
        );
      }
    }
  }

  // E-Call only has no ROI benefits: the return, four cases and cash flow pages are off unless the rep adds them back.
  if ((mixInfo?.mix ?? scopeMode) === 'ecall' && !layout.bcEcRoi) {
    delete defs.roi;
    delete defs.summary;
    delete defs.cashflow;
    delete defs.success;
    delete defs.whatif;
    delete defs.impact;
    delete defs.expect;
  }
  // Just one page (for a page showing another mix).
  if (only) return defs[only] ? <>{defs[only](onlyNo ?? 1)}</> : null;
  // A page set to another mix the deal prices (options panel).
  const altOf = (id: string): Mix | null => {
    const m = layout.bcPageMix?.[id];
    if (!m || !mixInfo?.original) return null;
    const v = viewOrOwn(mixInfo.original.draft, m);
    return v !== mixInfo.mix ? v : null;
  };
  const custom = layout.bcCustom ?? {};
  const order = bcPagesOf(layout).filter((id) => defs[id] || custom[id] || (altOf(id) && !custom[id]));
  const registry = buildRegistry(defs, custom, defaults);
  const hiddenPages = new Set(layout.bcHiddenPages ?? []);

  const lastShown = [...order].reverse().find((p) => !hiddenPages.has(p)) ?? order[order.length - 1];
  return (
    <BcRegistryContext.Provider value={registry}>
    <ScopeTitlesCtx.Provider value={scopeTitles}>
    <InspectorProvider enabled={editable}>
    <article id={articleId} className="bc-doc" data-format="businessCase" data-insp={editable ? '' : undefined}>
      {/* Each sheet is a full Letter page with its own margins. Setting the document's page (rather than a named page)
          keeps the browser from starting a fresh, empty sheet before the cover. */}
      <style>{'@page { size: Letter; margin: 0; }'}</style>
      <ReportPages order={order} layout={layout} />
      {order.map((id, i) => {
        // Sheet number: one per page before this, more for pages that run over several sheets. Pages hidden from the
        // prospect aren't printed, so they don't count.
        const no = 1 + order.slice(0, i).filter((p) => !hiddenPages.has(p)).reduce((n, p) => n + (spans[p] ?? 1), 0);
        return (
        <PageSlot key={id} id={id} index={i} order={order} last={id === lastShown}>
          {custom[id] ? (
            <Page no={no} crumb={custom[id].header?.eyebrow?.trim() || custom[id].title || 'Added page'}>
              {custom[id].header && editable ? (
                <span className="contents">
                  {(['eyebrow', 'lede'] as const).map((f, n) => (
                    <ViewSwitch
                      key={f}
                      label={f === 'eyebrow' ? 'Eyebrow' : 'Subtext'}
                      position={`absolute right-3 ${n ? 'top-12' : 'top-3'}`}
                      hover="group-hover/page:opacity-100"
                      options={[['on', 'Show'], ['off', 'Hide']] as const}
                      value={custom[id].header![f] === null ? 'off' : 'on'}
                      onChange={(v) => setLayout((l) => { const h = l.bcCustom?.[id]?.header; return h ? patchCustom('bcCustom', id, { header: { ...h, [f]: v === 'on' ? '' : null } })(l) : l; })}
                    />
                  ))}
                </span>
              ) : null}
              {custom[id].header && custom[id].header!.eyebrow !== null && (editable || custom[id].header!.eyebrow) ? (
                <p className="bc-eyebrow bc-custom-eyebrow">
                  <CustomTitle id={id} title={custom[id].header!.eyebrow ?? ''} store="bcCustom" field="eyebrow" label="Eyebrow" />
                </p>
              ) : null}
              <h1 className={custom[id].header ? 'bc-h1' : 'bc-h1 bc-custom-title'}>
                <CustomTitle id={id} title={custom[id].title} store="bcCustom" label={custom[id].header ? 'Page heading' : 'Section heading'} />
              </h1>
              {custom[id].header && custom[id].header!.lede !== null && (editable || custom[id].header!.lede) ? (
                <p className="bc-lede">
                  <CustomTitle id={id} title={custom[id].header!.lede ?? ''} store="bcCustom" field="lede" label="Add a short intro to this page (optional)" />
                </p>
              ) : null}
              <RichBody id={id} html={custom[id].html} store="bcCustom" className="proposal-rich bc-rich" />
              {/* Sections copied here from other pages. */}
              <Blocks page={id}>{null}</Blocks>
            </Page>
          ) : altOf(id) ? (
            <AltMixPage id={id} no={no} view={altOf(id)!} />
          ) : (
            defs[id](no)
          )}
        </PageSlot>
        );
      })}
      <AddPageZone at={null} />
    </article>
    <AddMenu onePagers={onePagerInfo(draft)} scope={scopeInfo} preview={(l, page, e) => <AddPreviewPage props={{ draft, outputs, lines, versionNo, savedAt }} layout={l} page={page} edits={e} />} />
    </InspectorProvider>
    </ScopeTitlesCtx.Provider>
    </BcRegistryContext.Provider>
  );
}
