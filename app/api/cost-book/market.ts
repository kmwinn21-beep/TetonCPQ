import { DEFAULT_MARKET, isMarketCode } from '@/lib/markets/access';

/** The cost book a request means: its market, or the US. */
export const marketOf = (v: unknown): string => (isMarketCode(v) ? v : DEFAULT_MARKET);
