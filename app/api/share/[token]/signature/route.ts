import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { prospectActor } from '@/lib/agreement/server';
import { baseUrlOf, pageOriginOf } from '@/lib/email/send';
import { requestFile, signingLink, signingView, syncRequest } from '@/lib/data/esign';

/** For the prospect: is something out for signature, who has signed, and is it this person's turn. ?file=signed for the copy. */
export async function GET(req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, actor, who } = await prospectActor(params.token);
    if (actor.level === 'none' && !who.team) return NextResponse.json({ request: null });
    const q = new URL(req.url).searchParams;
    if (q.get('file') === 'signed') {
      const f = await requestFile(db, l.dealId, 'signed');
      return new Response(new Blob([f.data as BlobPart]), { headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'cache-control': 'no-store' } });
    }
    let v = await signingView(db, l.dealId);
    if (v.request?.status === 'sent') {
      await syncRequest(db, v.request.id, baseUrlOf(req)).catch(() => {});
      v = await signingView(db, l.dealId);
    }
    const r = v.request;
    if (!r || r.status === 'voided') return NextResponse.json({ request: null });
    const me = r.signers.find((s) => s.side === 'prospect' && s.email === actor.email);
    return NextResponse.json(
      {
        request: {
          status: r.status,
          documents: r.documents,
          note: r.note,
          expiresOn: r.expiresOn,
          sentBy: r.sentBy,
          completedAt: r.completedAt,
          hasSigned: r.signedFileId != null,
          // Names and where each stands; emails stay with Teton.
          signers: r.signers.map((s) => ({ name: s.name, side: s.side, status: s.status, signedAt: s.signedAt, me: s === me })),
        },
        canSign: !who.team && !!me && r.status === 'sent' && me.status !== 'signed',
      },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (e) {
    return jsonError(e);
  }
}

/** { action: 'link' } → the signing frame's address for this person. */
export async function POST(req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, actor, who } = await prospectActor(params.token);
    if (who.team) throw Object.assign(new Error('You’re viewing as the Teton team.'), { status: 403 });
    return NextResponse.json({ url: await signingLink(db, l.dealId, { email: actor.email }, baseUrlOf(req), pageOriginOf(req)) });
  } catch (e) {
    return jsonError(e);
  }
}
