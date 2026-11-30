import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { teamActor } from '@/lib/agreement/server';
import { logProspectRound, sendTetonRoundOutside } from '@/lib/data/agreementDocs';

/**
 * Steps done outside the app, logged by Teton (no emails go out). The Word file (optional for "sent") is the body.
 * ?kind=sent: Teton's round was emailed directly · ?kind=received: the prospect's redlines came back by email.
 * Also ?doc=ID&name=file.docx&note=…&who=(sent to / received from)
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId, actor } = await teamActor(params.id);
    const q = new URL(req.url).searchParams;
    const data = new Uint8Array(await req.arrayBuffer());
    const file = data.byteLength ? { name: q.get('name') || 'agreement.docx', data } : null;
    const docId = Number(q.get('doc')) || null;
    if (q.get('kind') === 'received') {
      if (!file) throw Object.assign(new Error('Pick their redlined Word file'), { status: 400 });
      await logProspectRound(db, dealId, actor, file, docId, { from: q.get('who'), note: q.get('note') });
    } else if (q.get('kind') === 'sent') {
      await sendTetonRoundOutside(db, dealId, actor, docId, { file, note: q.get('note'), to: q.get('who') });
    } else throw Object.assign(new Error('Unknown step'), { status: 400 });
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (e) {
    return jsonError(e);
  }
}
