import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { listMarkets, marketRates, setMarketRate } from '@/lib/data/markets';

/** The monthly rate to USD, entered by hand ({ rate }). Leaders' roll-ups and a new cost book only; never prices a deal. */
export async function POST(req: Request, { params }: { params: { code: string } }) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'markets.manage');
    const db = await getDb();
    const r = await setMarketRate(db, params.code, ((await req.json()) as { rate?: unknown }).rate, user.id);
    return NextResponse.json({ ...r, markets: await listMarkets(db), rates: await marketRates(db, params.code) });
  } catch (e) {
    return jsonError(e);
  }
}
