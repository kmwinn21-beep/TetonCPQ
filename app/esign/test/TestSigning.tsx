'use client';
import { useEffect, useRef, useState } from 'react';

const post = (type: string, extra: Record<string, unknown> = {}) => window.parent?.postMessage({ type, ...extra }, '*');

export default function TestSigning({ k, name, email, side, done }: { k: string; name: string; email: string; side: string; done: boolean }) {
  const [typed, setTyped] = useState(name);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<'open' | 'signed' | 'declined'>(done ? 'signed' : 'open');
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const viewed = useRef(false);

  useEffect(() => {
    if (viewed.current || done) return;
    viewed.current = true;
    fetch('/api/esign/test', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ k, action: 'view' }) }).catch(() => {});
  }, [k, done]);

  const act = async (action: 'sign' | 'decline') => {
    setBusy(true);
    setErr('');
    const r = await fetch('/api/esign/test', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ k, action, reason }) });
    setBusy(false);
    if (!r.ok) {
      const m = ((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Something went wrong';
      setErr(m);
      post('signudoc:error', { message: m });
      return;
    }
    setState(action === 'sign' ? 'signed' : 'declined');
    post(action === 'sign' ? 'signudoc:signed' : 'signudoc:declined');
  };

  return (
    <main className="flex min-h-screen flex-col bg-neutral-100 text-neutral-900">
      <div className="bg-amber-100 px-4 py-2 text-center text-xs font-medium text-amber-900">Test signing (SIGNUDOC_URL=test): not a legal signature</div>
      <iframe title="Documents to sign" src={`/api/esign/test?k=${encodeURIComponent(k)}`} className="min-h-[50vh] w-full flex-1 border-0 bg-white" />
      <div className="border-t border-neutral-200 bg-white p-4">
        {state === 'signed' ? (
          <p className="text-sm font-medium text-emerald-700">Signed. You can close this.</p>
        ) : state === 'declined' ? (
          <p className="text-sm font-medium text-rose-700">You declined to sign.</p>
        ) : declining ? (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Why are you declining? (optional)" className="h-11 flex-1 rounded-lg border border-neutral-300 px-3 text-sm" />
            <div className="flex gap-2">
              <button type="button" onClick={() => setDeclining(false)} className="h-11 rounded-lg px-4 text-sm text-neutral-600">Back</button>
              <button type="button" disabled={busy} onClick={() => act('decline')} className="h-11 rounded-lg bg-rose-600 px-4 text-sm font-semibold text-white disabled:opacity-60">Decline</button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="text-xs text-neutral-500">
              Signing as {name} ({email}){side === 'teton' ? ' for Teton' : ''}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input aria-label="Type your name to sign" value={typed} onChange={(e) => setTyped(e.target.value)} className="h-11 flex-1 rounded-lg border border-neutral-300 px-3 font-serif text-lg italic" />
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="h-5 w-5" /> I agree to sign electronically
              </label>
            </div>
            {err && <p className="text-sm text-rose-700">{err}</p>}
            <div className="flex justify-between gap-2">
              <button type="button" onClick={() => setDeclining(true)} className="h-11 rounded-lg px-3 text-sm text-neutral-600">Decline</button>
              <button type="button" disabled={busy || !agree || !typed.trim()} onClick={() => act('sign')} className="h-11 rounded-lg bg-violet-600 px-5 text-sm font-semibold text-white disabled:opacity-50">
                {busy ? 'Signing…' : 'Sign'}
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
