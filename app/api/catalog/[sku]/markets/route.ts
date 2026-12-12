import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { setMarketPilotPrice, setMarketPrice } from '@/lib/data/priceBook';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';

/**
 * Price book editors (roles & permissions): a product's price outside the US. Body: { market, value: number |
 * 'not_sold' | null | 'default' }, or { market, pilot: number | null } for its pilot price there.
 */
export async function PATCH(req: Request, { params }: { params: { sku: string } }) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'pricebook.edit');
    const b = (await req.json()) as { market?: unknown; value?: unknown; pilot?: unknown };
    const sku = decodeURIComponent(params.sku);
    if ('pilot' in b) return NextResponse.json(await setMarketPilotPrice(await getDb(), sku, String(b.market ?? ''), b.pilot, user.id));
    return NextResponse.json(await setMarketPrice(await getDb(), sku, String(b.market ?? ''), b.value, user.id));
  } catch (e) {
    return jsonError(e);
  }
}
