import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { teamActor } from '@/lib/agreement/server';
import { baseUrlOf, pageOriginOf } from '@/lib/email/send';
import { cancelRequest, finalPdfFile, remindSigners, requestFile, sendForSignature, signingDefaults, signingLink, signingView, syncRequest } from '@/lib/data/esign';

const pdf = (f: { name: string; data: Uint8Array }, download: boolean) =>
  new Response(new Blob([f.data as BlobPart]), {
    headers: { 'content-type': 'application/pdf', 'content-disposition': `${download ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'cache-control': 'no-store' },
  });

/** Where signing stands (?defaults=1 adds the Send dialog's starting point; ?file=signed|certificate|package a PDF). */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId, actor } = await teamActor(params.id);
    const q = new URL(req.url).searchParams;
    const file = q.get('file');
    if (file === 'signed' || file === 'certificate' || file === 'package') return pdf(await requestFile(db, dealId, file), q.get('download') === '1');
    if (Number(q.get('pdf')) > 0) return pdf(await finalPdfFile(db, dealId, Number(q.get('pdf'))), q.get('download') === '1');
    let view = await signingView(db, dealId);
    // A look re-checks an open request (in case an update from SignuDoc was missed).
    if (view.request?.status === 'sent') {
      await syncRequest(db, view.request.id, baseUrlOf(req)).catch((e) => console.error('[esign] sync', e));
      view = await signingView(db, dealId);
    }
    const defaults = q.get('defaults') ? await signingDefaults(db, dealId) : null;
    return NextResponse.json({ ...view, defaults, caps: actor.caps, me: actor.id }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Actions: send, remind, cancel, countersign (the countersigner's signing frame). */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId, actor } = await teamActor(params.id);
    const b = (await req.json()) as Record<string, unknown>;
    const base = baseUrlOf(req);
    switch (b.action) {
      case 'send':
        await sendForSignature(db, dealId, actor, b, base);
        break;
      case 'remind':
        await remindSigners(db, dealId, actor, base);
        break;
      case 'cancel':
        await cancelRequest(db, dealId, actor, b.reason);
        break;
      case 'countersign':
        return NextResponse.json({ url: await signingLink(db, dealId, { userId: actor.id }, base, pageOriginOf(req)) });
      default:
        throw Object.assign(new Error('Unknown action'), { status: 400 });
    }
    return NextResponse.json({ ...(await signingView(db, dealId)), caps: actor.caps, me: actor.id });
  } catch (e) {
    return jsonError(e);
  }
}
