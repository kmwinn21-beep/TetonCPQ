import { jsonError } from '@/lib/db/server';
import { teamActor } from '@/lib/agreement/server';
import { outsideProof } from '@/lib/data/agreementDocs';

/** The proof attached to a step logged by email (Teton only): ?step=ID */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId } = await teamActor(params.id);
    const f = await outsideProof(db, dealId, Number(new URL(req.url).searchParams.get('step')));
    return new Response(new Blob([f.data as BlobPart]), {
      headers: {
        'content-type': f.mime || 'application/octet-stream',
        'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`,
        'cache-control': 'private, no-store',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch (e) {
    return jsonError(e);
  }
}
