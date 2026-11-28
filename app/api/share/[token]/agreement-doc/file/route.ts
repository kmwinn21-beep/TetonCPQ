import { jsonError } from '@/lib/db/server';
import { docxResponse, prospectActor, zipResponse } from '@/lib/agreement/server';
import { finalFile, finalsZip, getAgreement, roundFile, trackDownload } from '@/lib/data/agreementDocs';

/** A round's Word file (?round=ID), a document's final (?final=1&doc=ID) or every final in a zip (?zip=1), for people with agreement access. */
export async function GET(req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, actor, who } = await prospectActor(params.token);
    if (actor.level === 'none') throw Object.assign(new Error('You don’t have access to the agreement'), { status: 403 });
    const q = new URL(req.url).searchParams;
    const track = (what: Parameters<typeof trackDownload>[3]) => (who.team ? Promise.resolve() : trackDownload(db, l.dealId, actor, what).catch(() => {}));
    if (q.get('zip')) {
      const z = await finalsZip(db, l.dealId, true);
      await track({ zip: true });
      return zipResponse(z);
    }
    if (q.get('final')) {
      const v = await getAgreement(db, l.dealId, actor, Number(q.get('doc')) || null);
      if (!v.final || !v.doc) throw Object.assign(new Error('This document isn’t final yet'), { status: 404 });
      const f = await finalFile(db, l.dealId, v.doc.id, true);
      await track({ docId: v.doc.id });
      return docxResponse(f);
    }
    const f = await roundFile(db, l.dealId, actor, Number(q.get('round')));
    await track({ roundId: Number(q.get('round')) });
    return docxResponse(f);
  } catch (e) {
    return jsonError(e);
  }
}
