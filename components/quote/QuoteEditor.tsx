'use client';

/**
 * The deal input form. Holds one QuoteDraft in react-hook-form, runs the
 * engine and guardrails on every change (client-side, for the live preview),
 * autosaves the draft, and freezes it as a version on demand — the server
 * recomputes outputs from the stored inputs when it freezes.
 */
import { leavingOnPurpose } from '@/lib/client/leave';
import { LineupContext } from './LineupContext';
import Link from 'next/link';
import { AgreementButton } from '@/components/agreement/AgreementButton';
import { SignedAgreementCard, SigningAlert, SigningCard, useSigning } from '@/components/agreement/Signing';
import { FinalPdfsBanner } from '@/components/agreement/FinalPdfs';
import { useRouter } from 'next/navigation';
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { FormProvider, useForm, useWatch } from 'react-hook-form';
import { runModel, type ModelInputs, type ModelResult } from '@/lib/model';
import { priceBook, SKU } from '@/lib/pricing/catalog';
import { evaluateGuardrails, type GuardrailResult } from '@/lib/pricing/guardrails';
import { pilotPolicy } from '@/lib/pricing/pilot';
import { normalizeDraft, type QuoteDraft } from '@/lib/quote/draft';
import { changeLines, diffDrafts } from '@/lib/quote/diff';
import { versionChanges } from '@/lib/quote/liveFields';
import type { LiveSync } from '@/lib/data/liveSync';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import type { QuoteEditorData, VersionSummary } from '@/lib/data/quotes';
import { CommunitiesSection } from './CommunitiesSection';
import { ImplementationSection } from './ImplementationSection';
import { TermsSection } from './TermsSection';
import { ResourcesSection } from './ResourcesSection';
import { RailSlotContext, type RailSlot } from './RailSlot';
import { FloorPlansProvider } from './FloorPlans';
import { KpiPreview, VersionsPanel } from './ResultsRail';
import { carryScope, describeScope, scopeChanges } from '@/lib/quote/scopeWork';
import { NotificationsPanel } from './NotificationsPanel';
import { InputCommentsButton, InputCommentsProvider, SHOW_SECTION } from './InputComments';
import { TasksPanel } from './TasksPanel';
import { ScrollRow } from '@/components/form/ScrollRow';
import { AccessContext, useAccess } from './AccessContext';
import { CollaboratorsPanel } from './CollaboratorsPanel';
import { FloorPlansPanel } from './FloorPlansPanel';
import { DealDetailsPanel } from './DealDetailsPanel';
import type { DealAccess } from '@/lib/data/access';
import { ScenariosSection } from './ScenariosSection';
import { PricingSection, RoiAssumptionsSection, RoiSetupSection } from './sections';
import { revealInvalidSections, SectionsProvider, useSections } from '@/components/form/SectionsContext';
import { Collapse, PaneVisibleContext, ReadOnlyContext, SectionFixedContext } from '@/components/form/fields';
import { canAutoFocus } from '@/lib/client/focus';
import { DealRoomTile, TileHeaderContext } from './DealLinkButtons';
import { ASSUMPTION_GROUPS, DealTabs, ReadinessPanel, TAB_SECTIONS, tabOfSection, type DealTab } from './DealNavigator';
import { DealMenu } from './DealMenu';
import { ArchivedBanner } from './ArchivedBanner';
import { AgreementAlert, useDealAgreement } from './AgreementAlert';
import { ProposalAlert, useDealProposalRequest } from './ProposalAlert';
import { DealStages, useDealStage } from './DealStages';
import { DealHeaderCards, StagePill } from './DealHeaderCards';
import { ApproveScopeDialog, ScopeApprovalContext, scopeApprovalState } from './ScopeApproval';
import { useMoney } from '@/components/money';
import { CatchUpDialog, LinkBehind, MovedToast } from './LinkCatchUp';
import type { CatchUp } from '@/lib/data/linkCatchUp';

const navLink = (active: boolean) => `block px-3 py-1.5 rounded-md hover:bg-teton-off-white ${active ? 'text-teton-ink font-medium' : 'text-teton-dark-gray'}`;

