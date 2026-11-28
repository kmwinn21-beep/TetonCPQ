import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { prospectActor } from '@/lib/agreement/server';
import { acceptTetonRound, addNote, agreementNotes, askReview, deleteUnsentRound, getAgreement, invite, removePerson, returnProspectRound, sendProspectRound, trackView } from '@/lib/data/agreementDocs';

/** The agreement for the prospect: sent rounds (and theirs waiting), shared notes, people, and what they can do. */
export async function GET(req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, actor, person, who } = await prospectActor(params.token);
    if (actor.level === 'none' && !who.team) return NextResponse.json({ access: false, tabs: { proposal: person.showProposal, resources: person.showResources } });
    const q = new URL(req.url).searchParams;
    const view = await getAgreement(db, l.dealId, actor, Number(q.get('doc')) || null, Number(q.get('version')) || null);
    // Ready once Teton has sent something (or started a document over: the earlier versions are there to read).
    if (!view.documents.some((d) => d.started || d.version > 1)) return NextResponse.json({ access: true, ready: false, me: actor, tabs: { proposal: person.showProposal, resources: person.showResources } });
    // Opening a document on the Agreement tab is recorded for Teton's activity (not when Teton looks at the link).
    if (!who.team && view.doc && !view.readOnly) await trackView(db, l.dealId, actor, view.doc.id).catch(() => {});
    return NextResponse.json({ access: true, ready: true, view, notes: await agreementNotes(db, l.dealId, actor, view.doc?.id ?? null, view.version), me: actor, team: !!who.team, tabs: { proposal: person.showProposal, resources: person.showResources } }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Actions: send / askReview / deleteRound (upload+), returnRound and accept (lead), note (comment+), invite / remove (signatory). */
export async function POST(req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, actor, who } = await prospectActor(params.token);
    if (who.team) throw Object.assign(new Error('You’re viewing as the Teton team: open the agreement from the deal to work on it.'), { status: 403 });
    const b = (await req.json()) as Record<string, unknown>;
    const docId = Number(b.docId) || null;
    switch (b.action) {
      case 'send':
        await sendProspectRound(db, l.dealId, actor, docId, { note: b.note });
        break;
      case 'askReview':
        await askReview(db, l.dealId, actor, docId, { reviewer: b.reviewer, note: b.note });
        break;
      case 'returnRound':
        await returnProspectRound(db, l.dealId, actor, docId, b.note);
        break;
      case 'accept':
        await acceptTetonRound(db, l.dealId, actor, docId);
        break;
      case 'note':
        await addNote(db, l.dealId, actor, b);
        break;
      case 'invite':
        await invite(db, l.dealId, actor, b);
        break;
      case 'removePerson':
        await removePerson(db, l.dealId, actor, b.email);
        break;
      case 'deleteRound':
        await deleteUnsentRound(db, l.dealId, actor, docId);
        break;
      default:
        throw Object.assign(new Error('Unknown action'), { status: 400 });
    }
    const view = await getAgreement(db, l.dealId, actor, docId);
    return NextResponse.json({ view, notes: await agreementNotes(db, l.dealId, actor, view.doc?.id ?? null) });
  } catch (e) {
    return jsonError(e);
  }
}
