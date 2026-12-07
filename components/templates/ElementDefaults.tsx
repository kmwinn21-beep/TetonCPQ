'use client';

/**
 * Templates → Default text → Elements: the company's starting content for each element in + Add. The list (grouped
 * like + Add), the element alone on a page (edited like on a proposal; it saves to the draft as you go), and the
 * side panel: what it sets, live values, Back to built-in.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ProposalTextProvider, useProposalText } from '@/components/proposal/EditableText';
import { BusinessCaseDocument } from '@/components/proposal/BusinessCase';
import { ValuePickerDefaultsContext } from '@/components/proposal/CustomElems';
import { DEFAULT_LAYOUT, type ProposalLayout } from '@/lib/proposal/layout';
import { STARTER_GROUPS, starterName, starterPage, starterSub, starterTokens, type ElementDefaults, type StarterKind } from '@/lib/proposal/elementDefaults';
import { isSomeDealsVar } from '@/lib/proposal/variables';
import type { QuoteDraft } from '@/lib/quote/draft';
import type { StoredOutputs } from '@/lib/quote/outputs';
import type { PriceLine } from '@/lib/pricing/lines';

type Preview = {
  draft: QuoteDraft;
  outputs: StoredOutputs;
  lines: PriceLine[];
};
export type ElemState = 'builtin' | 'published' | 'draft';

const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
/** Built-in, the published company version, or changed since publishing. */
export function elemState(kind: StarterKind, draft: ElementDefaults, published: ElementDefaults): ElemState {
  if (!same(draft[kind], published[kind])) return 'draft';
  return draft[kind] ? 'published' : 'builtin';
}

const DOT: Record<ElemState, string> = {
  builtin: 'bg-transparent border border-teton-pale-gray',
  published: 'bg-[#2F9E6A]',
  draft: 'bg-[#E3A21A]',
};
const DOT_LABEL: Record<ElemState, string> = {
  builtin: 'Built-in',
  published: 'Company default (published)',
  draft: 'Changed: not published yet',
};

