'use client';

/** The live price book on the proposal screen (scenarios priced from it); none: the standard one. */
import { createContext, useContext } from 'react';
import { priceBook, type PriceBook } from '@/lib/pricing/catalog';

export const BookContext = createContext<PriceBook | null>(null);
const fallback = priceBook();
export const useBook = (): PriceBook => useContext(BookContext) ?? fallback;
