/* Mock: the room video tucks away into a button instead of closing for good. Temporary. */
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
  return <div className={`absolute z-20 max-w-[250px] rounded-[10px] bg-[#2F7BEA] px-3 py-2 text-[12.5px] font-semibold leading-snug text-white shadow-lg ${className}`}>{children}</div>;
}

const Tri = ({ c = 'h-2.5 w-2.5' }: { c?: string }) => (
  <svg viewBox="0 0 16 16" className={c} fill="currentColor"><path d="M4 2.5v11l9-5.5z" /></svg>
);

const Face = ({ s = 44, ring = true }: { s?: number; ring?: boolean }) => (
  <span className={`grid flex-none place-items-center rounded-full bg-gradient-to-br from-[#5B6472] to-[#2E3440] font-bold text-white ${ring ? 'ring-2 ring-white' : ''}`} style={{ width: s, height: s, fontSize: s * 0.36 }}>
    DL
  </span>
);

/** A slim prospect room page behind the video. */
function Room({ phone = false, children }: { phone?: boolean; children?: ReactNode }) {
  return (
    <div className={`relative overflow-hidden rounded-[18px] border border-[#E2DED6] bg-[#F7F5F1] shadow-sm ${phone ? 'h-[700px] w-[380px]' : 'h-[560px] w-full max-w-[1180px]'}`}>
      <div className="flex items-center gap-3 border-b border-[#E9E5DE] bg-white px-5 py-3">
        <span className="text-[18px] font-bold text-teton-ink">Teton</span>
        {!phone && (
          <span className="flex gap-1 rounded-[10px] bg-[#F1EEE8] p-1 text-[12.5px] font-semibold text-[#6B7380]">
            <span className="rounded-[8px] px-3 py-1">Proposal</span>
            <span className="rounded-[8px] bg-white px-3 py-1 text-teton-ink shadow-sm">Resources</span>
            <span className="rounded-[8px] px-3 py-1">ROI calculator</span>
          </span>
        )}
      </div>
      <div className={`bg-[#15181D] text-white ${phone ? 'px-5 py-7' : 'px-12 py-10'}`}>
        <p className={`font-bold tracking-tight ${phone ? 'text-[28px]' : 'text-[40px]'}`}>Cedar Point &amp; Teton</p>
        <p className="mt-2 max-w-[520px] text-[14px] text-white/70">Everything from your evaluation in one place: decks, recordings and your proposal, always current.</p>
      </div>
      <div className={`grid gap-4 ${phone ? 'p-4' : 'grid-cols-[180px_1fr] p-8'}`}>
        {!phone && (
          <div className="space-y-2 text-[13px] text-[#6B7380]">
            <p className="text-[11px] font-semibold">On this page</p>
            <p>Welcome, Cedar Point</p>
            <p>Dana’s picks for you</p>
            <p>Your proposal at a glance</p>
          </div>
        )}
        <div className="rounded-[16px] border border-[#E9E5DE] bg-white p-5">
          <p className="text-[19px] font-bold text-teton-ink">Welcome, Cedar Point</p>
          <div className="mt-3 flex gap-4">
            <Face s={phone ? 52 : 64} ring={false} />
            <p className="text-[13.5px] leading-relaxed text-[#3A414C]">Hi Cedar Point team, this room keeps everything we’ve shared in one place, and it stays up to date as things change.</p>
          </div>
        </div>
      </div>
      {children}
    </div>
  );
}

