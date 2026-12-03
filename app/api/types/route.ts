import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { getSessionUser, requireAllowed, requireApiUser } from '@/lib/auth/server';
import { addOption, defOf, getTypes, updateOption } from '@/lib/data/types';
import { LISTS } from '@/lib/types/lists';

/** Every Settings → Types list. Readable without signing in (the shared business case draws departments); who added an option only for people signed in. */
export async function GET() {
  try {
    const user = await getSessionUser();
    const t = await getTypes(await getDb());
    if (!user) for (const l of LISTS) t[l.key] = t[l.key].map(({ addedBy: _b, addedAt: _a, ...o }) => o);
    return NextResponse.json(t, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Adds an option: { list, name, meta? }. Anyone signed in may (saving an option from a deal for everyone). */
export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    const b = await req.json();
    const db = await getDb();
    const option = await addOption(db, defOf(b.list).key, String(b.name ?? ''), b.meta, user.id);
    return NextResponse.json({ option, types: await getTypes(db) });
  } catch (e) {
    return jsonError(e);
  }
}

/** Renames, edits details, retires or restores an option: { list, key, name?, meta?, active? }. Needs Manage types. */
export async function PATCH(req: Request) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'types.manage');
    const b = await req.json();
    const db = await getDb();
    const option = await updateOption(db, defOf(b.list).key, String(b.key ?? ''), { name: b.name, meta: b.meta, active: b.active }, user.id);
    return NextResponse.json({ option, types: await getTypes(db) });
  } catch (e) {
    return jsonError(e);
  }
}
