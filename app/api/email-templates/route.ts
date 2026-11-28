import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { EMAILS, emailSettings } from '@/lib/email/registry';

/** Every email to prospects: what it is, its switch and saved wording (anyone signed in reads; admins edit). */
export async function GET() {
  try {
    const u = await requireApiUser();
    return NextResponse.json({ emails: EMAILS, settings: await emailSettings(await getDb()), canEdit: u.role === 'admin' }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}
