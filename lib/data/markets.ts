/**
 * Markets in the database (Settings → Markets), people's market access, and each deal's market.
 * The rules themselves are in lib/markets/access.ts.
 */
import type { Client } from '@libsql/client';
import { ALL_MARKETS, DEFAULT_MARKET, cleanMarketPatch, homeOf, isMarketCode, marketAfterGeography, marketForNewDeal, type MarketAccess, type MarketStatus } from '@/lib/markets/access';
import { MARKETS, seedMoneyFormat } from '@/lib/pricing/markets';
import { moneyFormatOf, ROUND_STEPS, SEPARATORS, symbolWithSpacing, type MoneyFormat, type SeparatorKey } from '@/lib/money';
import { marketReadiness, type Readiness, type ReadinessItem } from '@/lib/markets/readiness';
import { costConversion, liveCostBook, startConvertedCostBook } from './costBook';
import { setMarketPrice } from './priceBook';
import { parseRoi, US_ROI, type RoiDefaults } from '@/lib/markets/roi';
import { marketEntity } from './entities';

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
  /** Hand-entered rate, 1 USD = usdRate (null: not set). Leaders' roll-ups and a new cost book only. */
  usdRate: number | null;
  rateSetAt: string | null;
  /** Its own ROI money figures, in its currency (null: not set; deals start from the US figures). */
  roi: RoiDefaults | null;
  roiSetAt: string | null;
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
    usdRate: r.usd_rate == null ? null : Number(r.usd_rate),
    rateSetAt: r.rate_set_at == null ? null : String(r.rate_set_at),
    roi: roiOfRow(r),
    roiSetAt: r.roi_set_at == null ? null : String(r.roi_set_at),
  }));
}

function roiOfRow(r: Record<string, unknown>): RoiDefaults | null {
  if (r.roi_json == null) return null;
  try {
    return parseRoi(JSON.parse(String(r.roi_json)));
  } catch {
    return null;
  }
}

/** The ROI figures a new deal in this market starts from: its own, or the US ones (the US, or none set yet). */
export async function marketRoi(db: Client, code: string | null | undefined): Promise<RoiDefaults> {
  if (!code || code === DEFAULT_MARKET || !(await hasMarkets(db))) return US_ROI;
  const rs = await db.execute({ sql: 'SELECT * FROM markets WHERE code = ?', args: [code] }).catch(() => null);
  return (rs?.rows[0] && roiOfRow(rs.rows[0] as Record<string, unknown>)) || US_ROI;
}

