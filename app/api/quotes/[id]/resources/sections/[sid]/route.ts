import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { repFor } from '@/lib/resources/server';
import { deleteSection, updateSection } from '@/lib/data/roomSite';

/** Change a section: { title?, hidden?, body?, pageId? }. Returns the room's sections. */
export async function PATCH(req: Request, { params }: { params: { id: string; sid: string } }) {
  try {
    const { db, quoteId } = await repFor(params.id, true);
    return NextResponse.json({ roomSections: await updateSection(db, quoteId, Number(params.sid), await req.json()) });
  } catch (e) {
    return jsonError(e);
  }
}

export async function DELETE(_req: Request, { params }: { params: { id: string; sid: string } }) {
  try {
    const { db, quoteId } = await repFor(params.id, true);
    return NextResponse.json({ roomSections: await deleteSection(db, quoteId, Number(params.sid)) });
  } catch (e) {
    return jsonError(e);
  }
}
