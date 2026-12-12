import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { listMarkets, setMarketRoi } from '@/lib/data/markets';

/** A market's ROI figures ({ roi }), in its currency: where a new deal's business case starts. */
export async function POST(req: Request, { params }: { params: { code: string } }) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'markets.manage');
    const db = await getDb();
    const roi = await setMarketRoi(db, params.code, ((await req.json()) as { roi?: unknown }).roi, user.id);
    return NextResponse.json({ roi, markets: await listMarkets(db) });
  } catch (e) {
    return jsonError(e);
  }
}
