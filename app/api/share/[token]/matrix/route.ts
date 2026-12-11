import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { prospectFor } from '@/lib/resources/server';
import { matrixForLink, saveMine, saveSetup } from '@/lib/data/decisionMatrix';

/** The decision matrix for the signed-in person: the team's setup and everyone's scores (Teton's people: the rep view). */
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    return NextResponse.json({ matrix: await matrixForLink(db, l, who) }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Save { setup } (the team's, replaced), and/or { scores, share } (the person's own). */
export async function PUT(req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    const b = (await req.json().catch(() => ({}))) as { setup?: unknown; scores?: unknown; share?: unknown };
    const out: Record<string, unknown> = {};
    if (b.setup !== undefined) out.setup = await saveSetup(db, l, who, b.setup);
    if (b.scores !== undefined || b.share !== undefined) Object.assign(out, await saveMine(db, l, who, { scores: b.scores, share: b.share }));
    return NextResponse.json(out);
  } catch (e) {
    return jsonError(e);
  }
}
