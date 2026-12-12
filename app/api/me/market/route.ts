import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { setLastViewedMarket } from '@/lib/data/markets';

/** The Deals market switcher's choice ({ market }: a code or 'ALL'), remembered on the user. */
export async function PUT(req: Request) {
  try {
    const user = await requireApiUser();
    const market = await setLastViewedMarket(await getDb(), user.id, ((await req.json()) as { market?: unknown }).market);
    return NextResponse.json({ market });
  } catch (e) {
    return jsonError(e);
  }
}
