import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { idParam, jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { accessForQuote, need } from '@/lib/data/access';
import { baseUrlOf } from '@/lib/email/send';
import { catchUpPreview, moveLinkTo } from '@/lib/data/linkCatchUp';

/** Before Save version: whether the shared link shows an older version, and what moving it would change. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const u = await requireApiUser();
    const db = await getDb();
    const q = idParam(params.id);
    const a = await accessForQuote(db, q, u);
    // Only someone who may change the link is asked.
    if (!a.share) return NextResponse.json({ ask: false });
    return NextResponse.json(await catchUpPreview(db, q), { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Move the link to a saved version: { versionId, notify?, figures? } (Undo moves it back). */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const u = await requireApiUser();
    const db = await getDb();
    const q = idParam(params.id);
    need(await accessForQuote(db, q, u), 'share');
    const b = (await req.json().catch(() => ({}))) as { versionId?: unknown; notify?: unknown; figures?: unknown };
    const figures = Array.isArray(b.figures)
      ? b.figures.flatMap((f) => (f && typeof f === 'object' && typeof (f as { label?: unknown }).label === 'string' ? [{ label: String((f as { label: string }).label).slice(0, 80), was: String((f as { was?: unknown }).was ?? '').slice(0, 40), now: String((f as { now?: unknown }).now ?? '').slice(0, 40) }] : []))
      : [];
    const r = await moveLinkTo(db, q, Number(b.versionId), { notify: b.notify === true, baseUrl: baseUrlOf(req), rep: { name: u.name, email: u.email }, figures });
    return NextResponse.json(r);
  } catch (e) {
    return jsonError(e);
  }
}
