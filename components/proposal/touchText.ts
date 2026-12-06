'use client';

/**
 * Proposal text on touch screens. Typing straight into the page there zooms the page (iPhone zooms into any
 * editable text under 16px), pops the keyboard over the options sheet, and a tap meant to select an element
 * often lands in text. So on phones and tablets, with the options panel on, text isn't editable in place: a tap
 * selects it (it turns yellow) and the panel's Text tab edits a copy of it in a 16px field (Inspector.tsx).
 *
 * Each piece of editable text registers here what the Text tab needs (its wording, values and how to save).
 */
import { useEffect, useId, useSyncExternalStore } from 'react';
import { useInspector } from './inspectorContext';

export interface TouchText {
  /** The panel's title for it. */
  label: string;
  /** Its wording now (a template: {tokens} for values from the deal). */
  value: string;
  /** The standard wording (offers "Reset to default" when it differs); none: no reset. */
  base?: string | null;
  /** Values for its {tokens}. */
  vars: Record<string, string>;
  /** Save new wording (null: back to the standard wording). */
  save: (next: string | null) => void;
  placeholder?: string;
}

const entries = new Map<string, TouchText>();
export const touchTextOf = (id: string) => entries.get(id);

const QUERY = '(hover: none) and (pointer: coarse)';
const subscribe = (cb: () => void) => {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const m = window.matchMedia(QUERY);
  m.addEventListener('change', cb);
  return () => m.removeEventListener('change', cb);
};
/** A touch screen (no hover, a finger for a pointer). */
export const useTouchScreen = () =>
  useSyncExternalStore(
    subscribe,
    () => typeof window !== 'undefined' && !!window.matchMedia?.(QUERY).matches,
    () => false,
  );

/**
 * For a piece of editable text: its id (put it on the element as data-touch-text) when it's edited from the panel
 * (a touch screen with the options panel on), else null (edit it in place as usual).
 */
export function useTouchText(entry: TouchText): string | null {
  const raw = useId();
  const id = raw.replace(/[^a-zA-Z0-9_-]/g, '');
  const touch = useTouchScreen();
  const { on } = useInspector();
  const active = touch && on;
  // Kept current on every render, so the panel always saves through the latest wording and handlers.
  if (active) entries.set(id, entry);
  useEffect(() => () => void entries.delete(id), [id]);
  return active ? id : null;
}
