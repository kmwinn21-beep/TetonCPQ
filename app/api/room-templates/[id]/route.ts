import { NextResponse } from 'next/server';
import { idParam, jsonError } from '@/lib/db/server';
import { getDb } from '@/lib/db/client';
import { requireApiUser } from '@/lib/auth/server';
import { repFor } from '@/lib/resources/server';
import { getTemplate, updateFromRoom, updateTemplate, type SaveInput, type TemplatePatch } from '@/lib/data/roomTemplates';

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const u = await requireApiUser();
    return NextResponse.json({ template: await getTemplate(await getDb(), idParam(params.id), u) }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Change its details or contents (name, sharing, sections, card order and titles, Your Team wording), or retire it. */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const u = await requireApiUser();
    return NextResponse.json({ template: await updateTemplate(await getDb(), idParam(params.id), (await req.json()) as TemplatePatch, u) });
  } catch (e) {
    return jsonError(e);
  }
}

/** Replace its contents with a deal's room: { quoteId, cardIds? }. */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const body = (await req.json()) as SaveInput & { quoteId?: unknown };
    const { u, db, quoteId } = await repFor(String(body.quoteId ?? ''));
    return NextResponse.json({ template: await updateFromRoom(db, idParam(params.id), quoteId, body, u) });
  } catch (e) {
    return jsonError(e);
  }
}
