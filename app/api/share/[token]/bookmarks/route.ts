import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { prospectFor } from '@/lib/resources/server';
import { prospectAccess } from '@/lib/data/agreementDocs';
import { listBookmarks, setBookmark } from '@/lib/data/roomBookmarks';
import { baseUrlOf } from '@/lib/email/send';

/** This person's bookmarks in the deal room. */
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    return NextResponse.json({ bookmarks: await listBookmarks(db, l.dealId, who.email) }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Bookmarks a section or a card in a section, or takes it off: { kind: 's' | 'c', id, sectionId, on }. */
export async function PUT(req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    if (!who.team && !(await prospectAccess(db, l.dealId, who.email)).showResources) return NextResponse.json({ error: 'The deal room isn’t shared with you' }, { status: 403 });
    const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    return NextResponse.json({ bookmarks: await setBookmark(db, l, { email: who.email, name: who.name ?? null, team: !!who.team }, b, { baseUrl: baseUrlOf(req) }) });
  } catch (e) {
    return jsonError(e);
  }
}
