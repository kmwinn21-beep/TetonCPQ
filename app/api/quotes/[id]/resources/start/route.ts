import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { repFor } from '@/lib/resources/server';
import { accessForQuote } from '@/lib/data/access';
import { dealOfQuote, getRoom, listResources } from '@/lib/data/dealRooms';
import { applyTemplate, copyRoom, listTemplates, mentionCount, patchBuiltFrom, roomSources, startBlank, type CopyInput } from '@/lib/data/roomTemplates';

/**
 * How to start this deal's room: the templates and the other deals' rooms to copy. ?from=<quote id>: that deal's room
 * (settings and cards) to preview before copying.
 */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const { u, db, quoteId, customer } = await repFor(params.id);
    const from = Number(new URL(req.url).searchParams.get('from'));
    if (from) {
      await accessForQuote(db, from, u);
      const d = await dealOfQuote(db, from);
      const resources = (await listResources(db, d.dealId)).map(({ libraryItemId, ...r }) => ({ ...r, fromLibrary: !!libraryItemId }));
      return NextResponse.json({ customer: d.customer, settings: await getRoom(db, d.dealId, d.ownerId), resources, mentions: mentionCount(resources, d.customer), target: customer }, { headers: { 'cache-control': 'no-store' } });
    }
    return NextResponse.json({ templates: await listTemplates(db, u), sources: await roomSources(db, quoteId), me: u.id }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Start the room (each with style?): { from: 'template', templateId } | { from: 'deal', fromQuoteId, cardIds, sections, team, cardSettings, novelty } | { from: 'blank' }. Replaces its cards. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { u, db, quoteId } = await repFor(params.id, true);
    const body = (await req.json()) as CopyInput & { from?: unknown; templateId?: unknown };
    // style: 'website' | 'classic' (a template's or the other room's own when left out; blank: website).
    if (body.from === 'template') return NextResponse.json(await applyTemplate(db, quoteId, Number(body.templateId), u, body.style));
    if (body.from === 'deal') {
      await accessForQuote(db, Number(body.fromQuoteId), u);
      return NextResponse.json(await copyRoom(db, quoteId, body, u));
    }
    if (body.from === 'blank') {
      await startBlank(db, quoteId, body.style);
      return NextResponse.json({ cards: 0 });
    }
    throw Object.assign(new Error('Pick how to start'), { status: 400 });
  } catch (e) {
    return jsonError(e);
  }
}

/** The "finish setting up" list: { noteChecked } or { dismissed }. */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId } = await repFor(params.id, true);
    return NextResponse.json({ builtFrom: await patchBuiltFrom(db, quoteId, await req.json()) });
  } catch (e) {
    return jsonError(e);
  }
}
