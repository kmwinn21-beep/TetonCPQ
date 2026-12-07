import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { teamActor } from '@/lib/agreement/server';
import { correctOutsideStep, dealContacts, outsideDocs, teamToday, logProspectAcceptance, logProspectRound, sendTetonRoundOutside, type OutsideInput } from '@/lib/data/agreementDocs';

const bad = (m: string) => Object.assign(new Error(m), { status: 400 });

/** For the log dialogs: who Teton could have heard from (the "Received from" menu), the documents, and today. */
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId } = await teamActor(params.id);
    return NextResponse.json({ contacts: await dealContacts(db, dealId), docs: await outsideDocs(db, dealId), today: teamToday() }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/**
 * Steps done outside the app, logged by Teton with an audit record (no emails go out). A form with: kind
 * (sent · received · accepted · correct), doc, file (the Word file; optional for "sent"), on (YYYY-MM-DD), email, name,
 * title, organization, newPerson, grantAccess, proof (PDF / .eml), note, confirm and round (accepted), step (correct).
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId, actor } = await teamActor(params.id);
    const f = await req.formData().catch(() => {
      throw bad('Send the step as a form');
    });
    const text = (k: string) => {
      const v = f.get(k);
      return typeof v === 'string' ? v : undefined;
    };
    const fileOf = async (k: string) => {
      const v = f.get(k);
      return v && typeof v !== 'string' && v.size ? { name: v.name, mime: v.type, data: new Uint8Array(await v.arrayBuffer()) } : null;
    };
    const file = await fileOf('file');
    const audit: OutsideInput = { on: text('on'), email: text('email'), name: text('name'), title: text('title'), organization: text('organization'), newPerson: text('newPerson'), grantAccess: text('grantAccess'), note: text('note'), confirm: text('confirm'), round: text('round'), proof: await fileOf('proof') };
    const docId = Number(text('doc')) || null;
    const kind = text('kind');
    if (kind === 'received') {
      if (!file) throw bad('Pick their redlined Word file');
      await logProspectRound(db, dealId, actor, file, docId, audit);
    } else if (kind === 'sent') {
      await sendTetonRoundOutside(db, dealId, actor, docId, { file, audit });
    } else if (kind === 'accepted') {
      await logProspectAcceptance(db, dealId, actor, docId, audit);
    } else if (kind === 'correct') {
      await correctOutsideStep(db, dealId, actor, Number(text('step')), audit);
    } else throw bad('Unknown step');
    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (e) {
    return jsonError(e);
  }
}
