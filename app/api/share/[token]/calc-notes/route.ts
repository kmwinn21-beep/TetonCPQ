import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { prospectFor } from '@/lib/resources/server';
import { calcNotesFor } from '@/lib/resources/videoAccess';

/** The rep's video and audio notes on the ROI calculator (the whole calculator, its sections and its lines). */
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    return NextResponse.json({ notes: await calcNotesFor(db, l, who) }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}
