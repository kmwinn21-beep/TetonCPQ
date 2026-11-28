import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { requireAllowed } from '@/lib/auth/server';
import { repFor } from '@/lib/resources/server';
import { listResources } from '@/lib/data/dealRooms';
import { addItemsToDeal, duplicateOf, getItem, linkResource, saveResourceToLibrary, type ItemInput } from '@/lib/data/library';

/** ?resource=: the library item that card duplicates (same file or address), if any. */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId } = await repFor(params.id, true);
    const rid = Number(new URL(req.url).searchParams.get('resource'));
    return NextResponse.json({ duplicate: await duplicateOf(db, quoteId, rid) }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/**
 * The deal room and the library: add items as cards (`add`: ids, sectionId), save a card to the library (`save`), or
 * link a card to an item already there (`link`). Returns the room's cards.
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId, dealId, u } = await repFor(params.id, true);
    const b = (await req.json()) as { action?: string; ids?: unknown; sectionId?: unknown; resourceId?: number; itemId?: number } & ItemInput;
    let result: Record<string, unknown> = {};
    if (b.action === 'add') result = await addItemsToDeal(db, quoteId, b.ids, b.sectionId, u.id);
    else if (b.action === 'save') {
      requireAllowed(u, 'library.add');
      result = { item: await saveResourceToLibrary(db, quoteId, Number(b.resourceId), b, u.id) };
    } else if (b.action === 'link') {
      await linkResource(db, quoteId, Number(b.resourceId), Number(b.itemId));
      result = { item: await getItem(db, Number(b.itemId)) };
    } else throw Object.assign(new Error('Unknown action'), { status: 400 });
    return NextResponse.json({ ...result, resources: await listResources(db, dealId) });
  } catch (e) {
    return jsonError(e);
  }
}
