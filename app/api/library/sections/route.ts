import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { listSaved } from '@/lib/data/savedSections';

/** Saved sections this person can use (?archived=1: retired ones). */
export async function GET(req: Request) {
  try {
    const u = await requireApiUser();
    const archived = new URL(req.url).searchParams.get('archived') === '1';
    return NextResponse.json({ saved: await listSaved(await getDb(), u, { archived }) }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}
