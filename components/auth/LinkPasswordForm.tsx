'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** Choose a password from a one-time link (invite: also confirm the name; the email is fixed). Signs them in. */
export function LinkPasswordForm({ token, invite, name, email, minLength }: { token: string; invite: boolean; name: string; email: string; minLength: number }) {
  const router = useRouter();
  const [v, setV] = useState({ name, password: '', confirm: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const short = v.password.length > 0 && v.password.length < minLength;
  const mismatch = v.confirm.length > 0 && v.confirm !== v.password;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (v.password !== v.confirm) return setError('The passwords don’t match');
    setBusy(true);
    setError(null);
    const res = await fetch('/api/auth/invite', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, password: v.password, ...(invite ? { name: v.name } : {}) }) });
    if (!res.ok) {
      setError((await res.json().catch(() => ({}))).error ?? 'Something went wrong');
      setBusy(false);
      if (res.status === 410) router.refresh();
      return;
    }
    router.push('/deals');
    router.refresh();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      {invite && (
        <div>
          <label htmlFor="lp-name" className="label">Name</label>
          <input id="lp-name" className="input-field" autoComplete="name" required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} />
        </div>
      )}
      <div>
        <label htmlFor="lp-email" className="label">Email</label>
        <input id="lp-email" type="email" className="input-field bg-teton-almost-white text-teton-dark-gray" value={email} readOnly aria-readonly="true" autoComplete="username" />
      </div>
      <div>
        <label htmlFor="lp-pw" className="label">{invite ? 'Password' : 'New password'}</label>
        <input id="lp-pw" type="password" className="input-field" autoComplete="new-password" required minLength={minLength} value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} />
        <p className={`hint ${short ? 'text-[#B3402A]' : ''}`}>At least {minLength} characters</p>
      </div>
      <div>
        <label htmlFor="lp-confirm" className="label">Confirm password</label>
        <input id="lp-confirm" type="password" className="input-field" autoComplete="new-password" required value={v.confirm} onChange={(e) => setV({ ...v, confirm: e.target.value })} />
        {mismatch && <p className="hint text-[#B3402A]">The passwords don’t match</p>}
      </div>
      {error && <p role="alert" className="text-sm bg-teton-red/30 rounded px-2 py-1">{error}</p>}
      <button className="btn-primary w-full" disabled={busy}>{busy ? 'Please wait…' : invite ? 'Create account' : 'Save password'}</button>
    </form>
  );
}
