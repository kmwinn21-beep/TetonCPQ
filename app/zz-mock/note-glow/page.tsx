'use client';

/** MOCK (remove once built): a green border/glow on a section's Watch/Listen note button, pulsing for 8 s per page visit. */
import { useState } from 'react';
import { PersonPhoto } from '@/components/resources/Person';

type Opt = { key: string; name: string; sub: string; rest: string; ring: string };
const OPTS: Opt[] = [
  { key: 'a', name: 'A · Teton green border + soft glow', sub: 'Border #66C995, glow fades out from it', rest: 'border-[#66C995] shadow-[0_0_0_3px_rgba(102,201,149,0.18)]', ring: '102,201,149' },
  { key: 'b', name: 'B · Pale green ring', sub: 'Lighter: border #9FDDB9 with a #BBF0BD halo', rest: 'border-[#9FDDB9] shadow-[0_0_0_3px_rgba(187,240,189,0.55)]', ring: '140,220,160' },
  { key: 'c', name: 'C · Deeper green border, no resting glow', sub: 'Border #3FA672; the pulse is the only glow', rest: 'border-[#3FA672]', ring: '63,166,114' },
];

function Btn({ o, pulse, label = 'Watch', time = '0:13', compact = false }: { o: Opt | null; pulse: boolean; label?: string; time?: string; compact?: boolean }) {
  const cls = o ? o.rest : 'border-[#D5D9DE]';
  return (
    <button
      type="button"
      style={pulse && o ? ({ ['--ng' as string]: o.ring, animation: 'ng-pulse 1.6s ease-out 5' } as React.CSSProperties) : undefined}
      className={`inline-flex h-9 flex-none items-center gap-2 whitespace-nowrap rounded-full border bg-white pl-1 pr-3 text-[13px] font-semibold text-[#2E3440] ${cls}`}
    >
      <span className="relative flex-none">
        <PersonPhoto name="Dana Lee" photoUrl={null} size={28} />
        <span className="absolute -bottom-0.5 -right-0.5 grid h-3.5 w-3.5 place-items-center rounded-full bg-[#151517] text-[7px] text-white">▶</span>
      </span>
      {!compact && <span>{label} · </span>}
      {!compact && <span className="tabular-nums">{time}</span>}
    </button>
  );
}

function Header({ o, pulse, title }: { o: Opt | null; pulse: boolean; title: string }) {
  return (
    <div className="flex items-center gap-3 rounded-[16px] border border-[#ECE8DF] bg-white px-5 py-5">
      <h3 className="mr-auto whitespace-nowrap text-[19px] font-bold text-[#151517]">{title}</h3>
      <Btn o={o} pulse={pulse} />
      <span className="inline-flex h-9 flex-none items-center gap-1.5 whitespace-nowrap rounded-full border border-[#D5D9DE] bg-white px-3 text-[13px] font-semibold text-[#2E3440]">🔖 Save</span>
    </div>
  );
}

export default function Mock() {
  const [run, setRun] = useState(0);
  return (
    <main className="min-h-screen bg-[#F6F4EF] p-10 font-sans">
      <style>{`@keyframes ng-pulse{0%{box-shadow:0 0 0 0 rgba(var(--ng),.6)}70%{box-shadow:0 0 0 9px rgba(var(--ng),0)}100%{box-shadow:0 0 0 0 rgba(var(--ng),0)}}@media (prefers-reduced-motion: reduce){[style*=ng-pulse]{animation:none!important}}`}</style>
      <div className="mx-auto max-w-[1200px]">
        <div className="flex items-end gap-4">
          <div className="mr-auto">
            <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#C0392B]">Mock · note button</p>
            <h1 className="mt-1 text-[28px] font-bold text-[#151517]">A green border so the rep’s note stands out</h1>
            <p className="mt-1 max-w-[760px] text-[14.5px] text-[#5A6270]">
              Every Watch/Listen button on a section gets a steady green border. Each time the prospect opens a page of the room, the buttons on that page pulse for 8 seconds (5 soft rings), then settle. With reduced motion on, they don’t pulse; the border stays.
            </p>
          </div>
          <button type="button" onClick={() => setRun((r) => r + 1)} className="h-10 rounded-full bg-[#151517] px-5 text-[14px] font-semibold text-white">↻ Replay the 8 s pulse</button>
        </div>

        <div className="mt-8">
          <p className="mb-2 text-[12px] font-bold uppercase tracking-[0.1em] text-[#8A919C]">Today</p>
          <Header o={null} pulse={false} title="Welcome, Maple Grove!" />
        </div>

        {OPTS.map((o) => (
          <section key={o.key} className="mt-8">
            <p className="text-[15px] font-bold text-[#151517]">{o.name}</p>
            <p className="mb-3 text-[13px] text-[#5A6270]">{o.sub}</p>
            <div className="grid grid-cols-[1fr_1fr_190px] gap-4">
              <div>
                <p className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[#8A919C]">First 8 seconds on the page</p>
                <Header key={run} o={o} pulse title="Welcome!" />
              </div>
              <div>
                <p className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[#8A919C]">After · stays like this</p>
                <Header o={o} pulse={false} title="Welcome!" />
              </div>
              <div>
                <p className="mb-1.5 text-[11.5px] font-semibold uppercase tracking-[0.08em] text-[#8A919C]">Phone</p>
                <div className="flex h-[76px] items-center justify-end gap-2 rounded-[16px] border border-[#ECE8DF] bg-white px-4">
                  <span key={run}><Btn o={o} pulse compact /></span>
                  <span className="grid h-9 w-9 place-items-center rounded-full border border-[#D5D9DE] text-[13px]">🔖</span>
                </div>
              </div>
            </div>
          </section>
        ))}

        <div className="mt-10 rounded-[14px] border border-dashed border-[#CFC8BA] bg-white/60 p-5 text-[13.5px] leading-relaxed text-[#5A6270]">
          <b className="text-[#151517]">How it would work.</b> Applies to every section note (video or audio) the prospect sees, on every room page. The pulse restarts when they switch to another room page or come back to the Resources tab, not while they scroll. While a note is playing, the button is dark as today, with no ring. The rep’s editor shows the steady border only, so it doesn’t distract.
        </div>
      </div>
    </main>
  );
}
