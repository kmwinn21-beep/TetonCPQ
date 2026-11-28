import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireAllowed, requireApiUser } from '@/lib/auth/server';
import { allowed } from '@/lib/auth/permissions';
import { addCategory, deleteCategory, renameCategory, reorderCategories } from '@/lib/data/library';

/** Add, rename, reorder or delete categories (deleting moves its items to another). */
export async function POST(req: Request) {
  try {
    const u = await requireApiUser();
    requireAllowed(u, 'library.categories');
    const db = await getDb();
    const b = (await req.json()) as { action?: string; id?: number; name?: string; ids?: number[]; moveTo?: number };
    const categories =
      b.action === 'add' ? await addCategory(db, b.name)
      : b.action === 'rename' ? await renameCategory(db, Number(b.id), b.name)
      : b.action === 'reorder' ? await reorderCategories(db, b.ids)
      : b.action === 'delete' ? await deleteCategory(db, Number(b.id), b.moveTo)
      : null;
    if (!categories) throw Object.assign(new Error('Unknown action'), { status: 400 });
    return NextResponse.json({ categories });
  } catch (e) {
    return jsonError(e);
  }
}
