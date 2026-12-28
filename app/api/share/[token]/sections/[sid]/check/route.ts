import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { prospectFor } from '@/lib/resources/server';
import { prospectAccess } from '@/lib/data/agreementDocs';
import { setPlanCheck } from '@/lib/data/roomFacts';

/** Anyone on the link checks a plan step off, or back on: { stepId, done }. Returns the plan's checks. */
export async function PUT(req: Request, { params }: { params: { token: string; sid: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    if (!who.team && !(await prospectAccess(db, l.dealId, who.email)).showResources) return NextResponse.json({ error: 'The deal room isn’t shared with you' }, { status: 403 });
    const b = (await req.json().catch(() => ({}))) as { stepId?: unknown; done?: unknown };
    const name = who.name || l.people.find((p) => p.email === who.email.toLowerCase())?.name || l.team.find((t) => t.email === who.email.toLowerCase())?.name || who.email;
    return NextResponse.json({ checks: await setPlanCheck(db, l.dealId, Number(params.sid), b.stepId, b.done === true, { name, email: who.email }, { notify: who.team ? null : l.ownerId }) });
  } catch (e) {
    return jsonError(e);
  }
}
