import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { idParam } from '@/lib/db/server';
import { archiveItem } from '@/lib/data/library';

/** Archive (hide from the library; deal rooms keep their cards) or restore. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const u = await requireApiUser();
    requireAllowed(u, 'library.archive');
    const { archived } = (await req.json()) as { archived?: boolean };
    return NextResponse.json({ item: await archiveItem(await getDb(), idParam(params.id), archived !== false) });
  } catch (e) {
    return jsonError(e);
  }
}
