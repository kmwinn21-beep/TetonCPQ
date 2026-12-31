import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { startLibraryUpload } from '@/lib/data/libraryFiles';

/** Start uploading a recording (video or audio) to the library; its chunks and finish go as /api/library/upload's. */
export async function POST(req: Request) {
  try {
    const u = await requireApiUser();
    if (!allowed(u, 'library.add') && !allowed(u, 'library.edit')) requireAllowed(u, 'library.add');
    return NextResponse.json(await startLibraryUpload(await getDb(), { ...((await req.json()) as Record<string, unknown>), media: true }, u.id));
  } catch (e) {
    return jsonError(e);
  }
}