/** Scroll the input tabs' contents to just under the pinned tabs (only the page's own scroller moves). */
function scrollToInputs() {
  setTimeout(() => {
    const g = document.getElementById('deal-inputs');
    const bar = document.querySelector<HTMLElement>('[role="tablist"][aria-label="Deal inputs"]')?.parentElement;
    if (!g || !bar) return;
    let sc = g.parentElement;
    while (sc && !/(auto|scroll)/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
    const el = sc ?? document.scrollingElement;
    if (!el) return;
    const top = sc ? sc.getBoundingClientRect().top : 0;
    const delta = g.getBoundingClientRect().top - (top + (parseFloat(getComputedStyle(bar).top) || 0) + bar.offsetHeight);
    el.scrollBy({ top: delta, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, 30);
}

/** One input tab's contents. Single-section tabs are always open; Implementation and Assumptions keep collapsible sections. */
function TabPane({ id, tab, fixed = false, group, children }: { id: DealTab; tab: DealTab; fixed?: boolean; /** Its sections count as one for comments (Assumptions). */ group?: string; children: React.ReactNode }) {
  const sections = useSections();
  // Expand / collapse all reaches the groups inside ROI Assumptions too.
  const ids = id === 'assumptions' ? [...TAB_SECTIONS[id], ...ASSUMPTION_GROUPS] : TAB_SECTIONS[id];
  const allOpen = ids.every((i) => sections.isOpen(i));
  return (
    <PaneVisibleContext.Provider value={id === tab}>
    <div role="tabpanel" id={`tabpanel-${id}`} aria-labelledby={`tab-${id}`} hidden={id !== tab} className="tab-pane-in space-y-4">
      {!fixed && (
        <div className="max-sm:hidden flex justify-end -mt-1 -mb-2">
          <button type="button" className="btn-ghost py-1" onClick={() => ids.forEach((i) => sections.setOpen(i, !allOpen))}>
            {allOpen ? 'Collapse all' : 'Expand all'}
          </button>
        </div>
      )}
      {fixed ? (
        <SectionFixedContext.Provider value={true}>{children}</SectionFixedContext.Provider>
      ) : group ? (
        <div id={id} data-group={id} data-title={group} className="space-y-4">
          {children}
        </div>
      ) : (
        children
      )}
    </div>
    </PaneVisibleContext.Provider>
  );
}

type SaveState = 'saved' | 'pending' | 'saving' | 'error' | 'conflict';

/** Sections start collapsed; each header shows a one-line summary. */
/** Save version: the site's purple (not black like the other buttons), with a save icon, so it isn't mistaken for them. */
const saveBtn =
  'inline-flex flex-none items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#6E5BD0] px-4 py-2 text-sm font-medium text-white transition-colors duration-200 hover:bg-[#5B4BC0] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6E5BD0]/40 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-[#6E5BD0]';
const SaveIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 flex-none" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
    <path d="M17 21v-8H7v8M7 3v5h8" />
  </svg>
);

export function QuoteEditor({ initial, access }: { initial: QuoteEditorData; access: DealAccess }) {
  // The input tab showing; opening a section anywhere (a link, a check that failed) switches to the tab that holds it.
  const [tab, setTab] = useState<DealTab>('pricing');
  // ?tab=implementation (e.g. from the deal room's Implementation plan section) opens that tab once.
  useEffect(() => {
    const u = new URL(window.location.href);
    const want = u.searchParams.get('tab');
    if (!want) return;
    if ((['pricing', 'communities', 'implementation', 'terms', 'assumptions'] as const).includes(want as DealTab)) setTab(want as DealTab);
    u.searchParams.delete('tab');
    window.history.replaceState(null, '', u.pathname + u.search + u.hash);
  }, []);
  const onOpen = useCallback((id: string) => {
    const t = tabOfSection(id);
    if (t) setTab(t);
  }, []);
  useEffect(() => {
    const on = (e: Event) => onOpen(String((e as CustomEvent).detail));
    window.addEventListener(SHOW_SECTION, on);
    return () => window.removeEventListener(SHOW_SECTION, on);
  }, [onOpen]);
  return (
    <SectionsProvider defaultOpen={false} onOpen={onOpen}>
      <AccessContext.Provider value={access}>
        <QuoteEditorBody initial={initial} tab={tab} setTab={setTab} />
      </AccessContext.Provider>
    </SectionsProvider>
  );
}

function QuoteEditorBody({ initial, tab, setTab }: { initial: QuoteEditorData; tab: DealTab; setTab: (t: DealTab) => void }) {
  const money = useMoney();
  const sections = useSections();
  // Switching tabs while scrolled down a long one: bring the new tab's top up under the pinned tabs.
  const firstTab = useRef(true);
  useEffect(() => {
    if (firstTab.current) {
      firstTab.current = false;
      return;
    }
    const g = document.getElementById('deal-inputs');
    const tabs = document.querySelector('[role="tablist"][aria-label="Deal inputs"]');
    if (g && tabs && g.getBoundingClientRect().top < tabs.getBoundingClientRect().bottom) scrollToInputs();
  }, [tab]);
  // The sticky header's height, as --hdr-h on the form (it grows with the unsaved-changes bar).
  const headerRef = useRef<HTMLElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => {
    const h = headerRef.current;
    const f = formRef.current;
    if (!h || !f) return;
    const set = () => f.style.setProperty('--hdr-h', `${h.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(h);
    return () => ro.disconnect();
  }, []);
  // The rail column can host the Communities editor panel (wide screens only; below xl the rail sits under the form).
  const [railEl, setRailEl] = useState<HTMLDivElement | null>(null);
  const [railActive, setRailActive] = useState(false);
  const [railBeside, setRailBeside] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1280px)');
    const on = () => setRailBeside(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  // The community drawer: full height at the right of the window, its left edge in line with the Scope card.
  const [drawerLeft, setDrawerLeft] = useState<number | null>(null);
  useEffect(() => {
    if (!railActive) return;
    const measure = () => {
      const sc = document.querySelector('[data-card="scope"]');
      setDrawerLeft(sc ? Math.round(sc.getBoundingClientRect().left) : null);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [railActive]);
  const railSlot = useMemo<RailSlot>(() => ({ el: railBeside ? railEl : null, setActive: setRailActive }), [railBeside, railEl]);
  const methods = useForm<QuoteDraft>({ defaultValues: initial.draft, mode: 'onChange' });
  const { control, getValues, register, trigger, formState } = methods;
  const book = useMemo(() => priceBook(initial.products), [initial.products]);

  const values = useWatch({ control }) as QuoteDraft;
  const deferred = useDeferredValue(values);
  const computed = useMemo((): { inputs: ModelInputs | null; result: ModelResult | null; guardrails: GuardrailResult | null; error: string | null } => {
    try {
      if (!deferred.communities?.length) return { inputs: null, result: null, guardrails: null, error: 'Add a community to see results.' };
      const inputs = toModelInputs(deferred);
      return {
        inputs,
        result: runModel(inputs),
        guardrails: evaluateGuardrails(deferred, book[SKU.platform]?.list, { ble: book[SKU.ecallBle]?.list ?? 10, inovonics: book[SKU.ecallInovonics]?.list ?? 15 }, money, pilotPolicy(book, money.fmt.code)),
        error: null,
      };
    } catch (e) {
      return { inputs: null, result: null, guardrails: null, error: e instanceof Error ? e.message : String(e) };
    }
  }, [deferred, book, money]);

  // ---- autosave ----
  const access = useAccess();
  // Edit Inputs or Edit Scope: the draft can change (the server checks what changed against what's allowed).
  const canEdit = access.inputs || access.scope;
  const agreement = useDealAgreement(initial.quoteId);
  const proposalRequest = useDealProposalRequest(initial.quoteId);
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const lastSaved = useRef(JSON.stringify(initial.draft));
  // The draft revision this tab last saw; the server refuses saves based on an older one.
  const baseRev = useRef<string | null>(initial.draftUpdatedAt);
  const conflicted = useRef(false);
  // This tab, so its own saves never count as "changed elsewhere".
  const tabId = useRef(`tab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`);
  // What the last save did with the updates that save themselves (names, wording, timeline, ROI assumptions).
  const [live, setLive] = useState<LiveSync | null>(null);
  // Set once the version list's loader exists (below): a version saved automatically moves the list on.
  const adoptRef = useRef<((editor: QuoteEditorData, withDraft: boolean) => void) | null>(null);
  const putDraft = useCallback(async (snapshot: string, force = false): Promise<boolean> => {
    const res = await fetch(`/api/quotes/${initial.quoteId}/draft`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ draft: JSON.parse(snapshot), baseUpdatedAt: baseRev.current, tab: tabId.current, ...(force ? { force: true } : {}) }),
    });
    if (res.status === 409) {
      conflicted.current = true;
      setSaveState('conflict');
      return false;
    }
    if (!res.ok) {
      setSaveState('error');
      return false;
    }
    const body = (await res.json()) as { updatedAt: string; live?: LiveSync | null; editor?: QuoteEditorData | null };
    baseRev.current = body.updatedAt;
    lastSaved.current = snapshot;
    // Keep "saved as vN automatically" in view while later edits keep landing in that same version.
    const next = body.live;
    if (next) setLive((prev) => (prev?.kind === 'auto' && next.kind === 'updated' && next.versionId === prev.versionId ? prev : next));
    if (body.editor) adoptRef.current?.(body.editor, false);
    return true;
  }, [initial.quoteId]);
  // One save at a time: each waits for the one before and sends what's on screen then (skipped if already saved).
  // Two saves in flight at once used to send the same base revision, and the second came back "changed elsewhere".
  const chain = useRef<Promise<boolean>>(Promise.resolve(true));
  const saveLatest = useCallback((): Promise<boolean> => {
    const run = async () => {
      if (conflicted.current) return false;
      const snapshot = JSON.stringify(getValues());
      if (snapshot === lastSaved.current) return true;
      return putDraft(snapshot);
    };
    const next = chain.current.then(run, run);
    chain.current = next.catch(() => false);
    return next;
  }, [getValues, putDraft]);
  /** A real conflict: keep this tab's version (it replaces the newer one). */
  async function keepMine() {
    conflicted.current = false;
    setSaveState('saving');
    try {
      if (await putDraft(JSON.stringify(getValues()), true)) setSaveState('saved');
    } catch {
      setSaveState('error');
    }
  }
  useEffect(() => {
    const snapshot = JSON.stringify(values);
    if (conflicted.current || !canEdit) return;
    if (snapshot === lastSaved.current) {
      // Edited and then put back before the autosave fired: nothing to save.
      setSaveState((st) => (st === 'pending' ? 'saved' : st));
      return;
    }
    setSaveState('pending');
    const t = setTimeout(async () => {
      setSaveState('saving');
      try {
        if (await saveLatest()) setSaveState(JSON.stringify(getValues()) === lastSaved.current ? 'saved' : 'pending');
      } catch {
        setSaveState('error');
      }
    }, 1000);
    return () => clearTimeout(t);
  }, [values, getValues, saveLatest, canEdit]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (saveState !== 'saved' && !leavingOnPurpose()) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [saveState]);

  // ---- save version ----
  const [versions, setVersions] = useState<VersionSummary[]>(initial.versions);
  const latestSaved = versions.filter((v) => v.status !== 'draft').sort((a, b) => b.versionNo - a.versionNo)[0];
  // The version the draft is based on; unsaved changes are measured against it.
  const [active, setActive] = useState<{ id: number | null; inputs: QuoteDraft | null }>({ id: initial.activeVersionId, inputs: initial.activeInputs });
  const activeVersion = versions.find((v) => v.id === active.id) ?? latestSaved;
  const pending = useMemo(() => {
    if (!active.inputs) return [];
    try {
      // Only what needs a new version (prices, quantities, scope): the rest saves itself (lib/quote/liveFields).
      return changeLines(versionChanges(normalizeDraft(active.inputs), normalizeDraft(deferred)));
    } catch {
      return [];
    }
  }, [active.inputs, deferred]);
  const [changesOpen, setChangesOpen] = useState(false);
  useEffect(() => {
    adoptRef.current = (editor, withDraft) => adopt(editor, withDraft);
  });
  const [activating, setActivating] = useState(false);
  const { reset } = methods;
  /** Load the server's editor state after a save or a Make Active: versions, the active one and (optionally) the draft. */
  const adopt = useCallback(
    (editor: QuoteEditorData, withDraft: boolean) => {
      setVersions(editor.versions);
      setDraftNo(editor.draftVersionNo);
      setActive({ id: editor.activeVersionId, inputs: editor.activeInputs });
      baseRev.current = editor.draftUpdatedAt;
      if (withDraft) {
        lastSaved.current = JSON.stringify(editor.draft);
        reset(editor.draft);
        setSaveState('saved');
      }
    },
    [reset],
  );
  async function removeVersion(v: VersionSummary) {
    setActivating(true);
    setVersionError(null);
    try {
      const res = await fetch(`/api/quotes/${initial.quoteId}/versions/${v.id}`, { method: 'DELETE' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      // The draft is untouched; only the list and the active version change.
      adopt(body.editor, false);
    } catch (e) {
      setVersionError(e instanceof Error ? e.message : 'Could not delete that version');
    } finally {
      setActivating(false);
    }
  }
  // Scope work in the draft that isn't in the active version (rooms tagged, rooms, sensors), in words.
  const scopeLost = useMemo(() => {
    if (!active.inputs) return [];
    try {
      return scopeChanges(normalizeDraft(active.inputs), normalizeDraft(deferred)).map(describeScope);
    } catch {
      return [];
    }
  }, [active.inputs, deferred]);
  // Make Active with unsaved changes asks first (and offers to keep the scope work).
  const [activateAsk, setActivateAsk] = useState<VersionSummary | null>(null);
  async function makeActive(v: VersionSummary, confirmed?: 'all' | 'keepScope') {
    if (pending.length && !confirmed) return setActivateAsk(v);
    setActivateAsk(null);
    const before = getValues();
    setActivating(true);
    setVersionError(null);
    try {
      const res = await fetch(`/api/quotes/${initial.quoteId}/versions/${v.id}/activate`, { method: 'POST' });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);
      adopt(body.editor, true);
      // Keep the scope work: the newly active version's inputs with this draft's room types (autosaves).
      if (confirmed === 'keepScope') reset(carryScope(normalizeDraft(body.editor.draft), normalizeDraft(before)));
      setChangesOpen(false);
    } catch (e) {
      setVersionError(e instanceof Error ? e.message : 'Could not make that version active');
    } finally {
      setActivating(false);
    }
  }
  const [draftNo, setDraftNo] = useState(initial.draftVersionNo);
  const [noteOpen, setNoteOpen] = useState(false);
  // On a phone the buttons scroll sideways: opening the name box brings the save button into view.
  const saveBtnRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!noteOpen) return;
    requestAnimationFrame(() => {
      // The sideways-scrolling row the button sits in: scroll it to its end (the save button, then the ⋮ menu).
      let el = saveBtnRef.current?.parentElement ?? null;
      while (el && el.scrollWidth <= el.clientWidth + 1) el = el.parentElement;
      if (el && el !== document.documentElement && el !== document.body) el.scrollTo({ left: el.scrollWidth, behavior: 'smooth' });
    });
  }, [noteOpen]);
  const [note, setNote] = useState('');
  const [versionError, setVersionError] = useState<string | null>(null);
  const [savingVersion, setSavingVersion] = useState(false);

  /** Products and valid fields: else says what to fix (and opens it). */
  async function readyToSave(): Promise<boolean> {
    setVersionError(null);
    if (Array.isArray(getValues('products')) && !getValues('products')!.length) {
      setVersionError('Add a product in Products & Pricing first.');
      setNoteOpen(false);
      sections.setOpen('pricing', true);
      return false;
    }
    if (!(await trigger())) {
      setVersionError('Fix the highlighted fields first.');
      setNoteOpen(false);
      // Fields in collapsed sections are hidden, not removed: open those sections and scroll to the first.
      requestAnimationFrame(() => revealInvalidSections(sections.setOpen));
      return false;
    }
    return true;
  }

  // Save version when the shared link shows an older version: ask whether to move it too (LinkCatchUp).
  const [catchUp, setCatchUp] = useState<CatchUp | null>(null);
  const [behind, setBehind] = useState<{ fromId: number; fromNo: number; toId: number; toNo: number; figures: CatchUp['figures'] } | null>(null);
  const [moved, setMoved] = useState<{ text: string; fromId: number; fromNo: number; toId: number; toNo: number; figures: CatchUp['figures'] } | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const moveLink = async (versionId: number, notify = false, figures: CatchUp['figures'] = []) => {
    const r = await fetch(`/api/quotes/${initial.quoteId}/share/catch-up`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ versionId, notify, figures }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Could not update the link');
    return j as { versionNo: number; emailed: string[] };
  };

  /** Save version, first asking about the shared link when it shows an older version. */
  async function saveWithAsk(noteOverride?: string) {
    if (!(await readyToSave())) return;
    await chain.current;
    const info = (await fetch(`/api/quotes/${initial.quoteId}/share/catch-up`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { ask: false }))
      .catch(() => ({ ask: false }))) as CatchUp;
    if (info.ask) {
      askNote.current = noteOverride;
      setCatchUp(info);
      return;
    }
    await saveVersion(noteOverride);
  }
  const askNote = useRef<string | undefined>(undefined);

  async function answerCatchUp(update: boolean, notify = false) {
    const info = catchUp;
    if (!info?.from) return;
    const saved = await saveVersion(askNote.current);
    setCatchUp(null);
    if (!saved) return;
    const figures = info.figures ?? [];
    setBehind(null);
    setMoved(null);
    if (!update) return setBehind({ fromId: info.from.id, fromNo: info.from.no, toId: saved.versionId, toNo: saved.versionNo, figures });
    try {
      const r = await moveLink(saved.versionId, notify, figures);
      const n = r.emailed.length;
      setMoved({ text: `Saved v${saved.versionNo} · the deal room and link now show v${saved.versionNo}${n ? ` · emailed ${n === 1 ? '1 person' : `${n} people`}` : ''}`, fromId: info.from.id, fromNo: info.from.no, toId: saved.versionId, toNo: saved.versionNo, figures });
    } catch (e) {
      setVersionError(e instanceof Error ? e.message : 'Could not update the link');
      setBehind({ fromId: info.from.id, fromNo: info.from.no, toId: saved.versionId, toNo: saved.versionNo, figures });
    }
  }

  async function saveVersion(noteOverride?: string): Promise<{ versionId: number; versionNo: number } | null> {
    if (!(await readyToSave())) return null;
    setSavingVersion(true);
    try {
      // Let any autosave in flight finish first, so this goes out with the latest revision.
      await chain.current;
      const draft = getValues();
      const res = await fetch(`/api/quotes/${initial.quoteId}/versions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ note: noteOverride ?? note, draft, baseUpdatedAt: baseRev.current, tab: tabId.current }),
      });
      const body = await res.json();
      if (res.status === 409) {
        conflicted.current = true;
        setSaveState('conflict');
        throw new Error(body.error);
      }
      if (!res.ok) throw new Error(body.error);
      lastSaved.current = JSON.stringify(draft);
      setSaveState('saved');
      adopt(body.editor, false);
      setNote('');
      setNoteOpen(false);
      setScopePrompt(null);
      setChangesOpen(false);
      return { versionId: Number(body.versionId), versionNo: Number(body.versionNo) };
    } catch (e) {
      setVersionError(e instanceof Error ? e.message : 'Could not save the version');
      return null;
    } finally {
      setSavingVersion(false);
    }
  }

  /** Back to the active version: the draft takes its inputs again (and autosaves). */
  function discardChanges(keepScope = false) {
    if (!active.inputs) return;
    setVersionError(null);
    const base = normalizeDraft(active.inputs);
    reset(keepScope ? carryScope(base, normalizeDraft(getValues())) : base);
    setChangesOpen(false);
    if (!keepScope) setScopePrompt(null);
  }
  // Closing the floor plan viewer after scope counts changed: offer to save a version (until saved or dismissed).
  const [scopePrompt, setScopePrompt] = useState<string | null>(null);

  // Flush any unsaved edits before leaving, so results show exactly what's on screen.
  const router = useRouter();
  // E-signature: the header pill, the violet banner and the right-panel cards share one state.
  const signing = useSigning(initial.quoteId);
  // Bumped when the final PDFs banner marks a document final, so the header's Agreement pill re-reads.
  const [agreementRefresh, setAgreementRefresh] = useState(0);
  const openAgreement = () => router.replace(`/quotes/${initial.quoteId}?agreement=1`, { scroll: false });
  // The deal's stage: re-read after each save (counts), and when the agreement or signing changes.
  const [saveCount, setSaveCount] = useState(0);
  useEffect(() => {
    if (saveState === 'saved') setSaveCount((n) => n + 1);
  }, [saveState]);
  const stage = useDealStage(initial.quoteId, `${saveCount}:${agreementRefresh}:${signing.data?.request?.status ?? ''}`);
  const [approveOpen, setApproveOpen] = useState(false);
  // The header cards follow the inputs (deferred, so typing stays quick).
  const headerDraft = useMemo(() => normalizeDraft(deferred), [deferred]);
  const rawApproval = stage.data?.detail.scoping.approval ?? null;
  const scopeState = useMemo(
    () => scopeApprovalState(rawApproval, normalizeDraft(values), !!stage.data?.caps.approveScope, () => setApproveOpen(true)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rawApproval, JSON.stringify(values.communities), values.commercial?.ecall, stage.data?.caps.approveScope],
  );
  // The stepper folds away once the header sticks (scrolled down), so the sticky bar stays short.
  const stuckRef = useRef<HTMLDivElement>(null);
  const [stageOpen, setStageOpen] = useState(false);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const el = stuckRef.current;
    if (!el) return;
    const o = new IntersectionObserver(([e]) => setStuck(!e.isIntersecting), { threshold: 0 });
    o.observe(el);
    return () => o.disconnect();
  }, []);
  // The stage pill runs from under Deal Room to the Agreement button's right edge (desktop; the tiles load late).
  const stageBoxRef = useRef<HTMLDivElement>(null);
  const [stageW, setStageW] = useState<number | null>(null);
  useEffect(() => {
    const box = stageBoxRef.current;
    const row = headerRef.current;
    if (!box || !row) return;
    const measure = () => {
      const end = row.querySelector('[data-tile="Agreement"]') ?? row.querySelector('[data-tile="Deal Room"]');
      if (!end || !window.matchMedia('(min-width: 640px)').matches) return setStageW(null);
      const w = Math.round(end.getBoundingClientRect().right - box.getBoundingClientRect().left);
      setStageW(w > 160 ? w : null);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(row);
    const mo = new MutationObserver(measure);
    mo.observe(row, { childList: true, subtree: true });
    return () => (ro.disconnect(), mo.disconnect());
  }, []);

  async function viewResults() {
    const snapshot = JSON.stringify(getValues());
    if (snapshot !== lastSaved.current && !conflicted.current) {
      setSaveState('saving');
      if (!(await saveLatest())) return;
      setSaveState('saved');
    }
    router.push(`/quotes/${initial.quoteId}/results`);
  }

  const statusText: Record<SaveState, string> = { saved: 'All changes saved', pending: 'Unsaved changes…', saving: 'Saving…', error: 'Couldn’t save — retrying on next change', conflict: 'Not saved — changed elsewhere' };

  return (
    <FormProvider {...methods}>
      <ScopeApprovalContext.Provider value={scopeState}>
      <FloorPlansProvider quoteId={initial.quoteId} onScopeChange={(t) => access.versions && setScopePrompt(t)}>
      <ReadOnlyContext.Provider value={!access.inputs}>
      <LineupContext.Provider value={initial.lineup}>
      <InputCommentsProvider quoteId={initial.quoteId} activeVersionId={activeVersion?.id ?? null} activeVersionNo={activeVersion?.versionNo ?? null} draft={!activeVersion || pending.length > 0}>
      <form ref={formRef} onSubmit={(e) => e.preventDefault()} className="max-w-[1600px] mx-auto [&_section[id]]:scroll-mt-[calc(var(--hdr-h,0px)+16px)]" noValidate>
        <div ref={stuckRef} className="h-px -mb-px" aria-hidden="true" />
        {/* Always in view: the page scrolls behind it. Its height feeds --hdr-h, so the menus and panel stick below it. */}
        <header
          ref={headerRef}
          className="sticky -top-4 lg:-top-6 z-30 flex flex-wrap items-end justify-between gap-x-4 gap-y-3 mb-4 -mx-4 px-4 -mt-4 pt-4 lg:-mx-6 lg:px-6 lg:-mt-6 lg:pt-6 pb-3 bg-teton-almost-white/95 backdrop-blur border-b border-teton-off-white"
        >
          {/* The deal name and the buttons share one row (centred on each other); phones put the buttons under the status line. */}
          <div className="min-w-0 basis-full grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center gap-x-4">
            <Link href="/deals" className="text-xs text-teton-ui-gray hover:underline sm:col-span-2 justify-self-start">← Deals</Link>
            {/* Phones: the buttons scroll sideways (with ‹ › when there are more) instead of widening the page. */}
            <ScrollRow className="w-full sm:w-auto mt-2 sm:mt-0 order-last sm:order-none sm:col-start-2 sm:row-start-2" label="Deal actions">
              {/* Deal Room and Agreement first: the height of the buttons beside them, with just their status. */}
              <TileHeaderContext.Provider value>
                <DealRoomTile quoteId={initial.quoteId} version={activeVersion ? { id: activeVersion.id, versionNo: activeVersion.versionNo } : null} canShare={access.share} />
                <AgreementButton quoteId={initial.quoteId} dealName={values.customerName ?? ''} signing={signing.data} onClosed={() => void signing.load()} refresh={agreementRefresh} />
              </TileHeaderContext.Provider>
              <InputCommentsButton />
              {/* Proposals are made from saved versions: the latest one. */}
              {activeVersion ? (
                <Link href={`/proposal/${activeVersion.id}`} className="btn-secondary inline-flex items-center gap-2 whitespace-nowrap text-center" title={`The proposal and deliverables for v${activeVersion.versionNo}, the active version`}>
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="12" rx="1.5" /><path d="M12 16v4M8 20h8M7 12l3-3 2 2 4-4" /></svg>
                  <span className="sm:hidden">Proposal</span><span className="hidden sm:inline">Proposal / Deliverables</span>
                </Link>
              ) : (
                <button type="button" className="btn-secondary inline-flex items-center gap-2 whitespace-nowrap" disabled title="Save a version first: proposals are made from saved versions">
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="12" rx="1.5" /><path d="M12 16v4M8 20h8M7 12l3-3 2 2 4-4" /></svg>
                  <span className="sm:hidden">Proposal</span><span className="hidden sm:inline">Proposal / Deliverables</span>
                </button>
              )}
              {!noteOpen && pending.length > 0 && (
                <button type="button" className="btn-secondary whitespace-nowrap" aria-expanded={changesOpen} aria-controls="pending-changes" onClick={() => setChangesOpen(!changesOpen)}>
                  View changes ({pending.length})
                </button>
              )}
              {/* Naming the version happens in this row: the name box opens to the left of the save button, which stays put. */}
              {access.versions && noteOpen && (
                <>
                  <input
                    autoFocus={canAutoFocus()}
                    className="input-field h-10 w-40 sm:w-64 flex-none drawer-in"
                    placeholder={`Proposal name (optional) — v${draftNo}`}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') (e.preventDefault(), void saveWithAsk());
                      if (e.key === 'Escape') setNoteOpen(false);
                    }}
                    aria-label="Proposal name"
                    maxLength={80}
                  />
                  <button type="button" className="btn-ghost whitespace-nowrap py-2" onClick={() => setNoteOpen(false)}>
                    Cancel
                  </button>
                </>
              )}
              {access.versions && (
                <button
                  ref={saveBtnRef}
                  type="button"
                  className={saveBtn}
                  onClick={() => (noteOpen ? void saveWithAsk() : setNoteOpen(true))}
                  disabled={noteOpen ? savingVersion : !values.communities?.length}
                  aria-label={noteOpen ? `Save v${draftNo}` : 'Save version'}
                >
                  <SaveIcon />
                  {noteOpen ? (savingVersion ? 'Saving…' : `Save v${draftNo}`) : <><span className="sm:hidden">Save</span><span className="hidden sm:inline">Save version</span></>}
                </button>
              )}
              <DealMenu quoteId={initial.quoteId} dealName={values.customerName ?? ''} />
            </ScrollRow>
            <input
              className="block w-full min-w-0 mt-1 text-2xl font-semibold bg-transparent border-b border-transparent hover:border-teton-pale-gray focus:border-brand-accent focus:outline-none sm:col-start-1 sm:row-start-2"
              aria-label="Customer name"
              readOnly={!access.inputs}
              {...register('customerName', { required: 'Customer name is required' })}
            />
            <p className="text-sm text-teton-ui-gray mt-1 sm:col-start-1 sm:row-start-3">
              {access.archived && <span className="mr-2 inline-flex h-5 items-center rounded-[5px] bg-[#ECEAE6] px-1.5 text-[10.5px] font-bold tracking-wide text-[#5A6270] align-[1px]">ARCHIVED</span>}
              Draft v{draftNo} · <span className={saveState === 'error' || saveState === 'conflict' ? 'bg-teton-red/30 rounded px-1 text-teton-ink' : ''}>{statusText[saveState]}</span>
            </p>
            {/* The deal's stage, starting under Deal Room (w-0 min-w-full: it never widens the buttons' column). */}
            <div ref={stageBoxRef} className="mt-2 sm:mt-1 sm:col-start-2 sm:row-start-3 sm:w-0 sm:min-w-full">
              <StagePill st={stage.data} open={stageOpen} onToggle={() => setStageOpen((o) => !o)} width={stageW} />
            </div>
            {saveState === 'conflict' && (
              <div role="alert" className="sm:col-span-2 mt-2 flex flex-wrap items-center gap-3 rounded-lg bg-teton-red/30 px-3 py-2 text-sm">
                <span>This deal was changed in another tab or by someone else since you opened it. Edits made here since then weren’t saved yet, so nothing was overwritten. Keep your changes here (they replace the other version), or reload to see the other version (your unsaved changes here are lost).</span>
                <button type="button" className="btn-primary py-1" onClick={() => void keepMine()}>Keep my changes</button>
                <button type="button" className="btn-secondary py-1" onClick={() => window.confirm('Reload the latest version? Your unsaved changes in this tab will be lost.') && window.location.reload()}>Reload latest</button>
              </div>
            )}
          </div>
          {versionError && <p className="w-full text-sm bg-teton-red/30 rounded px-2 py-1">{versionError}</p>}
          {behind && (
            <LinkBehind
              fromNo={behind.fromNo}
              toNo={behind.toNo}
              busy={linkBusy}
              onDismiss={() => setBehind(null)}
              onUpdate={() => {
                setLinkBusy(true);
                void moveLink(behind.toId)
                  .then(() => (setBehind(null), setMoved({ text: `The deal room and link now show v${behind.toNo}`, fromId: behind.fromId, fromNo: behind.fromNo, toId: behind.toId, toNo: behind.toNo, figures: behind.figures })))
                  .catch((e) => setVersionError(e instanceof Error ? e.message : 'Could not update the link'))
                  .finally(() => setLinkBusy(false));
              }}
            />
          )}
          <CatchUpDialog info={catchUp} busy={savingVersion} onCancel={() => setCatchUp(null)} onJust={() => void answerCatchUp(false)} onUpdate={(notify) => void answerCatchUp(true, notify)} />
          <MovedToast
            text={moved?.text ?? null}
            onDone={() => setMoved(null)}
            onUndo={() => {
              const m = moved;
              if (!m) return;
              setMoved(null);
              void moveLink(m.fromId)
                .then(() => setBehind({ fromId: m.fromId, fromNo: m.fromNo, toId: m.toId, toNo: m.toNo, figures: m.figures }))
                .catch((e) => setVersionError(e instanceof Error ? e.message : 'Could not undo'));
            }}
          />
          {access.archived && <ArchivedBanner quoteId={initial.quoteId} info={access.archived} canUnarchive={access.canDelete} />}
          {initial.duplicatedFrom && <DuplicatedBanner quoteId={initial.quoteId} from={initial.duplicatedFrom} />}
          {!access.inputs && !access.archived && (
            <div className="w-full flex items-center gap-2 rounded-lg bg-teton-pale-yellow border border-[#F0D58A] px-3 py-2 text-sm" role="status">
              <span aria-hidden="true">🔒</span>
              <span>
                {access.scope ? (
                  <><b>You can edit the scope.</b> Room types (Scope Mode and the room type cards) are yours to change; the rest of the deal is view only.</>
                ) : (
                  <><b>View only.</b> {access.owner?.name ?? 'The owner'} owns this deal. Ask them to add you as a collaborator to make changes. You can still add floor plan notes and comments.</>
                )}
              </span>
            </div>
          )}
          {Object.keys(formState.errors).length > 0 && !versionError && (
            <p className="w-full text-sm bg-teton-pale-yellow rounded px-2 py-1">Some fields need attention — they’re highlighted below.</p>
          )}
        </header>
        {/* The stage details, opened from the stage pill in the header. */}
        <Collapse open={stageOpen} id="deal-stage-details">
          <div className="mb-3 rounded-2xl border border-[#ECE8DF] bg-white px-3 pb-3 pt-1">
            <DealStages quoteId={initial.quoteId} st={stage.data} saved={saveState === 'saved'} openAgreement={openAgreement} onChanged={() => void stage.reload()} />
          </div>
        </Collapse>

        {/* The input tabs: one row, pinned under the header while a long tab scrolls. */}
        <div className="sticky top-[calc(var(--hdr-h,0px)-1rem)] lg:top-[calc(var(--hdr-h,0px)-1.5rem)] z-20 -mx-1 px-1 pt-1.5 pb-3 bg-teton-almost-white/95 backdrop-blur-sm">
          <DealTabs tab={tab} onTab={setTab} />
        </div>
        {/* The header cards (deal details, products, scope), then the unsaved changes. */}
        <div className="mb-4 space-y-3">
          <DealHeaderCards
            quoteId={initial.quoteId}
            name={values.customerName ?? ''}
            draft={headerDraft}
            book={book}
            stage={stage.data}
            canApprove={!!stage.data?.caps.approveScope}
            onApprove={() => setApproveOpen(true)}
            onPricing={() => {
              setTab('pricing');
              scrollToInputs();
            }}
            onResults={values.communities?.length ? () => void viewResults() : undefined}
          />
          {/* Unsaved changes since the active version, like the proposal's change bar. */}
          {pending.length > 0 && (
            <div className="mt-3 w-full rounded-lg bg-teton-pale-yellow px-3 py-2 text-sm drawer-in" role="status">
              <p>
                <span className="inline-block w-2 h-2 rounded-full bg-[#E2A72B] mr-2 align-middle" aria-hidden="true" />
                <b>{pending.length} unsaved {pending.length === 1 ? 'change' : 'changes'}</b> since {activeVersion ? (activeVersion.changeNote || `v${activeVersion.versionNo}`) : 'the last version'}. {pending.length === 1 ? 'It changes the offer: save a version to keep it, or it’ll be discarded.' : 'They change the offer: save a version to keep them, or they’ll be discarded.'}
              </p>
              <Collapse open={changesOpen} id="pending-changes">
                <ul className="list-disc pl-9 pt-1.5 space-y-0.5 text-[13px] text-teton-dark-gray">
                  {pending.map((c, i) => <li key={i}>{c}</li>)}
                </ul>
              </Collapse>
            </div>
          )}
          {/* What happened to the updates that save themselves (names, wording, timeline, ROI assumptions). */}
          <Collapse open={!!live}>
            {live && (
              <p className={`mt-2 flex items-start gap-2 rounded-lg px-3 py-1.5 text-[13px] ${live.kind === 'auto' ? 'bg-[#EAF2FD] text-[#1F3F75]' : live.kind === 'held' ? 'bg-teton-pale-yellow text-[#6B4A00]' : 'bg-teton-pale-green/50 text-[#256B41]'}`} role="status">
                <span className="flex-1">
                  {live.kind === 'updated' && <>Names, wording, timeline and ROI assumptions save straight to <b>v{live.versionNo}</b>; no new version needed.</>}
                  {live.kind === 'auto' && (
                    <>
                      v{live.from} is in front of the prospect, so these updates were saved as <b>v{live.versionNo}</b> automatically. Anything already shared still shows v{live.from}; move the link on from Share when you’re ready.
                    </>
                  )}
                  {live.kind === 'held' && <>Recalculating v{live.versionNo} now would change a price or quantity (the price book or pricing rules changed since it was saved), so these updates go into the next version you save.</>}
                </span>
                <button type="button" className="flex-shrink-0 opacity-60 hover:opacity-100" onClick={() => setLive(null)} aria-label="Dismiss">
                  ✕
                </button>
              </p>
            )}
          </Collapse>
        </div>
        <ProposalAlert pr={proposalRequest.data} act={proposalRequest.act} canEdit={access.inputs} quoteId={initial.quoteId} />
        <AgreementAlert ag={agreement.data} act={agreement.act} canEdit={access.inputs} />
        <SigningAlert sg={signing} quoteId={initial.quoteId} dealName={values.customerName ?? ''} onOpen={openAgreement} />
        <FinalPdfsBanner sg={signing} quoteId={initial.quoteId} dealName={values.customerName ?? ''} place="deal" onChanged={() => setAgreementRefresh((n) => n + 1)} />


        {/* The chosen tab's inputs and the right panel share the room 1.75 : 1. */}
        <div id="deal-inputs" className="grid gap-6 grid-cols-1 xl:grid-cols-[minmax(0,1.75fr)_minmax(300px,1fr)]">
          <div className="relative min-w-0">
            {/* Narrower screens (the right panel sits below the inputs): the signed agreement comes first. */}
            {signing.data?.request?.status === 'completed' && (
              <div className="xl:hidden mb-4">
                <SignedAgreementCard sg={signing} quoteId={initial.quoteId} where="top" />
              </div>
            )}
            {/* Every tab stays mounted (its fields keep validating); only the chosen one shows. */}
            <TabPane id="pricing" tab={tab} fixed>
              <PricingSection inputs={computed.inputs} result={computed.result} book={book} />
              <ScenariosSection book={book} />
            </TabPane>
            <TabPane id="communities" tab={tab} fixed>
              <RailSlotContext.Provider value={railSlot}>
                <CommunitiesSection inputs={computed.inputs} result={computed.result} book={book} />
              </RailSlotContext.Provider>
            </TabPane>
            <TabPane id="implementation" tab={tab}>
              <ImplementationSection inputs={computed.inputs} result={computed.result} book={book} />
              <ResourcesSection inputs={computed.inputs} result={computed.result} book={book} />
            </TabPane>
            <TabPane id="terms" tab={tab} fixed>
              <TermsSection inputs={computed.inputs} result={computed.result} book={book} />
            </TabPane>
            <TabPane id="assumptions" tab={tab} group="Assumptions">
              <RoiSetupSection />
              <RoiAssumptionsSection inputs={computed.inputs} result={computed.result} book={book} />
            </TabPane>
          </div>

          <aside className={`space-y-4 min-w-0 ${tab === 'implementation' || tab === 'assumptions' ? 'xl:pt-8' : ''}`}>
            {/* The Communities editor panel renders here on wide screens, in place of the results. */}
            <div className="space-y-4">
              {signing.data?.request?.status === 'completed' && (
                <div className="hidden xl:block">
                  <SignedAgreementCard sg={signing} quoteId={initial.quoteId} />
                </div>
              )}
              {/* One card: a row per panel, Deal first (each shows its status, and opens in place). */}
              <div className="rounded-[14px] border border-[#ECE8DF] bg-white shadow-sm overflow-hidden [&>.card]:!rounded-none [&>.card]:!border-x-0 [&>.card]:!border-t-0 [&>.card]:!border-b [&>.card]:!border-[#F1EEE7] [&>.card]:!shadow-none [&>.card]:!px-4 [&>.card]:!py-3.5 [&>.card:last-child]:!border-b-0">
              <DealDetailsPanel
                signedOn={signing.data?.request?.status === 'completed' ? signing.data.request.completedAt : null} quoteId={initial.quoteId} prospectUpdated={!!agreement.data?.open && (agreement.data.open.payload.entity.status === 'updated' || agreement.data.open.payload.signatory.status === 'updated')} />
              <ReadinessPanel onTab={setTab} />
              <SigningCard sg={signing} onOpen={openAgreement} />
              <CollaboratorsPanel />
              <FloorPlansPanel />
              <TasksPanel quoteId={initial.quoteId} />
              <NotificationsPanel />
              <KpiPreview result={computed.result} error={computed.error} draft={deferred} inputs={computed.inputs} book={book} />
              <VersionsPanel
                agreement={agreement.data}
                versions={versions}
                quoteId={initial.quoteId}
                activeId={active.id}
                busy={activating}
                onMakeActive={(v) => void makeActive(v)}
                onDelete={removeVersion}
                readOnly={!access.inputs}
                unsaved={
                  pending.length && active.inputs
                    ? {
                        draftNo,
                        changes: pending,
                        inv: computed.result?.kpis.totalInvestment12 ?? null,
                        net: computed.result?.kpis.netBenefit12 ?? null,
                        was: activeVersion ? { inv: activeVersion.totalInvestment12, net: activeVersion.netBenefit12 } : null,
                        saving: savingVersion,
                        onSave: () => void saveWithAsk(),
                        onDiscard: () => discardChanges(false),
                        scopeLost,
                        onDiscardKeepScope: () => discardChanges(true),
                      }
                    : null
                }
              />
              </div>
            </div>
          </aside>
        </div>
      </form>
      {railBeside && (
        <div
          ref={setRailEl}
          className={`fixed inset-y-0 right-0 z-40 pointer-events-none ${railActive ? '' : 'invisible'}`}
          style={{ left: drawerLeft ?? undefined, width: drawerLeft == null ? 480 : undefined }}
        />
      )}
      <ApproveScopeDialog open={approveOpen} onClose={() => setApproveOpen(false)} quoteId={initial.quoteId} draft={normalizeDraft(values)} saved={saveState === 'saved'} onDone={() => void stage.reload()} />
      </InputCommentsProvider>
      {/* After scoping: save it as a version so the proposal includes it. */}
      {scopePrompt && pending.length > 0 && (
        <div className="fixed inset-x-3 bottom-3 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 sm:w-[min(640px,calc(100vw-2rem))] z-40 rounded-xl bg-teton-near-black text-white shadow-xl px-4 py-3 text-sm drawer-in" role="status">
          <p>
            <b>Scope updated:</b> {scopePrompt}. Save it as v{draftNo} so the proposal includes it?
          </p>
          <div className="mt-2 flex flex-wrap justify-end gap-2">
            <button type="button" className="rounded-md border border-white/30 px-3 py-1.5 text-xs hover:bg-white/10" onClick={() => setScopePrompt(null)}>Later</button>
            <button type="button" className="rounded-md bg-white text-teton-ink px-3 py-1.5 text-xs font-semibold disabled:opacity-50" disabled={savingVersion} onClick={() => void saveVersion('Scope update')}>
              {savingVersion ? 'Saving…' : `Save as v${draftNo}`}
            </button>
          </div>
        </div>
      )}
      {/* Make Active with unsaved changes: name what goes, and offer to keep the scope work. */}
      {activateAsk && (
        <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/40 p-3" role="dialog" aria-modal="true" aria-label="Make active" onClick={() => setActivateAsk(null)}>
          <div className="w-full max-w-md rounded-xl bg-white p-4 shadow-xl [animation:fadeScale_.2s_ease-out] motion-reduce:[animation:none]" onClick={(e) => e.stopPropagation()}>
            <p className="font-semibold">Make {activateAsk.changeNote || `v${activateAsk.versionNo}`} active?</p>
            <p className="mt-1 text-sm text-teton-dark-gray">
              Your {pending.length} unsaved {pending.length === 1 ? 'change' : 'changes'} will be discarded.
            </p>
            {scopeLost.length > 0 && (
              <div className="mt-2 rounded-lg bg-[#FFF6DD] border border-[#E9C46A] px-3 py-2 text-sm">
                <p className="font-medium text-[#7A5200]">That includes scope work:</p>
                <ul className="list-disc pl-5 text-[13px] text-teton-dark-gray">
                  {scopeLost.map((t) => <li key={t}>{t}</li>)}
                </ul>
              </div>
            )}
            <div className="mt-3 flex flex-wrap justify-end gap-2">
              <button type="button" className="btn-ghost py-1.5 text-sm" onClick={() => setActivateAsk(null)}>Cancel</button>
              {scopeLost.length > 0 && (
                <button type="button" className="btn-secondary py-1.5 text-sm" onClick={() => void makeActive(activateAsk, 'keepScope')}>Keep scope work</button>
              )}
              <button type="button" className="py-1.5 px-3 rounded-md bg-[#C2412D] text-white text-sm font-medium" onClick={() => void makeActive(activateAsk, 'all')}>
                {scopeLost.length ? 'Discard everything' : 'Make active'}
              </button>
            </div>
          </div>
        </div>
      )}
      </LineupContext.Provider>
      </ReadOnlyContext.Provider>
      </FloorPlansProvider>
      </ScopeApprovalContext.Provider>
    </FormProvider>
  );
}

