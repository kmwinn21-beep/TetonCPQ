import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { completeLibraryUpload } from '@/lib/data/libraryFiles';

export async function POST(_req: Request, { params }: { params: { fid: string } }) {
  try {
    await requireApiUser();
    return NextResponse.json({ file: await completeLibraryUpload(await getDb(), Number(params.fid)) });
  } catch (e) {
    return jsonError(e);
  }
}
