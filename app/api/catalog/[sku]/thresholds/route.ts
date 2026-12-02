import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { listPriceBookRows } from '@/lib/data/priceBook';
import { setItemThresholds } from '@/lib/data/thresholds';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';

/** Approval thresholds editors (roles & permissions): save an item's thresholds ({ thresholds } or { thresholds: null } to clear). Returns the item. */
export async function PUT(req: Request, { params }: { params: { sku: string } }) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'pricebook.guardrails');
    const b = (await req.json()) as { thresholds?: unknown };
    const db = await getDb();
    const sku = decodeURIComponent(params.sku);
    await setItemThresholds(db, sku, b.thresholds ?? null, user.id);
    const row = (await listPriceBookRows(db)).find((r) => r.sku === sku);
    if (!row) throw Object.assign(new Error('Product not found'), { status: 404 });
    return NextResponse.json(row);
  } catch (e) {
    return jsonError(e);
  }
}
