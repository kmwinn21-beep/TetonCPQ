'use client';

/**
 * A calculator-only link: the ROI calculator fills the page (no tabs, no deal room). Under the title, who it was
 * prepared by, to reply to. Beside Download PDF, Share: who can open the link, and (if the rep allows it) adding a
 * colleague, who starts from Teton's case or a copy of this person's numbers. Teton sends no email: they copy the link
 * and send it themselves.
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { QuoteDraft } from '@/lib/quote/draft';
import type { StoredOutputs } from '@/lib/quote/outputs';
import { RoiCalcPage } from '@/components/roiCalc/RoiCalcPage';
import { useCalcNumbers } from '@/components/roiCalc/useCalcNumbers';
import { useProspectCalcNotes } from '@/components/roiCalc/CalcNotes';
import { SegGroup } from '@/components/form/SegGroup';
import { Collapse } from '@/components/form/fields';

interface Props {
  token: string;
  dealName: string;
  ownerName: string;
  ownerEmail: string;
  email: string;
  team: boolean;
  teamOnly: boolean;
  title: string;
  resourceId: number;
  draft: QuoteDraft;
  outputs: StoredOutputs;
  /** Days left when it's 7 or fewer, else null. */
  expiryWarning: number | null;
}

interface SharePerson {
  email: string;
  name: string | null;
  addedBy: string | null;
  you: boolean;
}
interface ShareState {
  people: SharePerson[];
  canAdd: boolean;
  myChanges: number;
}

const first = (s: string) => s.trim().split(/\s+/)[0] || s;
const initials = (name: string | null, email: string) =>
  (name ?? email.replace(/@.*/, ''))
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

