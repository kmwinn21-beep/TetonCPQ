import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { getVersion } from '@/lib/data/quotes';
import { listResources } from '@/lib/data/dealRooms';
import { readFloorPlan } from '@/lib/data/floorPlans';
import { prospectFor } from '@/lib/resources/server';
import { getProposalCustomization } from '@/lib/data/proposalText';
import { prospectLayout } from '@/lib/proposal/docs';
import { bcPagesOf } from '@/lib/proposal/bcPages';
import { scopePlanIds } from '@/lib/proposal/scopePages';

/**
 * A floor plan file, only when a visible card on the link shows it, or the shared proposal has a floor plan page of
 * it (the badges are drawn on in the browser). Summary pages show a plan's name and notes, never its file.
 */
export async function GET(_req: Request, { params }: { params: { token: string; pid: string } }) {
  try {
    const { db, l } = await prospectFor(params.token);
    const pid = Number(params.pid);
    const v = await getVersion(db, l.versionId);
    const onCard = (await listResources(db, l.dealId)).some((r) => r.kind === 'floorplan' && r.planId === pid && !r.hidden);
    const onPage = async () => {
      if (l.content === 'room' || !v?.outputs) return false;
      return scopePlanIds(bcPagesOf(prospectLayout((await getProposalCustomization(db, v.id)).layout))).includes(pid);
    };
    if (!onCard && !(await onPage())) throw Object.assign(new Error('Not found'), { status: 404 });
    const f = await readFloorPlan(db, v!.quoteId, pid);
    return new NextResponse(f.data.buffer as ArrayBuffer, { headers: { 'content-type': f.mime, 'content-length': String(f.data.byteLength), 'cache-control': 'private, max-age=300', 'x-content-type-options': 'nosniff' } });
  } catch (e) {
    return jsonError(e, 404);
  }
}
