'use client';

/**
 * A decision-matrix-only link: the matrix fills the page (no tabs, no deal room). The header says who prepared it,
 * and Team opens the evaluation team: how far each person has scored, and (if the rep allows it) adding a teammate.
 * Teton sends no email: they copy the link and send it themselves. The first time someone opens it, a welcome card
 * explains the three steps and asks what Teton should see (private to start).
 */
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { MxShare } from '@/lib/matrix/model';
import { ProspectMatrix } from './MatrixPages';
import { SHARE } from './DecisionMatrix';
import { SegGroup } from '@/components/form/SegGroup';
import { Collapse } from '@/components/form/fields';

interface Props {
  token: string;
  dealName: string;
  ownerName: string;
  ownerEmail: string;
  email: string;
  name: string | null;
  team: boolean;
  teamOnly: boolean;
  resourceId: number;
  firstVisit: boolean;
  /** Days left when it's 7 or fewer, else null. */
  expiryWarning: number | null;
}

interface TeamPerson {
  name: string;
  email: string;
  role: string | null;
  done: number | null;
  need: number | null;
  you: boolean;
  addedBy: string | null;
}
interface TeamState {
  people: TeamPerson[];
  canAdd: boolean;
  ownerName: string;
}

const first = (s: string) => s.trim().split(/\s+/)[0] || s;
const initials = (name: string | null, email: string) =>
  (name && !name.includes('@') ? name : email.replace(/@.*/, ''))
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
const AV = ['#E7E2FB', '#E3EEFB', '#E4F4EA', '#FBEBDD', '#F6E3EA'];
const AVT = ['#6A5BC7', '#2F6FBF', '#2C7A4B', '#A45A1A', '#A3405F'];
const Avatar = ({ n, e, i, sm }: { n: string | null; e: string; i: number; sm?: boolean }) => (
  <span className={`${sm ? 'w-6 h-6 text-[9.5px] ring-2 ring-white' : 'w-8 h-8 text-[11px]'} rounded-full grid place-items-center font-bold flex-shrink-0`} style={{ background: AV[i % AV.length], color: AVT[i % AVT.length] }}>
    {initials(n, e)}
  </span>
);
const progressText = (p: TeamPerson) => (p.done == null || p.need == null ? '' : p.need > 0 && p.done >= p.need ? 'Done' : p.done === 0 ? 'Not started' : `${p.done.toLocaleString()} / ${p.need.toLocaleString()}`);

