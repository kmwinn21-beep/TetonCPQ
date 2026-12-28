import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { prospectFor } from '@/lib/resources/server';
import { markSectionsSeen } from '@/lib/data/roomFacts';

/** The website sections a prospect had in view: { ids }. The deal's own team aren't counted. */
export async function POST(req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    if (!who.team) await markSectionsSeen(db, l.dealId, who.email, ((await req.json().catch(() => ({}))) as { ids?: unknown }).ids);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
