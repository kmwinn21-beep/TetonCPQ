import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { repFor } from '@/lib/resources/server';
import { getLogo, setLogo } from '@/lib/data/roomLogo';

/** The customer's logo, for the editor. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId } = await repFor(params.id);
    const l = await getLogo(db, dealId);
    if (!l) return new NextResponse(null, { status: 404 });
    return new NextResponse(l.data as unknown as BodyInit, { headers: { 'content-type': l.mime, 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** A new logo: the body is the (already resized) PNG. Returns its version. */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId, u } = await repFor(params.id, true);
    const data = new Uint8Array(await req.arrayBuffer());
    return NextResponse.json({ logoAt: await setLogo(db, dealId, { data, mime: req.headers.get('content-type') ?? '' }, u.id) });
  } catch (e) {
    return jsonError(e);
  }
}

/** No logo: the header shows the customer's initials. */
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId, u } = await repFor(params.id, true);
    return NextResponse.json({ logoAt: await setLogo(db, dealId, null, u.id) });
  } catch (e) {
    return jsonError(e);
  }
}
