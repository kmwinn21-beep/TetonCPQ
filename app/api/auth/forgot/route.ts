import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { normalizeEmail } from '@/lib/data/users';
import { recordFailure, tooManyAttempts } from '@/lib/auth/server';
import { sendLink } from '@/lib/auth/invites';
import type { User } from '@/lib/auth/roles';

const SENT = { ok: true, message: 'If that email has an account, we sent a link to choose a new password.' };

/** Public: email a password reset link. Always the same answer, so it never says whether an email has an account. */
export async function POST(req: Request) {
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local';
  try {
    const { email } = (await req.json()) as { email?: string };
    const addr = normalizeEmail(String(email ?? ''));
    const key = `forgot|${ip}`;
    // Every request counts, so the form can't be used to flood someone's inbox.
    if (tooManyAttempts(key) || tooManyAttempts(`forgot|${addr}`)) return NextResponse.json(SENT);
    recordFailure(key);
    recordFailure(`forgot|${addr}`);
    const db = await getDb();
    const r = await db.execute({ sql: 'SELECT id, email, name, COALESCE(role_key, role) AS role, active, created_at FROM users WHERE email = ? AND active = 1 AND password_hash IS NOT NULL', args: [addr] });
    const row = r.rows[0];
    if (row) {
      const user: User = { id: Number(row.id), email: String(row.email), name: String(row.name), role: String(row.role), active: true, createdAt: String(row.created_at) };
      await sendLink(db, req, user, 'reset', null);
    }
  } catch (e) {
    console.error('[forgot password]', e);
  }
  return NextResponse.json(SENT);
}
