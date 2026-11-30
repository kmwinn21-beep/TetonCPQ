'use client';

import { createContext, useContext } from 'react';
import type { Mix } from '@/lib/proposal/offer';
import type { BcProps } from './BusinessCase';

/** The products the business case shows: the mix on screen, the deal's own, the ones it may show, and the deal itself. */
export interface MixInfo {
  mix: Mix;
  own: Mix;
  views: Mix[];
  /** This page shows a different mix from the rest of the proposal (options panel). */
  pageOverride?: boolean;
  /** The deal as priced (before narrowing), to price another view of a page. */
  original?: BcProps;
}

export const MixContext = createContext<MixInfo | null>(null);
export const useMix = () => useContext(MixContext);
