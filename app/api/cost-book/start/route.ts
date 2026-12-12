import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { costBookState, startConvertedCostBook } from '@/lib/data/costBook';
import { listMarkets } from '@/lib/data/markets';

/** Start a market's cost book from the US one at the market's rate ({ market }). */
export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'costbook.edit');
    const db = await getDb();
    const market = String(((await req.json()) as { market?: unknown }).market ?? '');
    const m = (await listMarkets(db)).find((x) => x.code === market);
    if (!m || m.code === 'US') throw Object.assign(new Error('Unknown market'), { status: 400 });
    if (!m.usdRate) throw Object.assign(new Error(`Set ${m.name}’s rate to USD first (Settings → Markets)`), { status: 400 });
    if (!(await startConvertedCostBook(db, market, m.usdRate, user.id))) throw Object.assign(new Error('There’s no published US cost book to start from, or this market already has one'), { status: 400 });
    return NextResponse.json(await costBookState(db, market));
  } catch (e) {
    return jsonError(e);
  }
}
