/**
 * Markets in the database (Settings → Markets), people's market access, and each deal's market.
 * The rules themselves are in lib/markets/access.ts.
 */
import type { Client } from '@libsql/client';
import { DEFAULT_MARKET, cleanMarketPatch, homeOf, isMarketCode, marketAfterGeography, marketForNewDeal, type MarketAccess, type MarketStatus } from '@/lib/markets/access';
import { MARKETS, seedMoneyFormat } from '@/lib/pricing/markets';
import { moneyFormatOf, type MoneyFormat } from '@/lib/money';

export interface MarketRow {
  code: string;
  name: string;
  currency: string;
  symbol: string;
  after: boolean;
  /** How money is written in it. */
  money: MoneyFormat;
  status: MarketStatus;
  liveAt: string | null;
  /** Active people whose home market it is. */
  people: number;
  /** Deals in it (archived ones included). */
  deals: number;
}

/** Every market, in price book order, with how many people and deals are in each. */
export async function listMarkets(db: Client): Promise<MarketRow[]> {
  const rs = await db.execute(`
    SELECT m.*,
      (SELECT COUNT(*) FROM users u WHERE u.active = 1 AND COALESCE(u.home_market, '${DEFAULT_MARKET}') = m.code) AS people,
      (SELECT COUNT(*) FROM deals d WHERE d.market = m.code) AS deals
    FROM markets m ORDER BY m.sort, m.code`);
  return rs.rows.map((r) => ({
    code: String(r.code),
    name: String(r.name),
    currency: String(r.currency),
    symbol: String(r.symbol),
    after: Number(r.symbol_after) === 1,
    money: formatOfRow(r),
    status: String(r.status) === 'live' ? 'live' : 'reference',
    liveAt: r.live_at == null ? null : String(r.live_at),
    people: Number(r.people ?? 0),
    deals: Number(r.deals ?? 0),
  }));
}

function formatOfRow(r: Record<string, unknown>): MoneyFormat {
  return moneyFormatOf({
    code: String(r.code),
    currency: String(r.currency),
    symbol: String(r.symbol),
    after: Number(r.symbol_after) === 1,
    group: r.group_sep == null ? null : String(r.group_sep),
    decimal: r.decimal_sep == null ? null : String(r.decimal_sep),
    minor: r.minor_units == null ? null : Number(r.minor_units),
  });
}

/** How money is written in a market (the seed format before markets are migrated, the US for an unknown code). */
export async function marketMoney(db: Client, code: string | null | undefined): Promise<MoneyFormat> {
  if (!code || !(await hasMarkets(db))) return seedMoneyFormat(code);
  const rs = await db.execute({ sql: 'SELECT * FROM markets WHERE code = ?', args: [code] });
  return rs.rows[0] ? formatOfRow(rs.rows[0] as Record<string, unknown>) : seedMoneyFormat(code);
}

/** Every market's money format, by code (for lists that mix markets). */
export async function marketMoneys(db: Client): Promise<Record<string, MoneyFormat>> {
  if (!(await hasMarkets(db))) return Object.fromEntries(MARKETS.map((m) => [m.code, seedMoneyFormat(m.code)]));
  const rs = await db.execute('SELECT * FROM markets');
  return Object.fromEntries(rs.rows.map((r) => [String(r.code), formatOfRow(r as Record<string, unknown>)]));
}

/** How money is written in a deal (its market's format). */
export async function dealMoney(db: Client, dealId: number): Promise<MoneyFormat> {
  if (!(await hasMarkets(db))) return seedMoneyFormat(DEFAULT_MARKET);
  return marketMoney(db, await dealMarket(db, dealId));
}

/** How money is written in a quote's deal. */
export async function quoteMoney(db: Client, quoteId: number): Promise<MoneyFormat> {
  if (!(await hasMarkets(db))) return seedMoneyFormat(DEFAULT_MARKET);
  const rs = await db.execute({ sql: 'SELECT d.market FROM quotes q JOIN deals d ON d.id = q.deal_id WHERE q.id = ?', args: [quoteId] });
  return marketMoney(db, rs.rows[0]?.market == null ? DEFAULT_MARKET : String(rs.rows[0].market));
}

