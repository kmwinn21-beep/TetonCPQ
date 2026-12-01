'use client';

/**
 * Open/closed state for the form's collapsible sections. Everything starts
 * collapsed; a section can be opened individually, or all at once.
 * Without a provider, sections render open.
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

interface SectionsState {
  isOpen: (id: string) => boolean;
  setOpen: (id: string, open: boolean) => void;
  setAll: (open: boolean) => void;
  /** Open one section and close the others (groups like Assumptions stay as they are): phones show one at a time. */
  openOnly: (id: string) => void;
  /** True when every section is open (for the Expand/Collapse all toggle). */
  allOpen: boolean;
}

const Ctx = createContext<SectionsState | null>(null);

export function SectionsProvider({
  children,
  defaultOpen = false,
  initialOpen = [],
  onOpen,
}: {
  children: React.ReactNode;
  defaultOpen?: boolean;
  /** Sections that start open. */
  initialOpen?: string[];
  /** Called when a section is opened (e.g. the deal page switches to the tab that holds it). */
  onOpen?: (id: string) => void;
}) {
  const [state, setState] = useState<{ base: boolean; overrides: Record<string, boolean> }>(() => ({ base: defaultOpen, overrides: Object.fromEntries(initialOpen.map((id) => [id, true])) }));
  const opened = useRef(onOpen);
  opened.current = onOpen;
  const isOpen = useCallback((id: string) => state.overrides[id] ?? state.base, [state]);
  const setOpen = useCallback((id: string, open: boolean) => {
    setState((s) => ({ ...s, overrides: { ...s.overrides, [id]: open } }));
    if (open) opened.current?.(id);
  }, []);
  const setAll = useCallback((open: boolean) => setState({ base: open, overrides: {} }), []);
  const openOnly = useCallback((id: string) => {
    setState((s) => {
      const overrides: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(s.overrides)) if (v && document.getElementById(k)?.hasAttribute('data-group')) overrides[k] = true;
      overrides[id] = true;
      return { base: false, overrides };
    });
    opened.current?.(id);
  }, []);
  const allOpen = state.base && Object.values(state.overrides).every(Boolean);
  const value = useMemo(() => ({ isOpen, setOpen, setAll, openOnly, allOpen }), [isOpen, setOpen, setAll, openOnly, allOpen]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSections(): SectionsState {
  return (
    useContext(Ctx) ?? {
      isOpen: () => true,
      setOpen: () => {},
      setAll: () => {},
      openOnly: () => {},
      allOpen: true,
    }
  );
}

/**
 * Open the sections containing invalid fields and scroll to the first one.
 * Fields stay mounted while collapsed (just hidden), so they can be found.
 */
export function revealInvalidSections(setOpen: (id: string, open: boolean) => void) {
  const invalid = Array.from(document.querySelectorAll<HTMLElement>('[aria-invalid="true"], [data-invalid="true"]'));
  const ids = Array.from(new Set(invalid.map((el) => el.closest('section[id]')?.id).filter((x): x is string => !!x)));
  // Sections inside a collapsed group (e.g. Assumptions) need the group opened too.
  const groups = new Set(invalid.map((el) => el.closest<HTMLElement>('[data-group]')?.dataset.group).filter((x): x is string => !!x));
  groups.forEach((g) => setOpen(g, true));
  // Phones open sections as sheets: show the first one with a problem (closing it reveals the page again).
  if (window.matchMedia('(max-width: 639px)').matches) {
    if (ids[0]) setOpen(ids[0], true);
    return;
  }
  // The first one is opened last, so a page with tabs ends up showing it.
  [...ids.slice(1), ...ids.slice(0, 1)].forEach((id) => setOpen(id, true));
  // Wait for a group's open animation before scrolling, so the target is where it'll end up.
  if (ids[0]) setTimeout(() => document.getElementById(ids[0])?.scrollIntoView({ behavior: 'smooth', block: 'start' }), groups.size ? 320 : 16);
}
