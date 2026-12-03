import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { addRoiTagOption, listRoiTagOptions } from '@/lib/data/roiTagOptions';

/** Departments and ROI types saved for everyone. */
export async function GET() {
  try {
    await requireApiUser();
    return NextResponse.json(await listRoiTagOptions(await getDb()));
  } catch (e) {
    return jsonError(e);
  }
}

/** Saves a permanent option: { kind: 'dept' | 'type', name }. Anyone signed in may. */
export async function POST(req: Request) {
  try {
    const user = await requireApiUser();
    const { kind, name } = await req.json();
    const db = await getDb();
    const saved = await addRoiTagOption(db, kind, String(name ?? ''), user.id);
    return NextResponse.json({ name: saved, options: await listRoiTagOptions(db) });
  } catch (e) {
    return jsonError(e);
  }
}
