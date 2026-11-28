import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { teamActor, uploadedDocx } from '@/lib/agreement/server';
import { uploadTetonRound } from '@/lib/data/agreementDocs';

/** Upload Teton's round: the Word file as the body, ?name=…&note=…&doc=ID */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId, actor } = await teamActor(params.id);
    const f = await uploadedDocx(req);
    const q = new URL(req.url).searchParams;
    const r = await uploadTetonRound(db, dealId, actor, f, q.get('note'), Number(q.get('doc')) || null);
    return NextResponse.json(r, { status: 201 });
  } catch (e) {
    return jsonError(e);
  }
}