export function ProspectMatrixOnly(p: Props) {
  const owner = first(p.ownerName);
  const [team, setTeam] = useState<TeamState | null>(null);
  const [open, setOpen] = useState(false);
  const [welcome, setWelcome] = useState(p.firstVisit && !p.team);
  const [pick, setPick] = useState<MxShare>('hidden');
  const [starting, setStarting] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // The matrix reloads after the welcome so its privacy button shows the choice.
  const [gen, setGen] = useState(0);
  const track = (events: Array<Record<string, unknown>>) => {
    if (p.team) return;
    void fetch(`/api/share/${p.token}/events`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ events }), keepalive: true }).catch(() => {});
  };
  // Opening the link counts as opening the matrix; time on it is counted while the page is in view.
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
  const loadTeam = () =>
    void fetch(`/api/share/${p.token}/matrix/team`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: TeamState | null) => j && setTeam(j));
  useEffect(loadTeam, [p.token]); // eslint-disable-line react-hooks/exhaustive-deps

  const start = async () => {
    setStarting(true);
    setErr(null);
    const r = await fetch(`/api/share/${p.token}/matrix`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ share: pick }) });
    setStarting(false);
    if (!r.ok) return setErr(((await r.json().catch(() => ({}))) as { error?: string }).error ?? 'Couldn’t save. Try again.');
    setWelcome(false);
    setGen((g) => g + 1);
  };

  const others = (team?.people ?? []).filter((x) => !x.you);
  const teamBtn = team && (
    <button type="button" onClick={() => (loadTeam(), setOpen(true))} className="h-[34px] pl-1.5 pr-3 rounded-[9px] border border-[#E1E4E8] bg-white text-[12.5px] font-semibold inline-flex items-center gap-2 whitespace-nowrap hover:bg-[#F7F7F5] transition-colors duration-150" aria-haspopup="dialog">
      <span className="flex -space-x-1.5" aria-hidden="true">
        {others.slice(0, 3).map((x, i) => (
          <Avatar key={x.email} n={x.name} e={x.email} i={i + 1} sm />
        ))}
      </span>
      Team · {team.people.length}
    </button>
  );
  const firstName = p.name && !p.name.includes('@') ? first(p.name) : '';
  return (
    <div className="min-h-screen bg-[#FAF8F4]" data-prospect style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <header className="no-print sticky top-0 z-30 bg-white border-b border-[#ECE8DF]">
        <div className="flex items-center gap-2 sm:gap-3 px-3 sm:px-6 h-12 sm:h-[60px]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/TetonLogoWordmark.png" alt="Teton" width={3037} height={686} className="h-[18px] sm:h-[22px] w-auto" />
          <span className="hidden sm:block min-w-0 truncate border-l border-[#E6E8EB] pl-3 text-[13px] text-[#6B7380]">
            <b className="text-[#1B2430]">{p.dealName}</b> · Vendor decision matrix
          </span>
          <span className="flex-1" />
          <span className="hidden lg:flex items-center gap-2 text-[12px] text-[#6B7380] whitespace-nowrap">
            <span className="w-7 h-7 rounded-full bg-[#1B2430] text-white grid place-items-center text-[10.5px] font-bold">{initials(p.ownerName, p.ownerEmail)}</span>
            <span>
              Prepared by{' '}
              {p.ownerEmail && !p.team ? (
                <a className="font-semibold text-[#1F5FB5] hover:underline" href={`mailto:${p.ownerEmail}?subject=${encodeURIComponent(`${p.dealName} decision matrix`)}`}>
                  {owner} at Teton
                </a>
              ) : (
                <b className="text-[#1B2430]">{owner} at Teton</b>
              )}
            </span>
          </span>
          {teamBtn}
          <span className="hidden md:flex items-center gap-2 text-[12px] text-[#6B7380] min-w-0" title={p.email}>
            <Avatar n={p.name} e={p.email} i={0} />
            <span className="truncate max-w-[200px]">{p.email}</span>
          </span>
          <span className="md:hidden" title={p.email}>
            <Avatar n={p.name} e={p.email} i={0} />
          </span>
        </div>
        {p.team && (
          <p className="border-t border-[#D6E6FB] bg-[#EEF5FE] px-3 sm:px-4 py-1 sm:py-1.5 text-center text-[11.5px] sm:text-[12.5px] leading-snug text-[#1F4F96]">
            {p.teamOnly ? 'Team only · nobody outside Teton can open this yet' : 'You’re viewing as the Teton team: scores show only as each person chose to share them.'}
          </p>
        )}
        {p.expiryWarning != null && (
          <p role="status" className="border-t border-[#F5D9A8] bg-[#FFF6E5] px-4 py-1.5 text-center text-[12.5px] text-[#7A4B00]">
            {p.expiryWarning <= 0 ? 'This link expires at the end of today.' : `This link expires in ${p.expiryWarning} day${p.expiryWarning === 1 ? '' : 's'}.`} Ask {owner} for more time if you need it.
          </p>
        )}
      </header>
      <p className="lg:hidden px-4 pt-3 text-[12px] text-[#6B7380]">
        <b className="text-[#1B2430] sm:hidden">{p.dealName} · </b>Prepared by {owner} at Teton
        {p.ownerEmail && !p.team && (
          <>
            {' · '}
            <a className="font-semibold text-[#1F5FB5] hover:underline" href={`mailto:${p.ownerEmail}?subject=${encodeURIComponent(`${p.dealName} decision matrix`)}`}>
              Reply
            </a>
          </>
        )}
      </p>
      <Collapse open={welcome}>
        <section className="px-3 sm:px-6 lg:px-8 pt-3 sm:pt-6 max-w-[1240px] mx-auto" aria-label="Welcome">
          <div className="rounded-2xl bg-white ring-1 ring-[#ECE8DF] shadow-[0_6px_24px_rgba(27,36,48,.06)] p-4 sm:p-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-[.08em] text-[#8A919C]">Welcome{firstName ? `, ${firstName}` : ''}</p>
              <h1 className="mt-1 text-[20px] sm:text-[22px] font-bold leading-tight text-[#1B2430]">Compare vendors with your team</h1>
              <p className="mt-1.5 text-[13px] leading-snug text-[#4A515C]">{owner} at Teton set this up so your team can score every vendor you’re looking at, on the same criteria, and see where you agree.</p>
              <ol className="mt-3 space-y-2 max-sm:hidden">
                {[
                  ['Set up', 'check the vendors and criteria. Anyone on your team can change them.'],
                  ['Score', 'each person scores on their own.'],
                  ['Results', 'combined scores, where vendors split, where your team disagrees. Print it for your committee.'],
                ].map(([t, d], i) => (
                  <li key={t} className="flex gap-2.5 text-[13px] leading-snug">
                    <span className="w-6 h-6 rounded-full bg-[#1B2430] text-white grid place-items-center text-[11px] font-bold flex-shrink-0">{i + 1}</span>
                    <span>
                      <b>{t}</b> · {d}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
            <div className="lg:border-l lg:border-[#F0EEEA] lg:pl-5">
              <p className="text-[13.5px] font-semibold text-[#1B2430]">First, what should Teton see?</p>
              <p className="mt-0.5 mb-2 text-[12px] text-[#6B7380]">Just for you. Each teammate chooses for themselves. Change it any time.</p>
              <SegGroup className="relative grid gap-1 rounded-[12px] bg-[#F4F2EE] p-[3px]" thumbClass="bg-white shadow-sm rounded-[10px] ring-1 ring-[#1B2430]" label="What Teton sees">
                {(['full', 'anon', 'hidden'] as const).map((k) => (
                  <button key={k} type="button" role="radio" aria-checked={pick === k} onClick={() => setPick(k)} className="relative z-[1] min-h-[48px] rounded-[10px] px-3 py-2 text-left flex items-start gap-2.5 transition-colors duration-200">
                    <span className="text-[15px] leading-5" aria-hidden="true">{SHARE[k].i}</span>
                    <span className="min-w-0">
                      <b className="block text-[13px] font-semibold text-[#1B2430]">{SHARE[k].t}</b>
                      <span className="block text-[11.5px] leading-snug text-[#6B7380]">{SHARE[k].d}</span>
                    </span>
                  </button>
                ))}
              </SegGroup>
              <Collapse open={!!err}>
                <p role="alert" className="mt-2 rounded-[9px] bg-[#FDF0EE] px-3 py-2 text-[12.5px] text-[#B4442C]">
                  {err}
                </p>
              </Collapse>
              <button type="button" className="mt-3 w-full sm:w-auto h-10 px-5 rounded-[10px] bg-[#1B2430] text-white text-[13.5px] font-semibold hover:bg-black disabled:opacity-50 transition-colors duration-150" disabled={starting} onClick={() => void start()}>
                {starting ? 'Saving…' : 'Start scoring'}
              </button>
            </div>
          </div>
        </section>
      </Collapse>
      <ProspectMatrix key={gen} token={p.token} />
      {open && team && createPortal(<TeamDialog token={p.token} owner={owner} state={team} onState={setTeam} onClose={() => setOpen(false)} />, document.body)}
    </div>
  );
}

/** "Your evaluation team": who's scoring, how far each has got, and add someone (a bottom sheet on phones). */
function TeamDialog({ token, owner, state, onState, onClose }: { token: string; owner: string; state: TeamState; onState: (s: TeamState) => void; onClose: () => void }) {
  const [closing, setClosing] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('');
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
    const r = await fetch(`/api/share/${token}/matrix/team`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name, email, role }) });
    const j = (await r.json().catch(() => ({}))) as TeamState & { error?: string };
    setBusy(false);
    if (!r.ok) return setError(j.error ?? 'Couldn’t add them. Try again.');
    onState(j);
    setJustAdded(email.trim().toLowerCase());
    setName('');
    setEmail('');
    setRole('');
    await copy();
  };
  const field = 'w-full h-10 rounded-[10px] border border-[#D5D9DE] px-3 text-[13px] outline-none focus:border-[#3F8CEA] focus:ring-[3px] focus:ring-[#3F8CEA]/15';
  const label = 'mb-1.5 text-[10.5px] font-bold uppercase tracking-[.8px] text-[#8A919C]';
  const added = state.people.find((x) => x.email === justAdded);
  const showProgress = state.people.some((x) => x.need != null);
  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center text-left text-[#1B2430]" role="dialog" aria-modal="true" aria-label="Your evaluation team" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <div className={`absolute inset-0 bg-black/45 transition-opacity duration-200 motion-reduce:transition-none ${closing ? 'opacity-0' : 'opacity-100 [animation:fadeIn_.2s_ease-out]'}`} onClick={close} />
      <div
        className={`relative w-full sm:w-[500px] max-h-[92dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-white shadow-[0_24px_60px_rgba(0,0,0,.3)] transition-[opacity,transform] duration-200 motion-reduce:transition-none ${closing ? 'opacity-0 translate-y-3' : 'max-sm:[animation:sheetUp_.25s_ease-out] sm:[animation:fadeScale_.2s_ease-out] motion-reduce:[animation:none]'}`}
      >
        <div className="sm:hidden mx-auto mt-2 h-1 w-10 rounded-full bg-[#D5D9DE]" aria-hidden="true" />
        <div className="flex items-start gap-3 px-5 pt-4 sm:pt-5 pb-3 border-b border-[#F0EEEA]">
          <div className="min-w-0">
            <h2 className="text-[17px] font-bold">Your evaluation team</h2>
            <p className="mt-0.5 text-[12.5px] text-[#6B7380]">{state.canAdd ? `People you add sign in to this link with their work email. ${owner} at Teton is told who you add.` : 'Everyone who can open this link.'}</p>
          </div>
          <button type="button" className="ml-auto w-8 h-8 flex-shrink-0 rounded-lg border border-[#E1E4E8] text-[#6B7380] hover:bg-[#F7F7F5] text-xs" onClick={close} aria-label="Close">
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-2">
          <p className={label}>{showProgress ? 'Scoring' : 'Who can open it'}</p>
          <ul className="mb-4 rounded-[12px] border border-[#F0EEEA] divide-y divide-[#F0EEEA]">
            {state.people.map((x, i) => {
              const pr = progressText(x);
              const done = pr === 'Done';
              return (
                <li key={x.email} className={`flex items-center gap-2.5 px-3 py-2 ${x.email === justAdded ? '[animation:fadeIn_.3s_ease-out] bg-[#F4FBF6]' : ''}`}>
                  <Avatar n={x.name} e={x.email} i={i} />
                  <span className="flex-1 min-w-0">
                    <b className="block truncate text-[13px] font-semibold">
                      {x.name}
                      {x.you && <span className="ml-1.5 rounded-full bg-[#F0EEEA] px-1.5 py-px text-[10.5px] font-bold text-[#6B7380]">You</span>}
                    </b>
                    <small className="block truncate text-[11.5px] text-[#6B7380]">{x.email === justAdded ? x.email : x.role || (x.addedBy ? `Added by ${x.addedBy === 'you' ? 'you' : first(x.addedBy)}` : x.email)}</small>
                  </span>
                  <span className={`text-[11.5px] whitespace-nowrap ${done ? 'font-semibold text-[#2C7A4B]' : 'text-[#8A919C]'}`}>{x.email === justAdded ? 'Just added' : done ? '✓ Done' : pr}</span>
                </li>
              );
            })}
          </ul>
          {state.canAdd ? (
            <>
              <p className={label}>Add someone</p>
              <div className="grid sm:grid-cols-2 gap-2 mb-2">
                <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" aria-label="Their name" autoComplete="off" />
                <input className={field} value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Work email" aria-label="Their work email" type="email" autoComplete="off" />
                <input className={`${field} sm:col-span-2`} value={role} maxLength={60} onChange={(e) => setRole(e.target.value)} placeholder="Role (optional), e.g. Director of Nursing" aria-label="Their role" autoComplete="off" />
              </div>
              <Collapse open={!!error}>
                <p role="alert" className="mb-2 rounded-[9px] bg-[#FDF0EE] px-3 py-2 text-[12.5px] text-[#B4442C]">
                  {error}
                </p>
              </Collapse>
            </>
          ) : (
            <p className="mb-3 rounded-[10px] bg-[#F7F7F5] px-3 py-2 text-[12px] leading-snug text-[#4A515C]">Ask {owner} at Teton to add someone.</p>
          )}
          <Collapse open={!!added}>
            <p role="status" className="mb-2 rounded-[10px] bg-[#EEF5FE] px-3 py-2 text-[12px] leading-snug text-[#1F4F96]">
              Link copied. Send it to {added ? first(added.name) : ''} yourself: they’ll get a sign-in code at {added?.email} the first time.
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