/** The elements, grouped like + Add, with a dot for their state. */
export function ElementList({ selected, onSelect, draft, published }: { selected: StarterKind; onSelect: (k: StarterKind) => void; draft: ElementDefaults; published: ElementDefaults }) {
  return (
    <div className="space-y-4">
      <p className="text-[11.5px] leading-relaxed text-teton-ui-gray">What each element starts with when a rep adds it from + Add. Elements already on proposals don’t change.</p>
      {STARTER_GROUPS.map((g) => (
        <section key={g.id}>
          <h3 className="mb-1 text-[9.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">{g.name}</h3>
          <ul className="space-y-0.5">
            {g.kinds.map((k) => {
              const st = elemState(k, draft, published);
              const on = k === selected;
              return (
                <li key={k}>
                  <button
                    type="button"
                    aria-current={on ? 'true' : undefined}
                    className={`flex w-full min-h-[36px] items-center gap-2 rounded-md px-2 text-left text-[13px] transition-colors duration-200 ${on ? 'bg-[#EEF5FE] text-teton-ink font-semibold' : 'hover:bg-teton-almost-white'}`}
                    onClick={() => onSelect(k)}
                  >
                    <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[st]}`} title={DOT_LABEL[st]} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">
                      {starterName(k)}
                      <span className="sr-only"> · {DOT_LABEL[st]}</span>
                    </span>
                    {st !== 'builtin' && (
                      <span className={`rounded-full px-1.5 py-px text-[10px] font-bold ${st === 'draft' ? 'bg-[#FFF4D6] text-[#8A5A00]' : 'bg-[#EEF8F1] text-[#1F6B3A]'}`}>{st === 'draft' ? 'Draft' : 'Company'}</span>
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <p className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-teton-ui-gray">
        <span className="inline-flex items-center gap-1">
          <span className={`h-2 w-2 rounded-full ${DOT.published}`} /> Published
        </span>
        <span className="inline-flex items-center gap-1">
          <span className={`h-2 w-2 rounded-full ${DOT.draft}`} /> Draft
        </span>
        <span className="inline-flex items-center gap-1">
          <span className={`h-2 w-2 rounded-full ${DOT.builtin}`} /> Built-in
        </span>
      </p>
    </div>
  );
}

/** The element alone on a page, edited like on a proposal; each save goes to the draft. */
export function ElementCanvas({
  kind,
  draft,
  canEdit,
  preview,
  onSaved,
}: {
  kind: StarterKind;
  draft: ElementDefaults;
  canEdit: boolean;
  preview: Preview;
  onSaved: (r: { changes: number; elements: ElementDefaults }) => void;
}) {
  // Seeded once per element (and after Back to built-in, which remounts it); later edits live in the provider.
  const seed = useMemo(() => {
    const p = starterPage(kind, draft);
    return {
      edits: p.edits,
      layout: {
        ...structuredClone(DEFAULT_LAYOUT),
        ...p.layout,
        format: 'businessCase',
      } as ProposalLayout,
    };
  }, [kind]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <ProposalTextProvider key={kind} versionId={0} saveUrl={`/api/proposal-defaults/element/${kind}`} initial={seed.edits} initialLayout={seed.layout} editable={canEdit}>
      <ValuePickerDefaultsContext.Provider value>
        <SaveWatch kind={kind} onSaved={onSaved} />
        <div className="bc-starter relative max-w-[8.5in] mx-auto">
          <BusinessCaseDocument draft={preview.draft} outputs={preview.outputs} lines={preview.lines} versionNo={1} savedAt={null} />
        </div>
      </ValuePickerDefaultsContext.Provider>
    </ProposalTextProvider>
  );
}

/** After each save, the draft's starters and change count (the list's dots and the header follow). */
function SaveWatch({ kind, onSaved }: { kind: StarterKind; onSaved: (r: { changes: number; elements: ElementDefaults }) => void }) {
  const { state } = useProposalText();
  const prev = useRef(state);
  useEffect(() => {
    if (prev.current === 'saving' && state === 'saved')
      void fetch('/api/proposal-defaults', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then(
          (
            j: {
              changes: number;
              defaults: { elements: ElementDefaults };
            } | null,
          ) => j && onSaved({ changes: j.changes, elements: j.defaults.elements }),
        );
    prev.current = state;
  }, [state, kind, onSaved]);
  return null;
}

/** The side panel for one element. */
export function ElementSide({ kind, draft, published, canEdit, onBuiltIn }: { kind: StarterKind; draft: ElementDefaults; published: ElementDefaults; canEdit: boolean; onBuiltIn: () => void }) {
  const st = elemState(kind, draft, published);
  const tokens = starterTokens(draft[kind]);
  const some = tokens.filter(isSomeDealsVar).length;
  const eyebrow = 'block text-[9.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray mb-1.5';
  return (
    <>
      <div>
        <span className={eyebrow}>What this sets</span>
        <p className="text-[13px] font-semibold">{starterName(kind)}</p>
        <p className="text-[11.5px] text-teton-ui-gray">{starterSub(kind)}</p>
        <p className="mt-1.5 text-[11.5px] leading-relaxed text-teton-ui-gray">
          {kind === 'list' ? 'The heading, columns and bullets' : 'Everything in it'} a rep gets from <b>+ Add</b>, tagged{' '}
          <span className="rounded-full bg-[#EEF8F1] px-1.5 text-[10px] font-bold text-[#1F6B3A]">Company default</span>. They can change it on their deal like any element.
        </p>
      </div>
      <div>
        <span className={eyebrow}>Changes from built-in</span>
        <p className="text-[13px] text-teton-dark-gray">
          {st === 'builtin' ? 'None: reps get the built-in element.' : st === 'draft' ? (draft[kind] ? 'Edited · not published yet' : 'Back to built-in · not published yet') : 'Company version · published'}
        </p>
        {canEdit && draft[kind] && (
          <button type="button" className="mt-1.5 text-[12px] font-semibold text-[#1F5FB5] hover:underline" onClick={onBuiltIn}>
            ↺ Back to built-in
          </button>
        )}
      </div>
      <div>
        <span className={eyebrow}>Live values</span>
        <p className="text-[12.5px] text-teton-dark-gray">
          {tokens.length ? (
            <>
              {tokens.length} live value{tokens.length === 1 ? '' : 's'}
              {some ? (
                <>
                  {' '}
                  · <span className="text-[#8A5A00]">{some} only on some deals</span>
                </>
              ) : null}
            </>
          ) : (
            'None yet.'
          )}
        </p>
        <p className="mt-1 text-[11.5px] leading-relaxed text-teton-ui-gray">
          Type <code className="rounded bg-[#E5EEFC] px-1 text-[11px] text-[#1F5FB5]">{'{'}</code> in any text to insert a value; each deal shows its own. Values tagged <b>Some deals</b> show a dash on deals without them
          (no pilot, no E-Call…).
        </p>
      </div>
      <div>
        <span className={eyebrow}>Already in proposals</span>
        <p className="text-[11.5px] leading-relaxed text-teton-ui-gray">Elements already added to a proposal keep their content. Only ones added after you publish start from this.</p>
      </div>
    </>
  );
}
