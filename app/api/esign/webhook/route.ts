import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { baseUrlOf } from '@/lib/email/send';
import { handleWebhook } from '@/lib/data/esign';

/** SignuDoc's updates (signed Standard Webhooks with SIGNUDOC_WEBHOOK_SECRET): re-read the request and apply it. */
export async function POST(req: Request) {
  const body = await req.text();
  try {
    const r = await handleWebhook(await getDb(), body, req.headers, baseUrlOf(req));
    if (r === 'unauthorized') return NextResponse.json({ error: 'Bad signature' }, { status: 401 });
    return NextResponse.json({ ok: true, result: r });
  } catch (e) {
    console.error('[esign] webhook', e);
    // A non-2xx makes SignuDoc retry later.
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}
