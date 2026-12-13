import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { listMarkets, marketRates, readinessOf, updateMarketFormat } from '@/lib/data/markets';

export const dynamic = 'force-dynamic';

/** A market's readiness check and rate history (price book editors and market managers). */
export async function GET(_req: Request, { params }: { params: { code: string } }) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'pricebook.edit');
    const db = await getDb();
    return NextResponse.json({ readiness: await readinessOf(db, params.code), rates: await marketRates(db, params.code) });
  } catch (e) {
    return jsonError(e);
  }
}

/** Settings → Markets format drawer: { currency?, symbol?, after?, separators?, minor?, round? }. Returns every market. */
export async function PATCH(req: Request, { params }: { params: { code: string } }) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'markets.manage');
    const db = await getDb();
    await updateMarketFormat(db, params.code, (await req.json()) as Record<string, unknown>);
    return NextResponse.json({ markets: await listMarkets(db) });
  } catch (e) {
    return jsonError(e);
  }
}
