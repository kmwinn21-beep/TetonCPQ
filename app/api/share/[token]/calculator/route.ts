import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { prospectFor } from '@/lib/resources/server';
import { calcForLink, numbersFor, saveNumbers } from '@/lib/data/roiCalc';

/** The ROI calculator for the signed-in person: whether Teton's numbers are locked, and the numbers they changed. */
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    const c = await calcForLink(db, l, who);
    if (!c) return NextResponse.json({ calc: null });
    const overrides = who.team ? {} : await numbersFor(db, l.dealId, who.email, c.lockPerf);
    const name = l.people.find((x) => x.email === who.email.trim().toLowerCase())?.name ?? null;
    return NextResponse.json({ calc: { resourceId: c.card.id, lockPerf: c.lockPerf, canEdit: c.canEdit, overrides, name } }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Save their numbers: { overrides } (everything changed; anything left out goes back to Teton's). */
export async function PUT(req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    const b = (await req.json().catch(() => ({}))) as { overrides?: unknown };
    return NextResponse.json({ overrides: await saveNumbers(db, l, who, b.overrides) });
  } catch (e) {
    return jsonError(e);
  }
}
