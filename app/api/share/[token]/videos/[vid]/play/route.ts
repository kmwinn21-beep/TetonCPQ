import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { recordPlay } from '@/lib/data/roomVideos';
import { prospectFor } from '@/lib/resources/server';

/** The prospect played it ({ start: true }), got this far ({ watched }), or tapped a button ({ click }). The team's own plays aren't counted. */
export async function POST(req: Request, { params }: { params: { token: string; vid: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    if (!who.team) await recordPlay(db, l, who.email, Number(params.vid), (await req.json().catch(() => ({}))) as Record<string, unknown>);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
