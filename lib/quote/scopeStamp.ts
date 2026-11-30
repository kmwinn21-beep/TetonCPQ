/**
 * Scope approval: the counts an approval covers (its key) and the stamp shown on floor plans, the Scope page and
 * downloads. An approval whose key no longer matches the deal's counts is void (the counts changed since).
 */
import type { QuoteDraft } from './draft';
import { scopeByCommunity } from '@/lib/proposal/scopeByCommunity';

/** A fingerprint of every count the approval vouches for (names left out, so renaming a community doesn't void it). */
export function scopeKey(draft: QuoteDraft): string {
  const s = scopeByCommunity(draft);
  return JSON.stringify(s.rows.map((r) => [r.id, r.units, r.totalUnits, r.beds, r.sensors, r.edge, r.devices]));
}

/** Whether any community has counts to approve (room types or beds). */
export function hasScopeCounts(draft: QuoteDraft): boolean {
  return scopeByCommunity(draft).rows.some((r) => r.totalUnits > 0 || r.beds > 0);
}

export interface ScopeApproval {
  id: number;
  approvedAt: string;
  approvedBy: string;
  note: string | null;
  scopeKey: string;
}

/** Who the stamp names: the approver for Teton, the team for prospects. */
export const PROSPECT_APPROVER = 'Teton Client Success Team';

export function stampText(a: Pick<ScopeApproval, 'approvedAt' | 'approvedBy'>, prospect = false): { line1: string; line2: string } {
  const d = new Date(a.approvedAt.includes('T') ? a.approvedAt : `${a.approvedAt.replace(' ', 'T')}Z`);
  const date = Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  return { line1: `Scoped and approved by ${prospect ? PROSPECT_APPROVER : a.approvedBy}`, line2: date ? `on ${date}` : '' };
}

/** The approval if it still covers the draft's counts, else null. */
export const liveApproval = (a: ScopeApproval | null | undefined, draft: QuoteDraft): ScopeApproval | null => (a && a.scopeKey === scopeKey(draft) ? a : null);
