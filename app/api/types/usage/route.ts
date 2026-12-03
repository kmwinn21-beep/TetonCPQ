import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { defOf, usageOf } from '@/lib/data/types';

/** How many deals use each option of a list, and the options made on deals: ?list=. Needs Manage types. */
export async function GET(req: Request) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'types.manage');
    const list = defOf(new URL(req.url).searchParams.get('list')).key;
    return NextResponse.json(await usageOf(await getDb(), list), { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}
