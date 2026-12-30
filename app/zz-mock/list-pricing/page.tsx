'use client';

/** MOCK (remove once built): a "List pricing" deal room section: the deal's unit rates against list, all editable. */
import { SegGroup } from '@/components/form/SegGroup';

type Group = { head: string; items: string[] };
type Card = { key: string; eyebrow: string; name: string; rate: number | null; list: number | null; unit: string; recurring: boolean; note: string; desc: string; incl: string; groups: Group[]; qty: string; custom?: boolean; blank?: boolean };

// Demo numbers only. Names are each SKU's card name; included lines are each SKU's defaults from the price book.
const BOOK: Card[] = [
  {
    key: 'mon', eyebrow: 'Subscription', name: 'AI Resident Monitoring', rate: 27.9, list: 31.5, unit: 'bed', recurring: true, note: 'Per bed, billed monthly · 36-month term', incl: 'Includes',
    desc: 'Fall detection and prevention in every resident room, with alerts to your staff’s phones.', qty: '120 beds in your proposal',
    groups: [{ head: 'Care', items: ['AI fall detection & prevention', 'Bed and room exit alerts', 'Privacy-first sensors (no cameras)'] }, { head: 'Your team', items: ['Staff app & alerts', 'Insights dashboard', '24/7 support'] }],
  },
  {
    key: 'ecall', eyebrow: 'Subscription', name: 'E-Call', rate: 6.25, list: 6.25, unit: 'room', recurring: true, note: 'Per room, billed monthly', incl: 'Includes',
    desc: 'A pendant and wall button in each room, on the same app as monitoring.', qty: '96 rooms in your proposal',
    groups: [{ head: 'Devices', items: ['1 Bluetooth pendant per room', 'Wall button', 'Gateways included'] }],
  },
  {
    key: 'install', eyebrow: 'One-time', name: 'Installation', rate: 150, list: 180, unit: 'bed', recurring: false, note: 'Per bed, one-time', incl: 'Includes',
    desc: 'Our team installs, configures and tests every room, then trains your staff.', qty: '120 beds in your proposal',
    groups: [{ head: 'On site', items: ['Site survey', 'Install & testing', 'Staff training'] }],
  },
  {
    key: 'sensor', eyebrow: 'One-time', name: 'Additional Sensors', rate: 140, list: 140, unit: 'sensor', recurring: false, note: 'Per sensor, one-time', incl: 'Includes',
    desc: 'For larger rooms, bathrooms or shared suites that need a second view.', qty: '14 sensors in your proposal',
    groups: [{ head: 'Hardware', items: ['Mounting hardware', 'Configured with the room'] }],
  },
];
// CapEx: the same deal bought outright (equipment once, then software & services).
const CAPEX: Card[] = [
  {
    key: 'cbase', eyebrow: 'Equipment · one-time', name: 'Base package', rate: 3950, list: 4400, unit: 'bed', recurring: false, note: 'Per bed, one-time · title passes at install', incl: 'Includes',
    desc: 'The edge unit and sensor for each room, installed. No separate installation charge.', qty: '120 beds in your proposal',
    groups: [{ head: 'In each room', items: ['Edge unit + sensor', 'Installation & testing', 'Perpetual embedded license'] }],
  },
  {
    key: 'csoft', eyebrow: 'Subscription', name: 'Software and services', rate: 9, list: 9, unit: 'bed', recurring: true, note: 'Per bed, billed monthly', incl: 'Includes',
    desc: 'The staff app, alerts and insights, with updates and support, while you run Teton.', qty: '120 beds in your proposal',
    groups: [{ head: 'Your team', items: ['Staff app & alerts', 'Insights dashboard', 'Updates & 24/7 support'] }],
  },
  {
    key: 'csens', eyebrow: 'Equipment · one-time', name: 'Additional Sensors', rate: 295, list: 295, unit: 'sensor', recurring: false, note: 'Per sensor, one-time', incl: 'Includes',
    desc: 'For larger rooms, bathrooms or shared suites that need a second view.', qty: '14 sensors in your proposal',
    groups: [{ head: 'Hardware', items: ['Mounting hardware', 'Configured with the room'] }],
  },
];
// A card the rep added and filled in themselves.
const OWN: Card = {
  key: 'own', eyebrow: 'Optional', name: 'Clinical onboarding', rate: 2500, list: null, unit: 'community', recurring: false, note: 'Per community, one-time', incl: 'What you get',
  desc: 'A clinical lead works with your nurses for the first 30 days to set alert rules and routines.', qty: '', custom: true,
  groups: [{ head: 'First 30 days', items: ['Weekly check-ins', 'Alert tuning', 'Outcome report'] }],
};
const BLANK: Card = { key: 'blank', eyebrow: 'Eyebrow', name: 'Card title', rate: null, list: null, unit: 'unit', recurring: false, note: 'How it’s billed', incl: 'Includes', desc: 'A line or two about it.', qty: '', groups: [{ head: 'Group', items: ['First line'] }], custom: true, blank: true };

