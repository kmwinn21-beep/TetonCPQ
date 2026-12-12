'use client';

/**
 * The deal's money format for everything rendered inside it. Pages that show one deal wrap it in <MoneyProvider>
 * with the deal's market format (from the server); components call useMoney() and write every amount through it.
 * Outside a provider it's US dollars.
 */
import { createContext, useContext, useMemo } from 'react';
import { US_MONEY, moneyOf, type Money, type MoneyFormat } from '@/lib/money';

export type { Money } from '@/lib/money';

const MoneyCtx = createContext<MoneyFormat>(US_MONEY);

export function MoneyProvider({ format, children }: { format: MoneyFormat | null | undefined; children: React.ReactNode }) {
  return <MoneyCtx.Provider value={format ?? US_MONEY}>{children}</MoneyCtx.Provider>;
}

export function useMoneyFormat(): MoneyFormat {
  return useContext(MoneyCtx);
}

export function useMoney(): Money {
  const f = useContext(MoneyCtx);
  return useMemo(() => moneyOf(f), [f]);
}
