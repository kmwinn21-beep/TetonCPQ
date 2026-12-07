'use client';

/**
 * Documents beside the proposal (lib/proposal/docs): tabs under the toolbar switch between the Proposal and the
 * rep's documents, each edited like the proposal itself; the open one is what PDF and Print make. A document's
 * wording and pages are kept in the proposal's layout, so they save, carry to the next version and go into
 * templates with it. Only the Proposal reaches the prospect.
 */
import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { bcPagesOf } from '@/lib/proposal/bcPages';
import { DOC_TYPES, type BcDoc, type DocType, type ProposalLayout } from '@/lib/proposal/layout';
import { addDoc, canAddDoc, canHide, copyBlock, copyPage, createDoc, docsOf, dropPage, hiddenOf, newDocId, patchDoc, removeDoc, setShown, DOC_TYPE_INFO, type DocStart } from '@/lib/proposal/docs';
import type { TextEdits } from '@/lib/proposal/text';
import { templateDoc } from '@/lib/proposal/templates';
import { Collapse } from '@/components/form/fields';
import { ProposalTextProvider, usePageTitle, useProposalText } from './EditableText';
import { InspGroup, InspRow, InspToggle, inspBtn } from './Inspector';
import { personaTone } from './TemplateMenu';
import { useTemplates } from './TemplatePicker';
import { RoomDocBanner, RoomStripPart, useRoom, type RoomApi } from './RoomDocs';

interface DocsApi {
  /** The open document (null: the Proposal). */
  open: string | null;
  setOpen: (id: string | null) => void;
  docs: BcDoc[];
  editable: boolean;
  /** The Proposal's wording and layout, and a way to change its layout (documents live in it). */
  proposal: { edits: TextEdits; layout: ProposalLayout };
  setProposal: (update: (l: ProposalLayout) => ProposalLayout) => void;
  /** Ask for a new document (opens the dialog). */
  startNew: (pick?: string[]) => void;
  /** The Proposal's pages as shown (pages the deal can't show, e.g. E-Call only without ROI, are left out). */
  proposalPages: string[];
  reportProposalPages: (pages: string[]) => void;
  /** The deal's room (document cards), when the proposal belongs to a deal. */
  room: RoomApi | null;
  versionNo: number;
}
const DocsContext = createContext<DocsApi | null>(null);
export const useDocs = () => useContext(DocsContext);

const docParam = () => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('doc'));

/** Inside the proposal's text provider: which tab is open, and the New document dialog. */
export function DocsProvider({ children, quoteId, versionNo = 0 }: { children: React.ReactNode; quoteId?: number; versionNo?: number }) {
  const text = useProposalText();
  const { api: room, editor } = useRoom(quoteId, text.versionId, text.state === 'saving');
  const docs = docsOf(text.layout);
  const [open, setOpenState] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ pick: string[] } | null>(null);
  const [shown, setShown] = useState<string[] | null>(null);
  const reportProposalPages = useCallback((pages: string[]) => setShown((prev) => (prev && prev.join() === pages.join() ? prev : pages)), []);
  // Opened from a link (and the PDF of a document): ?doc=<id>.
  useEffect(() => {
    const id = docParam();
    if (id && docs.some((d) => d.id === id)) setOpenState(id);
    // Only on arrival.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const setOpen = useCallback((id: string | null) => {
    setOpenState(id);
    const url = new URL(window.location.href);
    if (id) url.searchParams.set('doc', id);
    else url.searchParams.delete('doc');
    window.history.replaceState(window.history.state, '', url);
    window.scrollTo({ top: 0 });
  }, []);
  // A document deleted (or a version without it): back to the Proposal.
  const current = open && docs.some((d) => d.id === open) ? open : null;
  const api = useMemo<DocsApi>(
    () => {
      const all = bcPagesOf(text.layout);
      const proposalPages = shown ? all.filter((p) => shown.includes(p)) : all;
      return { open: current, setOpen, docs, editable: text.editable, proposal: { edits: text.edits, layout: text.layout }, setProposal: text.setLayout, startNew: (pick = []) => setDialog({ pick }), proposalPages, reportProposalPages, room, versionNo };
    },
    [current, setOpen, docs, text.editable, text.edits, text.layout, text.setLayout, shown, reportProposalPages, room, versionNo],
  );
  return (
    <DocsContext.Provider value={api}>
      {children}
      {dialog && <NewDocDialog pick={dialog.pick} onClose={() => setDialog(null)} />}
      {editor}
    </DocsContext.Provider>
  );
}

