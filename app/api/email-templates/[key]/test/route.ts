import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { emailDef, wording, type EmailText } from '@/lib/email/registry';
import { renderSample } from '@/lib/email/samples';
import { baseUrlOf, mailer } from '@/lib/email/send';

/** Send yourself the email with the wording being edited and sample data (admins). */
export async function POST(req: Request, { params }: { params: { key: string } }) {
  try {
    const u = await requireApiUser({ admin: true });
    const d = emailDef(params.key);
    if (!d) throw Object.assign(new Error('Unknown email'), { status: 404 });
    const b = (await req.json()) as { text?: EmailText };
    const m = renderSample(d.key, wording(d, b.text ?? {}), baseUrlOf(req), u.name);
    await mailer().send({ fromName: 'Teton Agreements', to: u.email, replyTo: null, subject: `[Test] ${m.subject}`, html: m.html, text: m.text });
    return NextResponse.json({ sent: true, to: u.email });
  } catch (e) {
    return jsonError(e);
  }
}
