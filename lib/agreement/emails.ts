/**
 * The agreement emails to the prospect built from the deal's documents: "Teton sent the documents" and "Teton
 * responded to your changes". The wording starts from Templates → Emails; the rep can preview, edit and test-send
 * them, and they go out when Teton sends a round (if the email is switched on).
 */
import type { Client } from '@libsql/client';
import { agreementDocsDefaults, agreementDocsEmail, type AgreementEmailDoc } from '@/lib/email/templates';
import { getDealDetails, signorsOfDetails } from '@/lib/data/dealDetails';
import { agreementNotes, getAgreement, type Actor, type DocMeta } from '@/lib/data/agreementDocs';
import { emailConfig } from '@/lib/email/registry';

export type AgreementEmailKind = 'sent' | 'responded';

const pillFor = (d: DocMeta): AgreementEmailDoc['pill'] =>
  d.status === 'final' || d.status === 'signed' ? { text: d.status === 'signed' ? 'Signed' : '✓ Final', tone: 'final' } : d.status === 'with_prospect' ? { text: 'Prospect Review', tone: 'turn' } : d.status === 'with_teton' ? { text: 'Teton Review', tone: 'teton' } : null;
const otherDetail = (d: DocMeta) =>
  d.status === 'final' || d.status === 'signed' ? 'Final · the clean Word file is on the Agreement tab' : d.status === 'with_teton' ? 'Still with Teton · we’ll email you when it’s ready' : d.status === 'with_prospect' ? 'Waiting for you' : 'Coming soon';

/** The documents as the email lists them: the chosen ones answered, the deal's other needed ones for the full picture ("responded"). */
export async function agreementEmailDocs(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, kind: AgreementEmailKind, docIds: number[]): Promise<AgreementEmailDoc[]> {
  const base = await getAgreement(db, dealId, actor);
  const needed = base.documents.filter((d) => !d.skipped);
  const chosen = needed.filter((d) => docIds.includes(d.id));
  const pick = chosen.length ? chosen : needed.slice(0, 1);
  const out: AgreementEmailDoc[] = [];
  for (const d of needed) {
    const on = pick.some((x) => x.id === d.id);
    if (!on) {
      if (kind === 'responded') out.push({ name: d.name, round: null, detail: otherDetail(d), pill: pillFor(d), answered: false });
      continue;
    }
    const v = await getAgreement(db, dealId, actor, d.id);
    if (kind === 'sent') {
      const t = [...v.rounds].reverse().find((r) => r.side === 'teton');
      const no = t?.no ?? 1;
      // Sent with others: say which are first drafts and which answer their redlines.
      const answers = pick.length > 1 && v.rounds.some((r) => r.side === 'prospect' && r.sent && r.no < no);
      out.push({ name: d.name, round: no, detail: pick.length > 1 ? `Round ${no} · ${answers ? 'Teton’s answer to your changes' : 'first draft'}` : `Round ${no} · ready for your review`, pill: { text: 'Prospect Review', tone: 'turn' }, answered: true });
      continue;
    }
    const p = [...v.rounds].reverse().find((r) => r.side === 'prospect' && r.sent);
    if (!p) {
      // Nothing of theirs to answer on this one: listed with the others.
      out.push({ name: d.name, round: null, detail: otherDetail(d), pill: pillFor(d), answered: false });
      continue;
    }
    const t = v.rounds.find((r) => r.side === 'teton' && r.no > p.no);
    const notes = (await agreementNotes(db, dealId, actor, d.id)).filter((n) => n.visibility === 'shared' && n.team);
    const rejected = p.changes.filter((c) => c.decision === 'rejected');
    out.push({
      name: d.name,
      round: t?.no ?? p.no + 1,
      detail: `Round ${t?.no ?? p.no + 1} · Teton’s response to your round ${p.no}`,
      pill: { text: 'Prospect Review', tone: 'turn' },
      tally: { accepted: p.changes.filter((c) => c.decision === 'accepted').length, rejected: rejected.length, edits: t?.changes.length ?? 0 },
      notAccepted: rejected.map((c) => ({ text: (c.inserted || c.deleted).slice(0, 160), note: [...notes].reverse().find((n) => n.changeId === c.id)?.body ?? null })),
      answered: true,
    });
  }
  return out;
}

export interface AgreementEmailRequest {
  kind: AgreementEmailKind;
  docIds: number[];
  intro?: string | null;
  note?: string | null;
  subject?: string | null;
}

/** The email as the prospect's signatory would get it, with the rep's edits, plus the defaults (to reset to). */
export async function renderAgreementEmail(db: Client, dealId: number, actor: Extract<Actor, { kind: 'team' }>, baseUrl: string, req: AgreementEmailRequest, to?: { name: string | null; email: string }) {
  const docs = await agreementEmailDocs(db, dealId, actor, req.kind, req.docIds);
  const { text: t } = await emailConfig(db, req.kind === 'responded' ? 'ag_responded' : 'ag_sent');
  const deal = (await db.execute({ sql: 'SELECT customer_name FROM deals WHERE id = ?', args: [dealId] })).rows[0];
  const det = await getDealDetails(db, dealId);
  const sig = signorsOfDetails(det).find((s) => s.first || s.email) ?? null;
  const link = (await db.execute({ sql: 'SELECT token FROM share_links WHERE deal_id = ? AND revoked_at IS NULL ORDER BY id DESC LIMIT 1', args: [dealId] })).rows[0];
  const firstDoc = req.docIds[0];
  const url = link ? `${baseUrl}/p/${String(link.token)}?tab=agreement${firstDoc ? `&doc=${firstDoc}` : ''}` : `${baseUrl}/`;
  const first = to ? to.name?.trim().split(/\s+/)[0] || null : sig?.first?.trim() || null;
  const input = { kind: req.kind, baseUrl, url, first, repName: actor.name || 'Teton', dealName: String(deal?.customer_name ?? 'Your organization'), docs, intro: req.intro, note: req.note, subject: req.subject, t };
  return { ...agreementDocsEmail(input), defaults: agreementDocsDefaults(input), shared: !!link, recipient: sig ? `${sig.first} ${sig.last}`.trim() : null };
}
