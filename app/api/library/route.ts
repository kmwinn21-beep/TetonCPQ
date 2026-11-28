import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { createItem, listCategories, listItems, promptOn, type ItemInput } from '@/lib/data/library';

/** The library: items (with their deal rooms' outcomes), categories, what this person may do, and their prompt setting. ?archived=1: archived items. */
export async function GET(req: Request) {
  try {
    const u = await requireApiUser();
    const db = await getDb();
    const archived = new URL(req.url).searchParams.get('archived') === '1';
    return NextResponse.json(
      {
        items: await listItems(db, { archived }),
        categories: await listCategories(db),
        can: { add: allowed(u, 'library.add'), edit: allowed(u, 'library.edit'), archive: allowed(u, 'library.archive'), categories: allowed(u, 'library.categories') },
        promptOn: await promptOn(db, u.id),
      },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (e) {
    return jsonError(e);
  }
}

/** Add an item: an uploaded library file, or a link / video address. */
export async function POST(req: Request) {
  try {
    const u = await requireApiUser();
    requireAllowed(u, 'library.add');
    return NextResponse.json({ item: await createItem(await getDb(), (await req.json()) as ItemInput, u.id) });
  } catch (e) {
    return jsonError(e);
  }
}
