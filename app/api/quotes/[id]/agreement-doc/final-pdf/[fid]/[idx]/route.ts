import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { putChunk } from '@/lib/data/storedFiles';
import { finalPdfActor } from '@/lib/agreement/server';

export async function PUT(req: Request, { params }: { params: { id: string; fid: string; idx: string } }) {
  try {
    const { db, dealId } = await finalPdfActor(params.id);
    await putChunk(db, dealId, Number(params.fid), Number(params.idx), new Uint8Array(await req.arrayBuffer()));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
