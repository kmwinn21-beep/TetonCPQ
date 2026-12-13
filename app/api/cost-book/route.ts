import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { costBookState, discardCostDraft, saveCostDraft } from '@/lib/data/costBook';
import { marketOf } from './market';

export const dynamic = 'force-dynamic';

/** The cost book: what's in effect, the draft and the version history (internal). */
export async function GET(req: Request) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'margin.view');
    return NextResponse.json(await costBookState(await getDb(), marketOf(new URL(req.url).searchParams.get('market'))));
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
    const b = (await req.json()) as { inputs?: unknown; market?: unknown };
    const market = marketOf(b.market);
    await saveCostDraft(db, b.inputs, user.id, market);
    return NextResponse.json(await costBookState(db, market));
  } catch (e) {
    return jsonError(e);
  }
}

/** Throw the draft away. */
export async function DELETE(req: Request) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'costbook.edit');
    const db = await getDb();
    const market = marketOf(new URL(req.url).searchParams.get('market'));
    await discardCostDraft(db, market);
    return NextResponse.json(await costBookState(db, market));
  } catch (e) {
    return jsonError(e);
  }
}
