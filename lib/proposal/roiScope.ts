/**
 * The communities the ROI analysis covers. The rep can show the return for some of the deal's communities only
 * (layout.bcRoiComms: their ids; unset means every community). Return by ROI type, the stress tests, ROI sensitivity
 * and the ROI calculator then use only those communities' value, against only their share of the annual cost of
 * Teton (split by what each community pays). Pricing pages and the quote are never scoped.
 */
import type { QuoteDraft } from '@/lib/quote/draft';
import { capexFor, type StoredOutputs } from '@/lib/quote/outputs';

/**
 * Which communities count, by position: null when it's every community (nothing chosen, or the choice no longer
 * matches any community, or it names them all).
 */
export function roiMask(communities: Array<{ id: string }>, ids: readonly string[] | undefined | null): boolean[] | null {
  if (!ids || !ids.length) return null;
  const mask = communities.map((c) => ids.includes(c.id));
  const n = mask.filter(Boolean).length;
  return n === 0 || n === communities.length ? null : mask;
}

/**
 * What each community pays for Teton (any consistent unit), to split the annual cost of Teton between them: its cost
 * of ownership on an equipment purchase, or its subscription once live (its last month's fees) otherwise.
 */
export function communityCostWeights(draft: QuoteDraft, outputs: StoredOutputs, capexShown = draft.presentation !== 'opex'): number[] {
  if (capexShown) {
    const capex = capexFor(outputs, draft);
    const months = capex.ownershipMonths;
    return draft.communities.map((_, i) => {
      const cc = capex.communities[i];
      if (!cc) return 0;
      return cc.equipment + (capex.softwareBilling === 'upfront' ? (cc.softwareUpfront ?? 0) : cc.softwareMonthly * months) + cc.renewals + (cc.itemsMonthly ?? 0) * months + (cc.itemsRenewals ?? 0) + (cc.pilotFees ?? 0);
    });
  }
  const cf = outputs.cashFlow?.communities ?? [];
  return draft.communities.map((_, i) => {
    const fees = cf[i]?.fees ?? [];
    return Math.max(0, Number(fees[fees.length - 1]) || 0);
  });
}

/** The chosen communities' share of the cost of Teton (1 when it's every community). */
export function costShare(weights: number[], mask: boolean[] | null): number {
  if (!mask) return 1;
  const all = weights.reduce((s, w) => s + Math.max(0, w), 0);
  const mine = weights.reduce((s, w, i) => s + (mask[i] ? Math.max(0, w) : 0), 0);
  if (all > 0) return mine / all;
  const n = mask.filter(Boolean).length;
  return mask.length ? n / mask.length : 1;
}

/** "Maple Grove", "Maple Grove and Cedar Ridge", "Maple Grove, Cedar Ridge and Pine Hollow". */
export function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/**
 * A draft for the ROI calculator with the proposal's community choice on it (roiOnly). Read-only: set where the
 * calculator gets its figures from a version and its proposal, never saved.
 */
export function withRoiScope(draft: QuoteDraft, ids: readonly string[] | undefined | null, line?: boolean): QuoteDraft {
  const mask = roiMask(draft.communities, ids);
  return mask ? { ...draft, roiOnly: draft.communities.filter((_, i) => mask[i]).map((c) => c.id), ...(line === false ? { roiLine: false as const } : {}) } : draft;
}

type RoiOut = Array<'ecall' | 'commonArea'>;
/**
 * The communities and products the ROI covers, the same on every page and document of a proposal version: sets them on
 * the version's layout and every document's. Only the parts given change (ids and line together; out on its own).
 */
export function withRoiChoice<L extends { bcRoiComms?: string[]; bcRoiCommsLine?: false; bcRoiOut?: RoiOut; bcDocs?: Array<{ layout: L }> }>(
  l: L,
  v: { ids: string[] | undefined; line: false | undefined } | { out: RoiOut | undefined },
): L {
  const one = <X extends { bcRoiComms?: string[]; bcRoiCommsLine?: false; bcRoiOut?: RoiOut }>(x: X): X => {
    if ('out' in v) {
      const n = { ...x, bcRoiOut: v.out?.length ? [...v.out] : undefined };
      if (!n.bcRoiOut) delete n.bcRoiOut;
      return n;
    }
    const n = { ...x, bcRoiComms: v.ids?.length ? [...v.ids] : undefined, bcRoiCommsLine: v.line };
    if (!n.bcRoiComms) delete n.bcRoiComms;
    if (n.bcRoiCommsLine === undefined) delete n.bcRoiCommsLine;
    return n;
  };
  const out = one(l);
  if (l.bcDocs) out.bcDocs = l.bcDocs.map((d) => ({ ...d, layout: one(d.layout) }));
  return out;
}
