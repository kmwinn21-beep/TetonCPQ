import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { completeUpload } from '@/lib/data/storedFiles';
import { prospectFor } from '@/lib/resources/server';
import { fileSig } from '@/lib/data/proposalRequests';

export async function POST(req: Request, { params }: { params: { token: string; fid: string } }) {
  try {
    const { db, l } = await prospectFor(params.token);
    const id = Number(params.fid);
    const sig = fileSig(l.id, id);
    if (new URL(req.url).searchParams.get('s') !== sig) return NextResponse.json({ error: 'Upload not found' }, { status: 404 });
    return NextResponse.json({ file: { ...(await completeUpload(db, l.dealId, id)), sig } });
  } catch (e) {
    return jsonError(e);
  }
}
