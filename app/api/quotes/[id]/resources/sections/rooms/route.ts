import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { repFor } from '@/lib/resources/server';
import { otherRooms } from '@/lib/data/savedSections';

/** Other deals' rooms and their sections, to copy from. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId } = await repFor(params.id, true);
    return NextResponse.json({ rooms: await otherRooms(db, quoteId) }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}
