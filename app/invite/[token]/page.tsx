import type { Metadata } from 'next';
import Link from 'next/link';
import { getDb } from '@/lib/db/client';
import { getRole } from '@/lib/data/roles';
import { checkToken, INVITE_DAYS } from '@/lib/data/userTokens';
import { MIN_PASSWORD_LENGTH } from '@/lib/auth/password';
import { AuthCard } from '@/components/auth/AuthCard';
import { LinkPasswordForm } from '@/components/auth/LinkPasswordForm';

export const dynamic = 'force-dynamic';
// Keep the token out of Referer headers.
export const metadata: Metadata = { referrer: 'no-referrer', robots: { index: false } };

const first = (n: string | null) => (n ?? '').trim().split(/\s+/)[0] || null;

/** A one-time link from an invite or password reset email. Dead links all show the same card. */
export default async function InvitePage({ params }: { params: { token: string } }) {
  const db = await getDb();
  const link = await checkToken(db, params.token);
  if (!link) {
    return (
      <AuthCard title="This link has expired">
        <div className="space-y-3 text-sm text-teton-dark-gray">
          <p>Invite links work once and for {INVITE_DAYS} days; password reset links work once and for a day.</p>
          <p>Ask an admin to send you a new invite. If you already set up your account, sign in instead, or use “Forgot password?” there.</p>
          <Link href="/login" className="btn-primary flex w-full justify-center">Go to sign in</Link>
        </div>
      </AuthCard>
    );
  }
  const invite = link.purpose === 'invite';
  const role = (await getRole(db, link.user.role))?.name ?? link.user.role;
  const sender = first(link.sentBy);
  return (
    <AuthCard
      title={invite ? 'Set up your account' : 'Choose a new password'}
      subtitle={invite ? `${sender ? `${sender} invited you` : 'You’re invited'} as ${/^[aeiou]/i.test(role) ? 'an' : 'a'} ${role}. Choose a password to finish.` : 'Your current password keeps working until you save a new one.'}
    >
      <LinkPasswordForm token={params.token} invite={invite} name={link.user.name} email={link.user.email} minLength={MIN_PASSWORD_LENGTH} />
    </AuthCard>
  );
}
