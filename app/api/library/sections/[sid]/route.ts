import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { updateSaved } from '@/lib/data/savedSections';

/** Renames, shares or retires a saved section: { name?, shared?, archived? }. */
export async function PATCH(req: Request, { params }: { params: { sid: string } }) {
  try {
    const u = await requireApiUser();
    return NextResponse.json({ saved: await updateSaved(await getDb(), Number(params.sid), await req.json(), u) });
  } catch (e) {
    return jsonError(e);
  }
}
