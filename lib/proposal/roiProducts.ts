/**
 * The products the ROI analysis covers. Every benefit comes from Resident Monitoring, so it is always in; E-Call and
 * common area sensors can be left out of the return (their installation and devices go with them). Leaving one out
 * takes its cost out of the annual cost of Teton the return is set against; the value is unchanged. Pricing pages and
 * the quote always show every product.
 *
 * The cost without a product is the deal priced without it: the same change the deal page makes when the rep unticks
 * that product (applyChoices), priced again, so devices, installation and software for it all come off together.
 */
import type { QuoteDraft } from '@/lib/quote/draft';
import { applyChoices, choicesOf, commonAreaOffered, structureOf } from '@/lib/quote/products';
import { capexFor, computeOutputs, type StoredOutputs } from '@/lib/quote/outputs';
import { priceBook } from '@/lib/pricing/catalog';
import { lineupOf } from '@/lib/pricing/lineup';
import { mixOf } from './offer';
import { communityCostWeights, joinNames, withRoiScope } from './roiScope';

export type RoiProduct = 'ecall' | 'commonArea';
export const ROI_PRODUCTS: readonly RoiProduct[] = ['ecall', 'commonArea'];

/** A stored list of products left out, cleaned (unknown entries dropped, no repeats, in order). */
export function cleanOut(v: unknown): RoiProduct[] {
  if (!Array.isArray(v)) return [];
  return ROI_PRODUCTS.filter((p) => v.includes(p));
}

const caSensors = (d: QuoteDraft) => (d.communities ?? []).reduce((n, c) => n + (c.coverage === 'full_facility' ? 0 : Math.max(0, Number(c.commonAreaSensors) || 0)), 0);

/** The products on this deal the ROI can leave out (none when the deal has no Resident Monitoring). */
export function roiOptional(d: QuoteDraft): RoiProduct[] {
  if (mixOf(d) === 'ecall') return [];
  // Common area sensors only where the deal prices them (not on an equipment purchase).
  return ROI_PRODUCTS.filter((p) => (p === 'ecall' ? d.commercial.ecall !== 'none' && mixOf(d) === 'both' : caSensors(d) > 0 && commonAreaOffered(structureOf(d.presentation), lineupOf(d))));
}

/** The products actually left out: the ones asked for that this deal has. */
export function roiOutOf(d: QuoteDraft, out: readonly string[] | null | undefined): RoiProduct[] {
  if (!out?.length) return [];
  const opt = roiOptional(d);
  return opt.filter((p) => out.includes(p));
}

/** The deal without those products, as if the rep had unticked them on the deal page. */
export function withoutProducts(d: QuoteDraft, out: readonly RoiProduct[]): QuoteDraft {
  if (!out.length) return d;
  const c = choicesOf(d);
  const n = applyChoices(d, { ...c, ecall: out.includes('ecall') ? 'none' : c.ecall, commonArea: out.includes('commonArea') ? false : c.commonArea }, priceBook());
  // A deal saved before products were picked can have E-Call on without the product: off all the same.
  return out.includes('ecall') && n.commercial.ecall !== 'none' ? { ...n, commercial: { ...n.commercial, ecall: 'none' } } : n;
}

/** What Teton costs a year: the equipment purchase spread over its useful life, or the run-rate subscription. */
export function annualCost(draft: QuoteDraft, outputs: StoredOutputs, capexShown = draft.presentation !== 'opex'): number {
  const sel = outputs.annual[outputs.roiCase].totals;
  if (capexShown) {
    const c = capexFor(outputs, draft);
    if (c.ownershipMonths > 0) return c.ownershipTotal / (c.ownershipMonths / 12);
  }
  return sel.annualRoi - outputs.kpis.runRateAnnualNetBenefit;
}

