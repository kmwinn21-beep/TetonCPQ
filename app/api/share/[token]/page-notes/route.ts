import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { prospectFor } from '@/lib/resources/server';
import { pageNotesFor } from '@/lib/resources/videoAccess';

/** The rep's video and audio notes on the proposal's pages (and on the whole proposal). */
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l } = await prospectFor(params.token);
    return NextResponse.json({ notes: await pageNotesFor(db, l) }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}
