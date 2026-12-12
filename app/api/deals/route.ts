import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { createDeal, listDeals } from '@/lib/data/quotes';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { liveMarkets } from '@/lib/data/markets';
import { seesMarket } from '@/lib/markets/access';

export async function GET() {
  try {
    const user = await requireApiUser();
    return NextResponse.json(await listDeals(await getDb(), user.id, user));
  } catch (e) {
    return jsonError(e, 500);
  }
}

export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'deal.create');
    const { customerName, market } = (await req.json()) as { customerName?: string; market?: unknown };
    const db = await getDb();
    // From the market switcher: a live market they have access to. Otherwise their home market (createDeal).
    if (market != null && (typeof market !== 'string' || !(await liveMarkets(db)).includes(market) || !seesMarket(user, market)))
      throw Object.assign(new Error('Deals can only be created in a live market you have access to'), { status: 400 });
    return NextResponse.json(await createDeal(db, customerName ?? '', { userId: user.id, market: (market as string | undefined) ?? undefined }), { status: 201 });
  } catch (e) {
    return jsonError(e);
  }
}
