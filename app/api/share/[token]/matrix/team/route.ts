import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { prospectFor } from '@/lib/resources/server';
import { addMatrixPerson, matrixTeam } from '@/lib/data/decisionMatrix';

/** Decision matrix only: the evaluation team (who's on the link, how far each has scored), and whether this person may add someone. */
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    return NextResponse.json(await matrixTeam(db, l, who), { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Add a teammate: { name, email, role? }. No email goes out: they send the link themselves. */
export async function POST(req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    const b = (await req.json().catch(() => ({}))) as { name?: unknown; email?: unknown; role?: unknown };
    return NextResponse.json(await addMatrixPerson(db, l, who, b));
  } catch (e) {
    return jsonError(e);
  }
}
