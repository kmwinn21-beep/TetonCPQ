/**
 * Which deal inputs need a new version and which save themselves.
 *
 * A saved version is a snapshot of an offer: it changes when what the customer would sign changes (price, quantity,
 * what's installed). Everything else (names, wording, timeline, ROI assumptions) is "live": it flows straight into the
 * active version, or into an automatic follow-on version once that one is in front of a prospect (lib/data/liveSync).
 */
import type { DraftCommunity, QuoteDraft } from './draft';
import { changeLines, diffDrafts } from './diff';

/** Top-level draft fields that save themselves. */
export const LIVE_KEYS = [
  'customerName',
  'roiCase',
  'components',
  'customizeCaseMetrics',
  'caseMetrics',
  'valuation',
  'monthsUntilCocNoticed',
  'client',
  'cfo',
  'implementation',
  'implementationPlan',
  'terms',
  'nextSteps',
  'resources',
  'roiTags',
  'roiCustom',
] as const satisfies ReadonlyArray<keyof QuoteDraft>;

/** Schedule fields that save themselves (the pilot on/off and its length change what's billed, so they don't). */
export const LIVE_SCHEDULE = ['roiStartDelayMonths', 'rampMonths', 'horizonMonths', 'includeReimbursement'] as const satisfies ReadonlyArray<keyof QuoteDraft['schedule']>;

/** Community fields that save themselves: its labels, and what only the ROI and timeline read. */
export const LIVE_COMMUNITY = ['name', 'city', 'market', 'occupancy', 'goLiveMonth', 'roiDelayMonths'] as const satisfies ReadonlyArray<keyof DraftCommunity>;

const clone = <T>(x: T): T => (x === undefined ? x : (JSON.parse(JSON.stringify(x)) as T));

/**
 * `base` with every live field taken from `from`: the version's offer (prices, quantities, scope) as it is, with the
 * latest names, wording, timeline and ROI assumptions. Communities match by id; ones added or removed are offer
 * changes, so they're left as `base` has them.
 */
export function applyLive(base: QuoteDraft, from: QuoteDraft): QuoteDraft {
  const out = clone(base) as QuoteDraft & Record<string, unknown>;
  for (const k of LIVE_KEYS) {
    if (from[k] === undefined) delete out[k];
    else (out as Record<string, unknown>)[k] = clone(from[k]);
  }
  out.schedule = { ...out.schedule };
  for (const k of LIVE_SCHEDULE) (out.schedule as Record<string, unknown>)[k] = from.schedule?.[k];
  const byId = new Map(from.communities.map((c) => [c.id, c]));
  out.communities = out.communities.map((c) => {
    const f = byId.get(c.id);
    if (!f) return c;
    const n = { ...c } as DraftCommunity & Record<string, unknown>;
    for (const k of LIVE_COMMUNITY) {
      if (f[k] === undefined) delete n[k];
      else n[k] = f[k] as never;
    }
    return n;
  });
  return out;
}

/** Changes from `version` to `draft` that need a new version (prices, quantities, scope): the "Save version" list. */
export function versionChanges(version: QuoteDraft, draft: QuoteDraft) {
  return diffDrafts(applyLive(version, draft), draft);
}

/** Changes from `version` to `draft` that save themselves (names, wording, timeline, ROI assumptions). */
export function liveChanges(version: QuoteDraft, draft: QuoteDraft) {
  return diffDrafts(version, applyLive(version, draft));
}

/** The same, as readable lines (for the version's edit log). */
export function liveChangeLines(version: QuoteDraft, draft: QuoteDraft) {
  return changeLines(liveChanges(version, draft));
}
