import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { redeemToken } from '@/lib/data/userTokens';
import { notifyInviteAccepted } from '@/lib/data/teamNotices';
import { clearFailures, recordFailure, tooManyAttempts } from '@/lib/auth/server';
import { sessionCookie, signSession } from '@/lib/auth/session';

const ipKey = (req: Request) => `link|${req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'local'}`;
const EXPIRED = { error: 'This link has expired' };

/**
 * Public: use a one-time link (invite or password reset): set the password, then sign them in. Every dead link (used,
 * cancelled, expired, unknown) gets the same answer. Failures are rate-limited per IP.
 */
export async function POST(req: Request) {
  try {
    const key = ipKey(req);
    if (tooManyAttempts(key)) return NextResponse.json({ error: 'Too many attempts. Try again in 15 minutes.' }, { status: 429 });
    const b = (await req.json()) as { token?: string; password?: string; name?: string };
    const db = await getDb();
    let used;
    try {
      used = await redeemToken(db, b.token, { password: b.password, name: b.name });
    } catch (e) {
      if (e && typeof e === 'object' && 'status' in e && e.status === 410) {
        recordFailure(key);
        return NextResponse.json(EXPIRED, { status: 410 });
      }
      throw e;
    }
    clearFailures(key);
    if (used.link.purpose === 'invite' && used.link.sentById) await notifyInviteAccepted(db, used.link.sentById, used.user.id);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(sessionCookie(await signSession({ uid: used.user.id, role: used.user.role })));
    return res;
  } catch (e) {
    return jsonError(e);
  }
}
