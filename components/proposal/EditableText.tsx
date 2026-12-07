'use client';

/**
 * Click-to-edit wording on the proposal. Every piece of prose is a <T> with a
 * key and a default template. Calculated values inside a sentence are {tokens}
 * rendered as locked chips: they can be deleted with the text around them,
 * but not retyped. Edits save for this version a moment after typing stops.
 */
import { leavingOnPurpose } from '@/lib/client/leave';
import { scoped } from '@/lib/proposal/bcCopies';
import { MixContext } from './mixContext';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { fillTemplate, MISSING_TITLE, renderText, tidy, type TextEdits } from '@/lib/proposal/text';
import { DEFAULT_LAYOUT, type ProposalLayout } from '@/lib/proposal/layout';
import { useTouchText, type TouchText } from './touchText';
import { pageNameOf, type ProposalDefaults } from '@/lib/proposal/defaults';
import { bcPageTitle } from '@/lib/proposal/bcPages';

export type SaveState = 'saved' | 'saving' | 'error';

interface Ctx {
  editable: boolean;
  edits: TextEdits;
  set: (key: string, template: string | null) => void;
  layout: ProposalLayout;
  setLayout: (update: (l: ProposalLayout) => ProposalLayout) => void;
  /** Put wording and layout back to the standard proposal. */
  resetAll: () => void;
  /** Save now instead of waiting for the pause after typing. */
  saveNow: () => void;
  /** Swap in new wording and layout: saved (save: true), or already saved by the server (e.g. a template applied). */
  replace: (doc: { edits: TextEdits; layout: ProposalLayout }, save?: boolean) => void;
  state: SaveState;
  error: string | null;
  /** The saved version these words belong to (0: none, e.g. a template preview). */
  versionId: number;
  /** The company's default text the wording starts from (Templates → Default text); null: the built-in wording. */
  defaults: ProposalDefaults | null;
}

const ProposalTextContext = createContext<Ctx>({
  editable: false,
  edits: {},
  set: () => {},
  layout: DEFAULT_LAYOUT,
  setLayout: () => {},
  resetAll: () => {},
  saveNow: () => {},
  replace: () => {},
  state: 'saved',
  error: null,
  versionId: 0,
  defaults: null,
});
export const useProposalText = () => useContext(ProposalTextContext);

/** The deal's names and counts for wording placeholders ({customer}, {communities}, {beds}) from templates. */
export const DealVarsContext = createContext<Record<string, string>>({});

/** Inside a page's top row: the page's name from the default text, the standard wording of its crumb (null: none). */
export const CrumbNameContext = createContext<string | null>(null);

/**
 * The id prefix of pages added here: a deal's own pages ("bcpage-"), or company pages in Templates → Default text
 * ("bcpage-co-", the only added pages the defaults keep).
 */
