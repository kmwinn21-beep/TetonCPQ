import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { createUser, type Role } from '@/lib/data/users';
import { listTeam, teamUser } from '@/lib/data/userTokens';
import { requireApiUser } from '@/lib/auth/server';
import { sendLink } from '@/lib/auth/invites';

export async function GET() {
  try {
    await requireApiUser({ admin: true });
    return NextResponse.json(await listTeam(await getDb()));
  } catch (e) {
    return jsonError(e);
  }
}

/**
 * Admin: add someone. Without a password they get an invite email with a one-time link to set one; with a password
 * (the fallback for when email isn't set up) the account works right away.
 */
export async function POST(req: Request) {
  try {
    const actor = await requireApiUser({ admin: true });
    const b = (await req.json()) as { email?: string; name?: string; role?: Role; password?: string };
    const db = await getDb();
    const password = typeof b.password === 'string' && b.password !== '' ? b.password : null;
    const user = await createUser(db, { email: b.email ?? '', name: b.name ?? '', role: b.role ?? 'rep', password });
    if (!password) await sendLink(db, req, user, 'invite', actor);
    return NextResponse.json(await teamUser(db, user.id), { status: 201 });
  } catch (e) {
    return jsonError(e);
  }
}
