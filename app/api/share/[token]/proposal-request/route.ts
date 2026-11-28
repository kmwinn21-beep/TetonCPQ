import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { prospectFor } from '@/lib/resources/server';
import { getVersion } from '@/lib/data/quotes';
import { proposalFormInfo, requestProposal, summarizeRequest, type ProposalInput } from '@/lib/data/proposalRequests';
import { firstNameOf, proposalRequestEmail } from '@/lib/email/templates';
import { baseUrlOf, mailer } from '@/lib/email/send';

/** What "Request a proposal" shows: the deal's communities so far, and whether anyone has asked. */
export async function GET(_req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    return NextResponse.json({ ...(await proposalFormInfo(db, l)), content: l.content, me: who.email.toLowerCase(), team: !!who.team, ownerName: l.ownerName, ownerEmail: l.ownerEmail, dealName: l.dealName }, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return jsonError(e);
  }
}

/** Ask for a proposal. Never written to the deal: the owner gets an email, a notification and a banner. */
export async function POST(req: Request, { params }: { params: { token: string } }) {
  try {
    const { db, l, who } = await prospectFor(params.token);
    if (who.team) return NextResponse.json({ error: 'You’re viewing as the Teton team. Only the prospect can request a proposal.' }, { status: 403 });
    const email = who.email.toLowerCase();
    const name = who.name || l.people.find((p) => p.email === email)?.name || null;
    const { payload } = await requestProposal(db, l, { email, name }, (await req.json()) as ProposalInput);
    if (l.ownerEmail) {
      const v = await getVersion(db, l.versionId);
      const base = baseUrlOf(req);
      const msg = proposalRequestEmail({ baseUrl: base, url: `${base}/quotes/${v?.quoteId ?? ''}`, who: name || email, first: firstNameOf(name, email), dealName: l.dealName, payload, summary: summarizeRequest(payload) });
      await mailer()
        .send({ fromName: 'Teton Proposals', to: l.ownerEmail, replyTo: email, ...msg })
        .catch((e) => console.error('proposal request email not sent', e));
    }
    return NextResponse.json({ ok: true, payload, me: email, ...(await proposalFormInfo(db, l)) });
  } catch (e) {
    return jsonError(e);
  }
}
