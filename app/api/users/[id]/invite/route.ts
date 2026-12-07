import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { idParam, jsonError } from '@/lib/db/server';
import { getUser } from '@/lib/data/users';
import { awaitingSetup, cancelInvites, teamUser } from '@/lib/data/userTokens';
import { requireApiUser } from '@/lib/auth/server';
import { sendLink } from '@/lib/auth/invites';

async function invitee(id: number) {
  const db = await getDb();
  const user = await getUser(db, id);
  if (!user) throw Object.assign(new Error('User not found'), { status: 404 });
  if (!(await awaitingSetup(db, id))) throw Object.assign(new Error('They’ve already set up their account'), { status: 409 });
  return { db, user };
}

/**
 * Admin: a new invite link (the earlier one stops working). Emailed by default; `{ copy: true }` returns the link
 * instead, for when email is slow or blocked. Switches the account on if it was off.
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const actor = await requireApiUser({ admin: true });
    const { db, user } = await invitee(idParam(params.id));
    const b = (await req.json().catch(() => ({}))) as { copy?: boolean };
    if (!user.active) await db.execute({ sql: 'UPDATE users SET active = 1 WHERE id = ?', args: [user.id] });
    const { url } = await sendLink(db, req, { ...user, active: true }, 'invite', actor, { email: !b.copy });
    return NextResponse.json({ user: await teamUser(db, user.id), ...(b.copy ? { url } : {}) });
  } catch (e) {
    return jsonError(e);
  }
}

/** Admin: cancel the invite. The link stops working and the account is switched off (it can be invited again). */
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    await requireApiUser({ admin: true });
    const { db, user } = await invitee(idParam(params.id));
    await cancelInvites(db, user.id);
    await db.execute({ sql: 'UPDATE users SET active = 0 WHERE id = ?', args: [user.id] });
    return NextResponse.json({ user: await teamUser(db, user.id) });
  } catch (e) {
    return jsonError(e);
  }
}
