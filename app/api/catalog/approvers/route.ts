import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { setApprovalRoles } from '@/lib/data/thresholds';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';

/** Approval thresholds editors: save the approval roles and who fills them ({ roles: [{ id?, name, userIds }] }). */
export async function PUT(req: Request) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'pricebook.guardrails');
    const b = (await req.json()) as { roles?: unknown };
    return NextResponse.json({ roles: await setApprovalRoles(await getDb(), b.roles, user.id) });
  } catch (e) {
    return jsonError(e);
  }
}