function TypeIcon({ type, size = 16 }: { type: DocType; size?: number }) {
  const t = DOC_TYPE_INFO[type];
  return (
    <span aria-hidden="true" className="inline-grid place-items-center rounded font-extrabold text-white flex-none" style={{ background: t.color, width: size, height: size, fontSize: size * 0.56 }}>
      {t.letter}
    </span>
  );
}

const tabCls = (on: boolean) =>
  `inline-flex items-center gap-1.5 min-h-[34px] rounded-lg px-3 text-[13px] font-semibold whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none ${on ? 'bg-white text-teton-ink' : 'border border-white/25 text-sidebar-font/85 hover:bg-white/10'}`;
const countCls = (on: boolean) => `rounded-full px-1.5 text-[10.5px] font-bold ${on ? 'bg-teton-almost-white text-teton-ui-gray' : 'bg-white/10 text-sidebar-font/75'}`;

/** The tabs in the toolbar: Proposal, each document, + New document. Nothing for view-only people without documents. */
export function DocTabs() {
  const d = useDocs();
  if (!d || (!d.docs.length && !d.editable)) return null;
  const proposalCount = d.proposalPages.length;
  return (
    <div className="max-w-[8.5in] xl:max-w-[1400px] mx-auto lg:max-w-none px-4 lg:px-6 pb-2.5">
      <div role="tablist" aria-label="Proposal and documents" className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <button type="button" role="tab" aria-selected={!d.open} className={tabCls(!d.open)} onClick={() => d.setOpen(null)}>
          <span aria-hidden="true">📄</span> Proposal <span className={countCls(!d.open)}>{proposalCount}</span>
        </button>
        {d.docs.map((doc) => {
          const on = d.open === doc.id;
          return (
            <button key={doc.id} type="button" role="tab" aria-selected={on} className={tabCls(on)} onClick={() => d.setOpen(doc.id)} title={`${doc.name} · ${DOC_TYPE_INFO[doc.type].label} document${d.room?.cardOf(doc.id) ? ' · in the deal room' : ''}`}>
              <TypeIcon type={doc.type} /> <span className="max-w-[180px] truncate">{doc.name}</span> <span className={countCls(on)}>{bcPagesOf(doc.layout).length}</span>
            </button>
          );
        })}
        {d.editable && canAddDoc(d.proposal.layout) && (
          <button type="button" className="inline-flex items-center gap-1 min-h-[34px] rounded-lg border border-dashed border-white/30 px-3 text-[13px] font-semibold text-sidebar-font/70 whitespace-nowrap hover:bg-white/10 hover:text-sidebar-font" onClick={() => d.startNew()}>
            + New document
          </button>
        )}
      </div>
    </div>
  );
}

/** The open document's pages (its own wording and layout, saved into the proposal's), or the Proposal. */
export function DocFrame({ children }: { children: React.ReactNode }) {
  const d = useDocs();
  const parent = useProposalText();
  const doc = d?.open ? d.docs.find((x) => x.id === d.open) ?? null : null;
  const id = doc?.id;
  const setProposal = d?.setProposal;
  const put = useCallback((next: { edits: TextEdits; layout: ProposalLayout }) => {
    if (id && setProposal) setProposal((l) => patchDoc(l, id, { edits: next.edits, layout: next.layout }));
  }, [id, setProposal]);
  const persist = useMemo(() => ({ put, state: parent.state, error: parent.error, saveNow: parent.saveNow }), [put, parent.state, parent.error, parent.saveNow]);
  if (!doc) return <>{children}</>;
  return (
    <ProposalTextProvider key={doc.id} versionId={parent.versionId} initial={doc.edits} initialLayout={doc.layout} editable={parent.editable} defaults={parent.defaults} persist={persist}>
      {children}
    </ProposalTextProvider>
  );
}

