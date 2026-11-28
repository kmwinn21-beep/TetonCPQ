import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { saveEmailSetting } from '@/lib/email/registry';

/** Save an email's switch and wording: { enabled?, text? } (admins). */
export async function PUT(req: Request, { params }: { params: { key: string } }) {
  try {
    const u = await requireApiUser({ admin: true });
    const b = (await req.json()) as { enabled?: unknown; text?: unknown };
    return NextResponse.json(await saveEmailSetting(await getDb(), params.key, u.id, b));
  } catch (e) {
    return jsonError(e);
  }
}
