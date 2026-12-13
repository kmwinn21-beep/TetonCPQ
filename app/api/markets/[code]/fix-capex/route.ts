import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { listPriceBookRows } from '@/lib/data/priceBook';
import { markEquipmentNotSold, readinessOf } from '@/lib/data/markets';

/** Readiness fix: equipment purchase is not sold in this market (its unpriced items are marked not sold). */
export async function POST(_req: Request, { params }: { params: { code: string } }) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'pricebook.edit');
    const db = await getDb();
    const marked = await markEquipmentNotSold(db, params.code, user.id);
    return NextResponse.json({ marked, readiness: await readinessOf(db, params.code), rows: await listPriceBookRows(db) });
  } catch (e) {
    return jsonError(e);
  }
}
