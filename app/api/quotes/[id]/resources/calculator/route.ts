import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { repFor } from '@/lib/resources/server';
import { updateResource } from '@/lib/data/dealRooms';
import { calcAddBlocker, calcChoice, calcCommunities, calcProducts, calcUsage } from '@/lib/data/roiCalc';

/** The ROI calculator for the team: who opened it and their numbers, and whether one can be added. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId } = await repFor(params.id);
    const [usage, addBlocker, communities, products, choice] = await Promise.all([calcUsage(db, quoteId), calcAddBlocker(db, quoteId), calcCommunities(db, quoteId), calcProducts(db, quoteId), calcChoice(db, quoteId)]);
    return NextResponse.json({ usage, addBlocker, communities, products, choice }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** From the ROI preview: the communities and products the calculator starts with (its card's Settings). */
export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId, dealId } = await repFor(params.id, true);
    const body = (await req.json().catch(() => ({}))) as { comms?: unknown; out?: unknown };
    const card = await db.execute({ sql: "SELECT id FROM deal_resources WHERE deal_id = ? AND kind = 'calculator' AND deleted_at IS NULL", args: [dealId] });
    if (!card.rows.length) return NextResponse.json({ error: 'There’s no ROI calculator in the deal room yet' }, { status: 404 });
    await updateResource(db, quoteId, Number(card.rows[0].id), { calc: { comms: Array.isArray(body.comms) ? body.comms : [], prodOut: Array.isArray(body.out) ? body.out : [] } });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
