'use client';

/**
 * Templates → Default text. The proposal on sample figures (or a deal's), edited with the same controls as a deal:
 * the wording typed here becomes the starting wording of every proposal, the pages left in become the layout new
 * deals start with, and blank pages added here are company pages (Add → Pages on any deal). Names mode renames
 * pages (prospects see the page name), sections (internal) and the categories the pages are listed in.
 *
 * Changes save to a draft as you go; Publish makes them the defaults. A version already made keeps the defaults it
 * was made with (nothing a prospect has seen changes); a deal's next version picks up the new ones.
 */
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Collapse } from '@/components/form/fields';
import { SegGroup } from '@/components/form/SegGroup';
import { NewPagePrefixContext, ProposalTextProvider, usePageTitle, useProposalText } from '@/components/proposal/EditableText';
import { ValueLabelsProvider } from '@/components/proposal/ProposalSections';
import { BusinessCaseDocument } from '@/components/proposal/BusinessCase';
import type { DefaultsDraft, DefaultsRevision } from '@/lib/data/proposalDefaults';
import { categoryOf, COMPANY_PAGE_PREFIX, isCompanyPageId, MAX_NAME, type DefaultCategory, type ProposalDefaults } from '@/lib/proposal/defaults';
import { DEFAULT_LAYOUT, type ProposalLayout } from '@/lib/proposal/layout';
import { bcPagesOf, bcPageTitle } from '@/lib/proposal/bcPages';
import { PLACEHOLDERS } from '@/lib/proposal/templates';
import { starterName, type ElementDefaults, type StarterKind } from '@/lib/proposal/elementDefaults';
import { ElementCanvas, ElementList, ElementSide } from './ElementDefaults';
import type { QuoteDraft } from '@/lib/quote/draft';
import type { StoredOutputs } from '@/lib/quote/outputs';
import type { PriceLine } from '@/lib/pricing/lines';

type Preview = { source: number | null; draft: QuoteDraft; outputs: StoredOutputs; lines: PriceLine[] };
type Names = Pick<ProposalDefaults, 'pages' | 'blocks' | 'categories'>;

export function DefaultTextEditor({ initial, history, canEdit, deals, preview }: { initial: DefaultsDraft; history: DefaultsRevision[]; canEdit: boolean; deals: Array<{ quoteId: number; name: string }>; preview: Preview }) {
  const [names, setNames] = useState<Names>({ pages: initial.defaults.pages, blocks: initial.defaults.blocks, categories: initial.defaults.categories });
  // The names show on the page as they're typed. The wording being edited is the proposal's own text here, so
  // "Reset to default" goes back to the built-in wording.
  const defaults = useMemo<ProposalDefaults>(() => ({ text: {}, layout: null, elements: {}, ...names }), [names]);
  const layout = useMemo(() => ({ ...structuredClone(DEFAULT_LAYOUT), ...(initial.defaults.layout ?? {}), format: 'businessCase' }) as ProposalLayout, [initial]);
  return (
    <NewPagePrefixContext.Provider value={COMPANY_PAGE_PREFIX}>
      <ProposalTextProvider versionId={0} saveUrl="/api/proposal-defaults" initial={initial.defaults.text} initialLayout={layout} editable={canEdit} defaults={defaults}>
        <ValueLabelsProvider>
          <Editor initial={initial} history0={history} canEdit={canEdit} deals={deals} preview={preview} names={names} setNames={setNames} />
        </ValueLabelsProvider>
      </ProposalTextProvider>
    </NewPagePrefixContext.Provider>
  );
}

const when = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};

