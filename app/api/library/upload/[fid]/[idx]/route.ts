import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { putLibraryChunk } from '@/lib/data/libraryFiles';

export async function PUT(req: Request, { params }: { params: { fid: string; idx: string } }) {
  try {
    await requireApiUser();
    await putLibraryChunk(await getDb(), Number(params.fid), Number(params.idx), new Uint8Array(await req.arrayBuffer()));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
