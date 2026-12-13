import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { savePlan } from '@/lib/data/commission';

/** Settings → Commission: the plan's default ARR rate, a Logo Point's value, and points by account size. */
export async function PUT(req: Request) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'commission.manage');
    return NextResponse.json({ plan: await savePlan(await getDb(), user.id, await req.json()) });
  } catch (e) {
    return jsonError(e);
  }
}
