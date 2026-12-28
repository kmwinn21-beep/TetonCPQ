import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { repFor } from '@/lib/resources/server';
import { saveSection } from '@/lib/data/savedSections';

/** Saves a copy of this section, with its cards, to Library › Saved sections: { name?, shared? }. */
export async function POST(req: Request, { params }: { params: { id: string; sid: string } }) {
  try {
    const { db, quoteId, u } = await repFor(params.id, true);
    return NextResponse.json({ saved: await saveSection(db, quoteId, Number(params.sid), await req.json(), u) });
  } catch (e) {
    return jsonError(e);
  }
}
