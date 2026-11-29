'use client';

/**
 * The prospect's Agreement tab, on top: "Ready for your signature" with SignuDoc's signing inside the tab (?sign=1
 * from the "Ready to sign" email opens it straight away), who else signs, and the signed copy when everyone has.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { SignFrame } from '@/components/agreement/Signing';

interface PSigner {
  name: string;
  side: 'prospect' | 'teton';
  status: 'waiting' | 'viewed' | 'signed' | 'declined';
  signedAt: string | null;
  me: boolean;
}
interface PState {
  request: { status: string; documents: Array<{ name: string }>; note: string | null; expiresOn: string; sentBy: string | null; completedAt: string | null; hasSigned: boolean; signers: PSigner[] } | null;
  canSign?: boolean;
}
const day = (at: string | null) => {
  if (!at) return '';
  const d = new Date(at.length <= 10 ? `${at}T12:00:00Z` : `${at.replace(' ', 'T')}Z`);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

export function ProspectSigning({ token }: { token: string }) {
  const [s, setS] = useState<PState | null>(null);
  const [frame, setFrame] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const auto = useRef(false);
  const load = useCallback(async () => {
    const r = await fetch(`/api/share/${token}/signature`, { cache: 'no-store' }).catch(() => null);
    if (r?.ok) setS((await r.json()) as PState);
  }, [token]);
  const open = useCallback(async () => {
    setBusy(true);
    setErr(null);
    const r = await fetch(`/api/share/${token}/signature`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'link' }) }).catch(() => null);
    const j = (await r?.json().catch(() => ({}))) as { url?: string; error?: string } | undefined;
    setBusy(false);
    if (r?.ok && j?.url) setFrame(j.url);
    else setErr(r ? j?.error ?? 'Signing is temporarily unavailable. Try again in a few minutes.' : 'Signing is temporarily unavailable. Try again in a few minutes.');
  }, [token]);
  useEffect(() => {
    void load();
  }, [load]);
  // From the "Ready to sign" email: open signing straight away.
  useEffect(() => {
    if (auto.current || !s?.canSign) return;
    if (new URLSearchParams(window.location.search).get('sign') === '1') {
      auto.current = true;
      void open();
    }
  }, [s, open]);
  const r = s?.request;
  if (!r || (r.status !== 'sent' && r.status !== 'completed')) return null;
  const docs = r.documents.map((d) => d.name).join(' and ');
  const me = r.signers.find((x) => x.me);
  const others = r.signers.filter((x) => !x.me);
  return (
    <div className="px-4 pt-4 sm:px-5">
      {r.status === 'completed' ? (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#CFE8D7] bg-[#F4FBF6] px-4 py-3.5 [animation:fadeIn_.25s_ease-out] motion-reduce:[animation:none]">
          <div className="min-w-0 flex-1">
            <p className="text-[14px] font-semibold text-[#1F6B3A]">✓ Signed by everyone · {day(r.completedAt)}</p>
            <p className="text-[12.5px] text-teton-dark-gray">The {docs} {r.documents.length > 1 ? 'are' : 'is'} signed. A copy was emailed to everyone with agreement access.</p>
          </div>
          {r.hasSigned && <a href={`/api/share/${token}/signature?file=signed`} className="btn-secondary text-sm">⤓ Signed copy</a>}
        </div>
      ) : (
        <div className="rounded-2xl border border-[#DCD3F3] bg-[#F6F3FD] px-4 py-3.5 [animation:fadeIn_.25s_ease-out] motion-reduce:[animation:none]">
          <div className="flex flex-wrap items-center gap-3">
            <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#EEE9FB] text-[18px] text-[#5B3FA8]">✍</span>
            <div className="min-w-0 flex-1">
              <p className="text-[14.5px] font-semibold text-[#3E2A7A]">{s?.canSign ? 'Ready for your signature' : me?.status === 'signed' ? 'You’ve signed. Thank you!' : 'Out for signature'}</p>
              <p className="text-[12.5px] text-teton-dark-gray">
                {s?.canSign ? `The final ${docs}${r.sentBy ? ` from ${r.sentBy.split(' ')[0]}` : ''}. It takes about two minutes.` : me?.status === 'signed' ? 'You’ll get the signed copy by email when everyone has signed.' : `The final ${docs}.`}{me?.status === 'signed' ? '' : ` Open until ${day(r.expiresOn)}.`}
              </p>
            </div>
            {s?.canSign && <button type="button" disabled={busy} onClick={() => void open()} className="btn-primary min-h-[44px] !bg-[#5B3FA8] text-sm">{busy ? 'Opening…' : 'Review and sign'}</button>}
          </div>
          {r.note && <p className="mt-2.5 rounded-lg bg-white px-3 py-2 text-[12.5px] text-teton-dark-gray">“{r.note}”</p>}
          {others.length > 0 && (
            <ul className="mt-2.5 flex flex-wrap gap-1.5">
              {r.signers.map((x, i) => (
                <li key={i} className={`rounded-full px-2.5 py-1 text-[11.5px] font-semibold ${x.status === 'signed' ? 'bg-[#E3F4E8] text-[#1F6B3A]' : 'bg-white text-teton-ui-gray'}`}>
                  {x.status === 'signed' ? '✓ ' : ''}{x.me ? 'You' : x.name}{x.side === 'teton' ? ' (Teton, signs last)' : ''}
                </li>
              ))}
            </ul>
          )}
          {err && <p role="alert" className="mt-2 text-[12.5px] text-[#B4442C]">{err}</p>}
        </div>
      )}
      {frame && <SignFrame url={frame} title={`Sign the ${docs}`} onClose={() => (setFrame(null), void load())} onDone={() => (setFrame(null), void load())} />}
    </div>
  );
}
