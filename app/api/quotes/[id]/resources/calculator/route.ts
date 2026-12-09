import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { repFor } from '@/lib/resources/server';
import { calcAddBlocker, calcChoice, calcCommunities, calcUsage } from '@/lib/data/roiCalc';

/** The ROI calculator for the team: who opened it and their numbers, and whether one can be added. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId } = await repFor(params.id);
    const [usage, addBlocker, communities, choice] = await Promise.all([calcUsage(db, quoteId), calcAddBlocker(db, quoteId), calcCommunities(db, quoteId), calcChoice(db, quoteId)]);
    return NextResponse.json({ usage, addBlocker, communities, choice }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}