const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
const ring = 'border border-[#E8E4DC]';

function Tick() {
  return <span className="mt-[3px] grid h-4 w-4 flex-none place-items-center rounded-full bg-[#E4F5EA] text-[10px] font-bold text-[#23774D]">✓</span>;
}
function Custom() {
  return <span className="ml-1.5 inline-flex items-center gap-1 rounded-full bg-[#FFF4D6] px-1.5 py-px align-middle text-[10.5px] font-bold not-italic text-[#7A4B00]">Custom <span className="font-normal">↺</span></span>;
}

/** In the editor, every text is a field: a dotted underline shows it can be typed over. */
function F({ edit, on, children, className = '' }: { edit: boolean; on?: boolean; children: React.ReactNode; className?: string }) {
  return (
    <span className={`${className} ${edit ? 'rounded-[4px] decoration-[#B0B5BC] decoration-dotted underline-offset-[3px] underline' : ''} ${edit && on ? 'bg-[#FFFBEF]' : ''}`}>
      {children}
      {edit && on && <Custom />}
    </span>
  );
}

type Disc = 'pct' | 'usd' | 'off';
function PriceCard({ c, edit = false, over = {}, compact = false, disc = 'pct' }: { c: Card; edit?: boolean; over?: Record<string, boolean>; compact?: boolean; disc?: Disc }) {
  const off = c.rate != null && c.list != null && c.list > c.rate + 0.004 ? Math.round((1 - c.rate / c.list) * 100) : 0;
  const per = c.recurring ? `${c.unit} / month` : c.unit;
  const blank = !!c.blank;
  const mute = blank ? 'text-[#B0B5BC]' : '';
  return (
    <div className={`relative flex flex-col rounded-[18px] ${blank ? 'border-2 border-dashed border-[#B0B5BC]' : ring} bg-white p-5`}>
      <div className="flex items-start gap-2">
        <p className={`text-[11px] font-bold uppercase tracking-[0.1em] text-[#C0392B] ${mute}`}><F edit={edit} on={over.eyebrow}>{c.eyebrow}</F></p>
      </div>
      <h3 className={`mt-1.5 text-[16px] font-bold text-[#151517] ${mute}`}><F edit={edit} on={over.name}>{c.name}</F></h3>
      <div className="mt-3 flex flex-wrap items-end gap-x-2 gap-y-1">
        <span className={`text-[34px] font-bold leading-none tracking-[-0.02em] text-[#151517] tabular-nums ${mute}`}><F edit={edit} on={over.rate}>{c.rate != null ? money(c.rate) : '$0'}</F></span>
        {off > 0 && <span className="pb-1 text-[16px] font-semibold text-[#8A919C] line-through decoration-[1.5px] tabular-nums"><F edit={edit} on={over.list}>{money(c.list!)}</F></span>}
        <span className={`pb-1 text-[13px] font-semibold text-[#5A6270] ${mute}`}><F edit={edit} on={over.unit}>{per}</F></span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {off > 0 && disc !== 'off' && <span className="rounded-full bg-[#E4F5EA] px-2 py-0.5 text-[11.5px] font-bold text-[#23774D]"><F edit={edit}>{disc === 'usd' ? `${money(c.list! - c.rate!)} discount` : `${off}% discount`}</F></span>}
        {!off && c.list != null && !c.custom && <span className="rounded-full bg-[#F1EEE8] px-2 py-0.5 text-[11.5px] font-semibold text-[#5A6270]"><F edit={edit}>List price</F></span>}
        <span className={`text-[12.5px] text-[#8A919C] ${mute}`}><F edit={edit} on={over.note}>{c.note}</F></span>
      </div>
      {!compact && <p className={`mt-3 text-[13.5px] leading-snug text-[#2E3440] ${mute}`}><F edit={edit} on={over.desc}>{c.desc}</F></p>}
      {!compact && (
        <>
          <div className="my-4 h-px bg-[#EFEBE4]" />
          <div className="flex items-center gap-2">
            <p className={`text-[11px] font-bold uppercase tracking-[0.1em] text-[#8A919C] ${mute}`}><F edit={edit} on={over.incl}>{c.incl}</F></p>
          </div>
          <div className="mt-2 flex flex-col gap-3">
            {c.groups.map((g) => (
              <div key={g.head}>
                <p className={`mb-1.5 text-[12.5px] font-semibold text-[#151517] ${mute}`}><F edit={edit}>{g.head}</F></p>
                <ul className="flex flex-col gap-1.5">
                  {g.items.map((i) => (
                    <li key={i} className={`flex gap-2 text-[13px] leading-snug text-[#2E3440] ${mute}`}><Tick /><F edit={edit} on={over.items && i === g.items[g.items.length - 1]}>{i}</F></li>
                  ))}
                  {edit && <li className="pl-6 text-[12px] font-semibold text-[#1F5FB5]">+ Add a line</li>}
                </ul>
              </div>
            ))}
            {edit && <p className="text-[12px] font-semibold text-[#1F5FB5]">+ Add a group</p>}
          </div>
        </>
      )}
      {(c.qty || (edit && !c.custom)) && <p className="mt-auto pt-4 text-[12px] font-semibold text-[#3FA672]">● <F edit={edit}>{c.qty}</F></p>}
      {edit && c.custom && (
        <div className="mt-auto flex items-center gap-3 border-t border-[#EFEBE4] pt-3 text-[12px] font-semibold">
          <span className="text-[#1F5FB5]">+ List price to strike through</span>
          <span className="ml-auto text-[#8A919C]">⋮⋮ Move</span>
          <span className="text-[#B42318]">Remove</span>
        </div>
      )}
    </div>
  );
}

