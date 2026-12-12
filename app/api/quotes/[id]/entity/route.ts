import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { idParam, jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { accessForQuote } from '@/lib/data/access';
import { dealEntity, listEntities, setDealEntity } from '@/lib/data/entities';

const view = (e: Awaited<ReturnType<typeof dealEntity>>) => (e ? { id: e.entity.id, name: e.entity.name, source: e.source } : null);

/** The deal's contracting entity, and (for deal desk and admins) the ones it can be switched to. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireApiUser();
    const db = await getDb();
    const a = await accessForQuote(db, idParam(params.id), user);
    const canChange = allowed(user, 'markets.manage');
    const all = await listEntities(db);
    return NextResponse.json({ entity: view(await dealEntity(db, a.dealId)), canChange, count: all.length, entities: canChange ? all.map((e) => ({ id: e.id, name: e.name })) : [] });
  } catch (e) {
    return jsonError(e);
  }
}

/** Switch the deal to another entity ({ entityId }; null: back to its market's). Deal desk and admins. */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'markets.manage');
    const db = await getDb();
    const a = await accessForQuote(db, idParam(params.id), user);
    const { entityId } = (await req.json()) as { entityId?: unknown };
    return NextResponse.json({ entity: view(await setDealEntity(db, a.dealId, entityId == null ? null : Number(entityId))) });
  } catch (e) {
    return jsonError(e);
  }
}
