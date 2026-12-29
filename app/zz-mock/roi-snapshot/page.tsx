/* Mock: an "ROI snapshot" deal room section (Measuring success + ROI scenarios, view only) with a button to the
 * ROI calculator tab. Temporary; demo numbers only. */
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
  return <div className={`absolute z-30 w-[240px] rounded-[10px] bg-[#2F7BEA] px-3 py-2 text-[12.5px] font-semibold leading-snug text-white shadow-lg ${className}`}>{children}</div>;
}

const COST = [['Staffing alignment', '$34,800'], ['Fall cost avoidance', '$4,200'], ['Tech replacement', '$2,200']];
const REV = [['Care revenue capture', '$124,800'], ['Move-in impact', '$43,000'], ['Increased length of stay', '$20,800']];
const SCEN = [['0.9×', 'return if Teton only generates cost savings and avoidance'], ['4.3×', 'return if staffing isn’t impacted at all'], ['2.5×', 'return if every source of value is cut in half'], ['2.2×', 'return if Teton under performs']];
const TABLE = [
  ['Staffing alignment', '$46,400', '$34,800', '$23,200', '$0'],
  ['Fall cost avoidance', '$8,400', '$4,200', '$4,200', '$4,200'],
  ['Tech replacement', '$10,800', '$2,200', '$1,100', '$0'],
  ['Care revenue capture', '$171,600', '$124,800', '$105,000', '$72,000'],
  ['Move-in impact', '$80,600', '$43,000', '$32,300', '$16,100'],
  ['Increased length of stay', '$31,200', '$20,800', '$15,600', '$7,800'],
];

const Arrow = () => <span aria-hidden="true">→</span>;
const Calc = ({ c = 'h-4 w-4' }: { c?: string }) => (
  <svg viewBox="0 0 20 20" className={c} fill="none" stroke="currentColor" strokeWidth="1.6"><rect x="4" y="2.5" width="12" height="15" rx="2" /><path d="M7 6h6M7 10h.01M10 10h.01M13 10h.01M7 13h.01M10 13h.01M13 13h.01" strokeLinecap="round" strokeWidth="2" /></svg>
);

function OpenBtn({ label = 'Open the ROI calculator', glow = false, small = false }: { label?: string; glow?: boolean; small?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2 rounded-full bg-teton-ink font-bold text-white ${small ? 'h-9 px-3.5 text-[12.5px]' : 'h-10 px-4 text-[13.5px]'} ${glow ? 'ring-4 ring-[#2F7BEA]/35' : ''}`}>
      <Calc c="h-4 w-4" /> {label} <Arrow />
    </span>
  );
}

function ValueCard({ tag, tone, total, rows }: { tag: string; tone: 'green' | 'blue'; total: string; rows: string[][] }) {
  return (
    <div className="rounded-[14px] border border-[#E8E4DC] bg-white p-4">
      <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[1px] ${tone === 'green' ? 'bg-[#E8F5EC] text-[#2E7D4F]' : 'bg-[#E5EEFC] text-[#2F6FD0]'}`}>{tag}</span>
      <p className="mt-1.5 text-[24px] font-bold text-teton-ink">{total}</p>
      <div className="mt-1 divide-y divide-[#EFECE6] text-[13px]">
        {rows.map(([a, b]) => (
          <div key={a} className="flex justify-between py-1.5"><span className="text-[#2E3440]">{a}</span><span className="font-semibold tabular-nums">{b}</span></div>
        ))}
      </div>
    </div>
  );
}

function Measuring({ phone = false }: { phone?: boolean }) {
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-[#E8664A]">Measuring success</p>
      <h3 className="text-[17px] font-bold text-teton-ink">Annual Return on Teton Analysis</h3>
      <div className={`mt-3 grid gap-3 ${phone ? '' : 'grid-cols-2'}`}>
        <ValueCard tag="1 · Cost savings / avoidance" tone="green" total="$41,200" rows={COST} />
        <ValueCard tag="2 · Revenue growth" tone="blue" total="$188,600" rows={REV} />
      </div>
      <div className="mt-4">
        <div className="relative h-2.5 overflow-hidden rounded-full bg-[#ECE9E3]">
          <span className="absolute inset-y-0 left-0 w-[17.9%] bg-[#3FA672]" />
          <span className="absolute inset-y-0 left-[17.9%] w-[79%] bg-[#7EA8EA]" />
        </div>
        <div className="relative h-0">
          <span className="absolute left-[19.8%] -top-[14px] h-[18px] w-[2px] bg-teton-ink" />
        </div>
        <div className="mt-1.5 flex justify-between text-[11.5px] text-[#6B7380]"><span>▲ Teton costs $45,600 a year</span><span>$229,800 annual return</span></div>
      </div>
    </div>
  );
}

