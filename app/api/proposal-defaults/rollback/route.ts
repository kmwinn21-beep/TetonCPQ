import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { rollbackDefaults } from '@/lib/data/proposalDefaults';

/** Publish an earlier revision again ({ rev }; 0: the built-in wording). */
export async function POST(req: Request) {
  try {
    const u = await requireApiUser();
    requireAllowed(u, 'templates.defaults');
    const body = (await req.json().catch(() => ({}))) as { rev?: unknown };
    const rev = Number(body.rev);
    if (!Number.isInteger(rev) || rev < 0) throw Object.assign(new Error('Pick a revision'), { status: 400 });
    return NextResponse.json({ rev: await rollbackDefaults(await getDb(), rev, u.id) });
  } catch (e) {
    return jsonError(e);
  }
}