function Editor({ initial, history0, canEdit, deals, preview, names, setNames }: { initial: DefaultsDraft; history0: DefaultsRevision[]; canEdit: boolean; deals: Array<{ quoteId: number; name: string }>; preview: Preview; names: Names; setNames: (f: (n: Names) => Names) => void }) {
  const router = useRouter();
  const text = useProposalText();
  const [changes, setChanges] = useState(initial.changes);
  const [rev, setRev] = useState(initial.rev);
  const [history, setHistory] = useState(history0);
  const [mode, setMode] = useState<'pages' | 'names' | 'elements'>('pages');
  // Elements: the starters in the draft and as published, the one open, and a remount after Back to built-in.
  const [elemDraft, setElemDraft] = useState<ElementDefaults>(initial.defaults.elements);
  const [elemPublished, setElemPublished] = useState<ElementDefaults>(initial.published.elements);
  const [kind, setKind] = useState<StarterKind>('table');
  const [elemRev, setElemRev] = useState(0);
  const elemSaved = useCallback((r: { changes: number; elements: ElementDefaults }) => {
    setChanges(r.changes);
    setElemDraft(r.elements);
  }, []);
  const backToBuiltIn = async () => {
    const r = await fetch(`/api/proposal-defaults/element/${kind}`, { method: 'DELETE' }).catch(() => null);
    if (!r?.ok) return;
    elemSaved((await r.json()) as { changes: number; elements: ElementDefaults });
    setElemRev((n) => n + 1);
  };
  const [publishing, setPublishing] = useState(false);
  const [namesState, setNamesState] = useState<'saved' | 'saving' | 'error'>('saved');
  const [flash, setFlash] = useState<string | null>(null);
  const [pagesOpen, setPagesOpen] = useState(false);

  const refresh = useCallback(async () => {
    const r = await fetch('/api/proposal-defaults', { cache: 'no-store' });
    if (!r.ok) return;
    const j = (await r.json()) as DefaultsDraft & { history: DefaultsRevision[] };
    setChanges(j.changes);
    setRev(j.rev);
    setHistory(j.history);
    setElemDraft(j.defaults.elements);
    setElemPublished(j.published.elements);
  }, []);
  // The unpublished count follows each save of the wording and layout.
  const prev = useRef(text.state);
  useEffect(() => {
    if (prev.current === 'saving' && text.state === 'saved') void refresh();
    prev.current = text.state;
  }, [text.state, refresh]);

  // Names save a moment after typing stops.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<Partial<Names>>({});
  const saveNames = (patch: Partial<Names>) => {
    setNames((n) => ({ ...n, ...patch }));
    pending.current = { ...pending.current, ...patch };
    setNamesState('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      const body = pending.current;
      pending.current = {};
      const r = await fetch('/api/proposal-defaults', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
      if (!r?.ok) return setNamesState('error');
      setChanges(((await r.json()) as { changes: number }).changes);
      setNamesState('saved');
    }, 600);
  };

  const discard = async () => {
    if (!window.confirm('Throw away every unpublished change? The proposal goes back to the published defaults.')) return;
    await fetch('/api/proposal-defaults/discard', { method: 'POST' });
    window.location.reload();
  };
  const rollback = async (r: DefaultsRevision | null) => {
    const label = r ? `#${r.id}${r.note ? ` (“${r.note}”)` : ''}` : 'the built-in wording';
    if (!window.confirm(`Publish ${label} again? ${changes ? 'Unpublished changes are thrown away. ' : ''}Deals pick it up in their next version.`)) return;
    const res = await fetch('/api/proposal-defaults/rollback', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ rev: r?.id ?? 0 }) });
    if (res.ok) window.location.reload();
  };

  const state = text.state === 'error' || namesState === 'error' ? 'error' : text.state === 'saving' || namesState === 'saving' ? 'saving' : 'saved';
  const eyebrow = 'block text-[9.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray mb-1.5';
  const published = history.find((h) => h.id === rev) ?? null;

  const pagesPanel =
    mode === 'elements' ? (
      <ElementList selected={kind} onSelect={(k) => {
          setKind(k);
          setPagesOpen(false);
          // On a phone the list sits above the element: bring the element into view.
          if (window.matchMedia('(max-width: 1279px)').matches) setTimeout(() => document.querySelector('.bc-starter')?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }), 320);
        }} draft={elemDraft} published={elemPublished} />
    ) : (
      <PagesPanel mode={mode} canEdit={canEdit} names={names} saveNames={saveNames} />
    );
  return (
    <div className="-m-4 lg:-m-6">
      <div className="sticky -top-4 lg:-top-6 z-30 flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-teton-off-white bg-white/95 backdrop-blur px-4 lg:px-6 py-3">
        <Link href="/templates" className="text-sm text-teton-ui-gray hover:underline">← Templates</Link>
        <h1 className="text-lg font-semibold">Default text</h1>
        <span className={`rounded-full px-2 py-px text-[11px] font-bold transition-colors duration-200 ${changes ? 'bg-[#FFF4D6] text-[#8A5A00]' : 'bg-[#EEF8F1] text-[#1F6B3A]'}`} role="status">
          {changes ? `${changes} unpublished change${changes === 1 ? '' : 's'}` : rev ? `Published #${rev}` : 'Built-in wording'}
        </span>
        <label className="flex items-center gap-2 text-xs text-teton-ui-gray sm:ml-2">
          Preview data
          <select className="input-field py-1 text-[13px] max-w-[13rem]" value={preview.source ?? ''} onChange={(e) => router.push(`/templates/defaults${e.target.value ? `?deal=${e.target.value}` : ''}`)}>
            <option value="">Sample deal (3 communities)</option>
            {deals.map((d) => (
              <option key={d.quoteId} value={d.quoteId}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <span className={`ml-auto text-xs ${state === 'error' ? 'text-[#9A2E1C]' : 'text-teton-ui-gray'}`}>
          {!canEdit ? 'View only' : state === 'saving' ? 'Saving draft…' : state === 'error' ? text.error ?? 'Couldn’t save' : 'Draft saved'}
        </span>
        {canEdit && (
          <>
            <button type="button" className="min-h-[36px] rounded-lg px-3 text-[13px] font-semibold text-teton-ui-gray hover:text-teton-ink disabled:opacity-40 transition-colors" disabled={!changes} onClick={() => void discard()}>
              Discard
            </button>
            <button type="button" className="min-h-[36px] rounded-lg bg-teton-ink px-4 text-[13px] font-semibold text-white disabled:opacity-40 transition-opacity" disabled={!changes || state === 'saving'} onClick={() => setPublishing(true)}>
              Publish…
            </button>
          </>
        )}
      </div>
      {flash && (
        <p className="mx-4 lg:mx-6 mt-3 rounded-lg bg-[#EEF8F1] px-3 py-2 text-[13px] text-[#1F6B3A] animate-[fadeIn_.2s_ease-out]" role="status">
          {flash}
        </p>
      )}
      <div className="grid grid-cols-1 xl:grid-cols-[280px_minmax(0,1fr)_260px]">
        {/* Left: pages by category; Names mode renames them. On a phone it folds above the proposal. */}
        <aside className="border-b xl:border-b-0 xl:border-r border-teton-off-white bg-white p-3 xl:sticky xl:top-[61px] xl:self-start xl:max-h-[calc(100dvh-61px)] xl:overflow-y-auto">
          <div className="flex items-center gap-2">
            <button type="button" className="xl:hidden flex-1 min-h-[40px] text-left text-[13px] font-semibold" aria-expanded={pagesOpen} onClick={() => setPagesOpen((o) => !o)}>
              <span className={`mr-1 inline-block transition-transform duration-200 motion-reduce:transition-none ${pagesOpen ? 'rotate-90' : ''}`}>›</span> {mode === 'elements' ? starterName(kind) : 'Pages & names'}
            </button>
            <SegGroup role="group" label="Left panel" thumbClass="bg-white shadow-sm" className="flex flex-1 xl:flex-none rounded-lg bg-teton-almost-white p-0.5 text-xs">
              {(
                [
                  ['pages', 'Pages'],
                  ['names', '✎ Names'],
                  ['elements', 'Elements'],
                ] as const
              ).map(([v, label]) => (
                <button key={v} type="button" aria-pressed={mode === v} disabled={v === 'names' && !canEdit} className={`flex-1 whitespace-nowrap px-3 py-1.5 rounded-md font-semibold transition-colors duration-200 disabled:opacity-40 ${mode === v ? 'text-teton-ink' : 'text-teton-ui-gray hover:text-teton-ink'}`} onClick={() => (setMode(v), setPagesOpen(true))}>
                  {label}
                </button>
              ))}
            </SegGroup>
          </div>
          <div className="hidden xl:block mt-3">{pagesPanel}</div>
          <div className="xl:hidden">
            <Collapse open={pagesOpen}>
              <div className="pt-3">{pagesPanel}</div>
            </Collapse>
          </div>
        </aside>
        <div className="proposal-page min-w-0 bg-teton-almost-white py-4">
          {mode === 'elements' ? (
            <>
              <p className="mx-auto mb-3 max-w-[8.5in] px-4 text-[12px] text-teton-ui-gray">
                <b className="text-teton-ink">{starterName(kind)}</b> as reps get it from + Add, shown with {preview.source ? 'this deal’s' : 'the sample deal’s'} figures. Edit it like on a proposal.
              </p>
              <ElementCanvas key={`${kind}:${elemRev}`} kind={kind} draft={elemDraft} canEdit={canEdit} preview={preview} onSaved={elemSaved} />
            </>
          ) : (
            <div className="relative max-w-[8.5in] mx-auto">
              <BusinessCaseDocument draft={preview.draft} outputs={preview.outputs} lines={preview.lines} versionNo={1} savedAt={null} />
            </div>
          )}
        </div>
        {/* Right: what publishing does, placeholders, history. */}
        <aside className="border-t xl:border-t-0 xl:border-l border-teton-off-white bg-white p-4 space-y-5 xl:sticky xl:top-[61px] xl:self-start xl:max-h-[calc(100dvh-61px)] xl:overflow-y-auto">
          {mode === 'elements' ? (
            <ElementSide kind={kind} draft={elemDraft} published={elemPublished} canEdit={canEdit} onBuiltIn={() => void backToBuiltIn()} />
          ) : (
            <>
          <div>
            <span className={eyebrow}>Published</span>
            <p className="text-[13px] text-teton-dark-gray">
              {rev ? (
                <>
                  #{rev}
                  {published ? ` · ${when(published.at)}${published.by ? ` · ${published.by}` : ''}` : ''}
                </>
              ) : (
                'Nothing yet: proposals use the built-in wording.'
              )}
            </p>
            {canEdit ? (
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-teton-ui-gray">Edit any text on the proposal, add or remove pages, or add a blank page for a company page. It saves as a draft; Publish makes it the default. Versions already made keep their wording; each deal picks up the new defaults in its next version.</p>
            ) : (
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-teton-ui-gray">This is the wording every proposal starts with. RevOps, VP of Sales and admins can change it; on a deal you can still change any text for that deal.</p>
            )}
          </div>
          <div>
            <span className={eyebrow}>Placeholders</span>
            <p className="text-xs text-teton-dark-gray leading-relaxed">
              Type these in any text; each deal shows its own:{' '}
              {PLACEHOLDERS.map(([k, label]) => (
                <code key={k} className="mr-1 rounded bg-[#E5EEFC] px-1 text-[11px] text-[#1F5FB5]" title={label}>
                  {`{${k}}`}
                </code>
              ))}
            </p>
          </div>
            </>
          )}
          <div>
            <span className={eyebrow}>History</span>
            {history.length ? (
              <ul className="space-y-2">
                {history.map((h) => (
                  <li key={h.id} className="flex items-start gap-2 text-[12.5px]">
                    <span className="min-w-0 flex-1">
                      <b className="font-semibold">#{h.id}</b> {h.note ? <span className="text-teton-dark-gray">{h.note}</span> : <span className="text-teton-ui-gray">No note</span>}
                      <span className="block text-[11px] text-teton-ui-gray">
                        {when(h.at)}
                        {h.by ? ` · ${h.by}` : ''} · {h.changes} change{h.changes === 1 ? '' : 's'}
                      </span>
                    </span>
                    {h.id === rev ? (
                      <span className="rounded-full bg-[#EEF8F1] px-2 py-px text-[10.5px] font-bold text-[#1F6B3A]">In use</span>
                    ) : (
                      canEdit && (
                        <button type="button" className="text-[11.5px] font-semibold text-[#1F5FB5] hover:underline" onClick={() => void rollback(h)}>
                          Restore
                        </button>
                      )
                    )}
                  </li>
                ))}
                {canEdit && (
                  <li>
                    <button type="button" className="text-[11.5px] font-semibold text-[#1F5FB5] hover:underline" onClick={() => void rollback(null)}>
                      Restore the built-in wording
                    </button>
                  </li>
                )}
              </ul>
            ) : (
              <p className="text-xs text-teton-ui-gray">Nothing published yet.</p>
            )}
          </div>
        </aside>
      </div>
      {publishing && (
        <PublishDialog
          onClose={() => setPublishing(false)}
          onDone={(n) => {
            setPublishing(false);
            setFlash(`Published #${n}. New deals use it now; open deals pick it up in their next version.`);
            void refresh();
          }}
        />
      )}
    </div>
  );
}

/** The pages in the proposal (and company pages), by category. Names mode: rename pages, sections and categories. */
function PagesPanel({ mode, canEdit, names, saveNames }: { mode: 'pages' | 'names'; canEdit: boolean; names: Names; saveNames: (p: Partial<Names>) => void }) {
  const { layout, defaults } = useProposalText();
  const title = usePageTitle();
  const order = bcPagesOf(layout);
  const d = defaults ?? ({ text: {}, layout: null, ...names } as ProposalDefaults);
  const [open, setOpen] = useState<string | null>(null);
  const go = (id: string) => document.querySelector(`[data-bc-page="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const nameOf = (id: string) => (isCompanyPageId(id) ? layout.bcCustom?.[id]?.title || 'Company page' : title(id));
  const editing = mode === 'names' && canEdit;

  const setPage = (id: string, patch: { name?: string; category?: string }) => {
    const cur = { ...(names.pages[id] ?? {}), ...patch };
    const next = { ...names.pages };
    if (!cur.name) delete cur.name;
    if (!cur.category) delete cur.category;
    if (cur.name || cur.category) next[id] = cur;
    else delete next[id];
    saveNames({ pages: next });
  };
  const setCategory = (i: number, c: DefaultCategory | null) => {
    const next = [...names.categories];
    if (c) next[i] = c;
    else next.splice(i, 1);
    saveNames({ categories: next });
  };
  const addCategory = () => saveNames({ categories: [...names.categories, { id: `cat-${Date.now().toString(36)}`, name: 'New category' }] });

  return (
    <div className="space-y-4">
      {editing && <p className="text-[11.5px] leading-relaxed text-teton-ui-gray">Page names show to prospects (top right of each page). Section names and categories are only for your team: the options panel and the Add menu.</p>}
      {names.categories.map((c, ci) => {
        const pages = order.filter((p) => categoryOf(d, p) === c.id);
        return (
          <section key={c.id}>
            {editing ? (
              <div className="mb-1.5 flex items-center gap-1.5">
                <input className="input-field min-w-0 flex-1 py-1 text-[11px] font-extrabold uppercase tracking-[1px]" aria-label="Category name" maxLength={MAX_NAME} value={c.name} onChange={(e) => setCategory(ci, { ...c, name: e.target.value })} />
                {!pages.length && names.categories.length > 1 && (
                  <button type="button" className="h-8 w-8 rounded-md text-teton-ui-gray hover:bg-teton-almost-white" aria-label={`Remove ${c.name}`} onClick={() => setCategory(ci, null)}>
                    ×
                  </button>
                )}
              </div>
            ) : (
              <h3 className="mb-1 text-[9.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">{c.name}</h3>
            )}
            {!pages.length && <p className="text-[11.5px] text-teton-ui-gray">No pages in the proposal.</p>}
            <ul className="space-y-0.5">
              {pages.map((p) => (
                <li key={p}>
                  {editing ? (
                    <div className="rounded-lg border border-teton-off-white p-2">
                      <div className="flex items-center gap-1.5">
                        <button type="button" className="h-8 w-6 shrink-0 text-teton-ui-gray" aria-label={open === p ? 'Hide sections' : 'Show sections'} aria-expanded={open === p} onClick={() => (setOpen(open === p ? null : p), go(p))}>
                          <span className={`inline-block transition-transform duration-200 motion-reduce:transition-none ${open === p ? 'rotate-90' : ''}`}>›</span>
                        </button>
                        <input
                          className="input-field min-w-0 flex-1 py-1 text-[13px]"
                          aria-label="Page name"
                          maxLength={MAX_NAME}
                          placeholder={isCompanyPageId(p) ? nameOf(p) : bcPageTitle(p)}
                          value={names.pages[p]?.name ?? ''}
                          onChange={(e) => setPage(p, { name: e.target.value })}
                        />
                      </div>
                      <label className="mt-1.5 flex items-center gap-2 pl-7 text-[11px] text-teton-ui-gray">
                        Category
                        <select className="input-field min-w-0 flex-1 py-0.5 text-[12px]" value={categoryOf(d, p)} onChange={(e) => setPage(p, { category: e.target.value })}>
                          {names.categories.map((x) => (
                            <option key={x.id} value={x.id}>
                              {x.name}
                            </option>
                          ))}
                        </select>
                      </label>
                      <Collapse open={open === p}>
                        <SectionNames page={p} names={names} saveNames={saveNames} />
                      </Collapse>
                    </div>
                  ) : (
                    <button type="button" className="flex w-full min-h-[36px] items-center gap-2 rounded-md px-2 text-left text-[13px] hover:bg-teton-almost-white transition-colors" onClick={() => go(p)}>
                      <span className="min-w-0 flex-1 truncate">{nameOf(p)}</span>
                      {isCompanyPageId(p) && <span className="rounded-full bg-[#EEF5FE] px-1.5 py-px text-[10px] font-bold text-[#1F5FB5]">Company</span>}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      {editing && (
        <button type="button" className="text-[12.5px] font-semibold text-[#1F5FB5] hover:underline" onClick={addCategory}>
          + New category
        </button>
      )}
      <p className="text-[11px] leading-relaxed text-teton-ui-gray">
        Every page here starts new deals. Add a page from <b>+ Add</b> to set its wording (one pagers and options too); remove it again before publishing if new deals shouldn’t start with it. A blank page added here is a <b>company page</b>: reps can add it to any deal.
      </p>
    </div>
  );
}

const BLOCK_KEY = /^[a-z0-9][a-z0-9_.-]{0,79}\/[a-z0-9][a-z0-9_.-]{0,79}$/i;

/** A page's sections, read off the page as drawn, with a name field each. */
function SectionNames({ page, names, saveNames }: { page: string; names: Names; saveNames: (p: Partial<Names>) => void }) {
  const [list, setList] = useState<Array<{ key: string; label: string }>>([]);
  useEffect(() => {
    const el = document.querySelector(`[data-bc-page="${CSS.escape(page)}"]`);
    if (!el) return setList([]);
    const seen = new Set<string>();
    setList(
      [...el.querySelectorAll<HTMLElement>('[data-bc-block]')]
        .map((b) => ({ key: `${b.dataset.bcBlocks}/${b.dataset.bcBlock}`, label: b.dataset.bcLabel0 ?? '' }))
        .filter((s) => s.label && BLOCK_KEY.test(s.key) && !seen.has(s.key) && (seen.add(s.key), true)),
    );
  }, [page]);
  const set = (key: string, v: string) => {
    const next = { ...names.blocks };
    if (v) next[key] = v;
    else delete next[key];
    saveNames({ blocks: next });
  };
  if (!list.length) return <p className="pl-7 pt-2 text-[11.5px] text-teton-ui-gray">No named sections on this page.</p>;
  return (
    <div className="space-y-1 pl-7 pt-2">
      <span className="block text-[9.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">Sections</span>
      {list.map((s) => (
        <input key={s.key} className="input-field w-full py-1 text-[12px]" aria-label={`Name for ${s.label}`} maxLength={MAX_NAME} placeholder={s.label} value={names.blocks[s.key] ?? ''} onChange={(e) => set(s.key, e.target.value)} />
      ))}
    </div>
  );
}

/** Publish: who it reaches, a note, then publish. */
function PublishDialog({ onClose, onDone }: { onClose: () => void; onDone: (rev: number) => void }) {
  const [impact, setImpact] = useState<{ pickUp: number; ownWording: number; changedKeys: number; elements?: Array<{ kind: StarterKind; change: 'new' | 'changed' | 'builtin' }> } | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [leaving, setLeaving] = useState(false);
  const leave = (then: () => void) => {
    setLeaving(true);
    setTimeout(then, 180);
  };
  useEffect(() => {
    void fetch('/api/proposal-defaults/publish', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setImpact(j as typeof impact));
  }, []);
  const publish = async () => {
    setBusy(true);
    setErr(null);
    const r = await fetch('/api/proposal-defaults/publish', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ note }) }).catch(() => null);
    setBusy(false);
    if (!r?.ok) return setErr(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? 'Couldn’t publish');
    const j = (await r.json()) as { rev: number };
    leave(() => onDone(j.rev));
  };
  return (
    <div className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label="Publish default text">
      <div className={`absolute inset-0 bg-[#1C1F24]/30 transition-opacity duration-200 motion-reduce:transition-none ${leaving ? 'opacity-0' : 'opacity-100 animate-[fadeIn_.2s_ease-out]'}`} onClick={() => !busy && leave(onClose)} />
      <div className={`relative w-full sm:max-w-[460px] max-h-[90dvh] overflow-y-auto rounded-t-[16px] sm:rounded-[16px] bg-white shadow-xl px-5 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] transition-[opacity,transform] duration-200 motion-reduce:transition-none ${leaving ? 'opacity-0 translate-y-2 sm:translate-y-0 sm:scale-[.97]' : 'animate-[fadeScale_.2s_ease-out]'}`}>
        <h2 className="text-[17px] font-semibold">Publish default text</h2>
        <ul className="mt-3 space-y-1.5 text-[13px] text-teton-dark-gray">
          <li>• New deals start with it straight away.</li>
          <li>
            • {impact ? <b>{impact.pickUp}</b> : '…'} open deal{impact?.pickUp === 1 ? '' : 's'} pick{impact?.pickUp === 1 ? 's' : ''} it up in {impact?.pickUp === 1 ? 'its' : 'their'} next version.
          </li>
          {impact && impact.ownWording > 0 && (
            <li>
              • <b>{impact.ownWording}</b> deal{impact.ownWording === 1 ? ' has' : 's have'} reworded some of the {impact.changedKeys} changed text{impact.changedKeys === 1 ? '' : 's'}: {impact.ownWording === 1 ? 'it keeps its' : 'they keep their'} own wording there.
            </li>
          )}
          {!!impact?.elements?.length && (
            <li>
              • + Add starts {impact.elements.length === 1 ? 'this element' : 'these elements'} from the new version:
              <ul className="mt-1 ml-3 flex flex-wrap gap-1">
                {impact.elements.map((e) => (
                  <li key={e.kind} className={`rounded-full px-2 py-px text-[11.5px] font-semibold ${e.change === 'builtin' ? 'bg-teton-almost-white text-teton-ui-gray' : 'bg-[#EEF8F1] text-[#1F6B3A]'}`}>
                    {starterName(e.kind)}
                    {e.change === 'builtin' ? ' · back to built-in' : e.change === 'new' ? ' · new' : ''}
                  </li>
                ))}
              </ul>
              <span className="mt-1 block text-[12px] text-teton-ui-gray">Elements already on proposals keep their content.</span>
            </li>
          )}
          <li>• Versions already made, and anything a prospect has seen, don’t change.</li>
        </ul>
        <label className="mt-4 block text-[12px] font-semibold text-teton-dark-gray" htmlFor="pub-note">
          What changed (optional)
        </label>
        <textarea id="pub-note" className="input-field mt-1 w-full resize-none text-[13px]" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. New executive summary wording" />
        {err && <p className="mt-2 text-[12.5px] text-[#9A2E1C]">{err}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="min-h-[40px] rounded-lg px-4 text-[13px] font-semibold text-teton-ui-gray hover:text-teton-ink" disabled={busy} onClick={() => leave(onClose)}>
            Cancel
          </button>
          <button type="button" className="min-h-[40px] rounded-lg bg-teton-ink px-4 text-[13px] font-semibold text-white disabled:opacity-50" disabled={busy} onClick={() => void publish()}>
            {busy ? 'Publishing…' : 'Publish'}
          </button>
        </div>
      </div>
    </div>
  );
}
