import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { repFor } from '@/lib/resources/server';
import { calcAddBlocker, calcChoice, calcCommunities, calcProducts, calcUsage } from '@/lib/data/roiCalc';

/** The ROI calculator for the team: who opened it and their numbers, and whether one can be added. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId } = await repFor(params.id);
    const [usage, addBlocker, communities, products, choice] = await Promise.all([calcUsage(db, quoteId), calcAddBlocker(db, quoteId), calcCommunities(db, quoteId), calcProducts(db, quoteId), calcChoice(db, quoteId)]);
    return NextResponse.json({ usage, addBlocker, communities, products, choice }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}
