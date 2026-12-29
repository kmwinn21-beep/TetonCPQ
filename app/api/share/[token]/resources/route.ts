import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { getVersion } from '@/lib/data/quotes';
import { floorPlanInfo, roomForLink } from '@/lib/data/dealRooms';
import { prospectFor } from '@/lib/resources/server';
import { prospectAccess } from '@/lib/data/agreementDocs';
import { roomDocsFor } from '@/lib/data/roomDocs';
import { calcForLink } from '@/lib/data/roiCalc';

/** The Resources tab for the prospect: Your Team, the visible cards, and the floor plans they show. */
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    // Their access can hide the deal room.
    if (!who.team && !(await prospectAccess(db, l.dealId, who.email)).showResources) return NextResponse.json({ room: null });
    // The deal room wasn't ticked in Share: no Resources tab (the calculator and matrix have their own).
    if (l.partsSet && !l.parts.room) return NextResponse.json({ room: null });
    // Documents: only those in the link's version, and only for people who may see its figures.
    const rd = await roomDocsFor(db, l, who);
    const room = await roomForLink(db, l, new Set(rd.docs.keys()), { calc: !!(await calcForLink(db, l, who)), who: { email: who.email, team: !!who.team } });
    if (!room) return NextResponse.json({ room: null });
    const docs = Object.fromEntries(room.resources.filter((r) => r.kind === 'document' && r.pageId).map((r) => [r.id, rd.docs.get(r.pageId!)!]));
    const used = new Set(room.resources.filter((r) => r.kind === 'floorplan').map((r) => r.planId));
    const v = used.size ? await getVersion(db, l.versionId) : null;
    const plans = v ? (await floorPlanInfo(db, v.quoteId, v.inputs)).filter((p) => used.has(p.planId)) : [];
    return NextResponse.json({ room, plans, docs }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}