function Scenarios({ phone = false, table = true }: { phone?: boolean; table?: boolean }) {
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-[1.6px] text-[#E8664A]">ROI scenarios</p>
      <h3 className="text-[17px] font-bold text-teton-ink">What happens if…</h3>
      <div className={`mt-3 grid gap-2.5 ${phone ? 'grid-cols-1' : 'grid-cols-[1.1fr_1fr_1fr]'}`}>
        <div className={`rounded-[14px] border border-[#E8E4DC] bg-white p-3.5 ${phone ? '' : 'row-span-2'}`}>
          <p className="text-[10.5px] font-bold uppercase tracking-[1.2px] text-[#6B7380]">To break even</p>
          <p className="text-[34px] font-bold leading-none text-teton-ink mt-1">20%</p>
          <p className="mt-1.5 text-[12px] text-[#5A6270]">of the projected value needs to be delivered.</p>
        </div>
        {SCEN.map(([x, t]) => (
          <div key={x} className="flex items-center gap-2.5 rounded-[14px] border border-[#E8E4DC] bg-white p-3">
            <span className="text-[20px] font-bold text-teton-ink">{x}</span>
            <span className="text-[11.5px] leading-snug text-[#5A6270]">{t}</span>
          </div>
        ))}
      </div>
      {table && !phone && (
        <div className="mt-3 overflow-hidden rounded-[14px] border border-[#E8E4DC] bg-white text-[12.5px]">
          <div className="grid grid-cols-[1.6fr_1fr_1fr_1fr_1fr] px-3 py-2 text-[10px] font-bold uppercase tracking-[1px] text-[#6B7380]">
            <span>Source of value</span><span>Stretch</span><span className="text-[#5B4BC4]">Target</span><span>Base</span><span>Under perform</span>
          </div>
          {TABLE.map((r) => (
            <div key={r[0]} className="grid grid-cols-[1.6fr_1fr_1fr_1fr_1fr] border-t border-[#EFECE6] px-3 py-1.5 tabular-nums">
              {r.map((c, i) => <span key={i} className={i === 0 ? 'font-semibold' : i === 2 ? 'font-semibold text-[#5B4BC4]' : ''}>{c}</span>)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** The section as the prospect sees it. */
function Snapshot({ phone = false, glow = false, yours = false }: { phone?: boolean; glow?: boolean; yours?: boolean }) {
  return (
    <section className={`rounded-[22px] border border-[#E8E4DC] bg-[#FBFAF7] ${phone ? 'p-4' : 'p-7'}`}>
      <div className={`flex gap-3 ${phone ? 'flex-col' : 'items-start justify-between'}`}>
        <div>
          <h2 className={`${phone ? 'text-[21px]' : 'text-[26px]'} font-bold text-teton-ink`}>Your return on Teton</h2>
          <p className="mt-1 text-[13.5px] text-[#5A6270]">A snapshot of your ROI calculator. Open it to see how each number is worked out, or change any of them.</p>
          <span className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ${yours ? 'bg-[#E5EEFC] text-[#2F6FD0]' : 'bg-[#F1EEE8] text-[#5A6270]'}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${yours ? 'bg-[#2F7BEA]' : 'bg-[#8A919C]'}`} />
            {yours ? 'Showing your numbers · 2 changed' : 'Teton’s Target case'}
          </span>
        </div>
        {!phone && <OpenBtn glow={glow} />}
      </div>
      <div className={`mt-5 grid ${phone ? 'gap-6' : 'gap-7'}`}>
        <Measuring phone={phone} />
        <div className="h-px bg-[#ECE8E1]" />
        <Scenarios phone={phone} />
      </div>
      <div className={`mt-6 flex items-center gap-3 rounded-[14px] border border-dashed border-[#D9D4CA] bg-white px-4 py-3 ${phone ? 'flex-col items-stretch text-center' : ''}`}>
        <span className="text-[13px] text-[#5A6270] flex-1">Want to try your own numbers? The calculator shows how each line is worked out.</span>
        {phone ? <span className="flex justify-center"><OpenBtn small /></span> : <OpenBtn small label="Open the calculator" />}
      </div>
    </section>
  );
}

function Prospect({ children, tab = 'Resources' }: { children: ReactNode; tab?: string }) {
  return (
    <div className="overflow-hidden rounded-[18px] border border-[#E2DED6] bg-[#F7F5F1] shadow-sm">
      <div className="flex items-center gap-3 border-b border-[#ECE8E1] bg-white px-5 py-3">
        <span className="text-[18px] font-bold">● Teton</span>
        <span className="flex rounded-[10px] bg-[#F1EEE8] p-[3px] text-[13px] font-semibold">
          {['Proposal', 'Resources', 'ROI calculator', 'Agreement'].map((t) => (
            <span key={t} className={`rounded-[8px] px-3 py-1 ${t === tab ? 'bg-white text-teton-ink shadow-sm' : 'text-[#6B7380]'}`}>{t}</span>
          ))}
        </span>
        <span className="ml-auto flex items-center gap-2 text-[12.5px] text-[#5A6270]"><span className="grid h-7 w-7 place-items-center rounded-full bg-[#EEEBFB] text-[11px] font-bold text-[#5B4BC4]">M</span>maria@abc.example</span>
      </div>
      <div className="px-10 py-7">{children}</div>
    </div>
  );
}

function Toggle({ on }: { on: boolean }) {
  return <span className={`relative inline-block h-5 w-9 rounded-full ${on ? 'bg-[#3FA672]' : 'bg-[#D5D9DE]'}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-[18px]' : 'translate-x-0.5'}`} /></span>;
}

export default function Page() {
  return (
    <main className="min-w-[1560px] min-h-screen bg-[#EDEAE4] px-10 py-10 space-y-16" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <header className="max-w-[1100px]">
        <h1 className="text-[30px] font-bold text-teton-ink">ROI snapshot section</h1>
        <p className="mt-1 text-[15px] text-[#5A6270]">A deal room section that shows the calculator’s Measuring success and ROI scenarios, view only, with a button that takes the prospect to the ROI calculator tab. Demo numbers.</p>
      </header>

      {/* 1: adding it */}
      <section>
        <Label n={1} t="Adding it: a new section type" d="In Add a section → Sections, next to Proposal summary. Only offered when the deal has an ROI calculator card; otherwise it shows greyed out with “Add the ROI calculator to this deal first”." />
        <div className="relative w-[440px] rounded-[18px] border border-[#E2DED6] bg-white p-4 shadow-sm">
          <p className="mb-3 text-[15px] font-bold">Add a section</p>
          <div className="mb-3 grid grid-cols-4 gap-0.5 rounded-[11px] bg-[#EEEAE2] p-1 text-[12.5px] font-semibold text-center">
            <span className="rounded-md bg-white py-1.5">Sections</span><span className="py-1.5 text-[#5A6270]">Library</span><span className="py-1.5 text-[#5A6270]">Saved</span><span className="py-1.5 text-[#5A6270]">Other rooms</span>
          </div>
          <div className="space-y-2">
            {[['$', '#E5EEFC', 'Proposal summary', 'Live totals and products from the shared proposal', false], ['▦', '#E8F5EC', 'ROI snapshot', 'Your calculator’s annual return and scenarios, with a button to the full calculator', true], ['✍', '#F0EBFB', 'Agreement status', 'Where each agreement document stands, live', false]].map(([i, bg, n, h, hi]) => (
              <div key={n as string} className={`flex items-center gap-3 rounded-[13px] border px-3 py-2.5 ${hi ? 'border-teton-ink ring-4 ring-[#2F7BEA]/20' : 'border-[#E8E4DC]'}`}>
                <span className="grid h-9 w-9 flex-none place-items-center rounded-[10px] text-[15px]" style={{ background: bg as string }}>{i}</span>
                <span className="flex-1"><span className="block text-[13.5px] font-bold">{n}{hi && <span className="ml-1.5 rounded-full bg-[#E8664A] px-1.5 py-px text-[9.5px] font-bold uppercase text-white">New</span>}</span><span className="block text-[12px] leading-snug text-[#6B7380]">{h}</span></span>
              </div>
            ))}
          </div>
          <Callout className="left-[460px] top-[150px]">Live, like Proposal summary: the numbers always match the calculator.</Callout>
        </div>
      </section>

      {/* 2: prospect view */}
      <section>
        <Label n={2} t="What the prospect sees" d="Both parts of the calculator, view only: no Assumption Editor, no “What you changed” boxes. One button up top and one at the end take them to the ROI calculator tab." />
        <div className="relative max-w-[1180px]">
          <Prospect>
            <Snapshot />
          </Prospect>
          <Callout className="left-[1200px] top-[150px]">← Opens the ROI calculator tab, scrolled to Measuring success.</Callout>
          <Callout className="left-[1200px] top-[290px]">← The pill under the title says whose numbers these are: Teton’s Target case, or theirs once they’ve changed some.</Callout>
          <Callout className="left-[1200px] top-[860px]">← The scenario table is optional (on by default). The rep can hide it.</Callout>
        </div>
      </section>

      {/* 3: editor */}
      <section>
        <Label n={3} t="In the room editor" d="The section shows the same snapshot. Its settings say what to include and what the button says; the numbers aren’t editable here, they come from the calculator." />
        <div className="relative flex max-w-[1180px] gap-5">
          <div className="flex-1 overflow-hidden rounded-[18px] border-2 border-[#2F7BEA] bg-white">
            <div className="flex items-center gap-3 border-b border-[#ECE8E1] px-5 py-2.5 text-[12.5px] text-[#5A6270]">
              <span className="font-bold text-teton-ink">ROI snapshot</span><span>Seen by Maria</span><span className="ml-auto tracking-[6px]">☆ ↑ ↓ ⧉ ✕</span>
            </div>
            <div className="p-4 origin-top-left scale-[.82] -mb-[230px] w-[122%]"><Snapshot /></div>
          </div>
          <div className="w-[320px] flex-none self-start rounded-[18px] border border-[#E2DED6] bg-white p-4">
            <p className="text-[15px] font-bold">ROI snapshot</p>
            <p className="mb-3 text-[12px] text-[#6B7380]">From the deal’s calculator card, “Your numbers”.</p>
            {[['Measuring success', true], ['ROI scenarios', true], ['Scenario table', true]].map(([l, on]) => (
              <div key={l as string} className="flex items-center justify-between border-t border-[#EFECE6] py-2.5 text-[13px] font-semibold">{l}<Toggle on={on as boolean} /></div>
            ))}
            <p className="mt-3 text-[11.5px] font-bold uppercase tracking-[1px] text-[#6B7380]">Button</p>
            <div className="mt-1 rounded-[10px] border border-[#D5D9DE] px-3 py-2 text-[13px]">Open the ROI calculator</div>
            <p className="mt-3 text-[11.5px] font-bold uppercase tracking-[1px] text-[#6B7380]">Show</p>
            <div className="mt-1 grid grid-cols-2 gap-0.5 rounded-[10px] bg-[#F1EEE8] p-1 text-center text-[12px] font-semibold">
              <span className="rounded-md bg-white py-1 shadow-sm">Their numbers</span><span className="py-1 text-[#6B7380]">Teton’s case</span>
            </div>
            <p className="mt-1.5 text-[11.5px] leading-snug text-[#6B7380]">“Their numbers” follows what they change in the calculator; “Teton’s case” always shows your Target case.</p>
          </div>
          <Callout className="left-[860px] top-[440px]">↑ Nothing to type in for the numbers: they always come from the calculator.</Callout>
        </div>
      </section>

      {/* 4: after the click */}
      <section>
        <Label n={4} t="After the click" d="The ROI calculator tab opens (its pill slides over) at Measuring success; the browser’s back button returns them to the room, at the same spot." />
        <div className="relative max-w-[1180px]">
          <Prospect tab="ROI calculator">
            <div className="flex gap-5">
              <div className="flex-1 rounded-[18px] border border-[#E8E4DC] bg-white p-6 ring-4 ring-[#2F7BEA]/20">
                <Measuring />
              </div>
              <div className="w-[260px] flex-none rounded-[18px] border border-[#E8E4DC] bg-white p-4 text-[12.5px] text-[#5A6270]">
                <p className="text-[14px] font-bold text-teton-ink">Assumption Editor</p>
                <p className="mt-1">Open a line to see how it’s worked out and change any number in it.</p>
                {[...COST, ...REV].map(([a, b]) => <div key={a} className="flex justify-between border-t border-[#EFECE6] py-1.5 text-teton-ink"><span>▸ {a}</span><span className="font-semibold">{b}</span></div>)}
              </div>
            </div>
          </Prospect>
          <Callout className="left-[520px] top-[8px]">← The tab switches and Measuring success glows for a moment.</Callout>
        </div>
      </section>

      {/* 5: phone */}
      <section>
        <Label n={5} t="Phone" d="Cards stack, the scenario table is left out (the four scenario cards stay), and the button sits at the end, full width." />
        <div className="flex gap-10">
          <div className="w-[390px] overflow-hidden rounded-[30px] border-[6px] border-[#15181D] bg-[#F7F5F1]">
            <div className="flex items-center justify-between bg-white px-4 py-3 text-[15px] font-bold">● Teton<span className="rounded-[8px] border px-2 text-[12px]">All</span></div>
            <div className="p-3"><Snapshot phone yours /></div>
          </div>
        </div>
      </section>
    </main>
  );
}
