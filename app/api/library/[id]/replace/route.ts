import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { idParam } from '@/lib/db/server';
import { replaceItemFile } from '@/lib/data/library';

/** Replace the file: everywhere (open deal rooms too) or only for deal rooms that add it from now on. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const u = await requireApiUser();
    requireAllowed(u, 'library.edit');
    const { fileId, mode } = (await req.json()) as { fileId?: number; mode?: string };
    return NextResponse.json({ item: await replaceItemFile(await getDb(), idParam(params.id), fileId, mode === 'new' ? 'new' : 'everywhere', u.id) });
  } catch (e) {
    return jsonError(e);
  }
}
