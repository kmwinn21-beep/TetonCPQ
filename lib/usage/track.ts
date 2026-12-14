'use client';

/** Counting a use for the Usage dashboard (admins, RevOps and the VP of Sales see it). Fire and forget. */
import { useEffect } from 'react';
import type { AreaKey } from './areas';

function send(body: Record<string, unknown>) {
  try {
    void fetch('/api/usage', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), keepalive: true }).catch(() => {});
  } catch {
    // Never in the way of the page.
  }
}

/** A feature opened (on a deal, when quoteId is given). */
export const track = (area: AreaKey, quoteId?: number | null) => send({ area, quoteId: quoteId ?? null });

/** A page opened: the server works out what it is from the address. */
export const trackPath = (path: string) => send({ path });

/** Count a use once each time `when` turns true (default: when the component appears). */
export function useTrack(area: AreaKey, quoteId?: number | null, when = true) {
  useEffect(() => {
    if (when) track(area, quoteId);
  }, [area, quoteId, when]);
}