/** Settings → Markets: a market's ROI figures (all of them, in its currency). The US keeps the standard figures. */
export async function setMarketRoi(db: Client, code: string, value: unknown, userId: number | null): Promise<RoiDefaults> {
  if (code === DEFAULT_MARKET) throw bad('The US uses the standard ROI figures');
  const roi = parseRoi(value);
  if (!roi) throw bad('Enter every figure, as a number from 0 up');
  const ok = await db.execute({ sql: "UPDATE markets SET roi_json = ?, roi_set_at = datetime('now'), roi_set_by = ? WHERE code = ?", args: [JSON.stringify(roi), userId, code] });
  if (!ok.rowsAffected) throw bad('Unknown market');
  return roi;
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
    round: r.round_to == null ? null : Number(r.round_to),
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

/** The market a quote's deal is priced in. */
export async function quoteMarket(db: Client, quoteId: number): Promise<string> {
  if (!(await hasMarkets(db))) return DEFAULT_MARKET;
  const rs = await db.execute({ sql: 'SELECT d.market FROM quotes q JOIN deals d ON d.id = q.deal_id WHERE q.id = ?', args: [quoteId] });
  return isMarketCode(rs.rows[0]?.market) ? String(rs.rows[0].market) : DEFAULT_MARKET;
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

/** The market the Deals switcher last showed this person (a code or 'ALL'; null: not chosen yet). */
export async function lastViewedMarket(db: Client, userId: number): Promise<string | null> {
  const rs = await db.execute({ sql: 'SELECT last_market FROM users WHERE id = ?', args: [userId] }).catch(() => null);
  const v = rs?.rows[0]?.last_market;
  return v == null ? null : String(v);
}

/** Remember the switcher's choice on the user, so it follows them across devices. */
export async function setLastViewedMarket(db: Client, userId: number, code: unknown): Promise<string> {
  const v = String(code ?? '');
  if (v !== ALL_MARKETS && !isMarketCode(v)) throw bad('Unknown market');
  if (v !== ALL_MARKETS) {
    const rs = await db.execute({ sql: 'SELECT 1 FROM markets WHERE code = ?', args: [v] });
    if (!rs.rows.length) throw bad('Unknown market');
  }
  await db.execute({ sql: 'UPDATE users SET last_market = ? WHERE id = ?', args: [v, userId] });
  return v;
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

const bad = (msg: string) => Object.assign(new Error(msg), { status: 400 });

export interface MarketFormatPatch {
  currency?: unknown;
  /** The symbol's text ("kr", "CHF", "$"); spacing is added. */
  symbol?: unknown;
  after?: unknown;
  /** A SEPARATORS key. */
  separators?: unknown;
  /** Decimal places: 0 or 2. */
  minor?: unknown;
  /** Round prices to this step (0.05), or null for none. */
  round?: unknown;
}

/** Settings → Markets format drawer: change how a market writes money. Returns the market's new format. */
export async function updateMarketFormat(db: Client, code: string, p: MarketFormatPatch): Promise<MoneyFormat> {
  const rs = await db.execute({ sql: 'SELECT * FROM markets WHERE code = ?', args: [code] });
  const cur = rs.rows[0] as Record<string, unknown> | undefined;
  if (!cur) throw bad('Unknown market');
  const sets: string[] = [];
  const args: Array<string | number | null> = [];
  const set = (col: string, v: string | number | null) => (sets.push(`${col} = ?`), args.push(v));
  if (p.currency !== undefined) {
    const c = String(p.currency ?? '').trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(c)) throw bad('Currency is a three-letter code, like NOK');
    set('currency', c);
  }
  if (p.symbol !== undefined || p.after !== undefined) {
    const after = p.after === undefined ? Number(cur.symbol_after) === 1 : p.after === true || p.after === 1 || p.after === 'after';
    const text = p.symbol === undefined ? String(cur.symbol).replace(/[\s ]/g, '') : String(p.symbol ?? '').replace(/[\s ]/g, '');
    if (!text || text.length > 5) throw bad('Enter a symbol of up to 5 characters');
    const curText = String(cur.symbol).replace(/[\s ]/g, '');
    // An unchanged symbol keeps its stored spacing ("€ 1.450" in Austria).
    const sym = text === curText && after === (Number(cur.symbol_after) === 1) ? String(cur.symbol) : symbolWithSpacing(text, after);
    set('symbol', sym);
    set('symbol_after', after ? 1 : 0);
  }
  if (p.separators !== undefined) {
    const k = String(p.separators) as SeparatorKey;
    if (!(k in SEPARATORS)) throw bad('Choose a thousands and decimal style');
    set('group_sep', SEPARATORS[k].group);
    set('decimal_sep', SEPARATORS[k].decimal);
  }
  if (p.minor !== undefined) {
    const m = Number(p.minor);
    if (m !== 0 && m !== 2) throw bad('Decimals are none or 2');
    set('minor_units', m);
  }
  if (p.round !== undefined) {
    const r = p.round == null || p.round === '' ? null : Number(p.round);
    if (r != null && !ROUND_STEPS.includes(r)) throw bad('Choose a rounding step');
    set('round_to', r);
  }
  if (sets.length) await db.execute({ sql: `UPDATE markets SET ${sets.join(', ')}, updated_at = datetime('now') WHERE code = ?`, args: [...args, code] });
  return marketMoney(db, code);
}


export interface MarketRate {
  rate: number;
  at: string;
  by: string | null;
}

/** A market's rate history, newest first. */
export async function marketRates(db: Client, code: string): Promise<MarketRate[]> {
  const rs = await db.execute({ sql: 'SELECT r.rate, r.set_at, u.name FROM market_rates r LEFT JOIN users u ON u.id = r.set_by WHERE r.market = ? ORDER BY r.id DESC LIMIT 24', args: [code] });
  return rs.rows.map((r) => ({ rate: Number(r.rate), at: String(r.set_at), by: r.name == null ? null : String(r.name) }));
}

/**
 * Set a market's monthly rate (1 USD = rate). Entered by hand to match finance; used for leaders' roll-ups and to
 * start the market's cost book (which starts here if it has none). Never prices a deal.
 */
export async function setMarketRate(db: Client, code: string, value: unknown, userId: number | null): Promise<{ rate: number; startedCostBook: boolean }> {
  if (code === DEFAULT_MARKET) throw bad('The US has no rate to USD');
  const n = typeof value === 'number' ? value : Number(String(value ?? '').replace(',', '.'));
  if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) throw bad('Enter a rate above zero');
  const rate = Math.round(n * 10000) / 10000;
  const ok = await db.execute({ sql: "UPDATE markets SET usd_rate = ?, rate_set_at = datetime('now'), rate_set_by = ? WHERE code = ?", args: [rate, userId, code] });
  if (!ok.rowsAffected) throw bad('Unknown market');
  await db.execute({ sql: 'INSERT INTO market_rates (market, rate, set_by) VALUES (?, ?, ?)', args: [code, rate, userId] });
  return { rate, startedCostBook: await startConvertedCostBook(db, code, rate, userId) };
}

/** A market's readiness check (the price book's Make Live gate). */
export async function readinessOf(db: Client, code: string): Promise<Readiness & { status: MarketStatus; name: string }> {
  const rs = await db.execute({ sql: 'SELECT * FROM markets WHERE code = ?', args: [code] });
  const m = rs.rows[0] as Record<string, unknown> | undefined;
  if (!m) throw bad('Unknown market');
  const prods = await db.execute('SELECT sku, category, list_price FROM products WHERE active = 1');
  const prices = code === DEFAULT_MARKET ? null : await db.execute({ sql: 'SELECT sku, price, not_sold FROM product_market_prices WHERE market = ?', args: [code] });
  const bySku = new Map((prices?.rows ?? []).map((r) => [String(r.sku), r]));
  const items: ReadinessItem[] = prods.rows.map((r) => {
    const mp = bySku.get(String(r.sku));
    return {
      sku: String(r.sku),
      category: r.category == null ? null : String(r.category),
      price: code === DEFAULT_MARKET ? Number(r.list_price) : mp?.price == null ? null : Number(mp.price),
      notSold: code === DEFAULT_MARKET ? false : Number(mp?.not_sold ?? 0) === 1,
    };
  });
  const published = !!(await liveCostBook(db, code));
  const r = marketReadiness({
    code,
    name: String(m.name),
    money: formatOfRow(m),
    rate: m.usd_rate == null ? null : { rate: Number(m.usd_rate), at: m.rate_set_at == null ? null : String(m.rate_set_at) },
    items,
    costBook: { published, converted: published ? null : await costConversion(db, code) },
    roi: !!roiOfRow(m),
    entity: await marketEntity(db, code).then((e) => (e ? { name: e.entity.name, own: e.own } : null)),
  });
  return { ...r, status: String(m.status) === 'live' ? 'live' : 'reference', name: String(m.name) };
}

/**
 * Make a market Live (deals can be priced in it) or back to Reference only. Going Live needs a clean readiness check;
 * going back needs no deals in it. The US is always Live. Existing deals are never touched.
 */
export async function setMarketLive(db: Client, code: string, live: boolean, userId: number | null): Promise<MarketStatus> {
  if (code === DEFAULT_MARKET) throw bad('The US is always live');
  const r = await readinessOf(db, code);
  if (live) {
    if (!r.ready) throw bad(`${r.name} isn't ready: ${r.checks.filter((c) => c.state === 'block').map((c) => c.label.toLowerCase()).join(' and ')} still need${r.checks.filter((c) => c.state === 'block').length === 1 ? 's' : ''} prices`);
    await db.execute({ sql: "UPDATE markets SET status = 'live', live_at = datetime('now'), live_by = ?, updated_at = datetime('now') WHERE code = ?", args: [userId, code] });
    return 'live';
  }
  const n = Number((await db.execute({ sql: 'SELECT COUNT(*) AS n FROM deals WHERE market = ?', args: [code] })).rows[0]?.n ?? 0);
  if (n > 0) throw bad(`${r.name} has ${n} deal${n === 1 ? '' : 's'}; it stays Live`);
  await db.execute({ sql: "UPDATE markets SET status = 'reference', live_at = NULL, live_by = NULL, updated_at = datetime('now') WHERE code = ?", args: [code] });
  return 'reference';
}

/** Readiness fix: mark every equipment-purchase item with no price as not sold in a market. Returns how many. */
export async function markEquipmentNotSold(db: Client, code: string, userId: number | null): Promise<number> {
  if (code === DEFAULT_MARKET) throw bad('The US list prices are set item by item');
  const r = await readinessOf(db, code);
  const skus = r.checks.find((c) => c.key === 'capex')?.skus ?? [];
  for (const sku of skus) await setMarketPrice(db, sku, code, 'not_sold', userId);
  return skus.length;
}
