'use client';

/** The proposal's scope stamp (when the deal's scope approval covers this version's counts), for the Scope page. */
import { createContext, useContext } from 'react';

export type ProposalScopeStamp = { approvedAt: string } | null;
const Ctx = createContext<ProposalScopeStamp>(null);
export function ScopeStampProvider({ value, children }: { value: ProposalScopeStamp; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useProposalScopeStamp = () => useContext(Ctx);
