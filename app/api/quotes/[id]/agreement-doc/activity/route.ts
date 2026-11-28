import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { teamActor } from '@/lib/agreement/server';
import { agreementActivity } from '@/lib/data/agreementDocs';

/** Teton's Activity panel: the prospect's people (access, shared-link visits) and every agreement event. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId } = await teamActor(params.id);
    return NextResponse.json(await agreementActivity(db, dealId), { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}
