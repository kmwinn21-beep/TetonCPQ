import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { discardDefaultsDraft } from '@/lib/data/proposalDefaults';

/** Throw away the unpublished changes. */
export async function POST() {
  try {
    const u = await requireApiUser();
    requireAllowed(u, 'templates.defaults');
    await discardDefaultsDraft(await getDb());
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}
