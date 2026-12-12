import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { listEntities, saveEntity } from '@/lib/data/entities';

export async function GET() {
  try {
    requireAllowed(await requireApiUser(), 'markets.manage');
    return NextResponse.json({ entities: await listEntities(await getDb()) });
  } catch (e) {
    return jsonError(e);
  }
}

/** A new entity. */
export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'markets.manage');
    return NextResponse.json({ entities: await saveEntity(await getDb(), null, await req.json(), user.id) }, { status: 201 });
  } catch (e) {
    return jsonError(e);
  }
}
