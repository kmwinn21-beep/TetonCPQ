import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { repFor } from '@/lib/resources/server';
import { matrixForRep } from '@/lib/data/decisionMatrix';

/** The prospect's decision matrix as Teton may see it: hidden people's scores left out, anonymized ones masked. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId } = await repFor(params.id);
    return NextResponse.json({ matrix: await matrixForRep(db, quoteId) }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}
