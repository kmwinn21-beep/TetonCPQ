import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { repFor } from '@/lib/resources/server';
import { calcAddBlocker, calcUsage } from '@/lib/data/roiCalc';

/** The ROI calculator for the team: who opened it and their numbers, and whether one can be added. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId } = await repFor(params.id);
    const [usage, addBlocker] = await Promise.all([calcUsage(db, quoteId), calcAddBlocker(db, quoteId)]);
    return NextResponse.json({ usage, addBlocker }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}
