'use client';

/** MOCK (remove once built): a "List pricing" deal room section: unit prices from the deal, each field overridable. */
import { useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';

type Card = { sku: string; name: string; price: number; unit: string; recurring: boolean; note: string; desc: string; groups: { head: string; items: string[] }[]; qty: string; tag?: string };

// Demo numbers only. Names are each SKU's card name from the price book.
const CARDS: Card[] = [
  {
    sku: 'TETON-PLATFORM', name: 'AI Resident Monitoring', price: 31.5, unit: 'bed', recurring: true, note: 'Per bed, billed monthly · 36-month term',
    desc: 'Fall detection and prevention in every resident room, with alerts to your staff’s phones.', tag: 'In your proposal', qty: '120 beds in your proposal',
    groups: [{ head: 'Care', items: ['AI fall detection & prevention', 'Bed and room exit alerts', 'Privacy-first sensors (no cameras)'] }, { head: 'Your team', items: ['Staff app & alerts', 'Insights dashboard', '24/7 support'] }],
  },
  {
    sku: 'ECALL-BLE', name: 'E-Call', price: 6.25, unit: 'room', recurring: true, note: 'Per room, billed monthly',
    desc: 'A pendant and wall button in each room, on the same app as monitoring.', qty: '96 rooms in your proposal',
    groups: [{ head: 'Devices', items: ['1 Bluetooth pendant per room', 'Wall button', 'Gateways included'] }],
  },
  {
    sku: 'TETON-INSTALL', name: 'Installation', price: 180, unit: 'bed', recurring: false, note: 'Per bed, one-time',
    desc: 'Our team installs, configures and tests every room, then trains your staff.', qty: '120 beds in your proposal',
    groups: [{ head: 'Included', items: ['Site survey', 'Install & testing', 'Staff training on site'] }],
  },
  {
    sku: 'SENSOR-ADDITIONAL', name: 'Additional Sensors', price: 140, unit: 'sensor', recurring: false, note: 'Per sensor, one-time',
    desc: 'For larger rooms, bathrooms or shared suites that need a second view.', qty: '14 sensors in your proposal',
    groups: [{ head: 'Included', items: ['Mounting hardware', 'Configured with the room'] }],
  },
];

const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
const ring = 'border border-[#E8E4DC]';

function Tick() {
  return <span className="mt-[3px] grid h-4 w-4 flex-none place-items-center rounded-full bg-[#E4F5EA] text-[10px] font-bold text-[#23774D]">✓</span>;
}
function Custom({ on = true }: { on?: boolean }) {
  return on ? <span className="ml-1.5 inline-flex items-center gap-1 rounded-full bg-[#FFF4D6] px-1.5 py-px align-middle text-[10.5px] font-bold text-[#7A4B00]">Custom <span className="font-normal">↺</span></span> : null;
}

function PriceCard({ c, annual, edit = false, custom = {}, compact = false, showQty = true }: { c: Card; annual: boolean; edit?: boolean; custom?: Record<string, boolean>; compact?: boolean; showQty?: boolean }) {
  const yr = annual && c.recurring;
  const price = yr ? c.price * 12 : c.price;
  const per = c.recurring ? `${c.unit}/${yr ? 'year' : 'month'}` : c.unit;
  const field = edit ? 'rounded-md outline-none ring-1 ring-transparent hover:ring-[#D5D9DE] hover:bg-[#FBF8F3] -mx-1 px-1' : '';
  return (
    <div className={`relative flex flex-col rounded-[18px] ${c.tag ? 'border-2 border-[#66C995] shadow-[0_0_0_4px_rgba(102,201,149,0.12)]' : ring} bg-white p-5`}>
      <div className="flex items-center gap-2">
        <h3 className={`text-[16px] font-bold text-[#151517] ${field}`}>{c.name}</h3>
        {custom.name && <Custom />}
        {c.tag && <span className="ml-auto rounded-full bg-[#151517] px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-[0.08em] text-white">{c.tag}</span>}
      </div>
      <div className="mt-3 flex items-end gap-1.5">
        <span className={`text-[34px] font-bold leading-none tracking-[-0.02em] text-[#151517] tabular-nums ${field}`}>{money(price)}</span>
        <span className="pb-1 text-[13px] font-semibold text-[#5A6270]">{per}</span>
        {custom.price && <span className="pb-1"><Custom /></span>}
      </div>
      <p className={`mt-1.5 text-[12.5px] text-[#8A919C] ${field}`}>{yr ? c.note.replace('billed monthly', 'billed annually') : c.note}{custom.note && <Custom />}</p>
      {!compact && <p className={`mt-3 text-[13.5px] leading-snug text-[#2E3440] ${field}`}>{c.desc}</p>}
      {!compact && (
        <>
          <div className="my-4 h-px bg-[#EFEBE4]" />
          <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#8A919C]">Includes</p>
          <div className="mt-2 flex flex-col gap-3">
            {c.groups.map((g) => (
              <div key={g.head}>
                <p className="mb-1.5 text-[12.5px] font-semibold text-[#151517]">{g.head}</p>
                <ul className="flex flex-col gap-1.5">
                  {g.items.map((i) => (
                    <li key={i} className={`flex gap-2 text-[13px] leading-snug text-[#2E3440] ${field}`}><Tick />{i}</li>
                  ))}
                  {edit && <li className="pl-6 text-[12px] font-semibold text-[#1F5FB5]">+ Add a line</li>}
                </ul>
              </div>
            ))}
          </div>
        </>
      )}
      {showQty && <p className="mt-auto pt-4 text-[12px] font-semibold text-[#3FA672]">● {c.qty}</p>}
    </div>
  );
}

function Toggle({ annual, setAnnual }: { annual: boolean; setAnnual: (a: boolean) => void }) {
  return (
    <SegGroup className="relative inline-flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="Monthly or annual">
      {[false, true].map((a) => (
        <button key={String(a)} type="button" role="radio" aria-checked={annual === a} onClick={() => setAnnual(a)} className={`relative z-[1] min-h-[32px] px-3.5 rounded-[8px] text-[12.5px] font-semibold transition-colors duration-200 ${annual === a ? 'text-[#151517]' : 'text-[#5A6270]'}`}>
          {a ? 'Annual' : 'Monthly'}
        </button>
      ))}
    </SegGroup>
  );
}

function Section({ children, title = 'Your list pricing', right = null }: { children: React.ReactNode; title?: string; right?: React.ReactNode }) {
  return (
    <section className={`rounded-[22px] ${ring} bg-white p-7 shadow-[0_1px_2px_rgba(0,0,0,.03)]`}>
      <div className="mb-2 flex items-center gap-3">
        <h2 className="mr-auto text-[22px] font-bold tracking-[-0.02em] text-[#151517]">{title}</h2>
        {right}
        <span className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#D5D9DE] px-3 text-[13px] font-semibold text-[#2E3440]">🔖 Save</span>
      </div>
      {children}
    </section>
  );
}

function Note({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <div className="flex gap-2.5 text-[13px] leading-snug text-[#2E3440]">
      <span className="grid h-6 w-6 flex-none place-items-center rounded-full bg-[#C0392B] text-[12px] font-bold text-white">{n}</span>
      <div>{children}</div>
    </div>
  );
}

function Frame({ label, children, notes }: { label: string; children: React.ReactNode; notes: React.ReactNode }) {
  return (
    <div className="mt-12">
      <p className="mb-3 text-[12px] font-bold uppercase tracking-[0.12em] text-[#8A919C]">{label}</p>
      <div className="grid grid-cols-[minmax(0,1fr)_300px] gap-8">
        <div className="rounded-[26px] bg-[#FBF8F3] p-6">{children}</div>
        <div className="flex flex-col gap-4 pt-2">{notes}</div>
      </div>
    </div>
  );
}

export default function Mock() {
  const [annual, setAnnual] = useState(false);
  const intro = 'List prices for each part of your proposal, per unit. Your proposal shows what you’d pay for your communities.';
  return (
    <main className="min-h-screen min-w-[1560px] bg-[#F6F4EF] p-10 font-sans">
      <div className="mx-auto max-w-[1480px]">
        <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#C0392B]">Mock · new section</p>
        <h1 className="mt-1 text-[30px] font-bold text-[#151517]">List pricing: unit prices from the deal</h1>
        <p className="mt-1 max-w-[900px] text-[14.5px] text-[#5A6270]">
          A deal room section with one card per product in the deal’s scope: its list price per unit, how it’s billed, what’s included and how many the proposal has. Everything fills in from the deal inputs and the price book. The rep can type over any field, and put it back with ↺. Demo numbers.
        </p>

        {/* 1 · Prospect view */}
        <Frame
          label="1 · What the prospect sees"
          notes={
            <>
              <Note n={1}>One card per product the deal’s inputs include: monitoring, E-Call (per room or per device, as the deal prices it), installation, additional sensors, common areas. Names are each SKU’s <b>card name</b> from the price book.</Note>
              <Note n={2}>Monthly / Annual switch for the recurring prices (one-time prices don’t change). The rep can turn it off.</Note>
              <Note n={3}>The rep can tag one card (“In your proposal”, “Most popular”, or their own words). It gets the green border from the note buttons.</Note>
              <Note n={4}>The quantity line ties each card back to the proposal. It can be hidden.</Note>
              <Note n={5}>The footer link opens the full proposal (its pricing page), so there’s one place for totals.</Note>
            </>
          }
        >
          <Section right={<Toggle annual={annual} setAnnual={setAnnual} />}>
            <p className="mb-5 max-w-[720px] text-[15px] text-[#2E3440]">{intro}</p>
            <div className="grid grid-cols-4 gap-4">
              {CARDS.map((c) => <PriceCard key={c.sku} c={c} annual={annual} />)}
            </div>
            <div className="mt-5 flex items-center gap-4 rounded-[14px] border border-dashed border-[#CFC8BA] px-5 py-3.5">
              <p className="mr-auto text-[13.5px] text-[#5A6270]">List prices before any pilot rates or discounts. Your proposal has your totals.</p>
              <span className="inline-flex h-10 items-center rounded-full bg-[#151517] px-5 text-[13.5px] font-semibold text-white">View Full Proposal →</span>
            </div>
          </Section>
        </Frame>

        {/* 2 · Editor */}
        <Frame
          label="2 · The rep’s editor: everything editable in place"
          notes={
            <>
              <Note n={1}>A settings bar like the other live sections: which products show (chips, drag to reorder), the switches, and “+ Custom card” for anything not in the price book.</Note>
              <Note n={2}>Click any text to type over it: name, price, unit, billing line, description and each included line. A typed value shows <Custom /> and the deal no longer changes it. ↺ puts the deal’s value back.</Note>
              <Note n={3}>Prices that come from the deal follow it: change a rate in the deal inputs and the card updates, unless it’s custom.</Note>
              <Note n={4}>A grey line under a custom price shows the deal’s value, so nothing drifts by accident (rep only).</Note>
            </>
          }
        >
          <Section title="Your list pricing">
            <div className="mb-4 rounded-[14px] border border-[#E8E4DC] bg-[#FBF8F3] p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-[12.5px] font-semibold text-[#5A6270]">Cards</span>
                {['AI Resident Monitoring', 'E-Call', 'Installation', 'Additional Sensors'].map((n) => (
                  <span key={n} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#D5D9DE] bg-white px-3 text-[12.5px] font-semibold text-[#2E3440]"><span className="text-[#B0B5BC]">⋮⋮</span>{n}<span className="text-[#8A919C]">×</span></span>
                ))}
                <span className="inline-flex h-8 items-center rounded-full border border-dashed border-[#B0B5BC] px-3 text-[12.5px] font-semibold text-[#5A6270]">+ Common areas</span>
                <span className="inline-flex h-8 items-center rounded-full border border-dashed border-[#2F7BEA] bg-[#EEF5FE] px-3 text-[12.5px] font-semibold text-[#1F5FB5]">+ Custom card</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] font-semibold text-[#2E3440]">
                {[['Monthly / Annual switch', true], ['What’s included', true], ['Quantities from the proposal', true], ['Proposal link', true]].map(([l, on]) => (
                  <span key={String(l)} className="inline-flex items-center gap-2">{l}<span className={`relative h-5 w-9 rounded-full ${on ? 'bg-[#3FA672]' : 'bg-[#D5D9DE]'}`}><span className="absolute right-0.5 top-0.5 h-4 w-4 rounded-full bg-white" /></span></span>
                ))}
                <span className="inline-flex items-center gap-2">Tag <span className="rounded-md border border-[#D5D9DE] bg-white px-2 py-1">In your proposal ▾</span> on <span className="rounded-md border border-[#D5D9DE] bg-white px-2 py-1">AI Resident Monitoring ▾</span></span>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-4">
              {CARDS.map((c, i) =>
                i === 2 ? (
                  <div key={c.sku}>
                    <PriceCard c={{ ...c, price: 150, note: 'Per bed, one-time · first 50 beds' }} annual={false} edit custom={{ price: true, note: true }} />
                    <p className="mt-2 px-1 text-[11.5px] text-[#8A919C]">From the deal: {money(c.price)} per bed, one-time · <span className="font-semibold text-[#1F5FB5]">↺ Use it</span></p>
                  </div>
                ) : (
                  <PriceCard key={c.sku} c={c} annual={false} edit />
                ),
              )}
            </div>
          </Section>
        </Frame>

        {/* 3 · Override close-up + Add a section */}
        <Frame
          label="3 · Typing over a field, and adding the section"
          notes={
            <>
              <Note n={1}>Click a price: it becomes a number field with the unit and billing next to it. Enter saves, Esc cancels.</Note>
              <Note n={2}>“List pricing” sits in Add a section → Sections, with the other live sections. It’s greyed out until the deal has products in scope.</Note>
            </>
          }
        >
          <div className="grid grid-cols-[360px_minmax(0,1fr)] gap-6">
            <div className={`rounded-[18px] ${ring} bg-white p-5`}>
              <h3 className="text-[16px] font-bold text-[#151517]">Installation</h3>
              <div className="mt-3 rounded-[12px] border border-[#2F7BEA] bg-white p-3 shadow-[0_0_0_4px_rgba(47,123,234,0.12)]">
                <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#8A919C]">Price</p>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="flex h-10 flex-1 items-center rounded-[10px] border border-[#D5D9DE] px-3 text-[18px] font-bold tabular-nums">$ 150</span>
                  <span className="text-[13px] font-semibold text-[#5A6270]">per</span>
                  <span className="flex h-10 items-center rounded-[10px] border border-[#D5D9DE] px-3 text-[13px] font-semibold">bed ▾</span>
                </div>
                <div className="mt-2 flex items-center gap-2">
                  <SegGroup className="relative inline-flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="Billing">
                    <button type="button" role="radio" aria-checked className="relative z-[1] min-h-[30px] px-3 rounded-[8px] text-[12px] font-semibold text-[#151517]">One-time</button>
                    <button type="button" role="radio" aria-checked={false} className="relative z-[1] min-h-[30px] px-3 rounded-[8px] text-[12px] font-semibold text-[#5A6270]">Monthly</button>
                  </SegGroup>
                </div>
                <p className="mt-2.5 text-[12px] text-[#5A6270]">From the deal: $180 per bed, one-time</p>
                <div className="mt-3 flex items-center gap-2">
                  <span className="inline-flex h-8 items-center rounded-full bg-[#151517] px-3.5 text-[12.5px] font-semibold text-white">Save</span>
                  <span className="inline-flex h-8 items-center rounded-full border border-[#D5D9DE] px-3.5 text-[12.5px] font-semibold">↺ Use the deal’s</span>
                </div>
              </div>
            </div>
            <div className="rounded-[18px] border border-[#E8E4DC] bg-white p-5">
              <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#8A919C]">Add a section · From this deal <span className="ml-1 rounded-full bg-[#E4F5EA] px-1.5 py-px text-[10.5px] text-[#23774D]">Live</span></p>
              <div className="mt-3 grid grid-cols-2 gap-2.5">
                {[['$', '#E8F0FD', 'Proposal summary', 'Live totals and products from the shared proposal'], ['🏷', '#E8F5EC', 'List pricing', 'Each product’s list price per unit, from the deal inputs. Type over anything.'], ['▦', '#E8F5EC', 'ROI snapshot', 'Your calculator’s annual return and scenarios'], ['✍', '#F0EBFB', 'Agreement status', 'Where each agreement document stands, live']].map(([i, bg, n, h]) => (
                  <div key={n} className={`flex items-start gap-3 rounded-[14px] border ${n === 'List pricing' ? 'border-[#151517]' : 'border-[#E8E4DC]'} p-3.5`}>
                    <span className="grid h-10 w-10 flex-none place-items-center rounded-[10px] text-[16px]" style={{ background: bg }}>{i}</span>
                    <span>
                      <span className="block text-[14px] font-bold text-[#151517]">{n}{n === 'List pricing' && <span className="ml-2 rounded-full bg-[#5B4BC4] px-1.5 py-px text-[10px] font-bold text-white">NEW</span>}</span>
                      <span className="block text-[12.5px] leading-snug text-[#5A6270]">{h}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Frame>

        {/* 4 · Phone */}
        <Frame
          label="4 · Phone"
          notes={
            <>
              <Note n={1}>Cards stack, full width, with the switch under the title. The tagged card goes first.</Note>
              <Note n={2}>“Includes” collapses to a “What’s included” toggle on each card (animated), so the prices stay close together.</Note>
            </>
          }
        >
          <div className="mx-auto w-[390px] rounded-[30px] border-[6px] border-[#151517] bg-[#FBF8F3] p-3">
            <div className={`rounded-[20px] ${ring} bg-white p-4`}>
              <h2 className="text-[19px] font-bold text-[#151517]">Your list pricing</h2>
              <div className="mt-2.5"><Toggle annual={annual} setAnnual={setAnnual} /></div>
              <div className="mt-4 flex flex-col gap-3">
                {CARDS.slice(0, 3).map((c) => (
                  <div key={c.sku}>
                    <PriceCard c={c} annual={annual} compact />
                    <p className="px-2 pt-1.5 text-[12.5px] font-semibold text-[#1F5FB5]">What’s included ▾</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Frame>

        <div className="mt-12 rounded-[14px] border border-dashed border-[#CFC8BA] bg-white/60 p-5 text-[13.5px] leading-relaxed text-[#5A6270]">
          <b className="text-[#151517]">Open questions.</b> Should “list” mean the price book’s list price, or the deal’s rate after any discount (with the list price struck through, as on the proposal’s unit price cards)? Should the included lines come from a default per SKU in the price book, so reps don’t retype them on every deal?
        </div>
      </div>
    </main>
  );
}
