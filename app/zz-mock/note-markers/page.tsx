'use client';

/** MOCK (remove once built): markers on the room's page tabs and "On this page" nav for sections with a rep note. */
import { useState } from 'react';
import { PersonPhoto } from '@/components/resources/Person';

const G = '#66C995';
type Kind = 'dot' | 'icon' | 'face';
type Sec = { name: string; note?: 'video' | 'audio'; seen?: boolean };
const SECS: Sec[] = [
  { name: 'Welcome, Maple Grove!', note: 'video', seen: true },
  { name: 'Dana recommends', note: 'video' },
  { name: 'Teton demo: Jan 12' },
  { name: 'Case studies', note: 'audio' },
  { name: 'Resources' },
];
const TABS: { name: string; notes: number; unseen: number }[] = [
  { name: 'Overview', notes: 3, unseen: 2 },
  { name: 'Implementation', notes: 1, unseen: 1 },
  { name: 'Pricing & ROI', notes: 0, unseen: 0 },
];

function Play({ c = '#fff' }: { c?: string }) {
  return <svg viewBox="0 0 10 10" className="h-[7px] w-[7px]"><path d="M2.5 1.5v7l6-3.5z" fill={c} /></svg>;
}
function Mic({ c = '#fff' }: { c?: string }) {
  return <svg viewBox="0 0 10 10" className="h-[8px] w-[8px]"><rect x="3.5" y="1" width="3" height="5" rx="1.5" fill={c} /><path d="M2.3 4.8a2.7 2.7 0 0 0 5.4 0M5 7.6V9" stroke={c} strokeWidth="1" fill="none" /></svg>;
}

/** The marker itself: unseen notes are green (and pulse with the buttons); seen ones go quiet grey. */
function Mark({ kind, note, seen, pulse, dark }: { kind: Kind; note: 'video' | 'audio'; seen?: boolean; pulse: boolean; dark?: boolean }) {
  const anim = pulse && !seen ? ({ ['--ng' as string]: '102,201,149', animation: 'ng-pulse 1.6s ease-out 5' } as React.CSSProperties) : undefined;
  if (kind === 'dot') return <span style={{ ...anim, background: seen ? (dark ? '#8A919C' : '#C9CDD3') : G }} className="inline-block h-[7px] w-[7px] flex-none rounded-full" />;
  if (kind === 'icon')
    return (
      <span style={{ ...anim, background: seen ? (dark ? '#4A4F57' : '#E6E8EB') : G }} className="grid h-[15px] w-[15px] flex-none place-items-center rounded-full">
        {note === 'audio' ? <Mic c={seen ? (dark ? '#C9CDD3' : '#8A919C') : '#fff'} /> : <Play c={seen ? (dark ? '#C9CDD3' : '#8A919C') : '#fff'} />}
      </span>
    );
  return (
    <span style={anim} className={`relative flex-none rounded-full ${seen ? 'opacity-50 grayscale' : ''}`}>
      <span className="block rounded-full" style={{ boxShadow: `0 0 0 1.5px ${seen ? '#C9CDD3' : G}` }}><PersonPhoto name="Dana Lee" photoUrl={null} size={16} /></span>
      <span className="absolute -bottom-[3px] -right-[3px] grid h-[9px] w-[9px] place-items-center rounded-full bg-[#151517]">{note === 'audio' ? <Mic /> : <Play />}</span>
    </span>
  );
}

function Tabs({ kind, pulse }: { kind: Kind; pulse: boolean }) {
  return (
    <div className="flex items-center gap-1 border-b border-[#ECE8DF] bg-[#FBFAF7] px-5 py-3">
      <span className="mr-2 grid h-10 w-10 place-items-center rounded-[10px] border border-[#CFE0F7] bg-[#EEF4FD] text-[#2F6FE0]">🔖</span>
      {TABS.map((t, i) => {
        const on = i === 0;
        return (
          <span key={t.name} title={t.notes ? `${t.notes} note${t.notes > 1 ? 's' : ''} from Dana on this page` : undefined} className={`inline-flex h-10 items-center gap-2 rounded-[10px] px-3.5 text-[14.5px] font-semibold ${on ? 'bg-[#151517] text-white' : 'text-[#5A6270]'}`}>
            {t.name}
            {t.notes > 0 && (kind === 'dot' ? <Mark kind="dot" note="video" seen={!t.unseen} pulse={pulse} dark={on} /> : kind === 'icon' ? <Mark kind="icon" note="video" seen={!t.unseen} pulse={pulse} dark={on} /> : <Mark kind="face" note="video" seen={!t.unseen} pulse={pulse} />)}
            {t.unseen > 1 && kind !== 'dot' && <span className={`text-[11.5px] font-bold tabular-nums ${on ? 'text-[#9FE0BD]' : 'text-[#2E8A5C]'}`}>{t.unseen}</span>}
          </span>
        );
      })}
    </div>
  );
}

