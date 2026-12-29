/* Mock: video and audio notes on the ROI calculator (rep side and prospect side). Temporary. */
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
  return <div className={`absolute z-20 max-w-[260px] rounded-[10px] bg-[#2F7BEA] px-3 py-2 text-[12.5px] font-semibold leading-snug text-white shadow-lg ${className}`}>{children}</div>;
}

const Play = ({ dark = true, s = 26 }: { dark?: boolean; s?: number }) => (
  <span className={`grid flex-none place-items-center rounded-full ${dark ? 'bg-teton-ink text-white' : 'bg-white text-teton-ink'}`} style={{ width: s, height: s }}>
    <svg viewBox="0 0 16 16" className="h-2.5 w-2.5" fill="currentColor"><path d="M4 2.5v11l9-5.5z" /></svg>
  </span>
);

/** The prospect's button for a note. */
function Pill({ t, time, small = false, audio = false }: { t: string; time: string; small?: boolean; audio?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 rounded-full border border-[#E2DED6] bg-white ${small ? 'h-7 pl-1 pr-2.5 text-[12px]' : 'h-10 pl-1.5 pr-4 text-[13.5px]'} font-semibold text-teton-ink shadow-sm`}>
      <Play s={small ? 20 : 28} />
      {audio && <span aria-hidden="true">🎙</span>}
      {t}
      <span className="font-medium text-[#8A919C]">{time}</span>
    </span>
  );
}

/** A slim version of the calculator page (prospect's view). */
function CalcPage({ pills = false, rep = false, playing = false }: { pills?: boolean; rep?: boolean; playing?: boolean }) {
  const add = (where: string) =>
    rep ? (
      <span className="inline-flex h-7 items-center gap-1 rounded-full border border-dashed border-[#2F7BEA] bg-[#EEF5FE] px-2.5 text-[11.5px] font-bold text-[#1F5FB5]" title={where}>
        🎥 Add a note
      </span>
    ) : null;
  return (
    <div className="flex min-h-[640px] bg-[#F7F5F1]">
      <div className="min-w-0 flex-1 p-6">
        <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-[#E8664A]">ROI calculator</p>
        <div className="flex items-center gap-3">
          <h3 className="text-[26px] font-bold">Your numbers</h3>
          <span className="flex-1" />
          <span className="rounded-[10px] border border-[#D5D9DE] bg-white px-3 py-1.5 text-[12.5px] font-semibold">⤓ Download PDF</span>
        </div>
        {pills && (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Pill t={playing ? 'Playing · Dana’s walkthrough' : 'Dana’s walkthrough'} time="1:42" />
            <span className="text-[12.5px] text-[#6B7380]">How your return is worked out, in Dana’s words</span>
          </div>
        )}
        {rep && (
          <div className="mt-2 flex items-center gap-2">
            <span className="inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-[#2F7BEA] bg-[#EEF5FE] px-3 text-[12.5px] font-bold text-[#1F5FB5]">🎥 Walk them through the whole calculator</span>
            <span className="text-[12px] text-[#6B7380]">or add a note on a section or a line ↓</span>
          </div>
        )}
        <div className="mt-4 rounded-[16px] border border-[#E8E4DC] bg-white p-5">
          <div className="flex items-start gap-3">
            <div className="flex-1">
              <p className="text-[10.5px] font-bold uppercase tracking-[1.4px] text-[#E8664A]">Measuring success</p>
              <p className="text-[17px] font-bold">Annual Return on Teton Analysis</p>
            </div>
            {pills && <Pill small t="Why 8.0×" time="0:51" />}
            {add('Annual return')}
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3">
            {[
              ['1 · Cost savings / avoidance', '$422,847', [['Staffing Alignment', '$251,607'], ['Fall cost avoidance', '$50,400'], ['Tech replacement', '$120,840']]],
              ['2 · Revenue growth', '$1,439,736', [['Care Revenue Capture', '$914,400'], ['Move-in impact', '$347,256'], ['Increased Length of Stay', '$178,080']]],
            ].map(([h, v, rows]) => (
              <div key={h as string} className="rounded-[12px] border border-[#E8E4DC] p-3">
                <span className="rounded-full bg-[#E3F4EA] px-2 py-0.5 text-[10px] font-bold uppercase tracking-[1px] text-[#23804B]">{h as string}</span>
                <p className="mt-1 text-[22px] font-bold">{v as string}</p>
                {(rows as string[][]).map(([a, b]) => (
                  <div key={a} className="flex justify-between border-t border-[#EFEBE4] py-1.5 text-[12.5px]">
                    <span>{a}</span>
                    <b>{b}</b>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="mt-3 h-2 rounded-full bg-gradient-to-r from-[#2E9E5B] via-[#7FA8E8] to-[#7FA8E8]" />
        </div>
        <div className="mt-4 rounded-[16px] border border-[#E8E4DC] bg-white p-5">
          <div className="flex items-start gap-3">
            <div className="flex-1">
              <p className="text-[10.5px] font-bold uppercase tracking-[1.4px] text-[#E8664A]">ROI scenarios</p>
              <p className="text-[17px] font-bold">What happens if…</p>
            </div>
            {add('ROI scenarios')}
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2 text-[12px]">
            {[['13%', 'to break even'], ['1.8×', 'cost savings only'], ['6.9×', 'no staffing impact'], ['2.9×', 'Teton under performs']].map(([a, b]) => (
              <div key={a} className="rounded-[10px] border border-[#E8E4DC] p-2.5">
                <b className="block text-[20px]">{a}</b>
                {b}
              </div>
            ))}
          </div>
        </div>
      </div>
      <aside className="w-[300px] flex-none border-l border-[#E8E4DC] bg-white p-4">
        <p className="text-[16px] font-bold">Assumption Editor</p>
        <div className="mt-2 rounded-[12px] border border-[#E8E4DC] p-3 text-[12px]">
          <div className="flex justify-between"><span className="text-[#8A919C]">Annual return</span><b>$1,862,583</b></div>
          <div className="flex justify-between"><span className="text-[#8A919C]">Return</span><b className="text-[#5B47C9]">8.0×</b></div>
        </div>
        {pills && !playing && (
          <div className="mt-3 rounded-[12px] bg-[#F1EEFB] p-3 text-[12.5px] leading-snug">
            <b className="block text-[13.5px]">Start with a number you know</b>
            These are Teton’s assumptions for your communities. Change any coloured number.
            <div className="mt-2 flex items-center gap-2">
              <span className="inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-teton-ink px-3 text-[12px] font-semibold text-white"><Play dark={false} s={16} /> Watch Dana first · 1:42</span>
              <span className="text-[12px] font-semibold text-[#2F78C8]">Got it</span>
            </div>
          </div>
        )}
        <p className="mt-3 text-[10.5px] font-bold uppercase tracking-[1.4px] text-[#8A919C]">Cost savings / avoidance</p>
        {[['Staffing Alignment', '$251,607'], ['Fall cost avoidance', '$50,400'], ['Tech replacement', '$120,840']].map(([a, b], i) => (
          <div key={a} className="flex items-center gap-2 border-b border-[#EFEBE4] py-2 text-[12.5px]">
            <span className="text-[#8A919C]">▸</span>
            <span className="flex-1 font-semibold">{a}</span>
            {i === 0 && pills && (
              <span className="inline-flex h-6 items-center gap-1 rounded-full bg-teton-ink pl-0.5 pr-2 text-[10.5px] font-bold text-white">
                <Play dark={false} s={18} />
                0:38
              </span>
            )}
            {i === 0 && rep && <span className="rounded-full border border-dashed border-[#2F7BEA] bg-[#EEF5FE] px-1.5 text-[10.5px] font-bold text-[#1F5FB5]">🎙 ＋</span>}
            <b>{b}</b>
          </div>
        ))}
        <p className="mt-3 text-[10.5px] font-bold uppercase tracking-[1.4px] text-[#8A919C]">Revenue growth</p>
        {[['Care Revenue Capture', '$914,400'], ['Move-in impact', '$347,256']].map(([a, b]) => (
          <div key={a} className="flex items-center gap-2 border-b border-[#EFEBE4] py-2 text-[12.5px]">
            <span className="text-[#8A919C]">▸</span>
            <span className="flex-1 font-semibold">{a}</span>
            <b>{b}</b>
          </div>
        ))}
      </aside>
    </div>
  );
}

function NoteRow({ where, kind, time, btn, played, hidden = false }: { where: string; kind: string; time: string; btn: string; played: string; hidden?: boolean }) {
  return (
    <div className="rounded-[12px] border border-[#DCE6F5] bg-[#F7FAFE] p-3">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 flex-none place-items-center rounded-full bg-white text-[16px] shadow-sm">{kind === 'Video' ? '🎥' : '🎙'}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[1px] text-[#8A919C]">{where}</p>
          <p className="text-[10.5px] font-bold uppercase tracking-[1px] text-[#8A919C] mt-1">What the button says</p>
          <div className="mt-0.5 rounded-[8px] border border-[#D5D9DE] bg-white px-2 py-1 text-[13px]">{btn || <span className="text-[#A0A6AF]">Dana’s walkthrough</span>}</div>
          <p className="mt-1 text-[12px] text-[#6B7380]">{kind} note · {time} · recorded Dec 29</p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px] font-semibold">
        <span className="rounded-[9px] border border-[#D5D9DE] bg-white px-3 py-1.5">▶ Play</span>
        <span className="rounded-[9px] border border-[#D5D9DE] bg-white px-3 py-1.5">Re-record</span>
        <span className="px-1 text-[#C0392B]">Remove</span>
        <span className="flex-1" />
        <span className="inline-flex rounded-[9px] bg-white p-0.5 text-[12px] shadow-sm ring-1 ring-[#E2DED6]">
          <span className={`rounded-[7px] px-2.5 py-1 ${hidden ? 'text-[#6B7380]' : 'bg-teton-ink text-white'}`}>Prospect sees</span>
          <span className={`rounded-[7px] px-2.5 py-1 ${hidden ? 'bg-teton-ink text-white' : 'text-[#6B7380]'}`}>Hidden</span>
        </span>
      </div>
      <p className="mt-2 text-[12px] text-[#5A6270]">{played}</p>
    </div>
  );
}

function ProspectBar({ active = 'ROI calculator' }: { active?: string }) {
  return (
    <div className="flex h-[58px] items-center gap-3 border-b border-[#ECE8DF] bg-white px-5">
      <b className="text-[19px]">Teton</b>
      <span className="inline-flex rounded-[10px] bg-[#F1EEE8] p-[3px] text-[13px] font-semibold">
        {['Proposal', 'Resources', 'ROI calculator', 'Decision matrix', 'Agreement'].map((t) => (
          <span key={t} className={`rounded-[8px] px-3 py-1.5 ${t === active ? 'bg-white shadow-sm' : 'text-[#6B7380]'}`}>{t}</span>
        ))}
      </span>
      <span className="flex-1" />
      <span className="rounded-[10px] border border-[#D5D9DE] px-3 py-1.5 text-[13px] font-semibold">Comments</span>
      <span className="text-[12px] text-[#6B7380]">maria@abc.example</span>
    </div>
  );
}

export default function Mock() {
  return (
    <main className="space-y-16 bg-[#EDEAE4] p-10 text-teton-ink" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      {/* 1. Where the rep records */}
      <section data-frame="1">
        <Label n={1} t="Rep: the calculator in the deal room editor, Page tab" d="The calculator as the prospect sees it, with “🎥 Add a note” on the whole calculator, each section, and each assumption line. Pick one, then record video or audio (or upload). The same recorder as proposal pages: tuck it away and share your screen to walk through the numbers live." />
        <div className="relative overflow-hidden rounded-[18px] bg-white shadow-sm">
          <div className="flex h-[52px] items-center gap-3 bg-[#16181D] px-5 text-white">
            <b className="text-[15px]">Resources</b>
            <span className="text-[12px] text-[#A9ADB4]">Cedar Point · ROI calculator</span>
            <span className="flex-1" />
            <span className="inline-flex rounded-[9px] bg-white/10 p-0.5 text-[12.5px] font-semibold">
              <span className="rounded-[7px] px-3 py-1 text-white/70">Settings</span>
              <span className="rounded-[7px] bg-white px-3 py-1 text-teton-ink">Page</span>
            </span>
          </div>
          <CalcPage rep />
          <Callout className="left-[300px] top-[58px]">One walkthrough for the whole calculator: plays from the top of their page</Callout>
          <Callout className="right-[320px] top-[146px]">↓ Or a note on a section (“why 8.0×”)…</Callout>
          <Callout className="right-[26px] top-[420px]">↑ …or on one line (“where staffing comes from”)</Callout>
        </div>
      </section>

      {/* 2. Recording with the screen shared */}
      <section data-frame="2">
        <Label n={2} t="Rep: recording, screen shared, recorder tucked away" d="Start recording, Share screen, then » Tuck away: the take is the calculator with your face in a corner bubble, and you can click through lines and change numbers on camera. The slim bar keeps time, pause, share and stop." />
        <div className="relative h-[560px] overflow-hidden rounded-[18px] bg-white shadow-sm">
          <div className="pointer-events-none absolute inset-0 origin-top-left scale-[.92]"><CalcPage rep={false} /></div>
          <div className="absolute right-0 top-0 flex h-full w-[76px] flex-col items-center gap-3 border-l border-[#E8E4DC] bg-white py-4">
            <span className="grid h-10 w-10 place-items-center rounded-[10px] border border-[#D5D9DE] text-[15px]">«</span>
            <span className="grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-[#C9B8A4] to-[#8E7C69] text-[13px] font-bold text-white ring-4 ring-[#2E9E5B]">DL</span>
            <span className="rounded-full bg-[#E8664A] px-2 py-0.5 text-[11px] font-bold text-white">● 0:47</span>
            <span className="grid h-10 w-10 place-items-center rounded-[10px] border border-[#D5D9DE] text-[13px]">❚❚</span>
            <span className="grid h-10 w-10 place-items-center rounded-[10px] border border-[#2F7BEA] bg-[#EEF5FE] text-[13px]">🖥</span>
            <span className="grid h-10 w-10 place-items-center rounded-[10px] bg-teton-ink text-[12px] text-white">■</span>
          </div>
          <div className="absolute bottom-4 left-4 rounded-full bg-teton-ink/80 px-3 py-1 text-[12px] font-semibold text-white">🖥 Sharing this tab · Note on: the whole calculator</div>
          <Callout className="right-[96px] top-[460px]">Recording keeps going while you open lines and change numbers</Callout>
        </div>
      </section>

      {/* 3. After: the notes, in Settings */}
      <section data-frame="3">
        <Label n={3} t="Rep: the calculator’s notes, in its Settings" d="Every note on the calculator in one box: where it plays, what its button says (empty: “Dana’s walkthrough”), Play, Re-record, Remove, and whether the prospect sees it. Who played it, and how far." />
        <div className="grid grid-cols-[1fr_420px] gap-6">
          <div className="rounded-[18px] bg-white p-5 shadow-sm">
            <p className="text-[11px] font-bold uppercase tracking-[1.4px] text-[#8A919C]">Calculator · Settings</p>
            <p className="mt-1 text-[17px] font-bold">Walkthroughs</p>
            <p className="text-[12.5px] text-[#6B7380]">Video or audio on the whole calculator, a section or a line. Add more from the Page tab.</p>
            <div className="mt-3 space-y-3">
              <NoteRow where="The whole calculator · top of the page" kind="Video" time="1:42" btn="" played="Played by Maria (1:20 of 1:42) · Jordan (all of it)" />
              <NoteRow where="Section · Annual Return" kind="Video" time="0:51" btn="Why 8.0×" played="Played by Maria (all of it)" />
              <NoteRow where="Line · Staffing Alignment" kind="Audio" time="0:38" btn="Where staffing comes from" played="Not played yet" />
            </div>
            <div className="mt-3 flex gap-2 text-[12.5px] font-semibold">
              <span className="rounded-[9px] border border-[#D5D9DE] px-3 py-1.5">🎥 Record video</span>
              <span className="rounded-[9px] border border-[#D5D9DE] px-3 py-1.5">🎙 Record audio</span>
              <span className="rounded-[9px] border border-[#D5D9DE] px-3 py-1.5">⤒ Upload</span>
              <span className="self-center text-[#6B7380]">on the whole calculator</span>
            </div>
          </div>
          <div className="rounded-[18px] bg-white p-5 shadow-sm">
            <p className="text-[11px] font-bold uppercase tracking-[1.4px] text-[#8A919C]">Share dialog · Calculator</p>
            <div className="mt-2 border-t border-[#EFEBE4] py-2.5 text-[13px]">Page title <span className="float-right font-semibold">Your numbers</span></div>
            <div className="border-t border-[#EFEBE4] py-2.5 text-[13px]">
              Walkthrough
              <small className="block text-[11.5px] text-[#6B7380]">Plays from the top of their calculator</small>
              <div className="mt-2 flex items-center gap-2"><Pill small t="Dana’s walkthrough" time="1:42" /><span className="text-[12px] font-semibold text-[#2F78C8]">Change</span></div>
              <small className="mt-1 block text-[11.5px] text-[#6B7380]">+ 2 notes on sections and lines</small>
            </div>
            <div className="border-t border-[#EFEBE4] py-2.5 text-[13px]">Let them change numbers <span className="float-right inline-block h-5 w-9 rounded-full bg-[#3F8CEA]" /></div>
            <p className="mt-2 rounded-[10px] bg-[#EEF5FE] px-3 py-2 text-[12px] text-[#1F4F96]">No walkthrough yet? <b>🎥 Record</b> or <b>🎙 Audio</b> right here, before you send the link.</p>
          </div>
        </div>
      </section>

      {/* 4. Prospect */}
      <section data-frame="4">
        <Label n={4} t="Prospect: the calculator with its notes" d="The whole-calculator walkthrough sits under the title (and on the welcome card: “Watch Dana first”). Section notes sit in the section’s header; a line’s note is a small ▶ on that line in the Assumption Editor." />
        <div className="relative overflow-hidden rounded-[18px] bg-white shadow-sm">
          <ProspectBar />
          <CalcPage pills />
          <Callout className="left-[420px] top-[120px]">The whole calculator</Callout>
          <Callout className="right-[680px] top-[214px]">A section →</Callout>
          <Callout className="right-[30px] top-[560px]">↑ A line (Staffing Alignment)</Callout>
        </div>
      </section>

      {/* 5. Playing while they work */}
      <section data-frame="5">
        <Label n={5} t="Prospect: it keeps playing while they change numbers" d="A note opens in a small player docked bottom-left (video bubble, or a waveform for audio), so the Assumption Editor stays usable. ⤢ opens the big centered player, as on proposal pages. Lines a note talks about can light up while it plays." />
        <div className="relative overflow-hidden rounded-[18px] bg-white shadow-sm">
          <ProspectBar />
          <CalcPage pills playing />
          <div className="absolute bottom-5 left-5 w-[340px] overflow-hidden rounded-[16px] bg-[#16181D] text-white shadow-2xl">
            <div className="relative h-[180px] bg-gradient-to-br from-[#3A3F47] to-[#1D2026]">
              <div className="absolute inset-3 rounded-[8px] bg-[#F7F5F1] opacity-90">
                <div className="m-3 h-3 w-24 rounded bg-[#E8664A]/60" />
                <div className="mx-3 h-5 w-40 rounded bg-[#1D2026]/70" />
                <div className="m-3 grid grid-cols-2 gap-2"><div className="h-14 rounded bg-white" /><div className="h-14 rounded bg-white" /></div>
              </div>
              <span className="absolute bottom-2 left-2 grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-[#C9B8A4] to-[#8E7C69] text-[12px] font-bold ring-2 ring-white">DL</span>
              <span className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-black/50 text-[12px]">⤢</span>
            </div>
            <div className="p-3">
              <p className="text-[13px] font-semibold">Dana’s walkthrough</p>
              <div className="mt-2 h-1 rounded-full bg-white/20"><div className="h-1 w-[46%] rounded-full bg-white" /></div>
              <div className="mt-2 flex items-center gap-3 text-[12px] text-white/70"><span>❚❚</span><span>0:47 / 1:42</span><span className="flex-1" /><span>1×</span><span>✕</span></div>
            </div>
          </div>
          <Callout className="left-[380px] bottom-[150px]">Docked: they can keep changing numbers while Dana talks</Callout>
        </div>
      </section>

      {/* 6. Phone */}
      <section data-frame="6">
        <Label n={6} t="Prospect on a phone" d="The walkthrough button under the title; notes on sections and lines the same. Playing, it’s a bar above the bottom edge (tap to go full screen)." />
        <div className="flex gap-8">
          <div className="relative h-[760px] w-[390px] overflow-hidden rounded-[36px] border-[10px] border-[#1D2026] bg-[#F7F5F1]">
            <div className="border-b border-[#ECE8DF] bg-white px-4 pb-2 pt-3">
              <b>Teton</b>
              <div className="mt-2 flex rounded-[10px] bg-[#F1EEE8] p-[3px] text-[12px] font-semibold">
                {['Proposal', 'Resources', 'ROI', 'Matrix', 'Agreement'].map((t) => (
                  <span key={t} className={`flex-1 rounded-[8px] py-1.5 text-center ${t === 'ROI' ? 'bg-white shadow-sm' : 'text-[#6B7380]'}`}>{t}</span>
                ))}
              </div>
            </div>
            <div className="p-4">
              <p className="text-[10.5px] font-bold uppercase tracking-[1.4px] text-[#E8664A]">ROI calculator</p>
              <p className="text-[24px] font-bold">Your numbers</p>
              <div className="mt-2"><Pill t="Dana’s walkthrough" time="1:42" /></div>
              <div className="mt-4 rounded-[14px] border border-[#E8E4DC] bg-white p-4">
                <div className="flex items-center"><p className="flex-1 text-[15px] font-bold">Annual Return</p><Pill small t="Why 8.0×" time="0:51" /></div>
                <p className="mt-1 text-[24px] font-bold">$1,862,583</p>
                <div className="mt-2 flex justify-between border-t border-[#EFEBE4] py-1.5 text-[12.5px]"><span>Staffing Alignment</span><b>$251,607</b></div>
                <div className="flex justify-between border-t border-[#EFEBE4] py-1.5 text-[12.5px]"><span>Fall cost avoidance</span><b>$50,400</b></div>
              </div>
            </div>
            <div className="absolute inset-x-3 bottom-3 flex items-center gap-3 rounded-[14px] bg-[#16181D] p-2.5 text-white shadow-xl">
              <span className="grid h-11 w-11 place-items-center rounded-full bg-gradient-to-br from-[#C9B8A4] to-[#8E7C69] text-[11px] font-bold">DL</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-semibold">Dana’s walkthrough</p>
                <div className="mt-1 h-1 rounded-full bg-white/20"><div className="h-1 w-[30%] rounded-full bg-white" /></div>
              </div>
              <span className="text-[14px]">❚❚</span>
              <span className="text-[14px]">⤢</span>
            </div>
          </div>
        </div>
      </section>

      {/* 7. Activity */}
      <section data-frame="7">
        <Label n={7} t="Rep: Activity and Insights" d="Plays of calculator notes show in the deal’s Activity beside the numbers they changed, so you can see a walkthrough land." />
        <div className="max-w-[760px] rounded-[18px] bg-white p-5 shadow-sm">
          <p className="text-[11px] font-bold uppercase tracking-[1.4px] text-[#8A919C]">Activity · today</p>
          {[
            ['10:42', 'Maria Santos', 'watched Dana’s walkthrough of the ROI calculator', '1:20 of 1:42 · 1.25×'],
            ['10:44', 'Maria Santos', 'changed Staffing Alignment in the calculator', '$251,607 → $198,000 · return now 7.6×'],
            ['10:45', 'Maria Santos', 'played “Where staffing comes from” (Staffing Alignment)', 'all 0:38'],
            ['11:03', 'Jordan Park', 'watched Dana’s walkthrough of the ROI calculator', 'all of it'],
          ].map(([t, w, a, d]) => (
            <div key={t + a} className="flex gap-3 border-t border-[#EFEBE4] py-2.5 text-[13px]">
              <span className="w-12 text-[#8A919C]">{t}</span>
              <span className="flex-1"><b>{w}</b> {a}<small className="block text-[12px] text-[#6B7380]">{d}</small></span>
            </div>
          ))}
          <div className="mt-2 rounded-[12px] bg-[#F7F5F1] p-3 text-[12.5px]">
            <b>Insights · ROI calculator</b> · Walkthrough played by 2 of 3 people · avg 88% watched · 1 of them changed numbers after
          </div>
        </div>
      </section>
    </main>
  );
}
