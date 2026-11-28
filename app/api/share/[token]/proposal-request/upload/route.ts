import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { startUpload } from '@/lib/data/storedFiles';
import { prospectFor } from '@/lib/resources/server';
import { fileSig, FLOOR_PLAN_TYPES } from '@/lib/data/proposalRequests';

/** A floor plan for "Request a proposal": start the upload (kept with the request, not the deal's floor plans). */
export async function POST(req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    if (who.team) return NextResponse.json({ error: 'You’re viewing as the Teton team.' }, { status: 403 });
    const plan = await startUpload(db, l.dealId, (await req.json()) as Record<string, unknown>, null, FLOOR_PLAN_TYPES);
    return NextResponse.json({ ...plan, sig: fileSig(l.id, plan.id) });
  } catch (e) {
    return jsonError(e);
  }
}
