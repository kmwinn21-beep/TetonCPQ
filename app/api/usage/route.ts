import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { logUse } from '@/lib/data/usage';

/** Count a use of a page or feature, for the Usage dashboard. Anyone signed in; nothing comes back. */
export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    await logUse(await getDb(), user.id, { path: body.path, area: body.area, quoteId: body.quoteId });
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    return jsonError(e);
  }
}
