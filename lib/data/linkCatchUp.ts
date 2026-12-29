/**
 * Save version, when the deal's shared link shows an older saved version: what moving the link to the new version
 * would change for the prospect (the link, the proposal tab, the room's proposal summary, documents that follow the
 * shared version, the calculator), and moving it (with Undo: moving it back), optionally emailing them.
 */
import type { Client } from '@libsql/client';
import { mailer } from '@/lib/email/send';
import { firstNameOf, updatedEmail } from '@/lib/email/templates';
import { emailConfig } from '@/lib/email/registry';
import { getDealShareLink, linkByToken } from './shareLinks';
import { versionProposal } from './roomFacts';
import { linkUrl, proposalNameOf } from './prospectMail';

const httpError = (message: string, status = 400) => Object.assign(new Error(message), { status });

export interface CatchUpRow {
  /** What it is, and a line on it. */
  title: string;
  sub: string;
  /** Before → after (a version, or a figure). */
  was: string;
  now: string;
}

export interface CatchUp {
  /** False: nothing to ask (no link, or it isn't on a saved version, or it's a calculator / matrix-only link). */
  ask: boolean;
  /** The version the link shows now, and the one about to be saved (the draft's number). */
  from?: { id: number; no: number };
  to?: number;
  dealName?: string;
  /** The proposal's headline figures that change (label, before, after). */
  figures?: { label: string; was: string; now: string }[];
  rows?: CatchUpRow[];
  /** Someone on the link was emailed it (so "email them" has someone to tell). */
  canEmail?: boolean;
  /** The "Proposal updated" email is on (Templates → Emails). */
  emailOn?: boolean;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const ago = (at: string | null) => {
  if (!at) return 'not opened yet';
  const d = Math.floor((Date.now() - Date.parse(`${at.replace(' ', 'T')}${at.endsWith('Z') ? '' : 'Z'}`)) / 86_400_000);
  return `last opened ${d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`}`;
};

/** What Save version would offer to update (from the deal's draft, before it's saved). */
export async function catchUpPreview(db: Client, quoteId: number): Promise<CatchUp> {
  const live = await getDealShareLink(db, quoteId);
  if (!live || live.calcOnly || live.matrixOnly) return { ask: false };
  const v = await db.execute({ sql: 'SELECT status FROM quote_versions WHERE id = ?', args: [live.versionId] });
  if (!v.rows.length || v.rows[0].status === 'draft') return { ask: false };
  const dr = await db.execute({ sql: "SELECT id, version_no FROM quote_versions WHERE quote_id = ? AND status = 'draft' ORDER BY id DESC LIMIT 1", args: [quoteId] });
  if (!dr.rows.length || Number(dr.rows[0].version_no) <= live.versionNo) return { ask: false };
  const to = Number(dr.rows[0].version_no);
  const l = (await linkByToken(db, live.token))!;
  const was = `v${live.versionNo}`;
  const now = `v${to}`;
  // The headline figures: the shared version's against the draft's (as it will be saved).
  const [a, b] = await Promise.all([versionProposal(db, live.dealId, live.versionId), versionProposal(db, live.dealId, Number(dr.rows[0].id))]);
  const figures = (b?.tiles ?? []).flatMap((t) => {
    const o = a?.tiles.find((x) => x.label === t.label);
    return !o || o.value !== t.value ? [{ label: t.label, was: o?.value ?? '—', now: t.value }] : [];
  });
  const opened = l.people.map((p) => p.lastOpenedAt).filter((x): x is string => !!x).sort().pop() ?? null;
  const names = l.people.map((p) => p.name || p.email);
  const rows: CatchUpRow[] = [{ title: 'The shared link', sub: `${names.length ? `${names.slice(0, 3).join(', ')}${names.length > 3 ? ` +${names.length - 3}` : ''} · ` : ''}${ago(opened)}`, was, now }];
  if (l.content === 'both') rows.push({ title: 'Proposal tab', sub: 'The proposal they open from the link', was, now });
  const secs = await db.execute({ sql: "SELECT title FROM room_sections WHERE deal_id = ? AND type = 'proposal' AND deleted_at IS NULL AND hidden = 0", args: [live.dealId] });
  const main = figures[0];
  for (const s of secs.rows) rows.push({ title: String(s.title), sub: 'Deal room section · the proposal’s totals and products', was: main ? main.was : was, now: main ? main.now : now });
  const docs = await db.execute({ sql: "SELECT title FROM deal_resources WHERE deal_id = ? AND kind = 'document' AND page_id IS NOT NULL AND hidden = 0 AND deleted_at IS NULL", args: [live.dealId] });
  if (docs.rows.length === 1) rows.push({ title: String(docs.rows[0].title), sub: 'Deal room document · follows the shared version', was, now });
  else if (docs.rows.length > 1) rows.push({ title: plural(docs.rows.length, 'document'), sub: `${docs.rows.map((r) => String(r.title)).slice(0, 3).join(', ')} · follow the shared version`, was, now });
  const cfg = await emailConfig(db, 'updated');
  return { ask: true, from: { id: live.versionId, no: live.versionNo }, to, dealName: l.dealName, figures, rows, canEmail: l.people.some((p) => p.emailedAt), emailOn: cfg.enabled };
}

/**
 * Moves the link to a saved version of the deal (the new one, or back for Undo). With `notify`, emails everyone on
 * the link who was emailed it before ("Proposal updated", from the rep). Returns who was emailed.
 */
export async function moveLinkTo(db: Client, quoteId: number, versionId: number, o: { notify?: boolean; baseUrl?: string; rep?: { name: string; email: string }; figures?: { label: string; was: string; now: string }[] } = {}): Promise<{ versionNo: number; emailed: string[] }> {
  const live = await getDealShareLink(db, quoteId);
  if (!live) throw httpError('There’s no shared link for this deal', 400);
  const v = await db.execute({ sql: 'SELECT v.version_no, v.status, q.deal_id FROM quote_versions v JOIN quotes q ON q.id = v.quote_id WHERE v.id = ?', args: [versionId] });
  if (!v.rows.length || Number(v.rows[0].deal_id) !== live.dealId) throw httpError('That version isn’t part of this deal', 400);
  if (v.rows[0].status === 'draft') throw httpError('Save the version first', 400);
  await db.execute({ sql: "UPDATE share_links SET version_id = ?, updated_at = datetime('now') WHERE id = ?", args: [versionId, live.id] });
  const versionNo = Number(v.rows[0].version_no);
  const emailed: string[] = [];
  if (o.notify && o.baseUrl && o.rep) {
    const cfg = await emailConfig(db, 'updated');
    if (!cfg.enabled) throw httpError('The “Proposal updated” email is turned off in Templates → Emails.', 400);
    const l = (await linkByToken(db, live.token))!;
    for (const p of l.people.filter((x) => x.emailedAt)) {
      const e = updatedEmail({ baseUrl: o.baseUrl, url: linkUrl(o.baseUrl, l.token), email: p.email, first: firstNameOf(p.name, p.email), repName: o.rep.name, dealName: l.dealName, proposalName: proposalNameOf(l, l.dealName), figures: (o.figures ?? []).slice(0, 4), t: cfg.text });
      await mailer().send({ fromName: `${o.rep.name} (Teton)`, to: p.email, replyTo: o.rep.email, ...e });
      emailed.push(p.email);
    }
  }
  return { versionNo, emailed };
}
