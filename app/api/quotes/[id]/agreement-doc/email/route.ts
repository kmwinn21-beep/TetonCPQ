import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { teamActor } from '@/lib/agreement/server';
import { renderAgreementEmail, type AgreementEmailKind } from '@/lib/agreement/emails';
import { baseUrlOf, mailer } from '@/lib/email/send';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const text = (v: unknown, n: number) => (typeof v === 'string' ? v.slice(0, n) : null);

/**
 * The agreement emails, as a test: { kind: 'sent' | 'responded', docIds, intro?, note?, subject? } renders the email
 * (and the defaults, and the deal owner's address); with send: true and to, it emails a test copy there. Nothing goes
 * to the prospect from here.
 */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const { db, dealId, actor } = await teamActor(params.id);
    if (!actor.caps.review) throw Object.assign(new Error('You don’t have permission to send agreement emails'), { status: 403 });
    const b = (await req.json()) as Record<string, unknown>;
    const kind: AgreementEmailKind = b.kind === 'responded' ? 'responded' : 'sent';
    const docIds = (Array.isArray(b.docIds) ? b.docIds : []).map(Number).filter((n) => n > 0).slice(0, 8);
    const email = await renderAgreementEmail(db, dealId, actor, baseUrlOf(req), { kind, docIds, intro: text(b.intro, 600), note: text(b.note, 2000), subject: text(b.subject, 200) });
    const owner = (await db.execute({ sql: 'SELECT u.email, u.name FROM deals d JOIN users u ON u.id = d.owner_id WHERE d.id = ?', args: [dealId] })).rows[0];
    if (b.send === true) {
      const to = String(b.to ?? '').trim().toLowerCase();
      if (!EMAIL.test(to) || to.length > 200) throw Object.assign(new Error('Enter an email address to send the test to'), { status: 400 });
      const me = (await db.execute({ sql: 'SELECT email FROM users WHERE id = ?', args: [actor.id] })).rows[0];
      await mailer().send({ fromName: `${actor.name || 'Teton'} · Teton`, to, replyTo: me ? String(me.email) : null, subject: `[Test] ${email.subject}`, html: email.html, text: email.text, headers: { 'X-Teton-Test': 'agreement' } });
      return NextResponse.json({ sent: true, to });
    }
    return NextResponse.json({ ...email, ownerEmail: owner ? String(owner.email) : null, ownerName: owner ? String(owner.name ?? '') : null });
  } catch (e) {
    return jsonError(e);
  }
}
