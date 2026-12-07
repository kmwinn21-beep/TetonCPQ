import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { repFor } from '@/lib/resources/server';
import { getDb } from '@/lib/db/client';
import { requireApiUser } from '@/lib/auth/server';
import { listTemplates, saveAsTemplate, type SaveInput } from '@/lib/data/roomTemplates';

/** Deal room templates this person can use (the team's and their own). ?archived=1: retired ones. */
export async function GET(req: Request) {
  try {
    const u = await requireApiUser();
    const archived = new URL(req.url).searchParams.get('archived') === '1';
    return NextResponse.json({ templates: await listTemplates(await getDb(), u, { archived }), me: u.id, admin: u.role === 'admin' }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Save a deal's room as a template: { quoteId, name, description, shared, keepTeam, novelty, cardIds }. */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as SaveInput & { quoteId?: unknown };
    const { u, db, quoteId } = await repFor(String(body.quoteId ?? ''));
    return NextResponse.json({ template: await saveAsTemplate(db, quoteId, body, u) });
  } catch (e) {
    return jsonError(e);
  }
}