/** On a deal made by duplicating another: where it came from and what to add again (dismissed per deal, per browser). */
function DuplicatedBanner({ quoteId, from }: { quoteId: number; from: NonNullable<QuoteEditorData['duplicatedFrom']> }) {
  const key = `dup-banner-${quoteId}`;
  const [shown, setShown] = useState(false);
  useEffect(() => {
    try {
      setShown(localStorage.getItem(key) !== '1');
    } catch {
      setShown(true);
    }
  }, [key]);
  const hide = () => {
    setShown(false);
    try {
      localStorage.setItem(key, '1');
    } catch {
      /* private mode */
    }
  };
  return (
    <Collapse open={shown} className="w-full">
      <div className="w-full flex items-start gap-3 rounded-lg border border-[#CADDF7] bg-[#E8F1FD] px-3 py-2.5 text-sm text-[#163F78]" role="status">
        <span className="text-base leading-5" aria-hidden="true">⧉</span>
        <div className="flex-1 min-w-0">
          <b className="block text-[#0F2F5C]">Duplicated from {from.name}{from.versionNo ? ` v${from.versionNo}` : ' (unsaved changes)'}</b>
          <ul className="mt-1 list-disc pl-4 text-[13px] space-y-0.5">
            <li>The deal and its formatted proposal came along.</li>
            <li>Add the floor plans again to tag rooms on them. Room counts are kept.</li>
            <li>Add the prospect’s legal entity and signatories in Deal details.</li>
          </ul>
          <div className="mt-2 flex flex-wrap gap-2">
            {from.quoteId && <Link href={`/quotes/${from.quoteId}`} className="btn-secondary py-1 text-xs">Open the original</Link>}
            <button type="button" className="btn-ghost py-1 text-xs" onClick={hide}>Got it</button>
          </div>
        </div>
      </div>
    </Collapse>
  );
}
