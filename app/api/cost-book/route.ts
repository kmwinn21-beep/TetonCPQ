import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { costBookState, discardCostDraft, saveCostDraft } from '@/lib/data/costBook';

export const dynamic = 'force-dynamic';

/** The cost book: what's in effect, the draft and the version history (internal). */
export async function GET() {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'margin.view');
    return NextResponse.json(await costBookState(await getDb()));
  } catch (e) {
    return jsonError(e);
  }
}

/** Save the draft. */
export async function PUT(req: Request) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'costbook.edit');
    const db = await getDb();
    await saveCostDraft(db, ((await req.json()) as { inputs?: unknown }).inputs, user.id);
    return NextResponse.json(await costBookState(db));
  } catch (e) {
    return jsonError(e);
  }
}

/** Throw the draft away. */
export async function DELETE() {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'costbook.edit');
    const db = await getDb();
    await discardCostDraft(db);
    return NextResponse.json(await costBookState(db));
  } catch (e) {
    return jsonError(e);
  }
}
