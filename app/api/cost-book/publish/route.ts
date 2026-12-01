import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { costBookState, publishCostBook } from '@/lib/data/costBook';

/** Put the draft into effect as the next version. */
export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'costbook.edit');
    const db = await getDb();
    const body = (await req.json().catch(() => ({}))) as { note?: unknown };
    await publishCostBook(db, user.id, body.note);
    return NextResponse.json(await costBookState(db));
  } catch (e) {
    return jsonError(e);
  }
}
