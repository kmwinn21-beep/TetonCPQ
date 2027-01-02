'use client';
// Mock only: a Proposal summary section built from elements the rep picks, sizes, styles and fills.
import { useEffect, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { Collapse } from '@/components/form/fields';

type Width = 'full' | 'half' | 'third';
type Tone = 'dark' | 'light' | 'tint';
type Kind = 'stat' | 'pilot' | 'after' | 'timeline' | 'payments' | 'included' | 'compare' | 'payback' | 'note' | 'products';
interface Block {
  id: number;
  kind: Kind;
  w: Width;
  tone: Tone;
  title: string;
  metric?: Metric;
  sub?: boolean;
  cols?: Col[];
  totals?: boolean;
  plan?: 'monthly' | 'quarterly' | 'annual';
  text?: string;
}
type Metric = 'pilot' | 'monthly' | 'annual' | 'onetime' | 'firstyear' | 'contract' | 'perbed' | 'payback';
type Col = 'community' | 'product' | 'qty' | 'unit' | 'monthly' | 'onetime';

const METRICS: Record<Metric, { label: string; value: string; sub: string }> = {
  pilot: { label: 'Total pilot cost', value: '$0', sub: '3-month pilot · Monthly $0 · One-time $0' },
  monthly: { label: 'Monthly recurring (after the pilot)', value: '$4,560', sub: '48 beds × $95' },
  annual: { label: 'Annual recurring', value: '$54,720', sub: '12 × $4,560' },
  onetime: { label: 'One-time costs', value: '$19,800', sub: 'Installation $19,200 · Add’l sensors $600' },
  firstyear: { label: 'First-year total', value: '$74,520', sub: 'Recurring $54,720 + one-time $19,800' },
  contract: { label: 'Contract total (36 months)', value: '$183,960', sub: '36 × $4,560 + one-time $19,800' },
  perbed: { label: 'Per bed, per month', value: '$95', sub: 'List $110 · 14% off' },
  payback: { label: 'Pays for itself in', value: '7 months', sub: 'From your ROI calculator' },
};
const COLS: Record<Col, string> = { community: 'Community', product: 'Product', qty: 'Qty', unit: 'Unit price', monthly: 'Monthly', onetime: 'One-time' };
const ROWS = [
  { community: 'Maple Grove', product: 'Fall detection (OpEx)', qty: '48', unit: '$95', monthly: '$4,560', onetime: '—' },
  { community: 'Maple Grove', product: 'Installation', qty: '48', unit: '$400', monthly: '—', onetime: '$19,200' },
  { community: 'Maple Grove', product: 'Add’l sensor', qty: '2', unit: '$300', monthly: '—', onetime: '$600' },
];

const PALETTE: Array<{ group: string; items: Array<{ kind: Kind; metric?: Metric; icon: string; name: string; sub: string }> }> = [
  {
    group: 'Totals',
    items: [
      { kind: 'stat', metric: 'pilot', icon: '⚑', name: 'Pilot total', sub: 'What the pilot costs' },
      { kind: 'stat', metric: 'monthly', icon: '↻', name: 'Monthly recurring', sub: 'After the pilot' },
      { kind: 'stat', metric: 'annual', icon: '▦', name: 'Annual recurring', sub: '12 months of it' },
      { kind: 'stat', metric: 'onetime', icon: '①', name: 'One-time costs', sub: 'Installation, hardware' },
      { kind: 'stat', metric: 'firstyear', icon: 'Σ', name: 'First-year total', sub: 'Recurring + one-time' },
      { kind: 'stat', metric: 'contract', icon: '⧉', name: 'Contract total', sub: 'Over the term' },
      { kind: 'stat', metric: 'perbed', icon: '▤', name: 'Per bed price', sub: 'With list and discount' },
    ],
  },
  {
    group: 'Tables',
    items: [
      { kind: 'pilot', icon: '⚑', name: 'The pilot', sub: 'Communities, products, length' },
      { kind: 'after', icon: '☰', name: 'After the pilot', sub: 'Every line, your columns' },
      { kind: 'products', icon: '▣', name: 'Product cards', sub: 'A card per product' },
    ],
  },
  {
    group: 'Plan & terms',
    items: [
      { kind: 'timeline', icon: '→', name: 'Timeline', sub: 'Pilot → decision → rollout' },
      { kind: 'payments', icon: '$', name: 'Payment schedule', sub: 'When each payment is due' },
      { kind: 'compare', icon: '⇄', name: 'OpEx vs CapEx', sub: 'Both ways to pay, side by side' },
      { kind: 'included', icon: '✓', name: 'What’s included', sub: 'Support, training, warranty' },
    ],
  },
  {
    group: 'Value',
    items: [
      { kind: 'payback', icon: '↗', name: 'ROI payback', sub: 'From the ROI calculator' },
      { kind: 'note', icon: '✎', name: 'A note from you', sub: 'Your own words' },
    ],
  },
];
const nameOf = (b: Block) => (b.kind === 'stat' ? METRICS[b.metric!].label : PALETTE.flatMap((g) => g.items).find((i) => i.kind === b.kind)?.name ?? b.kind);

let seq = 100;
const make = (kind: Kind, metric?: Metric, p: Partial<Block> = {}): Block => ({
  id: ++seq,
  kind,
  metric,
  w: kind === 'stat' ? 'half' : kind === 'payback' || kind === 'note' ? 'half' : 'full',
  tone: kind === 'stat' && metric === 'pilot' ? 'dark' : kind === 'payback' ? 'tint' : 'light',
  title: kind === 'stat' ? METRICS[metric!].label : PALETTE.flatMap((g) => g.items).find((i) => i.kind === kind)!.name,
  sub: true,
  cols: kind === 'pilot' ? ['community', 'product', 'qty', 'monthly'] : ['product', 'qty', 'monthly', 'onetime'],
  totals: kind === 'after',
  plan: 'monthly',
  text: kind === 'note' ? 'We priced the pilot at $0 so you can see the results at Maple Grove before you commit. Happy to walk through any line.' : undefined,
  ...p,
});

const LAYOUTS: Record<string, { sub: string; blocks: () => Block[] }> = {
  'Pilot, then rollout': { sub: 'Today’s layout', blocks: () => [make('stat', 'pilot'), make('stat', 'monthly'), make('pilot'), make('after')] },
  'Just the numbers': { sub: 'Three totals, nothing else', blocks: () => [make('stat', 'monthly', { w: 'third', tone: 'dark' }), make('stat', 'onetime', { w: 'third' }), make('stat', 'firstyear', { w: 'third' })] },
  'Full breakdown': { sub: 'Totals, every line, payments, terms', blocks: () => [make('stat', 'firstyear', { w: 'third', tone: 'dark' }), make('stat', 'monthly', { w: 'third' }), make('stat', 'perbed', { w: 'third' }), make('after', undefined, { cols: ['community', 'product', 'qty', 'unit', 'monthly', 'onetime'] }), make('payments', undefined, { w: 'half' }), make('included', undefined, { w: 'half' })] },
  'Value first': { sub: 'Payback and your note lead', blocks: () => [make('payback'), make('note'), make('timeline'), make('stat', 'monthly', { w: 'half' }), make('stat', 'onetime', { w: 'half' })] },
};

const span = (w: Width, phone: boolean) => (phone ? 'col-span-6' : w === 'full' ? 'col-span-6' : w === 'half' ? 'col-span-6 md:col-span-3' : 'col-span-6 md:col-span-2');
const toneCls = (t: Tone) => (t === 'dark' ? 'bg-[#151517] text-white border-[#151517]' : t === 'tint' ? 'bg-[#EEF8F1] border-[#CFE9D8]' : 'bg-white border-[#EAE6DE]');

/* ---------------------------------------------------------------- the elements, as the prospect sees them */
function Element({ b, phone = false }: { b: Block; phone?: boolean }) {
  // Inner grids stack in the phone preview (the page itself is wide).
  const g = (n: string) => (phone ? 'grid-cols-1' : n);
  const dark = b.tone === 'dark';
  const muted = dark ? 'text-white/60' : 'text-[#6B7380]';
  const box = `h-full rounded-[16px] border p-4 sm:p-5 ${toneCls(b.tone)}`;
  if (b.kind === 'stat' || b.kind === 'payback') {
    const m = METRICS[b.kind === 'payback' ? 'payback' : b.metric!];
    return (
      <div className={box}>
        <p className={`text-[13px] font-semibold ${muted}`}>{b.title}</p>
        <p className={`mt-1 text-[30px] font-bold tracking-[-.02em] ${b.kind === 'payback' ? 'text-[#1F6B47]' : ''}`}>{m.value}</p>
        {b.sub && <p className={`mt-2 border-t pt-2 text-[13px] ${dark ? 'border-white/15 text-white/75' : 'border-[#EFEBE4] text-[#4A515C]'}`}>{m.sub}</p>}
        {b.kind === 'payback' && <p className="mt-2 text-[12.5px] font-semibold text-[#1F6B47]">Open the ROI calculator →</p>}
      </div>
    );
  }
  if (b.kind === 'pilot' || b.kind === 'after') {
    const cols = b.cols ?? [];
    return (
      <div className={`${box} ${b.kind === 'pilot' && b.tone === 'light' ? '!bg-[#F3FAF6] !border-[#D7EEDF]' : ''}`}>
        <div className="flex flex-wrap items-center gap-2">
          {b.kind === 'pilot' && <span className="grid h-7 w-7 place-items-center rounded-lg bg-white text-[13px] text-[#2C8A57]">⚑</span>}
          <b className="text-[16px]">{b.title}</b>
          {b.kind === 'pilot' && <span className="rounded-full bg-white px-2 py-0.5 text-[12px] font-semibold text-[#2C8A57]">3 months · 1 community · 48 beds</span>}
        </div>
        <div className="mt-3 overflow-x-auto rounded-[12px] border border-[#EAE6DE] bg-white text-teton-ink">
          <table className="w-full min-w-[420px] text-[13.5px]">
            <thead>
              <tr className="bg-[#FAF8F4] text-left text-[12px] text-[#6B7380]">
                {cols.map((c) => (
                  <th key={c} className={`px-3 py-2 font-semibold ${c === 'community' || c === 'product' ? '' : 'text-right'}`}>
                    {COLS[c]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(b.kind === 'pilot' ? [{ ...ROWS[0], monthly: '$0', unit: '$0' }] : ROWS).map((r, i) => (
                <tr key={i} className="border-t border-[#F1EEE8]">
                  {cols.map((c) => (
                    <td key={c} className={`px-3 py-2.5 ${c === 'community' || c === 'product' ? 'font-semibold' : 'text-right tabular-nums'}`}>
                      {r[c]}
                    </td>
                  ))}
                </tr>
              ))}
              {b.totals && b.kind === 'after' && (
                <tr className="border-t border-[#E1DDD5] bg-[#FAF8F4] font-bold">
                  {cols.map((c, i) => (
                    <td key={c} className={`px-3 py-2.5 ${i === 0 ? '' : 'text-right tabular-nums'}`}>
                      {i === 0 ? 'Total' : c === 'monthly' ? '$4,560' : c === 'onetime' ? '$19,800' : ''}
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  }
  if (b.kind === 'products')
    return (
      <div className={box}>
        <b className="text-[16px]">{b.title}</b>
        <div className={`mt-3 grid gap-2.5 ${g('grid-cols-1 sm:grid-cols-3')}`}>
          {ROWS.map((r) => (
            <div key={r.product} className="rounded-[12px] border border-[#EFEBE4] bg-[#FDFCFA] p-3 text-teton-ink">
              <p className="text-[12.5px] font-semibold text-[#6B7380]">{r.product}</p>
              <p className="mt-0.5 text-[20px] font-bold">{r.unit}</p>
              <p className="text-[12px] text-[#8A919C]">
                × {r.qty} · {r.monthly !== '—' ? `${r.monthly}/mo` : `${r.onetime} once`}
              </p>
            </div>
          ))}
        </div>
      </div>
    );
  if (b.kind === 'timeline')
    return (
      <div className={box}>
        <b className="text-[16px]">{b.title}</b>
        <ol className={`mt-4 grid gap-3 ${g('grid-cols-1 sm:grid-cols-4')}`}>
          {[
            ['Jan 16', 'Pilot starts', 'Maple Grove, 48 beds'],
            ['Apr 16', 'Pilot review', 'Results against your goals'],
            ['May 1', 'Decision', 'Sign, or walk away at $0'],
            ['Jun 1', 'Rollout', 'Billing starts: $4,560/mo'],
          ].map(([d, t, s], i) => (
            <li key={t} className="relative rounded-[12px] bg-[#FAF8F4] p-3 text-teton-ink">
              <span className={`mb-1.5 grid h-6 w-6 place-items-center rounded-full text-[11px] font-bold ${i === 0 ? 'bg-[#2C8A57] text-white' : 'bg-white text-[#4A515C] ring-1 ring-[#E1DDD5]'}`}>{i + 1}</span>
              <p className="text-[11.5px] font-bold uppercase tracking-wide text-[#8A919C]">{d}</p>
              <p className="text-[14px] font-semibold">{t}</p>
              <p className="text-[12px] text-[#6B7380]">{s}</p>
            </li>
          ))}
        </ol>
      </div>
    );
  if (b.kind === 'payments') {
    const rows = b.plan === 'annual' ? [['Jun 1', 'Year 1, up front', '$54,720'], ['Jun 1', 'Installation + sensors', '$19,800']] : b.plan === 'quarterly' ? [['Jun 1', 'Q1 + installation', '$33,480'], ['Sep 1', 'Q2', '$13,680'], ['Dec 1', 'Q3', '$13,680']] : [['Jun 1', 'Month 1 + installation', '$24,360'], ['Jul 1', 'Monthly', '$4,560'], ['Aug 1', 'Monthly', '$4,560']];
    return (
      <div className={box}>
        <b className="text-[16px]">{b.title}</b>
        <p className={`text-[12.5px] ${muted}`}>{b.plan === 'annual' ? 'Billed once a year' : b.plan === 'quarterly' ? 'Billed every quarter' : 'Billed monthly'}</p>
        <ul className="mt-3 divide-y divide-[#F1EEE8] rounded-[12px] border border-[#EAE6DE] bg-white text-[13.5px] text-teton-ink">
          {rows.map(([d, w, v]) => (
            <li key={d + w} className="flex items-center gap-3 px-3 py-2.5">
              <span className="w-12 text-[12px] font-semibold text-[#8A919C]">{d}</span>
              <span className="min-w-0 flex-1">{w}</span>
              <b className="tabular-nums">{v}</b>
            </li>
          ))}
        </ul>
      </div>
    );
  }
  if (b.kind === 'compare')
    return (
      <div className={box}>
        <b className="text-[16px]">{b.title}</b>
        <div className={`mt-3 grid gap-2.5 ${g('grid-cols-1 sm:grid-cols-2')}`}>
          {[
            ['OpEx', '$4,560 / month', 'No hardware to buy · upgrades included', true],
            ['CapEx', '$96,000 once', 'Then $1,440 / month for software and support', false],
          ].map(([n, v, s, rec]) => (
            <div key={String(n)} className={`rounded-[12px] border p-3 text-teton-ink ${rec ? 'border-[#151517] bg-white' : 'border-[#EFEBE4] bg-[#FDFCFA]'}`}>
              <p className="flex items-center gap-2 text-[12.5px] font-bold uppercase tracking-wide text-[#6B7380]">
                {n}
                {rec && <span className="rounded-full bg-[#EEEBFB] px-2 py-0.5 text-[10.5px] text-[#5B4BC4] normal-case tracking-normal">★ Recommended</span>}
              </p>
              <p className="mt-0.5 text-[20px] font-bold">{v}</p>
              <p className="text-[12px] text-[#6B7380]">{s}</p>
            </div>
          ))}
        </div>
      </div>
    );
  if (b.kind === 'included')
    return (
      <div className={box}>
        <b className="text-[16px]">{b.title}</b>
        <ul className="mt-3 space-y-1.5 text-[13.5px]">
          {['Installation and staff training', '24/7 support', 'Hardware warranty for the term', 'Quarterly results reviews'].map((t) => (
            <li key={t} className="flex gap-2">
              <span className="text-[#2C8A57]">✓</span>
              {t}
            </li>
          ))}
        </ul>
      </div>
    );
  return (
    <div className={box}>
      <div className="flex items-center gap-2.5">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-[#DCE7F7] text-[12px] font-bold text-[#2F5E9E]">DL</span>
        <span>
          <b className="block text-[14px]">{b.title}</b>
          <span className={`text-[12px] ${muted}`}>Dana Lee · your Teton rep</span>
        </span>
      </div>
      <p className="mt-3 text-[14.5px] leading-relaxed">{b.text}</p>
    </div>
  );
}

/* ---------------------------------------------------------------- the rep's side */
const Seg = <V extends string>({ value, options, onChange, label }: { value: V; options: Array<[V, string]>; onChange: (v: V) => void; label: string }) => (
  <SegGroup label={label} thumbClass="bg-white rounded-[8px] shadow-sm" className="relative inline-flex flex-wrap gap-0.5 rounded-[10px] bg-[#F1EEE8] p-[3px]">
    {options.map(([v, l]) => (
      <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={`relative z-[1] min-h-[32px] rounded-[8px] px-2.5 text-[12.5px] font-semibold transition-colors duration-200 ${value === v ? 'text-teton-ink' : 'text-[#6B7380]'}`}>
        {l}
      </button>
    ))}
  </SegGroup>
);
const Toggle = ({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) => (
  <button type="button" role="switch" aria-checked={on} onClick={onClick} className="flex min-h-[34px] items-center gap-2.5 text-[13px] font-semibold text-[#2E3440]">
    <span className={`relative h-5 w-[34px] flex-none rounded-full transition-colors duration-200 ${on ? 'bg-[#3FA672]' : 'bg-[#C9CDD3]'}`}>
      <span className={`absolute left-0 top-[3px] h-[14px] w-[14px] rounded-full bg-white shadow-sm transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-[17px]' : 'translate-x-[3px]'}`} />
    </span>
    {label}
  </button>
);
const lbl = 'block text-[11px] font-extrabold uppercase tracking-[1.1px] text-[#8A919C]';

function Inspector({ b, set, onClose }: { b: Block; set: (p: Partial<Block>) => void; onClose: () => void }) {
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1">
          <p className={lbl}>Element</p>
          <b className="text-[15px]">{nameOf(b)}</b>
        </span>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-full bg-[#F4F1EB]">
          ✕
        </button>
      </div>
      <label className="block">
        <span className={lbl}>Heading</span>
        <input value={b.title} onChange={(e) => set({ title: e.target.value })} className="mt-1 w-full rounded-[10px] border border-[#E3DED4] px-3 py-2 text-[13.5px] outline-none focus:border-[#3F8CEA]" />
      </label>
      <div>
        <span className={`${lbl} mb-1`}>Width</span>
        <Seg label="Width" value={b.w} onChange={(w) => set({ w })} options={[['full', 'Full'], ['half', '½'], ['third', '⅓']]} />
      </div>
      <div>
        <span className={`${lbl} mb-1`}>Style</span>
        <Seg label="Style" value={b.tone} onChange={(tone) => set({ tone })} options={[['light', 'Light'], ['dark', 'Dark'], ['tint', 'Green']]} />
      </div>
      {b.kind === 'stat' && (
        <>
          <label className="block">
            <span className={lbl}>Shows</span>
            <select value={b.metric} onChange={(e) => set({ metric: e.target.value as Metric, title: METRICS[e.target.value as Metric].label })} className="mt-1 w-full rounded-[10px] border border-[#E3DED4] bg-white px-3 py-2 text-[13.5px]">
              {(Object.keys(METRICS) as Metric[]).filter((m) => m !== 'payback').map((m) => (
                <option key={m} value={m}>
                  {METRICS[m].label}
                </option>
              ))}
            </select>
          </label>
          <Toggle on={!!b.sub} onClick={() => set({ sub: !b.sub })} label="Show how it adds up" />
        </>
      )}
      {(b.kind === 'pilot' || b.kind === 'after') && (
        <>
          <div>
            <span className={`${lbl} mb-1.5`}>Columns</span>
            <div className="flex flex-wrap gap-1.5">
              {(Object.keys(COLS) as Col[]).map((c) => {
                const on = b.cols!.includes(c);
                return (
                  <button key={c} type="button" aria-pressed={on} onClick={() => set({ cols: on ? b.cols!.filter((x) => x !== c) : (Object.keys(COLS) as Col[]).filter((x) => x === c || b.cols!.includes(x)) })} className={`min-h-[32px] rounded-full border px-2.5 text-[12.5px] font-semibold transition-colors duration-200 ${on ? 'border-[#151517] bg-[#151517] text-white' : 'border-[#E1DDD5] bg-white text-[#4A515C]'}`}>
                    {on ? '✓ ' : '+ '}
                    {COLS[c]}
                  </button>
                );
              })}
            </div>
          </div>
          {b.kind === 'after' && <Toggle on={!!b.totals} onClick={() => set({ totals: !b.totals })} label="Totals row" />}
          <p className="rounded-[10px] bg-[#F7F5F1] px-2.5 py-2 text-[12px] text-[#5A6270]">Rows come from the proposal. Hide a line in the proposal and it leaves here too.</p>
        </>
      )}
      {b.kind === 'payments' && (
        <div>
          <span className={`${lbl} mb-1`}>Billed</span>
          <Seg label="Billed" value={b.plan!} onChange={(plan) => set({ plan })} options={[['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['annual', 'Annually']]} />
        </div>
      )}
      {b.kind === 'note' && (
        <label className="block">
          <span className={lbl}>Your note</span>
          <textarea value={b.text} onChange={(e) => set({ text: e.target.value })} rows={5} className="mt-1 w-full rounded-[10px] border border-[#E3DED4] px-3 py-2 text-[13.5px] outline-none focus:border-[#3F8CEA]" />
        </label>
      )}
      {(b.kind === 'timeline' || b.kind === 'included' || b.kind === 'compare' || b.kind === 'payback' || b.kind === 'products') && (
        <p className="rounded-[10px] bg-[#F7F5F1] px-2.5 py-2 text-[12px] text-[#5A6270]">
          {b.kind === 'timeline' ? 'Dates come from the pilot and the deal’s decision target; click a step on the page to rename it.' : b.kind === 'payback' ? 'Follows the ROI calculator: it changes when the prospect changes their numbers.' : b.kind === 'compare' ? 'Shows both payment options from the price book; the proposal’s pick is marked Recommended.' : b.kind === 'products' ? 'A card per line in the proposal, using each product’s card name.' : 'Starts from the price book; add, remove or reword lines on the page.'}
        </p>
      )}
    </div>
  );
}

function Palette({ open, onPick, onClose }: { open: boolean; onPick: (k: Kind, m?: Metric) => void; onClose: () => void }) {
  return (
    <Collapse open={open}>
      <div className="mt-3 rounded-[16px] border border-[#E8E4DC] bg-white p-4 shadow-[0_14px_36px_rgba(21,24,29,.10)]">
        <div className="mb-2 flex items-center">
          <b className="flex-1 text-[14.5px]">Add an element</b>
          <button type="button" onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-full bg-[#F4F1EB]">
            ✕
          </button>
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {PALETTE.map((g) => (
            <div key={g.group}>
              <p className={`${lbl} mb-1.5`}>{g.group}</p>
              <div className="grid grid-cols-1 gap-1.5 min-[480px]:grid-cols-2">
                {g.items.map((i) => (
                  <button key={i.name} type="button" onClick={() => onPick(i.kind, i.metric)} className="flex min-h-[52px] items-center gap-2.5 rounded-[12px] border border-[#EFEBE4] bg-[#FDFCFA] px-2.5 py-2 text-left transition-colors hover:border-[#C9CDD3]">
                    <span className="grid h-8 w-8 flex-none place-items-center rounded-[9px] bg-[#EEEAE2] text-[14px] font-bold text-[#4A515C]">{i.icon}</span>
                    <span className="min-w-0">
                      <b className="block text-[13px] leading-tight">{i.name}</b>
                      <span className="block text-[11.5px] leading-tight text-[#8A919C]">{i.sub}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </Collapse>
  );
}

export default function Page() {
  const [blocks, setBlocks] = useState<Block[]>(() => LAYOUTS['Pilot, then rollout'].blocks());
  const [layout, setLayout] = useState('Pilot, then rollout');
  const [sel, setSel] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [device, setDevice] = useState<'desktop' | 'phone'>('desktop');
  // The inspector keeps its last element while it slides out.
  const [last, setLast] = useState<Block | null>(null);
  const cur = blocks.find((b) => b.id === sel) ?? null;
  useEffect(() => void (cur && setLast(cur)), [cur]);
  const set = (id: number, p: Partial<Block>) => setBlocks((l) => l.map((b) => (b.id === id ? { ...b, ...p } : b)));
  const move = (i: number, d: number) => setBlocks((l) => {
    const n = [...l];
    const [x] = n.splice(i, 1);
    n.splice(Math.max(0, Math.min(n.length, i + d)), 0, x);
    return n;
  });
  const edit = mode === 'edit';
  const phone = device === 'phone' && !edit;
  return (
    <main className="min-h-screen bg-[#ECE9E3] px-4 py-8 sm:px-10" style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <p className="text-[12px] font-bold uppercase tracking-[.08em] text-[#8A919C]">Mock · not built</p>
      <h1 className="mt-1 text-[28px] font-bold tracking-[-.02em]">Proposal summary, built from elements</h1>
      <p className="mt-1 max-w-[860px] text-[14px] text-[#4A515C]">
        Start from a layout, then add elements (totals, tables, timeline, payments, OpEx vs CapEx, what’s included, ROI payback, your own note), set each one’s width and style, and choose what it shows. Numbers always come from the proposal version on the link. Click an element to change it; ↑ ↓ to move it.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-2">
        <span className="text-[12.5px] font-semibold text-[#6B7380]">Start from</span>
        {Object.entries(LAYOUTS).map(([n, l]) => (
          <button key={n} type="button" onClick={() => (setBlocks(l.blocks()), setLayout(n), setSel(null))} className={`rounded-[12px] border px-3 py-1.5 text-left transition-colors duration-200 ${layout === n ? 'border-[#151517] bg-white' : 'border-[#DDD8CF] bg-white/60 hover:bg-white'}`}>
            <b className="block text-[13px]">{n}</b>
            <span className="block text-[11.5px] text-[#8A919C]">{l.sub}</span>
          </button>
        ))}
        <span className="ml-auto flex flex-wrap gap-2">
          <Seg label="Mode" value={mode} onChange={(m) => (setMode(m), setSel(null), setAdding(false))} options={[['edit', 'Edit'], ['preview', 'As the prospect']]} />
          <span className={`transition-opacity duration-200 ${edit ? 'pointer-events-none opacity-40' : ''}`}>
            <Seg label="Device" value={device} onChange={setDevice} options={[['desktop', 'Desktop'], ['phone', 'Phone']]} />
          </span>
        </span>
      </div>

      <div className="mt-4 flex items-start gap-5">
        <section className={`min-w-0 flex-1 rounded-[22px] border border-[#E6E1D8] bg-white p-4 shadow-sm transition-[max-width] duration-300 sm:p-6 ${phone ? 'mx-auto max-w-[393px]' : 'max-w-[1000px]'}`}>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <h2 className="min-w-0 flex-1 text-[22px] font-bold tracking-[-.01em]">Proposal Summary</h2>
            <span className="rounded-full bg-[#151517] px-3.5 py-2 text-[13px] font-semibold text-white">View Full Proposal →</span>
          </div>
          <div className="grid grid-cols-6 gap-3">
            {blocks.map((b, i) => (
              <div key={b.id} className={`${span(b.w, phone)} relative min-w-0 [animation:fadeUp_.2s_ease-out] motion-reduce:[animation:none]`}>
                {edit ? (
                  <div role="button" tabIndex={0} onClick={() => setSel(sel === b.id ? null : b.id)} onKeyDown={(e) => e.key === 'Enter' && setSel(b.id)} className={`group relative h-full cursor-pointer rounded-[18px] outline-offset-2 transition-[outline-color] duration-200 ${sel === b.id ? 'outline outline-2 outline-[#3F8CEA]' : 'outline outline-2 outline-transparent hover:outline-[#C9D9F0]'}`}>
                    <Element b={b} />
                    <span className={`absolute -top-3 right-3 flex items-center gap-0.5 rounded-full border border-[#E1DDD5] bg-white p-0.5 shadow-sm transition-opacity duration-200 ${sel === b.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'}`}>
                      {(
                        [
                          ['↑', 'Move up', () => move(i, -1)],
                          ['↓', 'Move down', () => move(i, 1)],
                          ['⧉', 'Duplicate', () => setBlocks((l) => [...l.slice(0, i + 1), { ...b, id: ++seq }, ...l.slice(i + 1)])],
                          ['✕', 'Remove', () => (setBlocks((l) => l.filter((x) => x.id !== b.id)), setSel(null))],
                        ] as const
                      ).map(([t, a, f]) => (
                        <button key={a} type="button" aria-label={a} title={a} onClick={(e) => (e.stopPropagation(), f())} className="grid h-7 w-7 place-items-center rounded-full text-[12px] text-[#5A6270] hover:bg-[#F4F1EB]">
                          {t}
                        </button>
                      ))}
                    </span>
                  </div>
                ) : (
                  <Element b={b} phone={phone} />
                )}
              </div>
            ))}
          </div>
          {edit && (
            <>
              <button type="button" onClick={() => setAdding(!adding)} aria-expanded={adding} className="mt-3 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-[16px] border-2 border-dashed border-[#D5D0C6] text-[13.5px] font-semibold text-[#5A6270] transition-colors hover:border-[#8A919C] hover:text-teton-ink">
                + Add an element
              </button>
              <Palette open={adding} onClose={() => setAdding(false)} onPick={(k, m) => {
                const nb = make(k, m);
                setBlocks((l) => [...l, nb]);
                setSel(nb.id);
                setAdding(false);
              }} />
            </>
          )}
          {edit && <p className="mt-4 rounded-[10px] bg-[#FFF6E0] px-3 py-2 text-[12.5px] text-[#7A5A12]">Showing your draft, v11. The prospect sees v10, the version the link shares, until you share this one.</p>}
        </section>

        {/* The element's settings: a panel that slides in at the side (on a phone, up from the bottom). */}
        {edit && last && (
          <aside key={cur ? 'in' : 'out'} className={`max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-50 max-lg:max-h-[70vh] max-lg:overflow-y-auto max-lg:rounded-t-[20px] lg:sticky lg:top-6 w-full flex-none rounded-[18px] border border-[#E6E1D8] bg-white p-4 shadow-[0_14px_36px_rgba(21,24,29,.12)] lg:w-[300px] ${cur ? 'drawer-in' : 'drawer-out pointer-events-none'}`} onAnimationEnd={() => !cur && setLast(null)}>
            <Inspector b={cur ?? last} set={(p) => cur && set(cur.id, p)} onClose={() => setSel(null)} />
          </aside>
        )}
      </div>

      <div className="mt-10 max-w-[860px] space-y-2 text-[14px] leading-relaxed text-[#4A515C]">
        <h2 className="text-[19px] font-bold text-teton-ink">How it would work</h2>
        <p><b>Elements</b> read from the proposal version on the link, so they never go stale: totals, the pilot, every line after it, product cards, a timeline from the pilot and decision dates, a payment schedule, OpEx vs CapEx from the price book, what’s included, ROI payback from the calculator, and a note in your words.</p>
        <p><b>Layout:</b> each element is full, half or a third wide (always full on a phone), light, dark or green. Move, duplicate or remove them. Save a layout as the team’s default, or as a room template’s.</p>
        <p><b>The prospect</b> sees only the elements; Save, Comment and View Full Proposal stay in the section’s header as today.</p>
      </div>
    </main>
  );
}
