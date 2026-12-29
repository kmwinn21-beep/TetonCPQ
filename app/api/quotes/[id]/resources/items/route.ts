import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { addResource, reorderResources, type ResourceInput } from '@/lib/data/dealRooms';
import { repFor } from '@/lib/resources/server';
import { sendRoomDocEmails } from '@/lib/data/prospectMail';
import { baseUrlOf } from '@/lib/email/send';
import { allowed } from '@/lib/auth/permissions';
import { listResources } from '@/lib/data/dealRooms';
import { saveResourceToLibrary } from '@/lib/data/library';

/** Add a card. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId, dealId, u } = await repFor(params.id, true);
    const body = (await req.json()) as ResourceInput & { notify?: unknown; saveToLibrary?: unknown };
    let resource = await addResource(db, quoteId, body, u.id);
    // "Save to library" on the add form: a library item from the same address, linked to the card.
    let saved: number | null = null;
    if (body.saveToLibrary === true && allowed(u, 'library.add')) {
      saved = (await saveResourceToLibrary(db, quoteId, resource.id, { title: resource.title }, u.id)).id;
      resource = (await listResources(db, dealId)).find((x) => x.id === resource.id) ?? resource;
    }
    // A document added with "Tell people with the link": a short email to those already sent the link.
    const emailed = resource.kind === 'document' && body.notify === true ? await sendRoomDocEmails(db, quoteId, resource.title, baseUrlOf(req), u) : 0;
    return NextResponse.json({ resource, emailed, saved });
  } catch (e) {
    return jsonError(e);
  }
}

/** Reorder: { order: [{ sectionId, ids }] }. */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId } = await repFor(params.id, true);
    const { order } = (await req.json()) as { order?: unknown };
    return NextResponse.json({ resources: await reorderResources(db, quoteId, order) });
  } catch (e) {
    return jsonError(e);
  }
}
