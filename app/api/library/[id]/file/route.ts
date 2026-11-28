import { getDb } from '@/lib/db/client';
import { idParam, jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { fileResponse } from '@/lib/data/storedFiles';
import { readLibraryFile } from '@/lib/data/libraryFiles';
import { getItem } from '@/lib/data/library';

/** An item's file, to preview (or ?dl=1 to download). */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    await requireApiUser();
    const db = await getDb();
    const it = await getItem(db, idParam(params.id));
    if (!it.file) throw Object.assign(new Error('No file'), { status: 404 });
    const dl = new URL(req.url).searchParams.get('dl') === '1';
    return fileResponse(await readLibraryFile(db, it.file.id, { download: dl }), req, dl);
  } catch (e) {
    return jsonError(e, 404);
  }
}
