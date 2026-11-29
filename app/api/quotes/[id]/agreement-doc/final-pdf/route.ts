import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { finalPdfActor } from '@/lib/agreement/server';
import { startUpload } from '@/lib/data/storedFiles';

/** Start the final PDF's upload: { name, mime, size } (PDF only, 20 MB: SignuDoc's limit). */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId, actor } = await finalPdfActor(params.id);
    const b = (await req.json()) as { name?: string; mime?: string; size?: number };
    if (b.mime !== 'application/pdf' && !/\.pdf$/i.test(String(b.name ?? ''))) throw Object.assign(new Error('The final file has to be a PDF.'), { status: 400 });
    if (Number(b.size) > 20 * 1024 * 1024) throw Object.assign(new Error('The PDF can be up to 20 MB.'), { status: 400 });
    return NextResponse.json(await startUpload(db, dealId, { ...b, mime: 'application/pdf' }, actor.id));
  } catch (e) {
    return jsonError(e);
  }
}
