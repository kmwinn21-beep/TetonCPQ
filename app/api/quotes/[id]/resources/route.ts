import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { getVersion } from '@/lib/data/quotes';
import { floorPlanInfo, getRoom, listResources, saveRoom } from '@/lib/data/dealRooms';
import { listProfiles } from '@/lib/data/profiles';
import { getDealShareLink } from '@/lib/data/shareLinks';
import { r2Configured } from '@/lib/storage/r2';
import { repFor } from '@/lib/resources/server';
import { getProposalCustomization } from '@/lib/data/proposalText';
import { docPrint, docsOf } from '@/lib/proposal/docs';
import { bcPagesOf } from '@/lib/proposal/bcPages';
import { getBuiltFrom } from '@/lib/data/roomTemplates';
import { listSections } from '@/lib/data/roomSite';
import { roomFacts } from '@/lib/data/roomFacts';
import { logoVersion } from '@/lib/data/roomLogo';

/** The Resources tab for the editor: settings, cards, people to pick from, and the deal's floor plans with their scope. */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const { u, db, quoteId, a, dealId, ownerId, customer, activeVersionId } = await repFor(params.id);
    const link = await getDealShareLink(db, quoteId);
    const vid = link?.versionId ?? (Number(new URL(req.url).searchParams.get('version')) || activeVersionId);
    const v = vid ? await getVersion(db, vid) : null;
    // The documents in the version the link shares (their fingerprints): a card shows the rep when its document
    // changed since, or isn't in that version yet.
    // The documents the rep can add: those in the version they're working on (or the active one).
    const workId = Number(new URL(req.url).searchParams.get('version')) || activeVersionId;
    const work = workId ? await getVersion(db, workId) : null;
    const docs = work && work.quoteId === quoteId && work.status !== 'draft' ? docsOf((await getProposalCustomization(db, work.id)).layout).map((d) => ({ id: d.id, name: d.name, type: d.type, pages: bcPagesOf(d.layout).length, print: docPrint(d) })) : [];
    const shared = link && v && v.quoteId === quoteId ? { versionId: v.id, versionNo: v.versionNo, figures: !!v.outputs, prints: Object.fromEntries(docsOf((await getProposalCustomization(db, v.id)).layout).map((d) => [d.id, docPrint(d)])) } : null;
    const roomSections = await listSections(db, dealId);
    // The deal's work in progress (its draft, priced as it is now), for the editor's proposal summary.
    const dr = await db.execute({ sql: "SELECT id FROM quote_versions WHERE quote_id = ? AND status = 'draft' LIMIT 1", args: [quoteId] });
    const draftId = dr.rows.length ? Number(dr.rows[0].id) : null;
    // The latest saved version: what the editor's Share button offers to share (as the proposal page's does).
    const ls = await db.execute({ sql: "SELECT id, version_no FROM quote_versions WHERE quote_id = ? AND status <> 'draft' ORDER BY version_no DESC LIMIT 1", args: [quoteId] });
    const latestSaved = ls.rows.length ? { id: Number(ls.rows[0].id), versionNo: Number(ls.rows[0].version_no) } : null;
    const settings = await getRoom(db, dealId, ownerId);
    const team = await db.execute({ sql: 'SELECT email FROM users WHERE id = ? OR id IN (SELECT user_id FROM deal_collaborators WHERE deal_id = ?)', args: [ownerId ?? 0, dealId] });
    return NextResponse.json(
      {
        settings,
        resources: await listResources(db, dealId),
        roomSections,
        // The figures of the version being worked on (draft included), so the editor follows the deal's inputs.
        // The prospect sees the version the link shares (sharedDocs.versionNo): the editor says when that's older.
        facts: await roomFacts(db, roomSections, { dealId, versionId: draftId ?? (work && work.quoteId === quoteId ? work.id : v && v.quoteId === quoteId ? v.id : null), proposal: true, teamEmails: new Set(team.rows.map((x) => String(x.email).toLowerCase())), seen: true }),
        profiles: await listProfiles(db),
        plans: v && v.quoteId === quoteId ? await floorPlanInfo(db, quoteId, v.inputs) : [],
        customer,
        me: u.id,
        ownerId,
        canEdit: a.room,
        r2: r2Configured(),
        hasLink: !!link,
        sharedDocs: shared,
        docs,
        docsVersionId: work && work.quoteId === quoteId ? work.id : null,
        builtFrom: await getBuiltFrom(db, dealId),
        logoAt: await logoVersion(db, dealId),
        latestSaved,
      },
      { headers: { 'cache-control': 'no-store' } },
    );
  } catch (e) {
    return jsonError(e);
  }
}

/** Change the settings (tab name, Your Team page, sections). */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, quoteId, dealId } = await repFor(params.id, true);
    const settings = await saveRoom(db, quoteId, await req.json());
    // (Switching to the website style can lay out its first sections; pages taken away take theirs.)
    return NextResponse.json({ settings, roomSections: await listSections(db, dealId) });
  } catch (e) {
    return jsonError(e);
  }
}
