import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { repFor } from '@/lib/resources/server';
import { insertSection, reorderSections } from '@/lib/data/roomSite';
import { addFromLibrary, addSaved, copySectionsFrom } from '@/lib/data/savedSections';

/**
 * A website room: add sections at { pageId, after? }. A new one ({ type, title?, body?, hidden? }), a saved section
 * ({ savedId }), a library item ({ libraryItemId }) or sections of another deal's room ({ fromQuoteId, keys }). The
 * last three can add cards too. Returns the room's sections and the new ones' ids.
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId, u } = await repFor(params.id, true);
    const b = (await req.json()) as Record<string, unknown>;
    const place = { pageId: b.pageId, after: b.after };
    if (b.savedId != null) {
      const r = await addSaved(db, quoteId, Number(b.savedId), place, u);
      return NextResponse.json({ roomSections: r.sections, ids: [r.id] });
    }
    if (b.libraryItemId != null) {
      const r = await addFromLibrary(db, quoteId, Number(b.libraryItemId), place, u.id);
      return NextResponse.json({ roomSections: r.sections, ids: [r.id] });
    }
    if (b.fromQuoteId != null) {
      const r = await copySectionsFrom(db, quoteId, { ...place, fromQuoteId: b.fromQuoteId, keys: b.keys }, u);
      return NextResponse.json({ roomSections: r.sections, ids: r.ids });
    }
    const r = await insertSection(db, quoteId, b, u.id);
    return NextResponse.json({ roomSections: r.sections, ids: [r.id] });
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
