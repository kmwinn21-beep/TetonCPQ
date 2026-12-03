import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { defOf, getTypes, mergeOption, usageOf } from '@/lib/data/types';

/** Merges an option (or a name made on deals) into another: { list, from: { key } | { name }, into }. Needs Manage types. */
export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'types.manage');
    const b = await req.json();
    const db = await getDb();
    const list = defOf(b.list).key;
    const from = b.from && typeof b.from === 'object' ? { key: b.from.key ? String(b.from.key) : undefined, name: b.from.name ? String(b.from.name) : undefined } : {};
    const { moved } = await mergeOption(db, list, from, String(b.into ?? ''), user.id);
    return NextResponse.json({ moved, types: await getTypes(db), usage: await usageOf(db, list) });
  } catch (e) {
    return jsonError(e);
  }
}
