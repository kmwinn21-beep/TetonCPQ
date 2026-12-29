/* Mock: add a video to the ROI calculator straight from the room editor. Temporary. */
import type { ReactNode } from 'react';

function Label({ n, t, d }: { n: number; t: string; d: string }) {
  return (
    <div className="mb-3 max-w-[1100px]">
      <p className="text-[12px] font-bold uppercase tracking-[1.4px] text-[#E8664A]">Frame {n}</p>
      <h2 className="text-[22px] font-bold text-teton-ink">{t}</h2>
      <p className="mt-1 text-[14px] leading-snug text-[#5A6270]">{d}</p>
    </div>
  );
}

function Callout({ children, className }: { children: ReactNode; className: string }) {
  return <div className={`absolute z-30 max-w-[260px] rounded-[10px] bg-[#2F7BEA] px-3 py-2 text-[12.5px] font-semibold leading-snug text-white shadow-lg ${className}`}>{children}</div>;
}

const Cam = ({ c = 'h-4 w-4' }: { c?: string }) => (
  <svg viewBox="0 0 20 20" className={c} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round"><rect x="2.5" y="5" width="10.5" height="10" rx="2" /><path d="M13 8.5l4.5-2.5v8L13 11.5z" /></svg>
);

/** The editor's dark top bar and its Room page / Cards strip. */
function Shell({ mode, strip, children }: { mode: 'room' | 'cards'; strip?: ReactNode; children: ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-[18px] border border-[#E2DED6] bg-[#F7F5F1] shadow-sm">
      <div className="flex items-center gap-3 bg-[#15181D] px-5 py-3 text-white">
        <div className="leading-tight">
          <p className="text-[14px] font-bold">Resources</p>
          <p className="text-[11.5px] text-white/60">Cedar Point · on the shared link</p>
        </div>
        <span className="ml-auto text-[11.5px] text-white/60">All changes saved</span>
        {['Share', 'Copy link', 'Preview', 'Activity'].map((b) => <span key={b} className="rounded-[8px] border border-white/20 px-2.5 py-1 text-[12px] font-semibold">{b}</span>)}
        <span className="rounded-[8px] bg-white px-3 py-1 text-[12px] font-bold text-teton-ink">Done</span>
      </div>
      <div className="flex items-center gap-3 border-b border-[#E9E5DE] bg-white px-5 py-2.5">
        <span className="relative flex rounded-[10px] bg-[#F1EEE8] p-1 text-[12.5px] font-semibold">
          <span className={`absolute top-1 bottom-1 w-[86px] rounded-[8px] bg-white shadow-sm transition-transform ${mode === 'cards' ? 'translate-x-[86px]' : ''}`} />
          <span className={`relative z-[1] w-[86px] py-1 text-center ${mode === 'room' ? 'text-teton-ink' : 'text-[#6B7380]'}`}>Room page</span>
          <span className={`relative z-[1] w-[86px] py-1 text-center ${mode === 'cards' ? 'text-teton-ink' : 'text-[#6B7380]'}`}>Cards</span>
        </span>
        {strip}
      </div>
      {children}
    </div>
  );
}

/** The "Walkthroughs" chip in the strip. */
function Chip({ has = false, open = false }: { has?: boolean; open?: boolean }) {
  return (
    <span className={`ml-auto inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-bold ${has ? 'border border-[#D5D9DE] bg-white text-[#2E3440]' : 'border border-dashed border-[#2F7BEA] bg-[#EEF5FE] text-[#1F5FB5]'} ${open ? 'ring-4 ring-[#2F7BEA]/25' : ''}`}>
      <Cam c="h-4 w-4" />
      {has ? 'Videos on your cards · 1' : 'Add a video to your ROI calculator'}
      <span aria-hidden="true">▾</span>
    </span>
  );
}

/** Its menu: one row per card that can hold a video. */
function Menu() {
  const row = (icon: string, t: string, d: string, cta: string, on = false) => (
    <div className={`flex items-center gap-3 rounded-[12px] px-3 py-2.5 ${on ? 'bg-[#EEF5FE]' : ''}`}>
      <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] bg-[#EEF2F8] text-[16px]">{icon}</span>
      <span className="min-w-0 flex-1 leading-tight">
        <span className="block text-[13px] font-bold text-teton-ink">{t}</span>
        <span className="block text-[11.5px] text-[#6B7380]">{d}</span>
      </span>
      <span className={`whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-bold ${on ? 'bg-[#2F7BEA] text-white' : 'border border-[#D5D9DE] text-[#2E3440]'}`}>{cta}</span>
    </div>
  );
  return (
    <div className="absolute right-5 top-[118px] z-20 w-[430px] rounded-[16px] border border-[#E2DED6] bg-white p-2 shadow-[0_24px_48px_-16px_rgba(21,21,23,.35)]">
      <p className="px-3 pb-1 pt-2 text-[10.5px] font-extrabold uppercase tracking-[1.2px] text-[#8A919C]">Walk them through a card</p>
      {row('🧮', 'Your numbers · ROI calculator', 'No walkthrough yet. Add one on the whole calculator, a section or a line.', '🎥 Add a video', true)}
      {row('📊', 'Vendor decision matrix', 'No walkthrough yet', 'Add a video')}
      <p className="mt-1 border-t border-[#EFEBE4] px-3 pt-2 pb-1 text-[11.5px] text-[#8A919C]">Takes you to the card’s page, ready to record. Your room page stays as it is.</p>
    </div>
  );
}

/** A slim room page in the editor. */
function RoomPage({ tile = false, hover = false }: { tile?: boolean; hover?: boolean }) {
  return (
    <div className="grid min-h-[380px] grid-cols-[170px_1fr] gap-6 px-8 py-6">
      <div className="space-y-2 text-[13px] text-[#6B7380]">
        <p className="text-[11px] font-semibold">On this page</p>
        <p>Welcome, Cedar Point</p>
        <p>Decks &amp; documents</p>
        <p>Your Teton team</p>
      </div>
      <div className="rounded-[16px] border border-[#E9E5DE] bg-white p-5">
        <div className="flex items-center">
          <p className="text-[19px] font-bold text-teton-ink">Decks &amp; documents</p>
          <span className="ml-auto flex gap-3 text-[#8A919C]">{['☆', '↑', '↓', '⧉', '✕'].map((x) => <span key={x}>{x}</span>)}</span>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-3">
          {[['↗', 'Teton overview deck', 'Link'], ['🧮', 'Your numbers', 'ROI calculator'], ['📊', 'Vendor decision matrix', 'Uploaded']].map(([i, t, d], k) => {
            const calc = k === 1 && tile;
            return (
              <div key={t} className={`relative rounded-[14px] border bg-white p-3.5 ${calc && hover ? 'border-[#2F7BEA] shadow-[0_0_0_3px_rgba(47,123,234,.15)]' : 'border-[#E9E5DE]'}`}>
                <div className="flex items-center gap-2.5">
                  <span className="grid h-9 w-9 place-items-center rounded-[10px] bg-[#EEF2F8]">{i}</span>
                  <span className="leading-tight"><span className="block text-[13.5px] font-bold text-teton-ink">{t}</span><span className="block text-[11.5px] text-[#6B7380]">{d}</span></span>
                </div>
                {calc && (
                  <span className={`mt-3 inline-flex h-7 items-center gap-1.5 rounded-full border border-dashed border-[#2F7BEA] px-2.5 text-[11.5px] font-bold text-[#1F5FB5] ${hover ? 'bg-[#2F7BEA] text-white border-solid' : 'bg-[#EEF5FE]'}`}><Cam c="h-3.5 w-3.5" />Add a walkthrough</span>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Cards mode with the calculator card open on its Page tab. */
function CalcCard({ pulse = false, done = false }: { pulse?: boolean; done?: boolean }) {
  return (
    <div className="grid grid-cols-[260px_1fr]">
      <div className="space-y-2 border-r border-[#E9E5DE] bg-[#F4F2EE] p-4">
        <p className="text-[10.5px] font-extrabold uppercase tracking-[1.4px] text-[#8A919C]">Decks &amp; documents</p>
        {[['↗', 'Teton overview deck', 'Link'], ['🧮', 'Your numbers', 'ROI calculator'], ['📊', 'Vendor decision matrix', 'Uploaded']].map(([i, t, d], k) => (
          <div key={t} className={`flex items-center gap-2.5 rounded-[12px] border bg-white p-2.5 ${k === 1 ? 'border-[#2F7BEA] shadow-[0_0_0_3px_rgba(47,123,234,.15)]' : 'border-[#E9E5DE]'}`}>
            <span className="grid h-8 w-8 place-items-center rounded-[9px] bg-[#EEF2F8] text-[14px]">{i}</span>
            <span className="leading-tight"><span className="block text-[12.5px] font-bold text-teton-ink">{t}</span><span className="block text-[11px] text-[#6B7380]">{d}</span></span>
          </div>
        ))}
      </div>
      <div className="relative p-6">
        <div className="flex items-start">
          <div>
            <p className="text-[10.5px] font-extrabold uppercase tracking-[1.6px] text-[#8A919C]">Decks &amp; documents</p>
            <p className="text-[22px] font-bold text-teton-ink">Your numbers</p>
          </div>
          <span className="ml-auto flex rounded-[10px] bg-[#F1EEE8] p-1 text-[12.5px] font-semibold"><span className="px-3 py-1 text-[#6B7380]">Settings</span><span className="rounded-[8px] bg-white px-3 py-1 text-teton-ink shadow-sm">Page</span></span>
        </div>
        <div className="mt-4 rounded-[16px] border border-[#E9E5DE] bg-white p-5">
          <p className="text-[10.5px] font-extrabold uppercase tracking-[1.6px] text-[#D9483B]">ROI calculator</p>
          <p className="text-[26px] font-bold text-teton-ink">Your numbers</p>
          <div className="mt-3 flex items-center gap-3">
            {done ? (
              <span className="inline-flex h-10 items-center gap-2 rounded-full border border-[#E2DED6] bg-white pl-1.5 pr-4 text-[13.5px] font-semibold text-teton-ink shadow-sm"><span className="grid h-7 w-7 place-items-center rounded-full bg-teton-ink text-[10px] text-white">▶</span>Watch · Dana’s walkthrough<span className="font-medium text-[#8A919C]">0:42</span></span>
            ) : (
              <span className={`relative inline-flex min-h-[36px] items-center gap-1.5 rounded-full border border-dashed border-[#2F7BEA] bg-[#EEF5FE] px-3.5 text-[13px] font-bold text-[#1F5FB5] ${pulse ? 'ring-[6px] ring-[#2F7BEA]/30' : ''}`}>🎥 Walk them through the whole calculator</span>
            )}
            {!done && <span className="text-[12px] text-[#6B7380]">or add a note on a section or a line</span>}
          </div>
          <div className="mt-4 grid grid-cols-[1fr_220px] gap-4">
            <div className="rounded-[12px] border border-[#EFEBE4] p-4">
              <div className="flex items-center"><p className="text-[15px] font-bold text-teton-ink">Annual Return on Teton Analysis</p><span className="ml-auto rounded-full border border-dashed border-[#2F7BEA] bg-[#EEF5FE] px-2.5 py-1 text-[11px] font-bold text-[#1F5FB5]">🎥 Add a note</span></div>
              <div className="mt-3 h-16 rounded-[10px] bg-[#F4F2EE]" />
            </div>
            <div className="space-y-2 rounded-[12px] border border-[#EFEBE4] p-3 text-[12px] text-[#3A414C]">
              {['Staffing Alignment', 'Fall cost avoidance', 'Tech replacement'].map((l) => <div key={l} className="flex items-center justify-between"><span>{l}</span><span className="rounded-full border border-dashed border-[#2F7BEA] px-1.5 text-[10px] text-[#1F5FB5]">🎙＋</span></div>)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/** The existing recorder drawer, on the right. */
function Drawer() {
  return (
    <div className="absolute inset-y-0 right-0 z-20 w-[360px] border-l border-[#E2DED6] bg-white p-5 shadow-[-20px_0_40px_-20px_rgba(21,21,23,.3)]">
      <p className="text-[16px] font-bold text-teton-ink">Video note on the whole calculator</p>
      <p className="mt-1 text-[12.5px] text-[#6B7380]">They’ll see it as “Watch · Dana’s walkthrough” at the top of the calculator.</p>
      <div className="mt-4 grid grid-cols-3 gap-2 text-center text-[12px] font-bold">
        <span className="rounded-[10px] bg-teton-ink py-2 text-white">🎥 Video</span>
        <span className="rounded-[10px] border border-[#D5D9DE] py-2 text-[#2E3440]">🎙 Audio</span>
        <span className="rounded-[10px] border border-[#D5D9DE] py-2 text-[#2E3440]">⤒ Upload</span>
      </div>
      <div className="mt-4 aspect-video rounded-[14px] bg-gradient-to-br from-[#2E3440] to-[#15181D]" />
      <span className="mt-4 block rounded-full bg-[#D9483B] py-2.5 text-center text-[13px] font-bold text-white">● Start recording</span>
    </div>
  );
}

export default function Page() {
  return (
    <main className="min-h-screen space-y-14 bg-[#FBFAF8] px-10 py-10">
      <div className="max-w-[1100px]">
        <h1 className="text-[30px] font-bold text-teton-ink">Add a video to the ROI calculator from the room editor</h1>
        <p className="mt-1 text-[15px] text-[#5A6270]">Today the only way in is Cards → the calculator card → Page. Instead, the room editor offers it where the rep already is, and one click lands them on the calculator’s page with the record button lit up.</p>
      </div>

      <section>
        <Label n={1} t="A prompt in the editor strip" d="While the calculator has no walkthrough, the Room page / Cards strip shows a dashed “Add a video to your ROI calculator” chip on the right. It’s there whichever page of the room they’re editing, and whether or not the calculator’s card is on the room page." />
        <Shell mode="room" strip={<><span className="text-[12.5px] text-[#6B7380]">The room as your prospect sees it. Click any text to change it.</span><Chip /></>}>
          <RoomPage />
          <Callout className="right-6 top-[120px]">Dashed and blue like the other “add” prompts. It disappears once a walkthrough exists (see frame 5).</Callout>
        </Shell>
      </section>

      <section>
        <Label n={2} t="Clicking it opens a short menu" d="One row per card that can hold a video: the ROI calculator and the decision matrix, when they’re in the room. Rows the deal doesn’t have aren’t shown; with only the calculator, the chip goes straight there (frame 3)." />
        <Shell mode="room" strip={<><span className="text-[12.5px] text-[#6B7380]">The room as your prospect sees it. Click any text to change it.</span><Chip open /></>}>
          <RoomPage />
          <Menu />
        </Shell>
      </section>

      <section>
        <Label n={3} t="…and lands on the calculator’s page, ready to record" d="The strip’s pill slides to Cards, the calculator card is selected on the left, its Page tab is open, and “Walk them through the whole calculator” glows for a few seconds. The section and line prompts are right there too." />
        <Shell mode="cards" strip={<span className="text-[12.5px] text-[#6B7380]">Each card’s settings and its own page.</span>}>
          <CalcCard pulse />
          <Callout className="left-[640px] top-[150px]">Glows for about 3 seconds so their eye goes straight to it.</Callout>
        </Shell>
      </section>

      <section>
        <Label n={4} t="From the menu’s “Add a video”, the recorder is already open" d="Picking a row in the menu goes one step further: the recorder drawer opens on the whole calculator, so the rep can hit record straight away. Closing it leaves them on the calculator’s page." />
        <Shell mode="cards" strip={<span className="text-[12.5px] text-[#6B7380]">Each card’s settings and its own page.</span>}>
          <CalcCard />
          <Drawer />
        </Shell>
      </section>

      <section>
        <Label n={5} t="On the room page itself, and after it’s added" d="When the calculator’s card is on a room page, its tile gets the same dashed “Add a walkthrough” (left, on hover). Once there’s a walkthrough, the strip chip turns quiet: “Videos on your cards · 1”, which opens the same menu to re-record or add more (right)." />
        <div className="space-y-6">
          <Shell mode="room" strip={<Chip />}>
            <RoomPage tile hover />
          </Shell>
          <Shell mode="room" strip={<Chip has />}>
            <RoomPage />
          </Shell>
        </div>
      </section>
    </main>
  );
}
