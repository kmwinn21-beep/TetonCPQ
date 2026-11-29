import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { baseUrlOf } from '@/lib/email/send';
import { runSigningJob } from '@/lib/data/esign';

/** Daily (vercel.json): re-check open signing requests and send reminders that are due. Needs CRON_SECRET. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get('authorization') !== `Bearer ${secret}`) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    return NextResponse.json(await runSigningJob(await getDb(), baseUrlOf(req)));
  } catch (e) {
    console.error('[esign] cron', e);
    return NextResponse.json({ error: 'Failed' }, { status: 500 });
  }
}
