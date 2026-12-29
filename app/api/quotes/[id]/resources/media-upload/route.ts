import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { startUpload } from '@/lib/data/storedFiles';
import { MEDIA_TYPES } from '@/lib/resources/roomVideo';
import { repFor } from '@/lib/resources/server';

/** Start uploading a recording or a video/audio file for the room video or a section note (then as /upload). */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId, u } = await repFor(params.id, true);
    const b = (await req.json()) as { name?: unknown; mime?: unknown; size?: unknown };
    // A recording's type can carry its codecs ("video/webm;codecs=vp9").
    const mime = String(b.mime ?? '').split(';')[0].trim().toLowerCase();
    if (!MEDIA_TYPES.test(mime)) throw Object.assign(new Error('Use a video or audio file (MP4, MOV, WebM, M4A, MP3)'), { status: 400 });
    return NextResponse.json(await startUpload(db, dealId, { ...b, mime }, u.id, MEDIA_TYPES));
  } catch (e) {
    return jsonError(e);
  }
}
