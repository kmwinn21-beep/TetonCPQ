'use client';

/**
 * The deal's stakeholder values for proposal text ({signor_first}, {decision_maker_email}…), worked out on the server
 * from Deal details and handed to the document. Without a provider (template and default text editors) the picker
 * shows sample people.
 */
import { createContext, useContext, useMemo } from 'react';
import { stakeholderVariables, type StakeholderVar } from '@/lib/stakeholders';
import { useTypes } from '@/lib/types/client';

const Ctx = createContext<StakeholderVar[] | null>(null);

export function StakeholderVarsProvider({ value, children }: { value: StakeholderVar[]; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

const SAMPLE = [
  { first: 'Dana', last: 'Lee', title: 'Chief Operating Officer', email: 'dana@example.com', types: ['signor'] },
  { first: 'Maria', last: 'Santos', title: 'VP of Clinical Services', email: 'maria@example.com', types: ['decision-maker'] },
  { first: 'Jordan', last: 'Park', title: 'Director of IT', email: 'jordan@example.com', types: ['influencer', 'champion'] },
  { first: 'Riley', last: 'Chen', title: 'Executive Director', email: 'riley@example.com', types: ['user'] },
];

/** The values (by token) and the picker's entries, in the "Stakeholders" group. */
export function useStakeholderVars(): { values: Record<string, string>; entries: Array<{ key: string; label: string; group: string; money: boolean }> } {
  const given = useContext(Ctx);
  const types = useTypes().stakeholderTypes;
  return useMemo(() => {
    const list = given ?? stakeholderVariables(SAMPLE, types.filter((t) => t.active));
    return { values: Object.fromEntries(list.map((v) => [v.key, v.value])), entries: list.map((v) => ({ key: v.key, label: v.label, group: 'Stakeholders', money: false })) };
  }, [given, types]);
}
