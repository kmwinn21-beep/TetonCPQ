import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { listPriceBookRows } from '@/lib/data/priceBook';
import { setItemPilot } from '@/lib/data/pilot';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';

/** Price book editors: save an item's pilot pricing ({ rule?, price?, credit?, editable? }). Returns the item. */
export async function PUT(req: Request, { params }: { params: { sku: string } }) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'pricebook.edit');
    const db = await getDb();
    const sku = decodeURIComponent(params.sku);
    await setItemPilot(db, sku, await req.json(), user.id);
    const row = (await listPriceBookRows(db)).find((r) => r.sku === sku);
    if (!row) throw Object.assign(new Error('Product not found'), { status: 404 });
    return NextResponse.json(row);
  } catch (e) {
    return jsonError(e);
  }
}