function Nav({ kind, pulse }: { kind: Kind; pulse: boolean }) {
  return (
    <div className="w-[250px] px-5 py-5">
      <p className="mb-3 text-[12.5px] font-semibold text-[#8A919C]">On this page</p>
      {SECS.map((s, i) => (
        <div key={s.name} className="flex h-[34px] items-center gap-2">
          <span className={`h-1.5 w-1.5 flex-none rounded-full ${i === 0 ? 'bg-[#3FA672]' : 'bg-transparent'}`} />
          <span className={`truncate text-[14.5px] ${i === 0 ? 'font-semibold text-[#151517]' : 'text-[#5A6270]'}`}>{s.name}</span>
          {s.note && <Mark kind={kind} note={s.note} seen={s.seen} pulse={pulse} />}
        </div>
      ))}
    </div>
  );
}

const OPTS: { kind: Kind; name: string; sub: string }[] = [
  { kind: 'dot', name: '1 · Green dot', sub: 'Quietest. A small Teton-green dot after the tab or section name.' },
  { kind: 'icon', name: '2 · Play / mic icon', sub: 'Says what it is: ▶ for a video, a mic for audio. Tabs show how many notes are unwatched.' },
  { kind: 'face', name: '3 · Rep’s photo', sub: 'Most personal: the rep’s face in a green ring, with a ▶ or mic badge.' },
];

export default function Mock() {
  const [run, setRun] = useState(0);
  return (
    <main className="min-h-screen bg-[#F6F4EF] p-10 font-sans">
      <style>{`@keyframes ng-pulse{0%{box-shadow:0 0 0 0 rgba(var(--ng),.6)}70%{box-shadow:0 0 0 6px rgba(var(--ng),0)}100%{box-shadow:0 0 0 0 rgba(var(--ng),0)}}@media (prefers-reduced-motion: reduce){[style*=ng-pulse]{animation:none!important}}`}</style>
      <div className="mx-auto max-w-[1240px]">
        <div className="flex items-end gap-4">
          <div className="mr-auto">
            <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#C0392B]">Mock · note markers</p>
            <h1 className="mt-1 text-[28px] font-bold text-[#151517]">Show where the rep left a video or audio note</h1>
            <p className="mt-1 max-w-[820px] text-[14.5px] text-[#5A6270]">
              A marker on each room page tab that has notes, and on each section in “On this page” that has one. Green until the prospect plays the note, then grey. Green markers pulse with the Watch buttons for the first 8 seconds on a page (option A green). Hovering says “2 notes from Dana on this page”.
            </p>
          </div>
          <button type="button" onClick={() => setRun((r) => r + 1)} className="h-10 flex-none rounded-full bg-[#151517] px-5 text-[14px] font-semibold text-white">↻ Replay the pulse</button>
        </div>

        {OPTS.map((o) => (
          <section key={o.kind + run} className="mt-8">
            <p className="text-[15px] font-bold text-[#151517]">{o.name}</p>
            <p className="mb-3 text-[13px] text-[#5A6270]">{o.sub}</p>
            <div className="grid grid-cols-[1fr_250px] gap-5">
              <div className="overflow-hidden rounded-[16px] border border-[#ECE8DF] bg-white">
                <Tabs kind={o.kind} pulse />
                <div className="flex">
                  <Nav kind={o.kind} pulse />
                  <div className="flex-1 p-5">
                    <div className="flex items-center gap-3 rounded-[14px] border border-[#ECE8DF] px-5 py-4">
                      <span className="mr-auto text-[18px] font-bold text-[#151517]">Welcome, Maple Grove!</span>
                      <span className="inline-flex h-9 items-center gap-2 rounded-full border border-[#66C995] bg-white pl-1 pr-3 text-[13px] font-semibold text-[#2E3440] shadow-[0_0_0_3px_rgba(102,201,149,0.18)]">
                        <PersonPhoto name="Dana Lee" photoUrl={null} size={28} /> Watch · 0:13
                      </span>
                    </div>
                    <p className="mt-3 text-[12.5px] text-[#8A919C]">The first section’s note was played already, so its marker is grey.</p>
                  </div>
                </div>
              </div>
              <div>
                <p className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[#8A919C]">Phone · page tabs</p>
                <div className="rounded-[16px] border border-[#ECE8DF] bg-white p-3">
                  <div className="flex gap-1 overflow-hidden">
                    {TABS.slice(0, 2).map((t, i) => (
                      <span key={t.name} className={`inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-2 text-[12.5px] font-semibold ${i === 0 ? 'bg-[#151517] text-white' : 'text-[#5A6270]'}`}>
                        {t.name}
                        <Mark kind={o.kind} note="video" pulse dark={i === 0} />
                      </span>
                    ))}
                  </div>
                  <p className="mt-3 text-[12px] leading-snug text-[#8A919C]">On phones “On this page” is a menu: each section in it gets the same marker.</p>
                </div>
              </div>
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}