/** Whether the database has markets yet (it always does once migrated). */
export async function hasMarkets(db: Client): Promise<boolean> {
  const rs = await db.execute("SELECT 1 FROM pragma_table_info('deals') WHERE name = 'market'");
  return rs.rows.length > 0;
}

export async function marketCodes(db: Client): Promise<string[]> {
  const rs = await db.execute('SELECT code FROM markets ORDER BY sort, code');
  return rs.rows.length ? rs.rows.map((r) => String(r.code)) : MARKETS.map((m) => m.code);
}

/** The markets deals can be priced in. */
export async function liveMarkets(db: Client): Promise<string[]> {
  const rs = await db.execute("SELECT code FROM markets WHERE status = 'live' ORDER BY sort, code");
  return rs.rows.length ? rs.rows.map((r) => String(r.code)) : [DEFAULT_MARKET];
}

const splitList = (v: unknown): string[] => (v == null ? [] : String(v).split(',').map((s) => s.trim()).filter(isMarketCode));

/** A users row's market fields (for toUser and the Users list). */
export function marketFieldsOf(r: Record<string, unknown>): { homeMarket: string; marketAccess: MarketAccess | null; marketList: string[] } {
  const a = r.market_access == null ? null : String(r.market_access);
  return {
    homeMarket: isMarketCode(r.home_market) ? String(r.home_market) : DEFAULT_MARKET,
    marketAccess: a === 'home' || a === 'chosen' || a === 'all' ? a : null,
    marketList: splitList(r.market_list),
  };
}

/** Admin: set someone's home market and market access. */
export async function setUserMarkets(db: Client, userId: number, raw: { homeMarket?: unknown; marketAccess?: unknown; marketList?: unknown }): Promise<void> {
  const p = cleanMarketPatch(raw, await marketCodes(db));
  if (p.homeMarket === undefined && p.marketAccess === undefined && p.marketList === undefined) return;
  // Chosen markets never include home (a later home change drops it from the list too).
  let list = p.marketList;
  if (p.homeMarket && list === undefined) {
    const cur = await db.execute({ sql: 'SELECT market_list FROM users WHERE id = ?', args: [userId] });
    list = splitList(cur.rows[0]?.market_list).filter((c) => c !== p.homeMarket);
  }
  await db.execute({
    sql: `UPDATE users SET home_market = COALESCE(?, home_market), market_access = COALESCE(?, market_access), market_list = CASE WHEN ? THEN ? ELSE market_list END WHERE id = ?`,
    args: [p.homeMarket ?? null, p.marketAccess ?? null, list === undefined ? 0 : 1, list === undefined ? null : list.join(','), userId],
  });
}

/** The market a person's new deal goes in. */
export async function newDealMarket(db: Client, userId: number | null): Promise<string> {
  const live = await liveMarkets(db);
  if (userId == null) return marketForNewDeal(null, live);
  const rs = await db.execute({ sql: 'SELECT home_market FROM users WHERE id = ?', args: [userId] });
  return marketForNewDeal(rs.rows[0] ? homeOf({ role: '', homeMarket: rs.rows[0].home_market == null ? null : String(rs.rows[0].home_market) }) : null, live);
}

export async function dealMarket(db: Client, dealId: number): Promise<string> {
  const rs = await db.execute({ sql: 'SELECT market FROM deals WHERE id = ?', args: [dealId] });
  return isMarketCode(rs.rows[0]?.market) ? String(rs.rows[0].market) : DEFAULT_MARKET;
}

/**
 * After the deal's geography changes: move the deal to the geography's market when that market is live and the deal
 * has no saved versions. Returns the deal's market.
 */
export async function syncMarketFromGeography(db: Client, dealId: number, geographyMarket: string | null): Promise<string> {
  const cur = await dealMarket(db, dealId);
  const saved = await db.execute({
    sql: "SELECT COUNT(*) AS n FROM quote_versions v JOIN quotes q ON q.id = v.quote_id WHERE q.deal_id = ? AND v.status <> 'draft'",
    args: [dealId],
  });
  const next = marketAfterGeography(cur, geographyMarket, await liveMarkets(db), Number(saved.rows[0]?.n ?? 0));
  if (next !== cur) await db.execute({ sql: 'UPDATE deals SET market = ? WHERE id = ?', args: [next, dealId] });
  return next;
}
