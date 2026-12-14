/**
 * Insights → Pricing and Pilots: one fact row per deal, from the version each deal is priced at (its active saved
 * version, else its draft), priced with its market's price book. The figures themselves are in lib/insights/pricing.ts.
 *
 * Money is never added across currencies: with a market picked, its deals; otherwise the deals priced in US dollars
 * (the count of the others is returned so the page can say so).
 */
import type { Client } from '@libsql/client';
import { SKU, type PriceBook } from '@/lib/pricing/catalog';
import { buildPriceLines } from '@/lib/pricing/lines';
import { pricedDraft } from '@/lib/pricing/lineup';
import { headerFigures } from '@/lib/quote/headerFigures';
import { toModelInputs } from '@/lib/quote/toModelInputs';
import { bedsOf, normalizeDraft, type QuoteDraft } from '@/lib/quote/draft';
import { stageView } from '@/lib/quote/stages';
import { displayName } from '@/lib/proposal/names';
import { DEFAULT_MARKET } from '@/lib/markets/access';
import { US_MONEY, type MoneyFormat } from '@/lib/money';
import { pilotTypeOf, type DealFact, type ProductFact } from '@/lib/insights/pricing';
import { getTypes } from './types';
import { loadPriceBook } from './quotes';
import { marketMoney } from './markets';
import { stageFacts } from './dealStage';

const UNIT: Record<string, string> = { per_bed_month: '/bed/mo', per_unit_month: '/unit/mo', per_bed_once: '/bed', per_unit_once: '/unit' };

/** The pricing facts of one priced draft (no dates or outcome). */
export function pricingFacts(draft: QuoteDraft, book: PriceBook): Pick<DealFact, 'type' | 'tcv' | 'arr' | 'oneTime' | 'beds' | 'rate' | 'rateList' | 'discount' | 'pilot' | 'products' | 'install'> {
  const d = normalizeDraft(draft);
  const p = pricedDraft(d);
  const f = headerFigures(d, book);
  const beds = d.communities.reduce((s, c) => s + bedsOf(c), 0);
  const lines = buildPriceLines(p, toModelInputs(p), book).filter((l) => !l.pilot && l.phase !== 'pilot');
  const opex = f.type === 'opex';
  const rate = opex ? Number(p.commercial.platformRate) || 0 : null;

  // Off list across the full-price lines, by value.
  let net = 0;
  let list = 0;
  for (const l of lines) {
    if (!(l.unitList > 0) || l.unitNet < 0) continue;
    const m = l.billing === 'monthly' ? l.termMonths ?? 1 : 1;
    net += l.qty * l.unitNet * m;
    list += l.qty * l.unitList * m;
  }

  // Each product's full price: its latest segment (after any introductory rate), averaged over the beds it covers.
  const latest = new Map<string, number>();
  for (const l of lines) latest.set(l.sku, Math.max(latest.get(l.sku) ?? -Infinity, l.startMonth));
  const bySku = new Map<string, { qty: number; net: number; list: number }>();
  for (const l of lines) {
    if (l.startMonth !== latest.get(l.sku) || !(l.unitList > 0) || l.unitNet < 0 || !(l.qty > 0) || !book[l.sku]) continue;
    const x = bySku.get(l.sku) ?? { qty: 0, net: 0, list: 0 };
    bySku.set(l.sku, { qty: x.qty + l.qty, net: x.net + l.qty * l.unitNet, list: x.list + l.qty * l.unitList });
  }
  const products: ProductFact[] = Array.from(bySku.entries()).map(([sku, x]) => ({
    sku,
    name: displayName(d, sku, book[sku]!.displayName || book[sku]!.name),
    unit: UNIT[book[sku]!.pricingModel] ?? '',
    price: x.net / x.qty,
    list: x.list / x.qty,
  }));

  const k = p.commercial;
  const hasInstall = lines.some((l) => l.sku === SKU.install);
  const credit = Number(k.installCreditPct) || 0;
  const install = !hasInstall ? null : !(Number(k.installRate) > 0) || credit >= 1 ? 'waived' : credit > 0 ? 'credited' : 'full';

  const pilot = f.pilot && f.pilot.beds > 0
    ? (() => {
        const pr = Number(f.pilot!.rate) || 0;
        const full = rate ?? 0;
        return { type: pilotTypeOf({ rate: pr }, full), rate: pr, beds: f.pilot!.beds, months: f.pilot!.months, givenUp: Math.max(0, full - pr) * f.pilot!.beds * f.pilot!.months };
      })()
    : null;

  return {
    type: f.type,
    tcv: f.total,
    arr: f.recurringMonthly * 12,
    oneTime: f.oneTime,
    beds,
    rate,
    rateList: opex ? book[SKU.platform]?.list ?? null : null,
    discount: list > 0 ? Math.max(-1, 1 - net / list) : null,
    pilot,
    products,
    install,
  };
}