export function ProspectCalcView(p: Props) {
  const cn = useCalcNumbers(p.token, true);
  const calcNotes = useProspectCalcNotes(p.token);
  const [share, setShare] = useState<ShareState | null>(null);
  const [open, setOpen] = useState(false);
  const owner = first(p.ownerName);
  // Opening the link counts as opening the calculator; time on it is counted while the page is in view.
  const track = (events: Array<Record<string, unknown>>) => {
    if (p.team) return;
    void fetch(`/api/share/${p.token}/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ events }), keepalive: true }).catch(() => {});
  };
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    track([{ target: 'item', resourceId: p.resourceId, kind: 'open' }]);
    let last = Date.now();
    const beat = () => {
      const sec = Math.min(60, Math.round((Date.now() - last) / 1000));
      last = Date.now();
      if (sec >= 2 && document.visibilityState === 'visible') track([{ target: 'item', resourceId: p.resourceId, kind: 'time', value: sec }]);
    };
    const t = window.setInterval(beat, 30000);
    const hide = () => beat();
    window.addEventListener('pagehide', hide);
    return () => (window.clearInterval(t), window.removeEventListener('pagehide', hide));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const loadShare = () =>
    void fetch(`/api/share/${p.token}/calculator/people`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: ShareState | null) => j && setShare(j));
  useEffect(loadShare, [p.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const shareBtn = !p.team && share && (share.canAdd || share.people.length > 1) && (
    <button type="button" onClick={() => (loadShare(), setOpen(true))} className="h-[34px] px-3.5 rounded-[9px] bg-[#1B2430] text-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap hover:bg-black transition-colors duration-150" aria-haspopup="dialog">
      <span aria-hidden="true">⇪</span> Share
    </button>
  );
  const byline = (
    <>
      Prepared for <b className="text-[#1B2430] font-semibold">{p.dealName}</b> by {owner} at Teton
      {p.ownerEmail && !p.team && (
        <>
          {' · '}
          <a className="font-semibold text-[#1F5FB5] hover:underline" href={`mailto:${p.ownerEmail}?subject=${encodeURIComponent(`${p.dealName} ROI`)}`}>
            Reply to {owner}
          </a>
        </>
      )}
    </>
  );
  return (
    <div className="min-h-screen bg-[#FAF8F4]" data-prospect style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <header className="no-print sticky top-0 z-30 bg-white border-b border-[#ECE8DF]">
        <div className="flex items-center gap-3 px-3 sm:px-6 h-11 sm:h-[60px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/TetonLogoWordmark.png" alt="Teton" width={3037} height={686} className="h-[18px] sm:h-[22px] w-auto" />
          <span className="hidden sm:block min-w-0 truncate border-l border-[#E6E8EB] pl-3 text-[13px] text-[#6B7380]">
            ROI calculator for <b className="text-[#1B2430]">{p.dealName}</b>
          </span>
          <span className="flex-1" />
          <span className="hidden md:flex items-center gap-2 text-[12px] text-[#6B7380] min-w-0" title={p.email}>
            <span className="w-7 h-7 rounded-full bg-[#E7E2FB] text-[#6A5BC7] grid place-items-center text-[11px] font-bold flex-shrink-0">{initials(null, p.email)}</span>
            <span className="truncate max-w-[220px]">{p.email}</span>
          </span>
        </div>
        {p.team && (
          <p className="border-t border-[#D6E6FB] bg-[#EEF5FE] px-3 sm:px-4 py-1 sm:py-1.5 text-center text-[11.5px] sm:text-[12.5px] leading-snug text-[#1F4F96]">
            {p.teamOnly ? 'Team only · nobody outside Teton can open this yet' : 'You’re viewing as the Teton team: this is what they see. Your visit and changes aren’t saved.'}
          </p>
        )}
        {p.expiryWarning != null && (
          <p role="status" className="border-t border-[#F5D9A8] bg-[#FFF6E5] px-4 py-1.5 text-center text-[12.5px] text-[#7A4B00]">
            {p.expiryWarning <= 0 ? 'This link expires at the end of today.' : `This link expires in ${p.expiryWarning} day${p.expiryWarning === 1 ? '' : 's'}.`} Ask {owner} for more time if you need it.
          </p>
        )}
      </header>
      {cn.ready ? (
        <RoiCalcPage
          draft={p.draft}
          outputs={p.outputs}
          overrides={cn.canEdit ? cn.overrides : {}}
          onChange={cn.canEdit ? cn.change : undefined}
          lockPerf={cn.lockPerf}
          title={p.title}
          welcome={cn.welcome}
          onWelcomeDone={cn.doneWelcome}
          person={cn.name}
          standalone
          pdfFile={(o) => `/api/share/${encodeURIComponent(p.token)}/calculator/pdf?o=${encodeURIComponent(JSON.stringify(o))}`}
          byline={byline}
          actions={shareBtn}
          onDownload={() => track([{ target: 'item', resourceId: p.resourceId, kind: 'download' }])}
          notes={calcNotes.slots}
        />
      ) : (
        <p className="px-8 pt-8 text-[14px] text-[#6B7380]">Loading your numbers…</p>
      )}
      {calcNotes.ui}
      {open && share && createPortal(<CalcShareDialog token={p.token} owner={owner} state={share} onState={setShare} onClose={() => setOpen(false)} />, document.body)}
    </div>
  );
}

/** "Share the calculator": who can open the link, and add someone (a bottom sheet on phones). */
function CalcShareDialog({ token, owner, state, onState, onClose }: { token: string; owner: string; state: ShareState; onState: (s: ShareState) => void; onClose: () => void }) {
  const [closing, setClosing] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [from, setFrom] = useState<'teton' | 'copy'>('teton');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const url = `${typeof window === 'undefined' ? '' : window.location.origin}/p/${token}`;
  const close = () => {
    setClosing(true);
    setTimeout(onClose, 180);
  };
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      window.prompt('Copy the link:', url);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };
  const add = async () => {
    setBusy(true);
    setError(null);
    const r = await fetch(`/api/share/${token}/calculator/people`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, email, startFrom: from }) });
    const j = (await r.json().catch(() => ({}))) as ShareState & { error?: string };
    setBusy(false);
    if (!r.ok) return setError(j.error ?? 'Couldn’t add them. Try again.');
    onState(j);
    setJustAdded(email.trim().toLowerCase());
    setName('');
    setEmail('');
    setFrom('teton');
    await copy();
  };
  const who = first(name) || 'They';
  const field = 'w-full h-10 rounded-[10px] border border-[#D5D9DE] px-3 text-[13px] outline-none focus:border-[#3F8CEA] focus:ring-[3px] focus:ring-[#3F8CEA]/15';
  const label = 'mb-1.5 text-[10.5px] font-bold uppercase tracking-[.8px] text-[#8A919C]';
  const added = state.people.find((x) => x.email === justAdded);
  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center text-left text-[#1B2430]" role="dialog" aria-modal="true" aria-label="Share the calculator" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className={`absolute inset-0 bg-black/45 transition-opacity duration-200 motion-reduce:transition-none ${closing ? 'opacity-0' : 'opacity-100 [animation:fadeIn_.2s_ease-out]'}`} onClick={close} />
      <div
        className={`relative w-full sm:w-[480px] max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white shadow-[0_24px_60px_rgba(0,0,0,.3)] transition-[opacity,transform] duration-200 motion-reduce:transition-none ${closing ? 'opacity-0 translate-y-3' : 'max-sm:[animation:sheetUp_.25s_ease-out] sm:[animation:fadeScale_.2s_ease-out] motion-reduce:[animation:none]'}`}
      >
        <div className="sm:hidden mx-auto mt-2 h-1 w-10 rounded-full bg-[#D5D9DE]" aria-hidden="true" />
        <div className="flex items-start gap-3 px-5 pt-4 sm:pt-5 pb-3 border-b border-[#F0EEEA]">
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold">Share the calculator</h2>
            <p className="mt-0.5 text-[12.5px] text-[#6B7380]">{state.canAdd ? `People you add sign in to this link with their email. ${owner} at Teton is told who you add.` : 'Who can open this link.'}</p>
          </div>
          <button type="button" className="ml-auto w-8 h-8 flex-shrink-0 rounded-lg border border-[#E1E4E8] text-[#6B7380] hover:bg-[#F7F7F5] text-xs" onClick={close} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-2">
          <p className={label}>Who can open it</p>
          <ul className="mb-4 rounded-[12px] border border-[#F0EEEA] divide-y divide-[#F0EEEA]">
            {state.people.map((x) => (
              <li key={x.email} className={`flex items-center gap-2.5 px-3 py-2 ${x.email === justAdded ? '[animation:fadeIn_.3s_ease-out] bg-[#F4FBF6]' : ''}`}>
                <span className="w-8 h-8 rounded-full bg-[#E7E2FB] text-[#6A5BC7] grid place-items-center text-[11px] font-bold flex-shrink-0">{initials(x.name, x.email)}</span>
                <span className="flex-1 min-w-0">
                  <b className="block truncate text-[13px] font-semibold">{x.name ?? x.email}</b>
                  {x.name && <small className="block truncate text-[11.5px] text-[#6B7380]">{x.email}</small>}
                </span>
                <span className="text-[11px] text-[#8A919C] whitespace-nowrap">{x.you ? 'You' : x.email === justAdded ? 'Just added' : x.addedBy ? `added by ${x.addedBy === 'you' ? 'you' : first(x.addedBy)}` : `added by ${owner}`}</span>
              </li>
            ))}
          </ul>
          {state.canAdd && (
            <>
              <p className={label}>Add someone</p>
              <div className="grid sm:grid-cols-[minmax(0,.8fr)_minmax(0,1.2fr)] gap-2 mb-3">
                <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Their name" autoComplete="off" />
                <input className={field} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Work email" aria-label="Their work email" type="email" autoComplete="off" />
              </div>
              <p className="mb-1.5 text-[12px] font-semibold">{who === 'They' ? 'They start from' : `${who} starts from`}</p>
              <SegGroup className="relative grid grid-cols-2 gap-1 rounded-[12px] bg-[#F4F2EE] p-[3px] mb-2" thumbClass="bg-white shadow-sm rounded-[10px] ring-1 ring-[#1B2430]" label="They start from">
                {(['teton', 'copy'] as const).map((f) => {
                  const off = f === 'copy' && state.myChanges === 0;
                  return (
                    <button key={f} type="button" role="radio" aria-checked={from === f} disabled={off} onClick={() => setFrom(f)} className={`relative z-[1] min-h-[50px] rounded-[10px] px-3 py-2 text-left transition-colors duration-200 disabled:cursor-not-allowed ${off ? 'opacity-50' : ''}`}>
                      <b className="block text-[12.5px] font-semibold">{f === 'teton' ? 'Teton’s case' : 'A copy of my numbers'}</b>
                      <span className="block text-[11px] leading-snug text-[#6B7380]">{f === 'teton' ? 'A clean start' : off ? 'You haven’t changed any yet' : `Your ${state.myChanges} change${state.myChanges === 1 ? '' : 's'}. Theirs from then on.`}</span>
                    </button>
                  );
                })}
              </SegGroup>
              <Collapse open={!!error}>
                <p role="alert" className="mb-2 rounded-[9px] bg-[#FDF0EE] px-3 py-2 text-[12.5px] text-[#B4442C]">
                  {error}
                </p>
              </Collapse>
            </>
          )}
          <Collapse open={!!added}>
            <p role="status" className="mb-2 rounded-[10px] bg-[#EEF5FE] px-3 py-2 text-[12px] leading-snug text-[#1F4F96]">
              Link copied. Send it to {added ? first(added.name ?? added.email) : ''} yourself: they’ll sign in with {added?.email} the first time.
            </p>
          </Collapse>
        </div>
        <div className="flex flex-wrap items-center gap-2 px-5 py-3.5 border-t border-[#F0EEEA] bg-[#FAFAFB] rounded-b-2xl pb-[max(0.875rem,env(safe-area-inset-bottom))]">
          <span className="flex-1 min-w-0 h-9 rounded-[10px] border border-[#D5D9DE] bg-[#F7F7F5] px-3 flex items-center text-[12px] text-[#4A515C] truncate max-sm:basis-full" title={url}>
            🔗 {url.replace(/^https?:\/\//, '')}
          </span>
          {state.canAdd && (name.trim() || email.trim()) ? (
            <button type="button" className="h-9 px-3.5 rounded-[10px] bg-[#1B2430] text-white text-[13px] font-semibold disabled:opacity-50 whitespace-nowrap max-sm:flex-1" disabled={busy || !name.trim() || !email.trim()} onClick={() => void add()}>
              {busy ? 'Adding…' : 'Add & copy link'}
            </button>
          ) : (
            <button type="button" className="h-9 px-3.5 rounded-[10px] border border-[#D5D9DE] bg-white text-[13px] font-semibold whitespace-nowrap max-sm:flex-1 transition-colors duration-200" onClick={() => void copy()}>
              {copied ? '✓ Copied' : 'Copy link'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
