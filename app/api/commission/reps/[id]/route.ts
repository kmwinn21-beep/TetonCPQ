import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { saveRepNumbers } from '@/lib/data/commission';

/** Settings → Commission: one rep's own rate and point value (blank: the plan's) and their year so far. */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const user = await requireApiUser();
    requireAllowed(user, 'commission.manage');
    return NextResponse.json({ rep: await saveRepNumbers(await getDb(), user.id, Number(params.id), await req.json()) });
  } catch (e) {
    return jsonError(e);
  }
}