export const NewPagePrefixContext = createContext<string>('bcpage-');
/** A fresh id for an added page. */
export function useNewPageId(): () => string {
  const prefix = useContext(NewPagePrefixContext);
  return () => `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

/** A page's name: its name in the company's default text, else its standard name. */
export function usePageTitle(): (id: string) => string {
  const { defaults } = useContext(ProposalTextContext);
  return useCallback((id: string) => pageNameOf(defaults, id) ?? bcPageTitle(id), [defaults]);
}

/** The standard wording of a key: the company default (per mix, then any mix), else `d`. */
export function defaultWording(defaults: ProposalDefaults | null, k: string, k0: string, d: string): string {
  return defaults?.text[k] ?? (k !== k0 ? defaults?.text[k0] : undefined) ?? d;
}

/**
 * Inside a copied section: the prefix of its own keys ("bc.cp.<key>."). Its wording, removed figures and table
 * settings are stored under prefixed keys, falling back to the original's until changed.
 */
export const KeyScopeContext = createContext('');
export const useKeyScope = () => useContext(KeyScopeContext);

interface Saved {
  edits: TextEdits;
  layout: ProposalLayout;
}

/**
 * Holds this version's wording edits and layout, and saves both to the server
 * a moment after each change (or right away with saveNow), so a rep can leave
 * and come back to the proposal exactly as they arranged it.
 */
export function ProposalTextProvider({
  versionId,
  initial,
  initialLayout = DEFAULT_LAYOUT,
  editable = true,
  saveUrl,
  defaults = null,
  persist,
  children,
}: {
  versionId: number;
  /**
   * Instead of saving to the server: hand each change to `put` (a document's wording and pages, kept in the
   * proposal's layout), whose provider saves it; its save state shows here.
   */
  persist?: { put: (next: { edits: TextEdits; layout: ProposalLayout }) => void; state: SaveState; error: string | null; saveNow: () => void };
  /** Where the wording and layout save (PUT { edits, layout }); a version's proposal by default. */
  saveUrl?: string;
  initial: TextEdits;
  initialLayout?: ProposalLayout;
  editable?: boolean;
  /** The default text this proposal was made with (see Ctx.defaults). */
  defaults?: ProposalDefaults | null;
  children: React.ReactNode;
}) {
  const [doc, setDoc] = useState<Saved>({ edits: initial, layout: initialLayout });
  const [state, setState] = useState<SaveState>('saved');
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(doc);

  const save = useCallback(
    async (next: Saved) => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      setState('saving');
      try {
        const res = await fetch(saveUrl ?? `/api/versions/${versionId}/text`, { method: saveUrl ? 'PATCH' : 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(next) });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(body.error ?? 'Could not save your changes');
        // Only mark saved if nothing changed while this request was in flight.
        if (latest.current === next) setState('saved');
        setError(null);
      } catch (e) {
        setState('error');
        setError(e instanceof Error ? e.message : 'Could not save your changes');
      }
    },
    [versionId, saveUrl],
  );

  const schedule = useCallback(
    (next: Saved, delay = 600) => {
      latest.current = next;
      setDoc(next);
      if (persist) return persist.put(next);
      setState('saving');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => void save(next), delay);
    },
    [save, persist],
  );

  const set = useCallback(
    (key: string, template: string | null) => {
      const edits = { ...latest.current.edits };
      if (template == null) delete edits[key];
      else edits[key] = template;
      schedule({ ...latest.current, edits });
    },
    [schedule],
  );
  const setLayout = useCallback((update: (l: ProposalLayout) => ProposalLayout) => schedule({ ...latest.current, layout: update(latest.current.layout) }), [schedule]);
  const resetAll = useCallback(() => schedule({ edits: {}, layout: structuredClone(DEFAULT_LAYOUT) }, 0), [schedule]);
  const saveNow = useCallback(() => void save(latest.current), [save]);
  const replace = useCallback(
    (next: Saved, persist = false) => {
      if (persist) return schedule(next, 0);
      latest.current = next;
      setDoc(next);
    },
    [schedule],
  );

  // Don't lose a pending save when the tab closes.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (state !== 'saved' && !leavingOnPurpose()) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [state]);

  const value = useMemo(
    () => ({ editable, edits: doc.edits, set, layout: doc.layout, setLayout, resetAll, saveNow: persist?.saveNow ?? saveNow, replace, state: persist?.state ?? state, error: persist ? persist.error : error, versionId, defaults }),
    [editable, doc, set, setLayout, resetAll, saveNow, replace, state, error, versionId, defaults, persist],
  );
  return <ProposalTextContext.Provider value={value}>{children}</ProposalTextContext.Provider>;
}

/** Read an edited element back into a template: locked value chips become {token}. */
export function serialize(el: HTMLElement): string {
  let out = '';
  el.childNodes.forEach((n) => {
    if (n.nodeType === Node.TEXT_NODE) out += n.nodeValue ?? '';
    else if (n instanceof HTMLElement) {
      if (n.dataset.token) out += `{${n.dataset.token}}`;
      else if (n.tagName === 'BR') out += ' ';
      else out += serialize(n);
    }
  });
  return out;
}

/** Text edited from the panel on touch screens: tappable (no long-press selecting), placeholder when empty. */
export const TOUCH_TEXT =
  'proposal-touch rounded-sm select-none [-webkit-touch-callout:none] empty:inline-block empty:min-w-[3rem] empty:before:content-[attr(data-placeholder)] empty:before:text-teton-light-gray print:empty:before:content-none';

/** On touch screens, plain text edited from the options panel (touchText.ts); elsewhere, `children` (the in-place editor). */
export function TouchTextOr({ entry, className, children }: { entry: TouchText; className?: string; children: React.ReactNode }) {
  const id = useTouchText(entry);
  if (!id) return <>{children}</>;
  return (
    <span data-touch-text={id} data-placeholder={entry.placeholder} className={`${TOUCH_TEXT} ${className ?? ''}`}>
      {renderText(entry.value, entry.vars)}
    </span>
  );
}

/**
 * Editable text. `d` is the default wording; `v` holds the values for its
 * {tokens}. Without a provider (or when not editable) it renders plain text.
 */
export function T({ k: k0, d: d0, v, placeholder = 'Add text', mix: perMix = false }: { k: string; d: string; v?: Record<string, string>; placeholder?: string; /** Worded per product mix: its edits are kept for the mix on screen (an older edit still shows on the deal's own mix). */ mix?: boolean }) {
  const { editable, edits: edits0, set, defaults } = useProposalText();
  const deal = useContext(DealVarsContext);
  const mixInfo = useContext(MixContext);
  const crumbName = useContext(CrumbNameContext);
  const k = perMix && mixInfo ? `${k0}@${mixInfo.mix}` : k0;
  // The standard wording: the company's default text, else (a page's top row) the page's default name, else built in.
  const d = defaultWording(defaults, k, k0, crumbName ?? d0);
  // An edit made before wording was kept per mix belongs to the deal's own mix.
  const edits = perMix && mixInfo && mixInfo.mix === mixInfo.own && edits0[k] == null && edits0[k0] != null ? { ...edits0, [k]: edits0[k0] } : edits0;
  // Bumped to throw away typing (Escape) by remounting the element.
  const [rev, setRev] = useState(0);
  // A copied section: its own wording, else the original's (live), else the default.
  const scope = useContext(KeyScopeContext);
  const own = scope ? scoped(scope, k) : k;
  const base = scope ? edits[k] ?? d : d;
  const template = edits[own] ?? base;
  const vars = { ...deal, ...(v ?? {}) };
  // Touch screens: edited from the options panel's Text tab, not in place (see touchText.ts).
  const touchId = useTouchText({ label: 'Text', value: template, base, vars, placeholder, save: (next) => set(own, next == null || next === base ? null : next) });
  if (!editable) return <>{renderText(template, vars)}</>;

  const segments = fillTemplate(template, vars);
  if (touchId)
    return (
      <span data-touch-text={touchId} data-edit-key={own} data-placeholder={placeholder} className={TOUCH_TEXT}>
        {segments.map((s, i) => ('token' in s ? <span key={i} data-token={s.token} data-missing={s.missing || undefined} className="proposal-value rounded-sm" title={s.missing ? MISSING_TITLE : undefined}>{s.value}</span> : s.text))}
      </span>
    );
  // Reworded here: a small ↺ beside it (on hover or focus) puts back the standard wording.
  const edited = edits[own] != null;
  const text = (
    <span
      // Remount whenever the stored wording changes, so React and the edited DOM never disagree.
      key={`${rev}:${template}`}
      contentEditable
      suppressContentEditableWarning
      role="textbox"
      aria-label="Edit text"
      spellCheck
      data-edit-key={own}
      data-placeholder={placeholder}
      className="proposal-editable rounded-sm outline-none decoration-dotted underline-offset-4 hover:bg-teton-pale-yellow/60 focus:bg-teton-pale-yellow/60 focus:ring-2 focus:ring-brand-accent/60 empty:inline-block empty:min-w-[3rem] empty:before:content-[attr(data-placeholder)] empty:before:text-teton-light-gray print:empty:before:content-none"
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          (e.currentTarget as HTMLElement).blur();
        }
        if (e.key === 'Escape') {
          // Discard this round of typing.
          const el = e.currentTarget as HTMLElement;
          el.dataset.cancel = '1';
          el.blur();
        }
      }}
      onPaste={(e) => {
        // Plain text only: no fonts or links from wherever it was copied.
        e.preventDefault();
        document.execCommand('insertText', false, tidy(e.clipboardData.getData('text/plain')));
      }}
      onBlur={(e) => {
        const el = e.currentTarget;
        if (el.dataset.cancel) {
          delete el.dataset.cancel;
          setRev((r) => r + 1);
          return;
        }
        const next = tidy(serialize(el));
        if (next === template) return;
        set(own, next === base ? null : next);
      }}
    >
      {segments.map((s, i) =>
        'token' in s ? (
          <span key={i} contentEditable={false} data-token={s.token} data-missing={s.missing || undefined} className="proposal-value rounded-sm" title={s.missing ? MISSING_TITLE : 'Calculated value — can be removed, not changed'}>
            {s.value}
          </span>
        ) : (
          s.text
        ),
      )}
    </span>
  );
  if (!edited) return text;
  return (
    <span className="group/t relative">
      {text}
      <button
        type="button"
        data-edit-ui
        contentEditable={false}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => set(own, null)}
        title="Reset to the standard wording"
        aria-label="Reset to the standard wording"
        className="no-print absolute -top-3 -right-3 z-10 hidden h-5 w-5 items-center justify-center rounded-full bg-teton-near-black text-[11px] leading-none text-white shadow group-hover/t:flex group-focus-within/t:flex"
      >
        ↺
      </button>
    </span>
  );
}

/**
 * A read-only look at the proposal with a different layout (the + Add panel's previews): the same wording, the given
 * layout, nothing editable and nothing saved.
 */
export function ProposalTextPreview({ layout, edits, children }: { layout: ProposalLayout; /** Other wording (a template's); default: the proposal's own. */ edits?: TextEdits; children: React.ReactNode }) {
  const outer = useContext(ProposalTextContext);
  const value = useMemo(() => ({ ...outer, ...(edits ? { edits } : {}), editable: false, layout, set: () => {}, setLayout: () => {}, resetAll: () => {}, saveNow: () => {}, replace: () => {} }), [outer, layout, edits]);
  return <ProposalTextContext.Provider value={value}>{children}</ProposalTextContext.Provider>;
}
