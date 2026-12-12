/**
 * A deal's details, the parts safe in the browser: the types and the small checks the Deal details panel uses.
 * The database side (load, save, reprice on a geography change) is lib/data/dealDetails.ts, server-only.
 */
import type { Stakeholder } from '@/lib/stakeholders';

/** A geography's key (Settings → Types → Geographies). "Other" asks for the name. */
export type Geography = string;

/** A stakeholder (see lib/stakeholders). */
export type Signatory = Stakeholder;
export interface DealDetails {
  legalEntity: string;
  geography: Geography | '';
  /** The geography typed in when Other is chosen. */
  geographyOther: string;
  hubspotUrl: string;
  /** The stakeholders (every person, whatever their types). */
  signatories: Signatory[];
  /** YYYY-MM-DD. */
  closeDate: string;
  updatedAt?: string;
}

export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const isHubspotUrl = (v: string) => /^https:\/\/\S+\.\S+/i.test(v.trim());

/** 45 days from `today`, as YYYY-MM-DD (the default close date). */
export function defaultCloseDate(today = new Date()): string {
  const d = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate() + 45));
  return d.toISOString().slice(0, 10);
}
