import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { jsonError } from '@/lib/db/server';
import { baseUrlOf } from '@/lib/email/send';
import { testAct, testSigner } from '@/lib/data/esign';
import { readBytes } from '@/lib/data/storedFiles';

/** The test stand-in's actions (SIGNUDOC_URL=test only): { k, action: view | sign | decline, reason }. */
export async function POST(req: Request) {
  try {
    const b = (await req.json()) as { k?: string; action?: string; reason?: string };
    const action = b.action === 'sign' || b.action === 'decline' ? b.action : 'view';
    await testAct(await getDb(), String(b.k ?? ''), action, b.reason, baseUrlOf(req));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return jsonError(e);
  }
}

/** ?k=… → the package being signed (a PDF), for the stand-in's preview. */
export async function GET(req: Request) {
  try {
    const db = await getDb();
    const { r } = await testSigner(db, new URL(req.url).searchParams.get('k') ?? '');
    const f = await readBytes(db, Number(r.deal_id), Number(r.package_file_id));
    return new Response(new Blob([f.data as BlobPart]), { headers: { 'content-type': 'application/pdf', 'content-disposition': 'inline', 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}