/** Today's card, bottom-right. */
function Card({ hoverX = false, shrinking = false, resumed = false }: { hoverX?: boolean; shrinking?: boolean; resumed?: boolean }) {
  return (
    <div className={`absolute bottom-6 right-6 w-[190px] origin-bottom-right transition-all ${shrinking ? 'scale-[.45] opacity-40' : ''}`}>
      <span className="absolute -top-3 left-2 z-10 inline-flex items-center gap-1 rounded-full bg-[#151517] px-2 py-0.5 text-[11px] font-bold text-white"><span className="h-1.5 w-1.5 rounded-full bg-[#3FA672]" />Dana</span>
      <span className={`absolute -right-2 -top-2 z-10 grid h-7 w-7 place-items-center rounded-full text-[12px] text-white shadow ring-2 ring-white ${hoverX ? 'bg-[#2F7BEA]' : 'bg-[#151517]'}`}>
        {hoverX ? <svg viewBox="0 0 16 16" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 6l4 4 4-4" /></svg> : '✕'}
      </span>
      {hoverX && <span className="absolute -top-11 right-0 z-10 whitespace-nowrap rounded-[8px] bg-[#151517] px-2.5 py-1.5 text-[11.5px] font-semibold text-white shadow-lg">Tuck it away</span>}
      <div className="overflow-hidden rounded-[18px] bg-[#151517] shadow-[0_20px_40px_-14px_rgba(21,21,23,.55)]">
        <div className="relative aspect-[4/5] bg-gradient-to-br from-[#3B6E5A] via-[#2F5C82] to-[#20304A]">
          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white"><Tri c="h-2 w-2" />{resumed ? '0:12 / 0:29' : '0:29'}</span>
          {resumed && <span className="absolute inset-x-0 bottom-0 h-1 bg-white/20"><span className="block h-full w-[41%] bg-white" /></span>}
        </div>
        <div className="px-3 py-2.5 text-center">
          <p className="text-[13px] font-bold text-white">A quick hello from Dana</p>
          <p className="text-[11.5px] text-white/60">Dana Lee</p>
        </div>
      </div>
    </div>
  );
}

/** The tucked-away button. */
function Tucked({ hover = false, watched = false, phone = false, fresh = false, className = 'bottom-6 right-6' }: { hover?: boolean; watched?: boolean; phone?: boolean; fresh?: boolean; className?: string }) {
  return (
    <div className={`absolute ${phone ? 'bottom-5 right-4' : className} flex items-center gap-2`}>
      {hover && <span className="whitespace-nowrap rounded-[8px] bg-[#151517] px-2.5 py-1.5 text-[11.5px] font-semibold text-white shadow-lg">{watched ? 'Watch Dana’s hello again' : 'Finish Dana’s hello · 0:17 left'}</span>}
      <span className={`relative inline-flex h-[52px] items-center gap-2.5 rounded-full bg-[#151517] pl-1.5 text-white shadow-[0_14px_30px_-10px_rgba(21,21,23,.6)] ${phone ? 'pr-1.5' : 'pr-4'} ${hover ? 'ring-4 ring-[#2F7BEA]/30' : ''}`}>
        <span className="relative">
          <Face s={40} ring={false} />
          {!watched && !fresh && (
            <svg viewBox="0 0 44 44" className="absolute -inset-[2px] h-[44px] w-[44px] -rotate-90">
              <circle cx="22" cy="22" r="20.5" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="2.5" />
              <circle cx="22" cy="22" r="20.5" fill="none" stroke="#3FA672" strokeWidth="2.5" strokeDasharray="128.8" strokeDashoffset={128.8 * 0.59} strokeLinecap="round" />
            </svg>
          )}
          <span className={`absolute -bottom-0.5 -right-0.5 grid h-[18px] w-[18px] place-items-center rounded-full ring-2 ring-[#151517] ${watched ? 'bg-[#3FA672]' : 'bg-white text-[#151517]'}`}>
            {watched ? <svg viewBox="0 0 16 16" className="h-2.5 w-2.5" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round"><path d="M3.5 8.5l3 3 6-7" /></svg> : <Tri c="h-2 w-2" />}
          </span>
          {fresh && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full bg-[#E8664A] ring-2 ring-[#151517]" />}
        </span>
        {!phone && (
          <span className="leading-tight">
            <span className="block text-[12.5px] font-bold">{fresh ? 'New from Dana' : watched ? 'Watch again' : 'Dana’s hello'}</span>
            <span className="block text-[11px] tabular-nums text-white/60">{fresh ? '0:41' : watched ? 'Watched · 0:29' : '0:12 of 0:29'}</span>
          </span>
        )}
      </span>
    </div>
  );
}

export default function Page() {
  return (
    <main className="min-h-screen space-y-14 bg-[#FBFAF8] px-10 py-10">
      <div className="max-w-[1100px]">
        <h1 className="text-[30px] font-bold text-teton-ink">Room video: tuck it away, bring it back</h1>
        <p className="mt-1 text-[15px] text-[#5A6270]">Today the ✕ hides the rep’s video until the prospect enters the room again. Instead, ✕ tucks it into a small button in the same corner. One click brings the video back, from where they stopped.</p>
      </div>

      <section>
        <Label n={1} t="The ✕ says what it now does" d="Hovering the ✕ turns it into a “tuck away” arrow with a tooltip, so nobody thinks they’re losing the video. Nothing else on the card changes." />
        <Room>
          <Card hoverX />
          <Callout className="bottom-[40px] right-[240px]">Same corner, same ✕. Hover says “Tuck it away”.</Callout>
        </Room>
      </section>

      <section>
        <Label n={2} t="It shrinks into a button" d="The card scales down into the corner (about 250 ms; with reduced motion it just swaps) and leaves a small dark button: the rep’s face, a ring showing how much they’ve watched, and the time." />
        <div className="grid grid-cols-2 gap-6">
          <Room>
            <Card shrinking />
            <Callout className="bottom-[30px] right-[200px]">Shrinks toward the corner as it fades.</Callout>
          </Room>
          <Room>
            <Tucked />
            <Callout className="bottom-[30px] right-[300px]">The green ring is how far they got. ▶ on the face means “play”.</Callout>
          </Room>
        </div>
      </section>

      <section>
        <Label n={3} t="Hover, then click to bring it back" d="Hover shows how much is left. A click grows the card back out of the button and plays from where they stopped. If it had played to the end, it starts again from the beginning." />
        <div className="grid grid-cols-2 gap-6">
          <Room>
            <Tucked hover />
          </Room>
          <Room>
            <Card resumed />
            <Callout className="bottom-[30px] right-[236px]">Picks up at 0:12. Its ✕ tucks it away again.</Callout>
          </Room>
        </div>
      </section>

      <section>
        <Label n={4} t="After they’ve watched it all" d="The ring becomes a green check and the label reads “Watch again”. The button stays, so the video is always one click away." />
        <div className="grid grid-cols-2 gap-6">
          <Room>
            <Tucked watched />
          </Room>
          <Room>
            <Tucked watched hover />
          </Room>
        </div>
      </section>

      <section>
        <Label n={5} t="It remembers, and nudges when the video changes" d="Tucked away stays tucked away on their next visit (remembered per room in their browser), so the video doesn’t pop out at them every time. If the rep records a new room video, the button shows a coral dot and “New from Dana” until they play it." />
        <Room>
          <Tucked fresh />
          <Callout className="bottom-[30px] right-[260px]">A new video: a dot until they play it.</Callout>
        </Room>
      </section>

      <section>
        <Label n={6} t="On a phone" d="Just the round face button, bottom-right, clear of the tabs and the browser bar. Tapping it opens the video as the bottom sheet it uses today." />
        <div className="flex gap-8">
          <Room phone>
            <Tucked phone />
          </Room>
          <Room phone>
            <Tucked phone watched />
          </Room>
        </div>
      </section>
    </main>
  );
}
