import { NextResponse } from 'next/server';
import { getDb } from '@/lib/db/client';
import { idParam, jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { accessForQuote, need } from '@/lib/data/access';
import { EMAIL_FROM } from '@/lib/email/send';
import { dealOfQuote, getRoom, listResources } from '@/lib/data/dealRooms';
import { isSlot } from '@/lib/resources/model';
import { emailConfig } from '@/lib/email/registry';
import { getDealShareLink, revokeShareLink, saveShareLink, type ShareLinkInput } from '@/lib/data/shareLinks';
import { addStakeholdersFromShare, getDealDetails } from '@/lib/data/dealDetails';
import { fullName } from '@/lib/stakeholders';
import { matrixStartState } from '@/lib/data/decisionMatrix';

/** The deal's shared link (null: none), for anyone who can open the deal. */
export async function GET(req: Request, { params }: { params: { id: string } }) {
  try {
    const u = await requireApiUser();
    const db = await getDb();
    const q = idParam(params.id);
    const a = await accessForQuote(db, q, u);
    const d = await db.execute({ sql: 'SELECT d.customer_name FROM deals d JOIN quotes q ON q.deal_id = d.id WHERE q.id = ?', args: [q] });
    const link = await getDealShareLink(db, q);
    // For the email preview: who it's from (the rep sending it), and when the shown version was saved.
    const vid = link?.versionId ?? Number(new URL(req.url).searchParams.get('version'));
    const v = vid ? await db.execute({ sql: 'SELECT saved_at FROM quote_versions WHERE id = ? AND quote_id = ?', args: [vid, q] }) : null;
    const preparedOn = v?.rows[0]?.saved_at ? String(v.rows[0].saved_at).slice(0, 10) : null;
    // The deal room is "active" when the link is on and its Resources tab is turned on.
    const d0 = await dealOfQuote(db, q);
    const settings = await getRoom(db, d0.dealId, d0.ownerId);
    const roomEnabled = link ? settings.enabled : false;
    // For the dialog: whether each email is on, its wording (the preview), and what the deal room holds.
    const [shareCfg, roomCfg] = await Promise.all([emailConfig(db, 'share'), emailConfig(db, 'room')]);
    const resources = (await listResources(db, d0.dealId)).filter((x) => !x.hidden && x.kind !== 'floorplan' && !isSlot(x)).length;
    const teton = new Set([settings.contactUserId, ...settings.team.map((t) => t.userId)].filter((x) => x != null)).size;
    // Can the proposal go on the link? Only with a saved version.
    const saved = await db.execute({ sql: "SELECT COUNT(*) AS n FROM quote_versions WHERE quote_id = ? AND status != 'draft'", args: [q] });
    // The version the deal room reads floor plans from: the link's, else the latest saved one, else the draft.
    const rv = await db.execute({ sql: "SELECT id FROM quote_versions WHERE quote_id = ? ORDER BY CASE WHEN status = 'draft' THEN 1 ELSE 0 END, id DESC LIMIT 1", args: [q] });
    const roomVersionId = link?.versionId ?? (rv.rows.length ? Number(rv.rows[0].id) : null);
    // When someone on the prospect's side last opened the link (for the deal page's Deal Room tile).
    const seen = link ? await db.execute({ sql: 'SELECT MAX(COALESCE(last_seen_at, last_opened_at)) AS at FROM share_link_emails e JOIN share_links l ON l.id = e.link_id WHERE l.token = ?', args: [link.token] }) : null;
    const lastOpened = seen?.rows[0]?.at == null ? null : String(seen.rows[0].at);
    // Decision matrix only: whether the prospect's team has set it up yet (then where it starts is theirs).
    const matrixStart = await matrixStartState(db, q);
    // For the Deal Room button's tooltip: who it's shared with, when, and what each is to the deal (Deal details).
    const people = link ? (await getDealDetails(db, d0.dealId))?.signatories ?? [] : [];
    const sharedWith = (link?.people ?? []).map((p) => {
      const s = people.find((x) => x.email && x.email.toLowerCase() === p.email.toLowerCase());
      const name = (s ? fullName(s) : '') || p.name || p.email;
      return { email: p.email, name, title: s?.title || null, types: s?.types ?? [], at: (p.emailedAt ?? link!.createdAt).slice(0, 10) };
    });
    return NextResponse.json({ sharedWith, lastOpened, matrixStart, link, roomEnabled, roomVersionId, canRoom: a.room, emails: { share: shareCfg, room: roomCfg }, room: { resources, people: teton }, hasSaved: Number(saved.rows[0].n) > 0, canEdit: a.share, dealName: String(d.rows[0]?.customer_name ?? ''), me: { name: u.name, email: u.email }, from: EMAIL_FROM, preparedOn }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Create or change the link (Edit Deliverables). */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  try {
    const u = await requireApiUser();
    const db = await getDb();
    const q = idParam(params.id);
    need(await accessForQuote(db, q, u), 'share');
    const body = (await req.json()) as ShareLinkInput;
    const link = await saveShareLink(db, q, body, u.id);
    // Anyone on the link who isn't one of the deal's stakeholders yet is added, with what the dialog had for them.
    const raw = (Array.isArray(body.emails) ? body.emails : []) as unknown[];
    const extra = (email: string) => (raw.find((x) => x && typeof x === 'object' && String((x as { email?: unknown }).email ?? '').trim().toLowerCase() === email) ?? {}) as { first?: string; last?: string; title?: string; types?: unknown };
    const { details, added } = await addStakeholdersFromShare(db, link.dealId, link.people.map((p) => ({ email: p.email, name: p.name, ...extra(p.email) })));
    return NextResponse.json({ link, details, added });
  } catch (e) {
    return jsonError(e);
  }
}

/** Turn the link off. */
export async function DELETE(_req: Request, { params }: { params: { id: string } }) {
  try {
    const u = await requireApiUser();
    const db = await getDb();
    const q = idParam(params.id);
    need(await accessForQuote(db, q, u), 'share');
    await revokeShareLink(db, q);
    return NextResponse.json({ link: null });
  } catch (e) {
    return jsonError(e);
  }
}
