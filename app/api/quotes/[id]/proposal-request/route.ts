import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { need } from '@/lib/data/access';
import { repFor } from '@/lib/resources/server';
import { dealProposalRequest, proposalRequestAction } from '@/lib/data/proposalRequests';

/** Where the deal's "Request a proposal" stands: waiting (and for how long), snoozed, or done. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId } = await repFor(params.id);
    return NextResponse.json(await dealProposalRequest(db, dealId), { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Mark the proposal sent, undo that, or snooze the banner for a day (people who can edit the inputs). */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId, a, u } = await repFor(params.id);
    need(a, 'inputs');
    const { action } = (await req.json()) as { action?: string };
    if (action !== 'sent' && action !== 'undo' && action !== 'snooze') throw Object.assign(new Error('Unknown action'), { status: 400 });
    await proposalRequestAction(db, dealId, u.id, action);
    return NextResponse.json(await dealProposalRequest(db, dealId));
  } catch (e) {
    return jsonError(e);
  }
}
