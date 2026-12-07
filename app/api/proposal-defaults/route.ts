import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { allowed } from '@/lib/auth/permissions';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { defaultsHistory, getDefaultsDraft, saveDefaultsDraft } from '@/lib/data/proposalDefaults';

/** Templates → Default text: the draft, the published defaults, history, and whether this person may change them. */
export async function GET() {
  try {
    const u = await requireApiUser();
    const db = await getDb();
    return NextResponse.json({ ...(await getDefaultsDraft(db)), history: await defaultsHistory(db), canEdit: allowed(u, 'templates.defaults') }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/**
 * Change the draft: { edits, layout } (from the proposal editor: wording and the new-deal layout) and/or
 * { pages, blocks, categories } (names and categories) and/or { elements } (element starters). Omitted parts are kept.
 */
export async function PATCH(req: Request) {
  try {
    const u = await requireApiUser();
    requireAllowed(u, 'templates.defaults');
    const body = (await req.json()) as Record<string, unknown>;
    const patch: Record<string, unknown> = {};
    if (body.edits !== undefined) patch.text = body.edits;
    for (const k of ['layout', 'pages', 'blocks', 'categories', 'elements']) if (body[k] !== undefined) patch[k] = body[k];
    const d = await saveDefaultsDraft(await getDb(), patch, u.id);
    return NextResponse.json({ changes: d.changes, defaults: d.defaults });
  } catch (e) {
    return jsonError(e);
  }
}
