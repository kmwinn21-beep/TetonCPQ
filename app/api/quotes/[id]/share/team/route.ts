import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { idParam, jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { accessForQuote, need } from '@/lib/data/access';
import { ensureTeamLink } from '@/lib/data/shareLinks';

/**
 * The deal's link, made team-only (nobody on it, so only the deal's team can open it) when there isn't one yet: what
 * the deal room editor's Preview and Copy link use before anyone is invited. Never emails anyone.
 */
export async function POST(_req: Request, { params }: { params: { id: string } }) {
  try {
    const u = await requireApiUser();
    const db = await getDb();
    const q = idParam(params.id);
    need(await accessForQuote(db, q, u), 'room');
    return NextResponse.json({ link: await ensureTeamLink(db, q, u.id) });
  } catch (e) {
    return jsonError(e);
  }
}
