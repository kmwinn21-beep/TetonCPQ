import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { idParam, jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { deleteEntity, saveEntity } from '@/lib/data/entities';

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'markets.manage');
    return NextResponse.json({ entities: await saveEntity(await getDb(), idParam(params.id), await req.json(), user.id) });
  } catch (e) {
    return jsonError(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    requireAllowed(await requireApiUser(), 'markets.manage');
    return NextResponse.json({ entities: await deleteEntity(await getDb(), idParam(params.id)) });
  } catch (e) {
    return jsonError(e);
  }
}
