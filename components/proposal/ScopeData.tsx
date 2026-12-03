'use client';

/**
 * The deal's floor plans and their notes for the proposal's scope pages (see lib/data/scopePageData.ts), and where
 * this viewer fetches a plan file from: the rep's API, or the shared link's.
 */
import { createContext, useContext, useMemo } from 'react';
import type { ScopePageData } from '@/lib/data/scopePageData';

export interface ScopeDataValue extends ScopePageData {
  fileUrl: (planId: number) => string;
}

const Ctx = createContext<ScopeDataValue | null>(null);

export function ScopeDataProvider({ data, quoteId, token = null, children }: { data: ScopePageData; quoteId: number; token?: string | null; children: React.ReactNode }) {
  const value = useMemo<ScopeDataValue>(
    () => ({ ...data, fileUrl: (id) => (token ? `/api/share/${encodeURIComponent(token)}/floorplans/${id}` : `/api/quotes/${quoteId}/floorplans/${id}`) }),
    [data, quoteId, token],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useScopeData = () => useContext(Ctx);
