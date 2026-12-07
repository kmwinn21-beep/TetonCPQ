import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { addResource, reorderResources, type ResourceInput } from '@/lib/data/dealRooms';
import { repFor } from '@/lib/resources/server';
import { sendRoomDocEmails } from '@/lib/data/prospectMail';
import { baseUrlOf } from '@/lib/email/send';

/** Add a card. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId, u } = await repFor(params.id, true);
    const body = (await req.json()) as ResourceInput & { notify?: unknown };
    const resource = await addResource(db, quoteId, body, u.id);
    // A document added with "Tell people with the link": a short email to those already sent the link.
    const emailed = resource.kind === 'document' && body.notify === true ? await sendRoomDocEmails(db, quoteId, resource.title, baseUrlOf(req), u) : 0;
    return NextResponse.json({ resource, emailed });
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
