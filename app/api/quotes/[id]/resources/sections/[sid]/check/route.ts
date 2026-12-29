import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { repFor } from '@/lib/resources/server';
import { setPlanCheck } from '@/lib/data/roomFacts';

/** Check a plan step off, or back on: { stepId, done }. Returns the plan's checks. */
export async function PUT(req: Request, { params }: { params: { id: string; sid: string } }) {
  try {
    const { db, u, dealId } = await repFor(params.id, true);
    const b = (await req.json().catch(() => ({}))) as { stepId?: unknown; done?: unknown };
    return NextResponse.json({ checks: await setPlanCheck(db, dealId, Number(params.sid), b.stepId, b.done === true, { name: u.name, email: u.email, userId: u.id }) });
  } catch (e) {
    return jsonError(e);
  }
}