/** Above an open document's pages. */
export function OpenDocStrip() {
  const d = useDocs();
  const doc = d?.open ? d.docs.find((x) => x.id === d.open) : null;
  if (!doc) return null;
  return (
    <>
      {d?.room && <RoomDocBanner doc={doc} room={d.room} versionNo={d.versionNo} />}
      <DocStrip doc={doc} />
    </>
  );
}

/** Above a document's pages: what it is, that it isn't shared, and rename / delete. */
function DocStrip({ doc }: { doc: BcDoc }) {
  const d = useDocs()!;
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState(doc.name);
  const pages = bcPagesOf(doc.layout).length;
  const rename = () => {
    const next = name.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (next && next !== doc.name) d.setProposal((l) => patchDoc(l, doc.id, { name: next }));
    setNaming(false);
  };
  return (
    <div className="no-print mx-4 sm:mx-auto mt-4 max-w-[8.5in] flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-xl border border-[#E3DCF8] bg-[#FAF8FF] px-3 py-2 text-[12.5px] text-[#4C4470]">
      <TypeIcon type={doc.type} size={20} />
      {naming ? (
        <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); rename(); }}>
          <input autoFocus className="input-field h-8 w-56 max-w-full text-[13px]" value={name} maxLength={60} aria-label="Document name" onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setNaming(false)} />
          <button type="submit" className={inspBtn}>Save</button>
        </form>
      ) : (
        <span className="min-w-0">
          <b className="text-teton-ink">{doc.name}</b> · {DOC_TYPE_INFO[doc.type].label} document · {pages} {pages === 1 ? 'page' : 'pages'}{' '}
          {!d.room && (
            <>
              · <span className="font-semibold">Not shared with the prospect</span>
            </>
          )}
        </span>
      )}
      {d.room && !naming && <RoomStripPart doc={doc} room={d.room} editable={d.editable} part="info" />}
      {d.editable && !naming && (
        <span className="ml-auto flex flex-wrap items-center gap-3">
          {d.room && <RoomStripPart doc={doc} room={d.room} editable={d.editable} part="actions" />}
          <button type="button" className="underline hover:text-teton-ink" onClick={() => { setName(doc.name); setNaming(true); }}>Rename</button>
          <button
            type="button"
            className="underline hover:text-[#C2412D]"
            onClick={() => {
              const card = d.room?.cardOf(doc.id);
              const msg = `Delete “${doc.name}”? Its ${pages} ${pages === 1 ? 'page' : 'pages'} and wording go too. The Proposal isn’t changed.`;
              if (!window.confirm(card ? `${msg}\n\nIt’s in the deal room. Deleting it takes it out there too.` : msg)) return;
              d.setOpen(null);
              d.setProposal((l) => removeDoc(l, doc.id));
              if (card) void d.room?.remove(card.id);
            }}
          >
            Delete
          </button>
        </span>
      )}
    </div>
  );
}

/** A page's name for lists: an added page's heading, else its name. */
function useLabel() {
  const titleOf = usePageTitle();
  return useCallback((l: ProposalLayout, id: string) => l.bcCustom?.[id]?.header?.eyebrow?.trim() || l.bcCustom?.[id]?.title?.trim() || (id.startsWith('bcpage-') ? 'Added page' : titleOf(id)), [titleOf]);
}

