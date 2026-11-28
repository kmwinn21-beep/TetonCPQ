import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { idParam } from '@/lib/db/server';
import { getItem, updateItem, type ItemInput } from '@/lib/data/library';

/** One item, with every deal room that uses (or used) it, outcomes, prospect opens, and earlier files. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    await requireApiUser();
    return NextResponse.json({ item: await getItem(await getDb(), idParam(params.id)) }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Change the title, category, product or tags. */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const u = await requireApiUser();
    requireAllowed(u, 'library.edit');
    return NextResponse.json({ item: await updateItem(await getDb(), idParam(params.id), (await req.json()) as ItemInput) });
  } catch (e) {
    return jsonError(e);
  }
}
