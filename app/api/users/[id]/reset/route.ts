import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { idParam, jsonError } from '@/lib/db/server';
import { getUser } from '@/lib/data/users';
import { requireApiUser } from '@/lib/auth/server';
import { sendLink } from '@/lib/auth/invites';

/** Admin: email someone a link to choose a new password (their current one keeps working until they do). */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const actor = await requireApiUser({ admin: true });
    const db = await getDb();
    const user = await getUser(db, idParam(params.id));
    if (!user) throw Object.assign(new Error('User not found'), { status: 404 });
    if (!user.active) throw new Error('Switch them on first');
    await sendLink(db, req, user, 'reset', actor);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
