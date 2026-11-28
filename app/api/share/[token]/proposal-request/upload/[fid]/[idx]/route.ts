import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { putChunk } from '@/lib/data/storedFiles';
import { prospectFor } from '@/lib/resources/server';
import { fileSig } from '@/lib/data/proposalRequests';

/** One chunk of a floor plan (only uploads this link started: the start reply's signature). */
export async function PUT(req: Request, { params }: { params: { token: string; fid: string; idx: string } }) {
  try {
    const { db, l } = await prospectFor(params.token);
    if (new URL(req.url).searchParams.get('s') !== fileSig(l.id, Number(params.fid))) return NextResponse.json({ error: 'Upload not found' }, { status: 404 });
    await putChunk(db, l.dealId, Number(params.fid), Number(params.idx), new Uint8Array(await req.arrayBuffer()));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