// Pricing a deal again is the costly part: once per draft and choice.
const priced = new WeakMap<QuoteDraft, Map<string, { draft: QuoteDraft; outputs: StoredOutputs }>>();
function pricedWithout(d: QuoteDraft, out: RoiProduct[]) {
  let m = priced.get(d);
  if (!m) priced.set(d, (m = new Map()));
  const k = out.join(',');
  let hit = m.get(k);
  if (!hit) {
    const nd = withoutProducts(d, out);
    hit = { draft: nd, outputs: computeOutputs(nd, priceBook()).outputs };
    m.set(k, hit);
  }
  return hit;
}

/**
 * The cost of Teton the return is set against: a year's cost and what each community pays (to split it), with the
 * left-out products taken off. Unchanged when nothing is left out.
 */
export function roiCostBasis(draft: QuoteDraft, outputs: StoredOutputs, out: readonly string[] | null | undefined, capexShown = draft.presentation !== 'opex'): { annual: number; weights: number[]; out: RoiProduct[] } {
  const o = roiOutOf(draft, out);
  if (!o.length) return { annual: annualCost(draft, outputs, capexShown), weights: communityCostWeights(draft, outputs, capexShown), out: o };
  const p = pricedWithout(draft, o);
  return { annual: annualCost(p.draft, p.outputs, capexShown), weights: communityCostWeights(p.draft, p.outputs, capexShown), out: o };
}

/** The products' names, from the deal's line-up in the price book. */
export function roiProductNames(d: Pick<QuoteDraft, 'lineup'>): Record<'monitoring' | RoiProduct, string> {
  const cores = lineupOf(d).cores;
  const nm = (id: string, fallback: string) => cores.find((c) => c.id === id)?.name?.trim() || fallback;
  return { monitoring: nm('monitoring', 'Resident Monitoring'), ecall: nm('ecall', 'E-Call'), commonArea: nm('commonArea', 'Common area sensors') };
}

/**
 * The products part of a "Based on …" line, when something is left out: what's in ("Resident Monitoring and Common
 * area sensors") and what's out ("E-Call", "is").
 */
export function roiProductWords(d: QuoteDraft, out: readonly RoiProduct[]): { inc: string; out: string; verb: string } | null {
  if (!out.length) return null;
  const n = roiProductNames(d);
  const inc = [n.monitoring, ...roiOptional(d).filter((p) => !out.includes(p)).map((p) => n[p])];
  return { inc: joinNames(inc), out: joinNames(out.map((p) => n[p])), verb: out.length > 1 ? 'are' : 'is' };
}

/**
 * "Based on Maple Grove (1 of 2 communities) · Resident Monitoring and Common area sensors. E-Call is in the pricing,
 * not in this return." Either part alone when only that one is chosen; null when it's everything.
 */
export function basedOnLine(comm: { names: string[]; total: number } | null, prod: { inc: string; out: string; verb: string } | null): string | null {
  const c = comm ? `${joinNames(comm.names)} (${comm.names.length} of ${comm.total} communities)` : null;
  if (!prod) return c ? `Based on ${c}.` : null;
  return `Based on ${c ? `${c} · ` : ''}${prod.inc}. ${prod.out} ${prod.verb} in the pricing, not in this return.`;
}

/**
 * The calculator's draft with its card's choice on it: the communities (roiOnly) and the products left out where it
 * starts (roiOut), and whether the prospect can turn products on and off (roiProdSwitch). Read-only, never saved.
 */
export function withCalcChoice(draft: QuoteDraft, c: { comms?: string[]; commsLine?: boolean; prodOut?: readonly string[]; prodSwitch?: boolean } | null | undefined): QuoteDraft {
  const d = withRoiScope(draft, c?.comms, c?.commsLine);
  const out = roiOutOf(draft, c?.prodOut);
  const sw = c?.prodSwitch !== false && roiOptional(draft).length > 0;
  return out.length || sw ? { ...d, ...(out.length ? { roiOut: out } : {}), ...(sw ? { roiProdSwitch: true } : {}) } : d;
}

/** For pickers: the products this deal's ROI can leave out, and their names. */
export const roiProductsOf = (d: QuoteDraft) => ({ optional: roiOptional(d), names: roiProductNames(d) });
