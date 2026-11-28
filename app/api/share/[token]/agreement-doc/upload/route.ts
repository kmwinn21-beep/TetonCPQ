import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { prospectActor, uploadedDocx } from '@/lib/agreement/server';
import { uploadProspectRound } from '@/lib/data/agreementDocs';
import { baseUrlOf } from '@/lib/email/send';
import { notifyReview, notifySentToTeton } from '@/lib/agreement/notify';

/** The prospect uploads their redlined Word file (the body), ?name=…&note=…&doc=ID&mode=send|review|draft&reviewer=email */
export async function POST(req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, actor, who } = await prospectActor(params.token);
    if (who.team) throw Object.assign(new Error('You’re viewing as the Teton team.'), { status: 403 });
    const q = new URL(req.url).searchParams;
    const r = await uploadProspectRound(db, l.dealId, actor, await uploadedDocx(req), q.get('note'), Number(q.get('doc')) || null, { mode: q.get('mode'), reviewer: q.get('reviewer') });
    // Emails that follow (each only while switched on in Templates → Emails).
    const d = Number((await db.execute({ sql: 'SELECT document_id FROM agreement_rounds WHERE id = ?', args: [r.roundId] })).rows[0]?.document_id ?? 0);
    if (d && r.mode === 'review') await notifyReview(db, l.dealId, baseUrlOf(req), actor, d).catch((e) => console.error('[agreement email]', e));
    if (d && r.mode === 'send') await notifySentToTeton(db, l.dealId, baseUrlOf(req), actor, d).catch((e) => console.error('[agreement email]', e));
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    return jsonError(e);
  }
}
