import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { linkNames, listVideos, removeVideo, saveVideo } from '@/lib/data/roomVideos';
import { repFor } from '@/lib/resources/server';

/** The room video and section notes, with who played them. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId } = await repFor(params.id);
    return NextResponse.json({ videos: await listVideos(db, dealId, { plays: true, names: await linkNames(db, dealId) }) });
  } catch (e) {
    return jsonError(e);
  }
}

/** Add or change one: { sectionId (null: the room video), fileId?, kind?, title?, seconds?, settings? }. */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId, dealId, u } = await repFor(params.id, true);
    const b = (await req.json()) as Record<string, unknown>;
    await saveVideo(db, quoteId, { ...b, sectionId: b.sectionId == null ? null : Number(b.sectionId) }, u.id);
    return NextResponse.json({ videos: await listVideos(db, dealId, { plays: true, names: await linkNames(db, dealId) }) });
  } catch (e) {
    return jsonError(e);
  }
}

/** Take one away: ?section=<id>, or none for the room video. */
export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId, dealId } = await repFor(params.id, true);
    const s = new URL(req.url).searchParams.get('section');
    await removeVideo(db, quoteId, s ? Number(s) : null);
    return NextResponse.json({ videos: await listVideos(db, dealId, { plays: true, names: await linkNames(db, dealId) }) });
  } catch (e) {
    return jsonError(e);
  }
}
