import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { setMarketEntity } from '@/lib/data/entities';

/** Point a market at an entity ({ entityId }; null: the default). */
export async function POST(req: Request, { params }: { params: { code: string } }) {
  try {
    requireAllowed(await requireApiUser(), 'markets.manage');
    const { entityId } = (await req.json()) as { entityId?: unknown };
    return NextResponse.json({ entities: await setMarketEntity(await getDb(), params.code, entityId == null ? null : Number(entityId)) });
  } catch (e) {
    return jsonError(e);
  }
}
