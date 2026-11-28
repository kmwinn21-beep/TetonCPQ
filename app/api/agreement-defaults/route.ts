import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { defaultDocs, saveDefaultDocs } from '@/lib/data/agreementDocs';

/** The documents a new deal's agreement starts with (anyone signed in reads; admins change). */
export async function GET() {
  try {
    await requireApiUser();
    return NextResponse.json({ docs: await defaultDocs(await getDb()) });
  } catch (e) {
    return jsonError(e);
  }
}

export async function PUT(req: Request) {
  try {
    const u = await requireApiUser({ admin: true });
    const b = (await req.json()) as { docs?: unknown };
    return NextResponse.json({ docs: await saveDefaultDocs(await getDb(), u.id, b.docs) });
  } catch (e) {
    return jsonError(e);
  }
}
