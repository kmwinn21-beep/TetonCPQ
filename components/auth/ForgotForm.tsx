'use client';

import Link from 'next/link';
import { useState } from 'react';

/** Asks for a reset link. The answer is always the same, whether or not the email has an account. */
export function ForgotForm() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const r = await fetch('/api/auth/forgot', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) });
    const j = (await r.json().catch(() => ({}))) as { message?: string };
    setSent(j.message ?? 'If that email has an account, we sent a link to choose a new password.');
    setBusy(false);
  }

  if (sent)
    return (
      <div className="space-y-4 text-sm">
        <p role="status" className="rounded bg-teton-pale-green px-3 py-2">{sent}</p>
        <p className="text-teton-ui-gray">The link works once and for a day. Nothing came? Check spam, or ask an admin to send a reset from Settings → Users.</p>
        <Link href="/login" className="btn-secondary flex w-full justify-center">Back to sign in</Link>
      </div>
    );
  return (
    <form onSubmit={submit} className="space-y-4">
      <div>
        <label htmlFor="fg-email" className="label">Email</label>
        <input id="fg-email" type="email" autoComplete="email" className="input-field" required value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      <button className="btn-primary w-full" disabled={busy}>{busy ? 'Please wait…' : 'Send link'}</button>
      <p className="text-center text-sm"><Link href="/login" className="text-[#1F5FB5] hover:underline">Back to sign in</Link></p>
    </form>
  );
}
