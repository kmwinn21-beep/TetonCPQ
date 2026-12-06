import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { publishDefaults, publishImpact } from '@/lib/data/proposalDefaults';

/** Who publishing the draft reaches (open deals that pick it up, those with their own wording). */
export async function GET() {
  try {
    const u = await requireApiUser();
    requireAllowed(u, 'templates.defaults');
    return NextResponse.json(await publishImpact(await getDb()), { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Publish the draft ({ note }). */
export async function POST(req: Request) {
  try {
    const u = await requireApiUser();
    requireAllowed(u, 'templates.defaults');
    const body = (await req.json().catch(() => ({}))) as { note?: unknown };
    const rev = await publishDefaults(await getDb(), typeof body.note === 'string' ? body.note : null, u.id);
    return NextResponse.json({ rev });
  } catch (e) {
    return jsonError(e);
  }
}
