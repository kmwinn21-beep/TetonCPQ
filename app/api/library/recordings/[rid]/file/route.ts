import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { idParam, jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { fileResponse } from '@/lib/data/storedFiles';
import { readLibraryFile } from '@/lib/data/libraryFiles';
import { recordingFileId, replaceRecording } from '@/lib/data/recordings';

/** Play it (the library and the "From library" picker). */
export async function GET(req: Request, { params }: { params: { rid: string } }) {
  try {
    const u = await requireApiUser();
    const db = await getDb();
    return fileResponse(await readLibraryFile(db, await recordingFileId(db, idParam(params.rid), u)), req, false);
  } catch (e) {
    return jsonError(e, 404);
  }
}

/** A new file for it, in every room that uses it: { fileId (an uploaded library file), seconds }. */
export async function PUT(req: Request, { params }: { params: { rid: string } }) {
  try {
    const u = await requireApiUser();
    return NextResponse.json({ recording: await replaceRecording(await getDb(), idParam(params.rid), (await req.json()) as Record<string, unknown>, u) });
  } catch (e) {
    return jsonError(e);
  }
}
