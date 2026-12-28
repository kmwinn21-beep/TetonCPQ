import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { repFor } from '@/lib/resources/server';
import { addSection, reorderSections } from '@/lib/data/roomSite';

/** A website room: add a section ({ pageId, type, title?, body?, after? }). Returns the room's sections. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId, u } = await repFor(params.id, true);
    return NextResponse.json({ roomSections: await addSection(db, quoteId, await req.json(), u.id) });
  } catch (e) {
    return jsonError(e);
  }
}

/** A page's sections in a new order: { pageId, ids }. */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId } = await repFor(params.id, true);
    const b = (await req.json()) as { pageId?: unknown; ids?: unknown };
    return NextResponse.json({ roomSections: await reorderSections(db, quoteId, b.pageId, b.ids) });
  } catch (e) {
    return jsonError(e);
  }
}
