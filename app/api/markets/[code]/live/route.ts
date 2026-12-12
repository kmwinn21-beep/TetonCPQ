import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { readinessOf, setMarketLive } from '@/lib/data/markets';

/** Make a market Live ({ live: true }, needs a clean readiness check) or Reference only ({ live: false }, no deals in it). */
export async function POST(req: Request, { params }: { params: { code: string } }) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'markets.manage');
    const db = await getDb();
    await setMarketLive(db, params.code, ((await req.json()) as { live?: unknown }).live === true, user.id);
    return NextResponse.json({ readiness: await readinessOf(db, params.code) });
  } catch (e) {
    return jsonError(e);
  }
}
