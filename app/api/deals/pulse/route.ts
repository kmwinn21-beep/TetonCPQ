import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { listDeals } from '@/lib/data/quotes';
import { dealsPulse } from '@/lib/data/dealPulse';
import { requireApiUser } from '@/lib/auth/server';

export const dynamic = 'force-dynamic';

/** Prospect activity for the Deals page (active deals). `?stage=0` skips the stage (the frequent live refresh). */
export async function GET(req: Request) {
  try {
    const user = await requireApiUser();
    const db = await getDb();
    const deals = (await listDeals(db, user.id, user)).filter((d) => !d.archived);
    const withStage = new URL(req.url).searchParams.get('stage') !== '0';
    return NextResponse.json(await dealsPulse(db, deals, { withStage }));
  } catch (e) {
    return jsonError(e, 500);
  }
}