function Toggle({ capex = false, edit = false }: { capex?: boolean; edit?: boolean }) {
  return (
    <SegGroup className="relative inline-flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="OpEx or CapEx">
      {[false, true].map((a) => (
        <button key={String(a)} type="button" role="radio" aria-checked={capex === a} title={a ? 'Buy the equipment outright' : 'A monthly subscription'} className={`relative z-[1] min-h-[32px] px-3.5 rounded-[8px] text-[12.5px] font-semibold ${capex === a ? 'text-[#151517]' : 'text-[#5A6270]'}`}>
          <F edit={edit}>{a ? 'CapEx' : 'OpEx'}</F>
        </button>
      ))}
    </SegGroup>
  );
}

function Section({ children, edit = false, right = null, intro }: { children: React.ReactNode; edit?: boolean; right?: React.ReactNode; intro: string }) {
  return (
    <section className={`rounded-[22px] ${ring} bg-white p-7 shadow-[0_1px_2px_rgba(0,0,0,.03)]`}>
      <p className="text-[11.5px] font-bold uppercase tracking-[0.12em] text-[#C0392B]"><F edit={edit}>Pricing</F></p>
      <div className="mt-1 mb-2 flex items-center gap-3">
        <h2 className="mr-auto text-[22px] font-bold tracking-[-0.02em] text-[#151517]"><F edit={edit}>Your pricing, per unit</F></h2>
        {right}
        <span className="inline-flex h-9 items-center gap-1.5 rounded-full border border-[#D5D9DE] px-3 text-[13px] font-semibold text-[#2E3440]">🔖 Save</span>
      </div>
      <p className="mb-5 max-w-[760px] text-[15px] text-[#2E3440]"><F edit={edit}>{intro}</F></p>
      {children}
      <div className="mt-5 flex items-center gap-4 rounded-[14px] border border-dashed border-[#CFC8BA] px-5 py-3.5">
        <p className="mr-auto text-[13.5px] text-[#5A6270]"><F edit={edit}>Your rates for this proposal, with the list price struck through where yours is lower. Your proposal has the totals.</F></p>
        <span className="inline-flex h-10 items-center rounded-full bg-[#151517] px-5 text-[13.5px] font-semibold text-white"><F edit={edit}>View Full Proposal →</F></span>
      </div>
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

function Switch({ l, on = true }: { l: string; on?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">{l}<span className={`relative h-5 w-9 rounded-full ${on ? 'bg-[#3FA672]' : 'bg-[#D5D9DE]'}`}><span className={`absolute top-0.5 h-4 w-4 rounded-full bg-white ${on ? 'right-0.5' : 'left-0.5'}`} /></span></span>
  );
}

export default function Mock() {
  const intro = 'Your rate for each part of the proposal, per unit, against our list price.';
  return (
    <main className="min-h-screen min-w-[1560px] bg-[#F6F4EF] p-10 font-sans">
      <div className="mx-auto max-w-[1480px]">
        <p className="text-[12px] font-bold uppercase tracking-[0.12em] text-[#C0392B]">Mock · new section · v2</p>
        <h1 className="mt-1 text-[30px] font-bold text-[#151517]">List pricing: the deal’s rates, against list</h1>
        <p className="mt-1 max-w-[940px] text-[14.5px] text-[#5A6270]">
          One card per product in the deal: the deal’s actual rate per unit, with the list price struck through when the rate is lower. Included lines come from each product’s defaults in the price book. Every piece of text can be typed over, the rep can add blank cards, and cards sit four to a row at most. Demo numbers.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-[12.5px] font-semibold">
          {['OpEx / CapEx switch', 'Deal’s rate, list struck through', 'Included lines from the price book', 'Every text editable, eyebrows too', 'Blank cards', '4 per row max'].map((x) => (
            <span key={x} className="rounded-full bg-[#E4F5EA] px-3 py-1 text-[#23774D]">✓ {x}</span>
          ))}
        </div>

        {/* 1 · Prospect view */}
        <Frame
          label="1 · What the prospect sees"
          notes={
            <>
              <Note n={1}>The big number is the deal’s rate per unit. When it’s lower than list, the list price is struck through next to it, with a “11% discount” pill (or the amount, “$3.60 discount”, or no pill: the rep’s choice). At list, the card just says “List price”.</Note>
              <Note n={2}>Pilot rates and credits stay on the proposal; these are the rates once in service.</Note>
              <Note n={3}>Four cards to a row at most. A fifth card starts a new row, at the same width, so prices line up.</Note>
              <Note n={4}>The fifth card was added by the rep (blank, then filled in). It has no list price, so nothing is struck through.</Note>
              <Note n={5}>The prospect sees the OpEx / CapEx switch only when the rep turns it on (editor, note 6), and only on a deal priced both ways (“How do they buy?” → Both). OpEx is the subscription, CapEx buying the equipment outright (next frame). With the switch off, the prospect sees just the side the rep picks.</Note>
            </>
          }
        >
          <Section intro={intro} right={<Toggle />}>
            <div className="grid grid-cols-4 gap-4">
              {[...BOOK, OWN].map((c) => <PriceCard key={c.key} c={c} />)}
            </div>
          </Section>
        </Frame>

        {/* 1b · CapEx */}
        <Frame
          label="1b · The same section with CapEx picked"
          notes={
            <>
              <Note n={1}>The cards switch to the deal’s CapEx lines: the equipment per bed (once, title passes at install), software and services per bed per month, and extra sensors. Each still shows the deal’s rate against list.</Note>
              <Note n={2}>Cards the rep added (Clinical onboarding) show under both, unless the rep pins a card to OpEx or CapEx.</Note>
              <Note n={3}>The intro and footer can have their own words for each side.</Note>
            </>
          }
        >
          <Section intro="Buy the equipment once, then a monthly rate for the software and services. Your rate per unit, against our list price." right={<Toggle capex />}>
            <div className="grid grid-cols-4 gap-4">
              {[...CAPEX, OWN].map((c) => <PriceCard key={c.key} c={c} />)}
            </div>
          </Section>
        </Frame>

        {/* 2 · Editor */}
        <Frame
          label="2 · The rep’s editor: every text editable, blank cards"
          notes={
            <>
              <Note n={1}>Every text has a dotted underline: the section eyebrow, title, intro, the OpEx / CapEx labels, each card’s eyebrow, name, price, struck price, unit, billing line, badge, description, “Includes”, group names, lines, the quantity line, the footer text and the button. Click and type.</Note>
              <Note n={2}>A typed value shows <Custom /> (amber) and the deal stops changing it. ↺ puts the deal’s or the price book’s value back.</Note>
              <Note n={3}>Included lines start from that SKU’s defaults in the price book. Typing over one makes it custom on this deal only.</Note>
              <Note n={4}>“+ Add a card” adds a blank card with placeholder text in every field. The rep fills in what they want and can add a list price to strike through.</Note>
              <Note n={5}>Cards drag to reorder. Past four, they wrap to the next row.</Note>
              <Note n={6}>“Discount”: on (default), each card under list shows its discount; % or $ picks “25% discount” or “$45 discount” (default %). Off hides the pill; the struck list price stays unless that’s turned off too.</Note>
              <Note n={7}>“OpEx / CapEx Switch”: on (shown), the prospect gets the switch and “Default view” picks the side they land on. Off, they get no switch and see only the Default view side. It only appears when the deal’s “How do they buy?” is Both. The rep always has the switch, to edit either side.</Note>
            </>
          }
        >
          <Section edit intro={intro} right={<Toggle edit />}>
            <div className="mb-4 rounded-[14px] border border-[#E8E4DC] bg-[#FBF8F3] p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="mr-1 text-[12.5px] font-semibold text-[#5A6270]">Cards</span>
                {['AI Resident Monitoring', 'E-Call', 'Installation', 'Additional Sensors', 'Clinical onboarding', 'Card title'].map((n) => (
                  <span key={n} className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#D5D9DE] bg-white px-3 text-[12.5px] font-semibold text-[#2E3440]"><span className="text-[#B0B5BC]">⋮⋮</span>{n}<span className="text-[#8A919C]">×</span></span>
                ))}
                <span className="inline-flex h-8 items-center rounded-full border border-dashed border-[#B0B5BC] px-3 text-[12.5px] font-semibold text-[#5A6270]">+ Common areas</span>
                <span className="inline-flex h-8 items-center rounded-full border border-dashed border-[#2F7BEA] bg-[#EEF5FE] px-3 text-[12.5px] font-semibold text-[#1F5FB5]">+ Add a card</span>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12.5px] font-semibold text-[#2E3440]">
                <Switch l="List price struck through" />
                <span className="inline-flex items-center gap-2"><Switch l="Discount" /><SegGroup className="relative inline-flex rounded-[9px] bg-white border border-[#D5D9DE] p-[2px] gap-0.5" thumbClass="bg-[#151517] rounded-[7px]" label="Discount as"><button type="button" role="radio" aria-checked className="relative z-[1] min-h-[26px] px-2.5 rounded-[7px] text-[12px] font-semibold text-white">%</button><button type="button" role="radio" aria-checked={false} className="relative z-[1] min-h-[26px] px-2.5 rounded-[7px] text-[12px] font-semibold text-[#5A6270]">$</button></SegGroup></span>
                <Switch l="What’s included" />
                <Switch l="Quantities" />
                <Switch l="Proposal link" />
                <span className="inline-flex items-center gap-2"><Switch l="OpEx / CapEx Switch" /><span className="text-[#5A6270]">Default View:</span><SegGroup className="relative inline-flex rounded-[9px] bg-white border border-[#D5D9DE] p-[2px] gap-0.5" thumbClass="bg-[#151517] rounded-[7px]" label="Default view"><button type="button" role="radio" aria-checked className="relative z-[1] min-h-[26px] px-2.5 rounded-[7px] text-[12px] font-semibold text-white">OpEx</button><button type="button" role="radio" aria-checked={false} className="relative z-[1] min-h-[26px] px-2.5 rounded-[7px] text-[12px] font-semibold text-[#5A6270]">CapEx</button></SegGroup></span>
                <span className="inline-flex items-center gap-2">Per row <span className="rounded-md border border-[#D5D9DE] bg-white px-2 py-1">4 ▾</span></span>
              </div>
            </div>
            <div className="grid grid-cols-4 gap-4">
              {BOOK.map((c, i) =>
                i === 2 ? (
                  <div key={c.key} className="flex flex-col">
                    <PriceCard c={{ ...c, rate: 135, note: 'Per bed, one-time · first 50 beds' }} edit over={{ rate: true, note: true }} />
                    <p className="mt-2 px-1 text-[11.5px] text-[#8A919C]">From the deal: $150 per bed, one-time · <span className="font-semibold text-[#1F5FB5]">↺ Use it</span></p>
                  </div>
                ) : (
                  <PriceCard key={c.key} c={c} edit over={i === 0 ? { eyebrow: true, items: true } : {}} />
                ),
              )}
              <PriceCard c={OWN} edit />
              <PriceCard c={BLANK} edit />
              <div className="grid place-items-center rounded-[18px] border-2 border-dashed border-[#CFE0F7] bg-[#F7FAFE] p-5 text-center">
                <div>
                  <span className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-[#EEF5FE] text-[20px] text-[#1F5FB5]">+</span>
                  <p className="mt-2 text-[14px] font-bold text-[#1F5FB5]">Add a card</p>
                  <p className="mt-1 text-[12px] text-[#5A6270]">Blank, or a product from the price book</p>
                </div>
              </div>
            </div>
          </Section>
        </Frame>

        {/* 3 · Typing over a price, and the price book defaults */}
        <Frame
          label="3 · Typing over a price · included lines in the price book"
          notes={
            <>
              <Note n={1}>Clicking a price opens a small editor: the rate, the list price to strike through (optional), the unit and how it’s billed, each with the deal’s value under it and ↺.</Note>
              <Note n={2}>The price book gets a “Deal room card” area on each SKU: its eyebrow, description and included lines. Every new List pricing card starts from these.</Note>
              <Note n={3}>Changing the price book updates cards that haven’t been typed over; custom text stays.</Note>
              <Note n={4}>Underneath: the three Discount settings on the same card. The pill’s wording can be typed over like any text.</Note>
            </>
          }
        >
          <div className="grid grid-cols-[380px_minmax(0,1fr)] gap-6">
            <div className={`rounded-[18px] ${ring} bg-white p-5`}>
              <h3 className="text-[16px] font-bold text-[#151517]">Installation</h3>
              <div className="mt-3 rounded-[12px] border border-[#2F7BEA] bg-white p-3.5 shadow-[0_0_0_4px_rgba(47,123,234,0.12)]">
                {[['Your rate', '$ 135', 'From the deal: $150'], ['List price (struck through)', '$ 180', 'From the price book: $180']].map(([l, v, h]) => (
                  <div key={l} className="mb-2.5">
                    <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#8A919C]">{l}</p>
                    <div className="mt-1 flex items-center gap-2">
                      <span className="flex h-10 flex-1 items-center rounded-[10px] border border-[#D5D9DE] px-3 text-[17px] font-bold tabular-nums">{v}</span>
                      <span className="text-[12px] font-semibold text-[#1F5FB5]">↺</span>
                    </div>
                    <p className="mt-1 text-[11.5px] text-[#8A919C]">{h}</p>
                  </div>
                ))}
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-semibold text-[#5A6270]">per</span>
                  <span className="flex h-9 items-center rounded-[10px] border border-[#D5D9DE] px-3 text-[13px] font-semibold">bed</span>
                  <SegGroup className="relative inline-flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="Billing">
                    <button type="button" role="radio" aria-checked className="relative z-[1] min-h-[30px] px-3 rounded-[8px] text-[12px] font-semibold text-[#151517]">One-time</button>
                    <button type="button" role="radio" aria-checked={false} className="relative z-[1] min-h-[30px] px-3 rounded-[8px] text-[12px] font-semibold text-[#5A6270]">Monthly</button>
                  </SegGroup>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <span className="inline-flex h-8 items-center rounded-full bg-[#151517] px-3.5 text-[12.5px] font-semibold text-white">Save</span>
                  <span className="inline-flex h-8 items-center rounded-full border border-[#D5D9DE] px-3.5 text-[12.5px] font-semibold">↺ Use the deal’s</span>
                </div>
              </div>
            </div>
            <div className={`rounded-[18px] ${ring} bg-white p-5`}>
              <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#8A919C]">Price book · TETON-INSTALL</p>
              <h3 className="mt-1 text-[16px] font-bold text-[#151517]">Deal room card</h3>
              <p className="text-[12.5px] text-[#5A6270]">What a List pricing card starts with for this item. Names come from Display name and Card name above.</p>
              <div className="mt-3 grid grid-cols-2 gap-3">
                {[['Eyebrow', 'One-time'], ['Billing line', 'Per bed, one-time']].map(([l, v]) => (
                  <label key={l} className="block text-[12px] font-semibold text-[#5A6270]">{l}<span className="mt-1 flex h-9 items-center rounded-[10px] border border-[#D5D9DE] px-3 text-[13px] font-normal text-[#151517]">{v}</span></label>
                ))}
              </div>
              <label className="mt-3 block text-[12px] font-semibold text-[#5A6270]">Description<span className="mt-1 flex min-h-[54px] items-start rounded-[10px] border border-[#D5D9DE] px-3 py-2 text-[13px] font-normal text-[#151517]">Our team installs, configures and tests every room, then trains your staff.</span></label>
              <p className="mt-3 text-[12px] font-semibold text-[#5A6270]">Included lines</p>
              <div className="mt-1 rounded-[10px] border border-[#D5D9DE] p-2.5">
                <p className="text-[12.5px] font-semibold text-[#151517]">On site</p>
                {['Site survey', 'Install & testing', 'Staff training'].map((x) => (
                  <p key={x} className="mt-1 flex items-center gap-2 text-[13px] text-[#2E3440]"><span className="text-[#B0B5BC]">⋮⋮</span><Tick />{x}<span className="ml-auto text-[#8A919C]">×</span></p>
                ))}
                <p className="mt-1.5 text-[12px] font-semibold text-[#1F5FB5]">+ Add a line · + Add a group</p>
              </div>
            </div>
          </div>
        </Frame>

        <div className="mt-6 grid grid-cols-[minmax(0,1fr)_300px] gap-8">
          <div className="rounded-[26px] bg-[#FBF8F3] p-6">
            <p className="mb-3 text-[12px] font-bold uppercase tracking-[0.12em] text-[#8A919C]">Discount: % (default) · $ · off</p>
            <div className="grid grid-cols-3 gap-4">
              {(['pct', 'usd', 'off'] as Disc[]).map((d) => <PriceCard key={d} c={BOOK[2]} disc={d} compact />)}
            </div>
          </div>
          <div />
        </div>

        {/* 4 · Phone */}
        <Frame
          label="4 · Phone"
          notes={
            <>
              <Note n={1}>One card per row, with the OpEx / CapEx switch under the title. The struck list price wraps under the rate if it doesn’t fit.</Note>
              <Note n={2}>“What’s included” folds away on each card (animated), so the prices stay close together.</Note>
            </>
          }
        >
          <div className="mx-auto w-[390px] rounded-[30px] border-[6px] border-[#151517] bg-[#FBF8F3] p-3">
            <div className={`rounded-[20px] ${ring} bg-white p-4`}>
              <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#C0392B]">Pricing</p>
              <h2 className="mt-0.5 text-[19px] font-bold text-[#151517]">Your pricing, per unit</h2>
              <div className="mt-2.5"><Toggle /></div>
              <div className="mt-4 flex flex-col gap-3">
                {BOOK.slice(0, 3).map((c) => (
                  <div key={c.key}>
                    <PriceCard c={c} compact />
                    <p className="px-2 pt-1.5 text-[12.5px] font-semibold text-[#1F5FB5]">What’s included ▾</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Frame>
      </div>
    </main>
  );
}
