import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { getPriceBookSettings, setFamilyNames, setSoftwareBillingDefault } from '@/lib/data/priceBook';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';

/** Price book editors (roles & permissions): price book settings. Body: { softwareBilling?: 'monthly' | 'upfront'; families?: { mon?, ecall? } }. */
export async function PATCH(req: Request) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'pricebook.lineup');
    const b = (await req.json()) as { softwareBilling?: unknown; families?: { mon?: unknown; ecall?: unknown } };
    const db = await getDb();
    if (b.families) await setFamilyNames(db, b.families, user.id);
    if (b.softwareBilling !== undefined) await setSoftwareBillingDefault(db, b.softwareBilling, user.id);
    return NextResponse.json(await getPriceBookSettings(db));
  } catch (e) {
    return jsonError(e);
  }
}
