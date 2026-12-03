import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { defOf, getTypes, reorderList } from '@/lib/data/types';

/** New order of a list: { list, keys }. Needs Manage types. */
export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'types.manage');
    const b = await req.json();
    const db = await getDb();
    await reorderList(db, defOf(b.list).key, b.keys, user.id);
    return NextResponse.json({ types: await getTypes(db) });
  } catch (e) {
    return jsonError(e);
  }
}
