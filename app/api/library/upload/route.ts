import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { startLibraryUpload } from '@/lib/data/libraryFiles';

/** Start a library upload (to R2, or in chunks to the database). */
export async function POST(req: Request) {
  try {
    const u = await requireApiUser();
    if (!allowed(u, 'library.add') && !allowed(u, 'library.edit')) requireAllowed(u, 'library.add');
    return NextResponse.json(await startLibraryUpload(await getDb(), (await req.json()) as Record<string, unknown>, u.id));
  } catch (e) {
    return jsonError(e);
  }
}
