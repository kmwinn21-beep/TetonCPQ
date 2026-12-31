import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { createRecording, listRecordings } from '@/lib/data/recordings';

/** Library › Recordings: the team's and this person's own, and whether they may add one. */
export async function GET() {
  try {
    const u = await requireApiUser();
    return NextResponse.json({ recordings: await listRecordings(await getDb(), u), canAdd: allowed(u, 'library.add'), me: u.id }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Record (or upload) one straight into the library: { fileId (an uploaded library file), seconds, kind, title, tags, shared }. */
export async function POST(req: Request) {
  try {
    const u = await requireApiUser();
    requireAllowed(u, 'library.add');
    return NextResponse.json({ recording: await createRecording(await getDb(), (await req.json()) as Record<string, unknown>, u) });
  } catch (e) {
    return jsonError(e);
  }
}
