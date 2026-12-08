import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { prospectFor } from '@/lib/resources/server';
import { addCalcPerson, calcShareState } from '@/lib/data/roiCalc';

/** Calculator only: who can open the link, and whether this person may add someone. */
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    return NextResponse.json(await calcShareState(db, l, who), { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Add someone: { name, email, startFrom: 'teton' | 'copy' }. No email goes out: they send the link themselves. */
export async function POST(req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    const b = (await req.json().catch(() => ({}))) as { name?: unknown; email?: unknown; startFrom?: unknown };
    return NextResponse.json(await addCalcPerson(db, l, who, b));
  } catch (e) {
    return jsonError(e);
  }
}