export interface InsightsData {
  deals: DealFact[];
  money: MoneyFormat;
  /** Deals left out for being priced in another currency (no market picked). */
  otherCurrency: number;
  owners: Array<{ id: number; name: string }>;
}

/** Every deal that's open, signed or lost (with a market: that market's), as pricing facts. */
export async function insightsData(db: Client, opts: { market: string | null }): Promise<InsightsData> {
  const reasons = (await getTypes(db)).archiveReasons;
  const lostKeys = new Set(reasons.filter((o) => o.meta?.countsAs === 'lost').map((o) => o.key));
  const wonKeys = new Set(reasons.filter((o) => o.meta?.countsAs === 'won').map((o) => o.key));
  const rows = (await db.execute({
    sql: `SELECT d.id, d.customer_name, d.status, d.owner_id, u.name AS owner, COALESCE(d.market, ?) AS market, d.created_at, d.archived_at, d.archive_reason,
                 q.id AS quote_id,
                 COALESCE((SELECT inputs_json FROM quote_versions v WHERE v.id = q.active_version_id AND v.status <> 'draft'),
                          (SELECT inputs_json FROM quote_versions v WHERE v.quote_id = q.id AND v.status = 'draft')) AS inputs
          FROM deals d JOIN quotes q ON q.id = (SELECT MIN(id) FROM quotes WHERE deal_id = d.id)
          LEFT JOIN users u ON u.id = d.owner_id${opts.market ? ' WHERE COALESCE(d.market, ?) = ?' : ''}`,
    args: opts.market ? [DEFAULT_MARKET, DEFAULT_MARKET, opts.market] : [DEFAULT_MARKET],
  })).rows;

  const moneys = new Map<string, MoneyFormat>();
  const books = new Map<string, PriceBook>();
  const versions = new Map<number, { saves: string[]; approvals: string[] }>();
  for (const r of (await db.execute(`SELECT q.deal_id, v.saved_at FROM quote_versions v JOIN quotes q ON q.id = v.quote_id WHERE v.status <> 'draft' AND v.saved_at IS NOT NULL`)).rows) {
    const id = Number(r.deal_id);
    versions.set(id, { saves: [...(versions.get(id)?.saves ?? []), String(r.saved_at)], approvals: versions.get(id)?.approvals ?? [] });
  }
  for (const r of (await db.execute(`SELECT q.deal_id, a.requested_at FROM approval_events a JOIN quote_versions v ON v.id = a.quote_version_id JOIN quotes q ON q.id = v.quote_id`)).rows) {
    const id = Number(r.deal_id);
    versions.set(id, { saves: versions.get(id)?.saves ?? [], approvals: [...(versions.get(id)?.approvals ?? []), String(r.requested_at)] });
  }

  const money = opts.market ? await marketMoney(db, opts.market) : US_MONEY;
  let otherCurrency = 0;
  const deals: DealFact[] = [];
  const owners = new Map<number, string>();
  for (const r of rows) {
    const archived = r.archived_at != null;
    const reason = r.archive_reason == null ? null : String(r.archive_reason);
    const lost = archived && reason != null && lostKeys.has(reason);
    if (archived && !lost && !(reason && wonKeys.has(reason))) continue;
    if (!archived && r.status !== 'open' && r.status !== 'won') continue;
    const market = String(r.market);
    if (!moneys.has(market)) moneys.set(market, await marketMoney(db, market));
    if (moneys.get(market)!.currency !== money.currency) {
      otherCurrency++;
      continue;
    }
    if (!r.inputs) continue;
    if (!books.has(market)) books.set(market, (await loadPriceBook(db, market)).book);
    let priced: ReturnType<typeof pricingFacts>;
    try {
      priced = pricingFacts(JSON.parse(String(r.inputs)) as QuoteDraft, books.get(market)!);
    } catch {
      continue;
    }
    const dealId = Number(r.id);
    let wonAt: string | null = null;
    let startedAt = String(r.created_at);
    try {
      const v = stageView((await stageFacts(db, dealId)).facts);
      if (v.won) wonAt = v.stages[4]?.at ?? null;
      // The sales cycle starts when the deal reached Quote.
      if (v.stages[0]?.at) startedAt = v.stages[0].at;
    } catch {}
    const ownerId = r.owner_id == null ? null : Number(r.owner_id);
    if (ownerId != null && r.owner != null) owners.set(ownerId, String(r.owner));
    deals.push({
      dealId,
      quoteId: Number(r.quote_id),
      name: String(r.customer_name),
      owner: r.owner == null ? null : String(r.owner),
      ownerId,
      createdAt: startedAt,
      wonAt,
      lostAt: lost && !wonAt ? String(r.archived_at) : null,
      open: !archived && !wonAt,
      ...priced,
      approvals: versions.get(dealId)?.approvals ?? [],
      saves: versions.get(dealId)?.saves ?? [],
    });
  }
  return { deals, money, otherCurrency, owners: Array.from(owners.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)) };
}
