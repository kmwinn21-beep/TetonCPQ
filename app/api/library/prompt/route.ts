import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { setPrompt } from '@/lib/data/library';

/** "Save to the library?" after adding to a deal room: on, or "don't ask me again". */
export async function PUT(req: Request) {
  try {
    const u = await requireApiUser();
    const { on } = (await req.json()) as { on?: boolean };
    await setPrompt(await getDb(), u.id, on !== false);
    return NextResponse.json({ promptOn: on !== false });
  } catch (e) {
    return jsonError(e);
  }
}
