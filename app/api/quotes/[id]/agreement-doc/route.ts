import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { teamActor } from '@/lib/agreement/server';
import { baseUrlOf } from '@/lib/email/send';
import { notifyAccess, notifyFinal, notifyRestart, notifySigned, notifyTetonSend, notifyTetonSends, queueTetonReply } from '@/lib/agreement/notify';
import { prospectAccess } from '@/lib/data/agreementDocs';
import type { Client } from '@libsql/client';
import { addDocument, addNote, agreementNotes, decideAll, decideChange, deleteUnsentRound, finalBlockers, getAgreement, markFinal, markSigned, removeDocument, removePerson, renameDocument, reopen, saveSettings, sendRecipients, sendTetonRound, sendTetonRounds, setFinalPdf, setPerson, skipDocument, startOver, type Actor } from '@/lib/data/agreementDocs';

const docParam = (v: unknown) => (Number(v) > 0 ? Number(v) : null);

/** One document's view (the one asked for, else the first one needed) with its notes and what stands before final. */
async function payload(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, docId: number | null, version: number | null = null) {
  const view = await getAgreement(db, dealId, actor, docId, version);
  const id = view.doc?.id ?? null;
  const [notes, blockers] = await Promise.all([agreementNotes(db, dealId, actor, id, view.version), id && !view.readOnly ? finalBlockers(db, dealId, id) : Promise.resolve([])]);
  return { view, notes, blockers, caps: actor.caps };
}

/** The agreement for Teton: rounds, changes, notes (Teton-only too), people, activity, and what this user can do. */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId, actor } = await teamActor(params.id);
    const q = new URL(req.url).searchParams;
    // Who a send would go to (the confirmation before sending).
    if (q.get('recipients')) return NextResponse.json(await sendRecipients(db, dealId, docParam(q.get('doc'))), { headers: { 'cache-control': 'no-store' } });
    const p = await payload(db, dealId, actor, docParam(q.get('doc')), docParam(q.get('version')));
    const shared = (await db.execute({ sql: 'SELECT COUNT(*) AS n FROM share_links WHERE deal_id = ? AND revoked_at IS NULL', args: [dealId] })).rows[0].n;
    return NextResponse.json({ ...p, shared: Number(shared) > 0 }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Actions (docId: which document; none = the first needed): send, sendAll (docIds), decide, decideAll, note, final, reopen, deleteRound;
 * deal-wide: signed, person, removePerson, settings; documents: addDocument, renameDocument, skipDocument, removeDocument. */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId, actor } = await teamActor(params.id);
    const b = (await req.json()) as Record<string, unknown>;
    let docId = docParam(b.docId);
    // Emails that follow the action (each only while switched on in Templates → Emails).
    const after: Array<(viewDoc: number | null) => Promise<unknown>> = [];
    const base = baseUrlOf(req);
    switch (b.action) {
      case 'send':
        await sendTetonRound(db, dealId, actor, docId, { to: b.to, add: b.add, note: b.note });
        after.push((d) => (d ? notifyTetonSend(db, dealId, base, actor, d) : Promise.resolve()));
        break;
      case 'sendAll': {
        const ids = await sendTetonRounds(db, dealId, actor, b.docIds, { to: b.to, add: b.add, note: b.note });
        after.push(() => notifyTetonSends(db, dealId, base, actor, ids));
        break;
      }
      case 'decide':
        await decideChange(db, dealId, actor, Number(b.changeId), b.decision ?? null);
        break;
      case 'decideAll':
        await decideAll(db, dealId, actor, Number(b.roundId), b.decision === 'rejected' ? 'rejected' : 'accepted');
        break;
      case 'note':
        {
          const n = await addNote(db, dealId, actor, b);
          if (n?.visibility === 'shared') after.push(() => queueTetonReply(db, dealId, base, n.id));
        }
        break;
      case 'final':
        await markFinal(db, dealId, actor, { versionMatches: b.versionMatches }, docId);
        after.push((d) => (d ? notifyFinal(db, dealId, base, actor, d) : Promise.resolve()));
        break;
      case 'reopen':
        await reopen(db, dealId, actor, docId);
        break;
      case 'finalPdf':
        await setFinalPdf(db, dealId, actor, Number(b.docId), Number(b.fileId) > 0 ? Number(b.fileId) : null);
        break;
      case 'signed':
        await markSigned(db, dealId, actor);
        after.push(() => notifySigned(db, dealId, base, actor));
        break;
      case 'person': {
        const before = (await prospectAccess(db, dealId, String(b.email ?? ''))).level;
        await setPerson(db, dealId, actor, b);
        const now = (await prospectAccess(db, dealId, String(b.email ?? ''))).level;
        if (before === 'none' && now !== 'none') after.push(async () => notifyAccess(db, dealId, base, String(b.email), { name: actor.name, email: String((await db.execute({ sql: 'SELECT email FROM users WHERE id = ?', args: [actor.id] })).rows[0]?.email ?? ''), team: true }));
        break;
      }
      case 'removePerson':
        await removePerson(db, dealId, actor, b.email);
        break;
      case 'settings':
        await saveSettings(db, dealId, actor, (b.settings ?? {}) as Record<string, unknown>);
        break;
      case 'deleteRound':
        await deleteUnsentRound(db, dealId, actor, docId);
        break;
      case 'addDocument':
        docId = await addDocument(db, dealId, actor, { name: b.name, kind: b.kind });
        break;
      case 'renameDocument':
        await renameDocument(db, dealId, actor, Number(b.docId), b.name);
        break;
      case 'skipDocument':
        await skipDocument(db, dealId, actor, Number(b.docId), b.skip === true, b.note);
        break;
      case 'startOver':
        {
          const names = await startOver(db, dealId, actor, { docId: b.docId, all: b.all, reason: b.reason, prospectSees: b.prospectSees });
          after.push(() => notifyRestart(db, dealId, base, actor, names, String(b.reason ?? '').trim(), b.prospectSees !== false));
        }
        if (b.all === true) docId = null;
        break;
      case 'removeDocument':
        await removeDocument(db, dealId, actor, Number(b.docId));
        docId = null;
        break;
      default:
        throw Object.assign(new Error('Unknown action'), { status: 400 });
    }
    const p = await payload(db, dealId, actor, docId);
    for (const f of after) await f(docId ?? p.view.doc?.id ?? null).catch((e) => console.error('[agreement email]', e));
    return NextResponse.json(p);
  } catch (e) {
    return jsonError(e);
  }
}
