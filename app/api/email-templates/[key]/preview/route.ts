import { NextResponse } from 'next/server';
import { jsonError } from '@/lib/db/server';
import { requireApiUser } from '@/lib/auth/server';
import { emailDef, wording, type EmailText } from '@/lib/email/registry';
import { renderSample } from '@/lib/email/samples';
import { baseUrlOf } from '@/lib/email/send';

/** The email with the wording being edited ({ text }), filled with sample data. */
export async function POST(req: Request, { params }: { params: { key: string } }) {
  try {
    const u = await requireApiUser();
    const d = emailDef(params.key);
    if (!d) throw Object.assign(new Error('Unknown email'), { status: 404 });
    const b = (await req.json()) as { text?: EmailText };
    const m = renderSample(d.key, wording(d, b.text ?? {}), baseUrlOf(req), u.name);
    return NextResponse.json({ subject: m.subject, html: m.html });
  } catch (e) {
    return jsonError(e);
  }
}