/** New document: a name, a type, and what it starts with. */
function NewDocDialog({ pick: pick0, onClose }: { pick: string[]; onClose: () => void }) {
  const d = useDocs()!;
  const label = useLabel();
  const [type, setType] = useState<DocType>('roi');
  const [name, setName] = useState('');
  const [start, setStart] = useState<DocStart>(pick0.length ? 'copy' : 'template');
  const [pick, setPick] = useState<string[]>(pick0);
  const { templates } = useTemplates(true);
  const [tplId, setTplId] = useState<number | null>(null);
  const tpl = templates?.find((t) => t.id === tplId) ?? null;
  // Saved templates read: the first one picked; none saved, so a blank page instead.
  useEffect(() => {
    if (!templates) return;
    if (!templates.length) setStart((s) => (s === 'template' ? 'blank' : s));
    else setTplId((id) => (id !== null && templates.some((t) => t.id === id) ? id : templates[0].id));
  }, [templates]);
  const pages = d.proposalPages;
  const info = DOC_TYPE_INFO[type];
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const create = () => {
    const id = newDocId();
    d.setProposal((l) => {
      const proposal = { edits: d.proposal.edits, layout: l };
      const content = start === 'template' && tpl ? templateDoc(proposal, tpl, { id: tpl.id, name: tpl.name }) : undefined;
      return addDoc(l, createDoc(proposal, { id, name: name || (start === 'template' && tpl ? tpl.name : `${info.label === 'ROI' ? 'ROI analysis' : info.label === 'Other' ? 'Untitled document' : info.label}`), type, start, pick, content }));
    });
    d.setOpen(id);
    onClose();
  };
  const starts: Array<[DocStart, string, string]> = [
    ['template', 'A template', templates && !templates.length ? 'No saved templates yet. Save one from + Add → Templates.' : 'A saved template’s pages and wording, filled in from this deal'],
    ['blank', 'A blank page', 'A cover and a page with the standard header, to add what you need'],
    ['copy', 'Copies of Proposal pages', 'Pick from the Proposal’s pages; the Proposal keeps them'],
  ];
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="newdoc-title">
      <button type="button" className="absolute inset-0 bg-teton-ink/40" aria-label="Close" tabIndex={-1} onClick={onClose} />
      <div className="sheet-or-dialog relative bg-white w-full max-w-xl max-h-[calc(100dvh-var(--mobile-header-h,56px))] sm:max-h-[90dvh] flex flex-col rounded-t-2xl sm:rounded-xl shadow-xl">
        <div className="sheet-handle flex-none" aria-hidden="true" />
        <div className="px-5 pt-4 pb-3 border-b border-teton-off-white">
          <h2 id="newdoc-title" className="text-lg font-semibold">New document</h2>
          <p className="text-sm text-teton-ui-gray">Kept with this deal and built from its figures. Only shared if you add it to the deal room.</p>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <label className="block">
            <span className="block text-[10.5px] font-bold uppercase tracking-[.8px] text-teton-ui-gray mb-1.5">Name</span>
            <input autoFocus className="input-field w-full" value={name} maxLength={60} placeholder={start === 'template' && tpl ? tpl.name : type === 'roi' ? 'ROI analysis' : type === 'pricing' ? 'Pricing summary' : type === 'bc' ? 'Business case' : 'Untitled document'} onChange={(e) => setName(e.target.value)} />
          </label>
          <fieldset>
            <legend className="block text-[10.5px] font-bold uppercase tracking-[.8px] text-teton-ui-gray mb-1.5">Type</legend>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {DOC_TYPES.map((t) => {
                const on = type === t;
                return (
                  <button key={t} type="button" aria-pressed={on} onClick={() => setType(t)} className={`text-left rounded-xl border p-2.5 min-h-[44px] transition-colors duration-200 motion-reduce:transition-none ${on ? 'border-[#6E5BD0] bg-[#FAF8FF] ring-1 ring-[#6E5BD0]' : 'border-teton-off-white hover:border-teton-pale-gray'}`}>
                    <TypeIcon type={t} size={22} />
                    <b className="block text-[13px] mt-1.5">{DOC_TYPE_INFO[t].label}</b>
                    <small className="block text-[11.5px] leading-snug text-teton-ui-gray">{DOC_TYPE_INFO[t].sub}</small>
                  </button>
                );
              })}
            </div>
          </fieldset>
          <fieldset>
            <legend className="block text-[10.5px] font-bold uppercase tracking-[.8px] text-teton-ui-gray mb-1.5">Start with</legend>
            <div className="space-y-1.5" role="radiogroup">
              {starts.map(([k, title, sub]) => {
                const on = start === k;
                return (
                  <Fragment key={k}>
                  <button type="button" role="radio" aria-checked={on} disabled={k === 'template' && !!templates && !templates.length} onClick={() => setStart(k)} className={`w-full disabled:opacity-60 disabled:cursor-not-allowed flex items-start gap-2.5 text-left rounded-xl border px-3 py-2.5 transition-colors duration-200 motion-reduce:transition-none ${on ? 'border-[#A99CE6] bg-[#FAF8FF]' : 'border-teton-off-white hover:border-teton-pale-gray'}`}>
                    <span aria-hidden="true" className={`mt-0.5 h-4 w-4 flex-none rounded-full border-2 transition-[border-width,border-color] duration-200 ${on ? 'border-[5px] border-[#6E5BD0]' : 'border-teton-pale-gray'}`} />
                    <span>
                      <b className="block text-[13px]">{title}</b>
                      <small className="block text-[12px] text-teton-ui-gray">{sub}</small>
                    </span>
                  </button>
                  {k === 'template' && (
              <Collapse open={start === 'template'}>
                <ul className="mt-1.5 mb-1 ml-6 max-h-56 overflow-y-auto rounded-xl border border-teton-off-white divide-y divide-teton-off-white" role="radiogroup" aria-label="Templates">
                  {!templates && <li className="px-3 py-2.5 text-[13px] text-teton-ui-gray">Loading templates…</li>}
                  {templates?.map((t) => {
                    const on = t.id === tplId;
                    return (
                      <li key={t.id}>
                        <button type="button" role="radio" aria-checked={on} onClick={() => setTplId(t.id)} className={`w-full flex items-center gap-2.5 px-3 min-h-[44px] py-2 text-left transition-colors duration-200 motion-reduce:transition-none ${on ? 'bg-[#FAF8FF]' : 'hover:bg-teton-almost-white'}`}>
                          <span aria-hidden="true" className={`h-4 w-4 flex-none rounded-full border-2 transition-[border-width,border-color] duration-200 ${on ? 'border-[5px] border-[#6E5BD0]' : 'border-teton-pale-gray'}`} />
                          <span className="min-w-0 flex-1">
                            <b className="block text-[13px] truncate">{t.name}</b>
                            {t.description && <small className="block text-[12px] text-teton-ui-gray truncate">{t.description}</small>}
                          </span>
                          {t.persona && <span className={`flex-none rounded-full px-2 py-0.5 text-[11px] font-semibold ${personaTone(t.persona)}`}>{t.persona}</span>}
                          <span className="flex-none text-[11.5px] text-teton-light-gray tabular-nums">{t.pages ? `${t.pages} pages` : 'Standard pages'}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </Collapse>
                  )}
                  </Fragment>
                );
              })}
            </div>
            <Collapse open={start === 'copy'}>
              <ul className="mt-2 max-h-56 overflow-y-auto rounded-xl border border-teton-off-white divide-y divide-teton-off-white">
                {pages.map((p) => {
                  const on = pick.includes(p);
                  return (
                    <li key={p}>
                      <label className="flex items-center gap-2.5 px-3 min-h-[40px] text-[13px] cursor-pointer">
                        <input type="checkbox" className="h-4 w-4 accent-[#3F8CEA]" checked={on} onChange={() => setPick((x) => (on ? x.filter((y) => y !== p) : pages.filter((y) => y === p || x.includes(y))))} />
                        {label(d.proposal.layout, p)}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </Collapse>
          </fieldset>
        </div>
        <div className="px-5 py-3 border-t border-teton-off-white flex justify-end gap-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <button type="button" className="btn-secondary" onClick={onClose}>Cancel</button>
          <button type="button" className="btn-primary" disabled={(start === 'copy' && !pick.length) || (start === 'template' && !tpl)} onClick={create}>Create document</button>
        </div>
      </div>
    </div>
  );
}

/**
 * The page tab of the options panel: show the page to the prospect (Proposal pages), and copy or move it to the
 * Proposal or another document.
 */
export function PageDocOptions({ page }: { page: string }) {
  const d = useDocs();
  const here = useProposalText();
  const label = useLabel();
  const [mode, setMode] = useState<'copy' | 'move' | null>(null);
  const [done, setDone] = useState<string | null>(null);
  if (!d || !d.editable) return null;
  const inProposal = !d.open;
  const hidden = inProposal && hiddenOf(here.layout).has(page);
  const targets: Array<{ id: string | null; name: string; layout: ProposalLayout }> = [
    ...(inProposal ? [] : [{ id: null, name: 'Proposal', layout: d.proposal.layout }]),
    ...d.docs.filter((x) => x.id !== d.open).map((x) => ({ id: x.id as string | null, name: x.name, layout: x.layout })),
  ];
  const send = (to: string | null) => {
    const src = { edits: here.edits, layout: here.layout };
    const name = to ? d.docs.find((x) => x.id === to)?.name ?? 'the document' : 'the Proposal';
    if (to) {
      d.setProposal((l) => {
        const doc = docsOf(l).find((x) => x.id === to);
        if (!doc) return l;
        const out = copyPage(src, page, { edits: doc.edits, layout: doc.layout });
        return patchDoc(l, to, out);
      });
    } else {
      // Into the Proposal (from a document): its wording stays the Proposal's own.
      d.setProposal((l) => ({ ...l, ...copyPage(src, page, { edits: d.proposal.edits, layout: l }).layout }));
    }
    if (mode === 'move') here.setLayout((l) => dropPage(l, page));
    setDone(`${mode === 'move' ? 'Moved' : 'Copied'} to ${name}`);
    setMode(null);
  };
  return (
    <>
      {inProposal && (
        <InspGroup title="Prospect">
          <InspRow label="Show in the deal room" sub={page === 'cover' ? 'The cover is always shown' : hidden ? 'Hidden: you still see it here, the prospect doesn’t' : 'In the prospect’s Proposal tab and PDF'}>
            <InspToggle on={!hidden} label="Show in the deal room" disabled={!canHide(here.layout, page)} onChange={(on) => here.setLayout((l) => setShown(l, page, on))} />
          </InspRow>
        </InspGroup>
      )}
      <InspGroup title="Move or copy">
        <div className="flex gap-2">
          <button type="button" className={`${inspBtn} flex-1`} aria-pressed={mode === 'copy'} onClick={() => { setDone(null); setMode(mode === 'copy' ? null : 'copy'); }}>Copy to…</button>
          <button type="button" className={`${inspBtn} flex-1`} aria-pressed={mode === 'move'} disabled={page === 'cover' || bcPagesOf(here.layout).length < 2} onClick={() => { setDone(null); setMode(mode === 'move' ? null : 'move'); }}>Move to…</button>
        </div>
        {mode && (
          <ul className="mt-2 rounded-lg border border-teton-off-white divide-y divide-teton-off-white">
            {targets.map((t) => {
              const why = copyBlock(page, t.layout);
              return (
                <li key={t.id ?? 'proposal'}>
                  <button type="button" disabled={!!why} className="w-full flex items-center justify-between gap-2 px-2.5 min-h-[36px] text-left text-[12.5px] hover:bg-teton-almost-white disabled:opacity-50 disabled:hover:bg-transparent" onClick={() => send(t.id)}>
                    <span className="truncate">{t.name}</span>
                    <small className="text-[11px] text-teton-ui-gray flex-none">{why ?? '›'}</small>
                  </button>
                </li>
              );
            })}
            {d.docs.length < 12 && (
              <li>
                <button type="button" className="w-full px-2.5 min-h-[36px] text-left text-[12.5px] font-semibold text-[#6E5BD0] hover:bg-teton-almost-white" onClick={() => { setMode(null); if (inProposal) d.startNew([page]); else d.startNew(); }}>
                  + New document{inProposal ? ` with ${label(here.layout, page)}` : ''}
                </button>
              </li>
            )}
          </ul>
        )}
        {done && <p className="mt-2 text-[12px] text-[#23804B]" role="status">{done}</p>}
      </InspGroup>
    </>
  );
}
