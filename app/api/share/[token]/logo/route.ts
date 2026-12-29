import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { prospectFor } from '@/lib/resources/server';
import { getLogo } from '@/lib/data/roomLogo';

/** The customer's logo in the room's header, for someone signed in to the link. */
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l } = await prospectFor(params.token);
    const logo = await getLogo(db, l.dealId);
    if (!logo) return new NextResponse(null, { status: 404 });
    return new NextResponse(logo.data as unknown as BodyInit, { headers: { 'content-type': logo.mime, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
  } catch (e) {
    return jsonError(e);
  }
}
