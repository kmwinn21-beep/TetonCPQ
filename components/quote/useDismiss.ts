'use client';

/**
 * A "done" line the viewer can close (✕): remembered in this browser for that one event (the key names it, e.g. the
 * time it was marked sent), so a later event shows again. Slides out on close.
 */
import { useCallback, useEffect, useState } from 'react';

const read = (key: string) => {
  try {
    return window.localStorage.getItem(`dismissed:${key}`) === '1';
  } catch {
    return false;
  }
};

export function useDismiss(key: string | null) {
  const [hidden, setHidden] = useState(false);
  const [leaving, setLeaving] = useState(false);
  useEffect(() => {
    setLeaving(false);
    setHidden(!!key && read(key));
  }, [key]);
  const dismiss = useCallback(() => {
    if (!key) return;
    try {
      window.localStorage.setItem(`dismissed:${key}`, '1');
    } catch {
      // (storage blocked: it hides until the page reloads)
    }
    setLeaving(true);
    setTimeout(() => setHidden(true), 180);
  }, [key]);
  return { hidden, leaving, dismiss };
}

/** The ✕ on a green done line. */
export const dismissBtn = 'grid h-8 w-8 shrink-0 place-items-center rounded-lg text-[15px] leading-none text-[#256B41]/70 hover:bg-[#E3F4E8] hover:text-[#256B41]';
