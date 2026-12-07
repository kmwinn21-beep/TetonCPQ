/** Sending the team's one-time links (invite, password reset) by email. */
import type { Client } from '@libsql/client';
import type { User } from '@/lib/auth/roles';
import { getRole } from '@/lib/data/roles';
import { issueToken, type TokenPurpose } from '@/lib/data/userTokens';
import { emailConfig } from '@/lib/email/registry';
import { baseUrlOf, mailer } from '@/lib/email/send';
import { teamEmail } from '@/lib/email/templates';

export const linkUrl = (req: Request, token: string) => `${baseUrlOf(req)}/invite/${token}`;

/** A fresh link (voiding the user's earlier one of that kind); emailed unless `email` is false. Returns its URL. */
export async function sendLink(db: Client, req: Request, user: User, purpose: TokenPurpose, sender: User | null, opts: { email?: boolean } = {}): Promise<{ url: string; expiresAt: string }> {
  const { token, expiresAt } = await issueToken(db, user.id, purpose, sender?.id ?? null);
  const url = linkUrl(req, token);
  if (opts.email !== false) {
    const role = (await getRole(db, user.role))?.name ?? user.role;
    const { text } = await emailConfig(db, purpose);
    const m = teamEmail({ kind: purpose, baseUrl: baseUrlOf(req), url, name: user.name, inviter: sender?.name ?? null, role, expiresAt, t: text });
    await mailer().send({ fromName: 'Teton Proposals', to: user.email, replyTo: sender?.email ?? null, subject: m.subject, html: m.html, text: m.text });
  }
  return { url, expiresAt };
}
