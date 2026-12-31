import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { idParam, jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { deleteRecording, updateRecording } from '@/lib/data/recordings';

/** Rename, retag or change who can use it: { title?, tags?, shared? }. */
export async function PATCH(req: Request, { params }: { params: { rid: string } }) {
  try {
    const u = await requireApiUser();
    return NextResponse.json({ recording: await updateRecording(await getDb(), idParam(params.rid), (await req.json()) as Record<string, unknown>, u) });
  } catch (e) {
    return jsonError(e);
  }
}

/** Take it out of the library (rooms that use it keep their copy). */
export async function DELETE(_req: Request, { params }: { params: { rid: string } }) {
  try {
    const u = await requireApiUser();
    await deleteRecording(await getDb(), idParam(params.rid), u);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
