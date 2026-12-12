/**
 * Markets: which markets a person can see, and the rules for a deal's market. No dependencies, safe in the browser.
 *
 * Every deal belongs to one market (deals.market). Each person has a home market (where their new deals go) and
 * market access: their home market only, a chosen list, or every market. Leadership roles see every market unless
 * an admin narrows them; everyone else starts with their home market. Owners and collaborators always reach their
 * own deals, whatever the market.
 */

export type MarketAccess = 'home' | 'chosen' | 'all';
export const MARKET_ACCESS: MarketAccess[] = ['home', 'chosen', 'all'];
export const MARKET_ACCESS_LABEL: Record<MarketAccess, string> = { home: 'Home only', chosen: 'Chosen markets', all: 'All markets' };

/** The market every existing deal and person starts in. */
export const DEFAULT_MARKET = 'US';

/** Roles that see every market unless an admin says otherwise (admins always do). */
export const ALL_MARKET_ROLES = ['admin', 'deal_desk', 'vp_sales', 'ceo'];

export type MarketStatus = 'live' | 'reference';

export interface MarketPerson {
  role: string;
  /** null/undefined: the default market. */
  homeMarket?: string | null;
  /** null/undefined: the role's default. */
  marketAccess?: MarketAccess | null;
  /** For 'chosen': the markets besides home. */
  marketList?: string[] | null;
}

export const isMarketCode = (v: unknown): v is string => typeof v === 'string' && /^[A-Z]{2,3}$/.test(v);

/** What a role starts with when nobody has set the person's access. */
export const defaultAccess = (role: string): MarketAccess => (ALL_MARKET_ROLES.includes(role) ? 'all' : 'home');

export const homeOf = (u: MarketPerson): string => (isMarketCode(u.homeMarket) ? u.homeMarket : DEFAULT_MARKET);

/** The person's access as it applies (admins always all). */
export function accessOf(u: MarketPerson): MarketAccess {
  if (u.role === 'admin') return 'all';
  return u.marketAccess && MARKET_ACCESS.includes(u.marketAccess) ? u.marketAccess : defaultAccess(u.role);
}

/** The markets someone can see: 'all', or the codes (home first). */
export function marketsOf(u: MarketPerson): 'all' | string[] {
  const a = accessOf(u);
  if (a === 'all') return 'all';
  const home = homeOf(u);
  if (a === 'home') return [home];
  return [home, ...(u.marketList ?? []).filter((c) => isMarketCode(c) && c !== home)];
}

export function seesMarket(u: MarketPerson, market: string | null | undefined): boolean {
  const m = marketsOf(u);
  return m === 'all' || m.includes(market || DEFAULT_MARKET);
}

/** More than one market to look at: they get the market switcher. */
export function seesSeveral(u: MarketPerson, known: string[]): boolean {
  const m = marketsOf(u);
  return m === 'all' ? known.length > 1 : m.length > 1;
}

/** Short summary for the Users list: "US · Home only", "UK · UK, US", "US · All markets". */
export function accessSummary(u: MarketPerson): string {
  const a = accessOf(u);
  const home = homeOf(u);
  if (a === 'chosen') return `${home} · ${(marketsOf(u) as string[]).join(', ')}`;
  return `${home} · ${MARKET_ACCESS_LABEL[a]}`;
}

/**
 * Clean an admin's edit of someone's markets: a known home market, a known access, and for 'chosen' only known
 * markets other than home (an empty list reads as home only). Throws with a readable message.
 */
export function cleanMarketPatch(
  raw: { homeMarket?: unknown; marketAccess?: unknown; marketList?: unknown },
  known: string[],
): { homeMarket?: string; marketAccess?: MarketAccess; marketList?: string[] } {
  const out: { homeMarket?: string; marketAccess?: MarketAccess; marketList?: string[] } = {};
  if (raw.homeMarket !== undefined) {
    if (!isMarketCode(raw.homeMarket) || !known.includes(raw.homeMarket)) throw Object.assign(new Error('Pick a home market from the list'), { status: 400 });
    out.homeMarket = raw.homeMarket;
  }
  if (raw.marketAccess !== undefined) {
    if (!MARKET_ACCESS.includes(raw.marketAccess as MarketAccess)) throw Object.assign(new Error('Pick home only, chosen markets or all markets'), { status: 400 });
    out.marketAccess = raw.marketAccess as MarketAccess;
  }
  if (raw.marketList !== undefined) {
    if (!Array.isArray(raw.marketList)) throw Object.assign(new Error('Chosen markets must be a list'), { status: 400 });
    const list = [...new Set(raw.marketList.filter((c): c is string => isMarketCode(c) && known.includes(c)))];
    out.marketList = out.homeMarket ? list.filter((c) => c !== out.homeMarket) : list;
  }
  return out;
}

/**
 * The market a new deal goes in: the creator's home market when it's live (pricing a deal needs a live market),
 * otherwise the default.
 */
export function marketForNewDeal(home: string | null | undefined, live: string[]): string {
  return home && live.includes(home) ? home : live.includes(DEFAULT_MARKET) ? DEFAULT_MARKET : live[0] ?? DEFAULT_MARKET;
}

/**
 * The deal's market after its geography changes: the geography's market when that market is live and the deal has
 * no saved versions yet (a saved version is a price quote in the old currency), otherwise unchanged.
 */
export function marketAfterGeography(current: string, geographyMarket: string | null | undefined, live: string[], savedVersions: number): string {
  if (savedVersions > 0) return current;
  if (!geographyMarket || !live.includes(geographyMarket)) return current;
  return geographyMarket;
}
