import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { idParam, jsonError } from '@/lib/db/server';
import { getDraftInputs, getQuoteEditor, saveDraft } from '@/lib/data/quotes';
import { syncLive } from '@/lib/data/liveSync';
import { requireApiUser } from '@/lib/auth/server';
import { accessForQuote, needDraftEdit } from '@/lib/data/access';

export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireApiUser();
    // `tab`: this browser tab (its own saves never conflict); `force`: keep this tab's version over a newer one.
    const { draft, baseUpdatedAt, tab, force } = await req.json();
    const db = await getDb();
    const quoteId = idParam(params.id);
    // Edit Inputs may change anything; Edit Scope only room types.
    needDraftEdit(await accessForQuote(db, quoteId, user), await getDraftInputs(db, quoteId), draft);
    const saved = await saveDraft(db, quoteId, draft, force ? null : baseUpdatedAt ?? null, tab ?? null);
    // Names, wording, timeline and ROI assumptions save themselves into the active version (lib/data/liveSync).
    const live = await syncLive(db, quoteId, user.id);
    // A version made automatically: the editor's version list (and the draft's number) moved on.
    const editor = live?.kind === 'auto' ? await getQuoteEditor(db, quoteId) : null;
    return NextResponse.json({ ...saved, live, editor });
  } catch (e) {
    return jsonError(e);
  }
}
