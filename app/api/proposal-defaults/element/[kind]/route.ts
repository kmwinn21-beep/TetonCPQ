import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { getDefaultsDraft, saveDefaultsDraft } from '@/lib/data/proposalDefaults';
import { isBuiltIn, STARTER_KINDS, starterFromPage, type StarterKind } from '@/lib/proposal/elementDefaults';
import { sanitizeEdits } from '@/lib/proposal/text';
import type { ProposalLayout } from '@/lib/proposal/layout';

const kindOf = (k: string): StarterKind => {
  if (!(STARTER_KINDS as readonly string[]).includes(k)) throw Object.assign(new Error('Unknown element'), { status: 404 });
  return k as StarterKind;
};

/** Save one element's starter from its page in Templates → Default text ({ edits, layout }, as the proposal editor saves). */
export async function PATCH(req: Request, { params }: { params: { kind: string } }) {
  try {
    const u = await requireApiUser();
    requireAllowed(u, 'templates.defaults');
    const kind = kindOf(params.kind);
    const body = (await req.json()) as {
      edits?: unknown;
      layout?: Partial<ProposalLayout>;
    };
    const s = starterFromPage(kind, body.layout ?? {}, sanitizeEdits(body.edits ?? {}));
    const db = await getDb();
    const elements: Record<string, unknown> = {
      ...(await getDefaultsDraft(db)).defaults.elements,
    };
    // Removed from its page, or back to the built-in content: no starter (+ Add offers the built-in one).
    if (!s || isBuiltIn(kind, s)) delete elements[kind];
    else elements[kind] = s;
    const d = await saveDefaultsDraft(db, { elements }, u.id);
    return NextResponse.json({
      changes: d.changes,
      elements: d.defaults.elements,
    });
  } catch (e) {
    return jsonError(e);
  }
}

/** Back to built-in: the element's starter removed from the draft. */
export async function DELETE(_req: Request, { params }: { params: { kind: string } }) {
  try {
    const u = await requireApiUser();
    requireAllowed(u, 'templates.defaults');
    const kind = kindOf(params.kind);
    const db = await getDb();
    const elements: Record<string, unknown> = {
      ...(await getDefaultsDraft(db)).defaults.elements,
    };
    delete elements[kind];
    const d = await saveDefaultsDraft(db, { elements }, u.id);
    return NextResponse.json({
      changes: d.changes,
      elements: d.defaults.elements,
    });
  } catch (e) {
    return jsonError(e);
  }
}
