import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { requireAllowed } from '@/lib/auth/server';
import { linkNames, listVideos } from '@/lib/data/roomVideos';
import { saveToLibrary } from '@/lib/data/recordings';
import { repFor } from '@/lib/resources/server';

/** Save a note (or the room video) to the library: { sectionId, target, title, tags, shared }. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId, dealId, u } = await repFor(params.id, true);
    requireAllowed(u, 'library.add');
    const b = (await req.json()) as Record<string, unknown>;
    const recording = await saveToLibrary(db, quoteId, { sectionId: b.sectionId == null ? null : Number(b.sectionId), target: b.target == null ? null : String(b.target) }, b, u);
    return NextResponse.json({ recording, videos: await listVideos(db, dealId, { plays: true, names: await linkNames(db, dealId) }) });
  } catch (e) {
    return jsonError(e);
  }
}
