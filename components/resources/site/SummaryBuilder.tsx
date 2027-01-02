'use client';

/**
 * A Proposal summary built from elements (lib/resources/summary): totals, tables, payments, OpEx vs CapEx, what's
 * included, the rep's note, and the ROI calculator's cost savings, revenue growth, annual return and payback. In the
 * rep's editor: layouts to start from, an Add an element palette, a settings panel for the chosen element, and every
 * text and figure typed over in place. The prospect sees only the elements (those with nothing to show are left out).
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Collapse } from '@/components/form/fields';
import { SegGroup } from '@/components/form/SegGroup';
import { formatMoney } from '@/lib/money';
import { CASE_NAME, times, type CalcPage } from '@/lib/roiCalc/page';
import { LINES } from '@/lib/roiCalc/calc';
import type { RoiCase } from '@/lib/model/types';
import type { ProposalFacts, RoomSection, SectionBodies } from '@/lib/resources/site';
import {
  COL_NAMES,
  FIG_NAMES,
  FIGS,
  INCLUDED,
  KIND_TITLE,
  MAX_BLOCKS,
  METRICS,
  ROI_KINDS,
  SUMMARY_LAYOUTS,
  copyBlock,
  defaultBlocks,
  newBlock,
  type SummaryBlock,
  type SummaryCase,
  type SummaryCol,
  type SummaryKind,
  type SummaryMetric,
} from '@/lib/resources/summary';
import type { SiteEdit } from './SiteView';

type Facts = ProposalFacts & { summary: NonNullable<ProposalFacts['summary']> };
type SetFn = (id: string, p: Partial<SummaryBlock>) => void;

const METRIC_NAMES: Record<SummaryMetric, string> = {
  pilot: 'Pilot total',
  monthly: 'Monthly recurring',
  annual: 'Annual recurring',
  onetime: 'One-time costs',
  firstyear: 'First-year total',
  contract: 'Contract total',
  perbed: 'Per bed, per month',
};
const CASE_LABEL = (c: RoiCase) => `${CASE_NAME[c]} case`;

/** The palette: what can be added, by group. */
const PALETTE: Array<{ group: string; roi?: true; items: Array<{ kind: SummaryKind; metric?: SummaryMetric; icon: string; name: string; sub: string }> }> = [
  {
    group: 'ROI',
    roi: true,
    items: [
      { kind: 'savings', icon: '↓', name: 'Cost savings', sub: 'Savings and avoidance, by case' },
      { kind: 'growth', icon: '↑', name: 'Revenue growth', sub: 'New and kept revenue, by case' },
      { kind: 'roi', icon: '⇅', name: 'Annual return', sub: 'Both tables in one, with the cost bar' },
      { kind: 'payback', icon: '↗', name: 'ROI payback', sub: 'Payback, return on cost, annual return' },
    ],
  },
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
    group: 'Terms & more',
    items: [
      { kind: 'payments', icon: '$', name: 'Payment schedule', sub: 'When each payment is due' },
      { kind: 'compare', icon: '⇄', name: 'OpEx vs CapEx', sub: 'Both ways to pay' },
      { kind: 'included', icon: '✓', name: 'What’s included', sub: 'Support, training, warranty' },
      { kind: 'note', icon: '✎', name: 'A note from you', sub: 'Your own words' },
    ],
  },
];
const kindName = (b: SummaryBlock) => (b.kind === 'stat' ? METRIC_NAMES[b.metric] : PALETTE.flatMap((g) => g.items).find((i) => i.kind === b.kind)?.name ?? KIND_TITLE[b.kind]);

/* ------------------------------------------------------------------ the ROI calculator's cases */

interface RoiFigs {
  name: string;
  savings: Array<{ id: string; label: string; value: number }>;
  growth: Array<{ id: string; label: string; value: number }>;
  sv: number;
  gr: number;
  ret: number;
  cost: number;
  multiple: string;
  months: number | null;
}
/** A case's figures from the calculator (Teton's four cases; 'deal': the one the deal's inputs model). */
function roiFigs(pg: CalcPage | null | undefined, c: SummaryCase): RoiFigs | null {
  if (!pg) return null;
  const cols = pg.cols.filter((x) => x.id !== 'yours');
  const col = c === 'deal' ? cols.find((x) => x.modeled) : cols.find((x) => x.id === c);
  if (!col || col.id === 'yours') return null;
  const lines = LINES.filter((l) => l.id in col.lines).map((l) => ({ id: l.id, label: l.label, group: l.group, value: col.lines[l.id] ?? 0 }));
  const savings = lines.filter((l) => l.group === 's');
  const growth = lines.filter((l) => l.group === 'r');
  const sv = savings.reduce((s, l) => s + l.value, 0);
  const gr = growth.reduce((s, l) => s + l.value, 0);
  const ret = sv + gr;
  const cost = col.cost;
  return { name: CASE_LABEL(col.id as RoiCase), savings, growth, sv, gr, ret, cost, multiple: times(ret / (cost || 1)), months: ret > 0 ? Math.max(1, Math.ceil((12 * cost) / ret)) : null };
}

/* ------------------------------------------------------------------ small parts */

const lbl = 'block text-[11px] font-extrabold uppercase tracking-[1.1px] text-[#8A919C]';
const hint = 'rounded-[10px] bg-[#F7F5F1] px-2.5 py-2 text-[12px] leading-snug text-[#5A6270]';

function Seg<V extends string>({ value, options, onChange, label }: { value: V; options: Array<[V, string]>; onChange: (v: V) => void; label: string }) {
  return (
    <SegGroup label={label} thumbClass="bg-white rounded-[8px] shadow-sm" className="relative inline-flex flex-wrap gap-0.5 rounded-[10px] bg-[#F1EEE8] p-[3px]">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={`relative z-[1] min-h-[34px] rounded-[8px] px-3 text-[12.5px] font-semibold transition-colors duration-200 ${value === v ? 'text-teton-ink' : 'text-[#6B7380]'}`}>
          {l}
        </button>
      ))}
    </SegGroup>
  );
}
function Switch({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick} className="flex min-h-[36px] items-center gap-2.5 text-left text-[13px] font-semibold text-[#2E3440]">
      <span className={`relative h-5 w-[34px] flex-none rounded-full transition-colors duration-200 motion-reduce:transition-none ${on ? 'bg-[#3FA672]' : 'bg-[#C9CDD3]'}`}>
        <span className={`absolute left-0 top-[3px] h-[14px] w-[14px] rounded-full bg-white shadow-sm transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-[17px]' : 'translate-x-[3px]'}`} />
      </span>
      {label}
    </button>
  );
}
function Chips<V extends string>({ all, on, names, toggle }: { all: readonly V[]; on: V[]; names: Record<V, string>; toggle: (v: V) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {all.map((v) => {
        const yes = on.includes(v);
        return (
          <button key={v} type="button" aria-pressed={yes} onClick={() => toggle(v)} className={`min-h-[34px] rounded-full border px-3 text-[12.5px] font-semibold transition-colors duration-200 ${yes ? 'border-[#151517] bg-[#151517] text-white' : 'border-[#E1DDD5] bg-white text-[#4A515C] hover:border-[#C9CDD3]'}`}>
            {yes ? '✓ ' : '+ '}
            {names[v]}
          </button>
        );
      })}
    </div>
  );
}

/** The element an Ed is in, and how to change it (null: the prospect's view). */
const EdCtx = createContext<{ b: SummaryBlock; set: SetFn | null } | null>(null);

/** Text or a figure the rep can type over in place (the prospect sees it as typed). */
function Ed({ k, def }: { k: string; def: string }) {
    const { b, set } = useContext(EdCtx)!;
    const item = /^item(\d+)$/.exec(k);
    const value = k === 'title' ? b.title || def : k === 'text' ? b.text || def : item ? b.items[Number(item[1])] ?? def : b.ov[k] ?? def;
    if (!set) return <>{value}</>;
    const changed = !item && k !== 'title' && k !== 'text' && b.ov[k] !== undefined;
    const commit = (el: HTMLElement) => {
      const v = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, k === 'text' ? 2000 : 300);
      if (k === 'title') set(b.id, { title: v === def ? '' : v });
      else if (k === 'text') set(b.id, { text: v });
      else if (item) {
        const i = Number(item[1]);
        // Emptied: the line goes.
        set(b.id, { items: v ? b.items.map((x, j) => (j === i ? v : x)) : b.items.filter((_, j) => j !== i) });
      } else {
        const ov = { ...b.ov };
        if (!v || v === def) delete ov[k];
        else ov[k] = v;
        set(b.id, { ov });
      }
      // Emptied or put back: show what it reads now (React keeps the old text otherwise).
      if (!v && k !== 'text' && !item) el.textContent = def;
    };
    return (
      <span
        contentEditable="plaintext-only"
        suppressContentEditableWarning
        spellCheck={false}
        role="textbox"
        aria-label={`Edit: ${def.slice(0, 40)}`}
        onBlur={(e) => commit(e.currentTarget)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && k !== 'text') {
            e.preventDefault();
            e.currentTarget.blur();
          }
          if (e.key === 'Escape') {
            e.currentTarget.textContent = value;
            e.currentTarget.blur();
          }
        }}
        className={`cursor-text rounded-[4px] outline-none transition-[background-color,box-shadow] duration-150 hover:bg-[#3F8CEA]/10 focus:bg-[#3F8CEA]/10 focus:shadow-[0_0_0_1px_#9CC0F0] ${changed ? 'underline decoration-[#7FAEEA] decoration-dotted decoration-[1.5px] underline-offset-[3px]' : ''}`}
      >
        {value}
      </span>
    );
}

/* ------------------------------------------------------------------ the elements */

const toneCls = (b: SummaryBlock) => (b.tone === 'dark' ? 'bg-[#151517] text-white' : b.tone === 'tint' ? 'border border-[#CFE9D8] bg-[#EEF8F1]' : 'border border-[#EFEBE4] bg-[#FDFCFA]');
const mutedCls = (b: SummaryBlock) => (b.tone === 'dark' ? 'text-white/60' : 'text-[#5A6270]');
const lineCls = (b: SummaryBlock) => (b.tone === 'dark' ? 'border-white/15' : 'border-[#EFEBE4]');

const RoiIcon = () => (
  <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M1.5 9.5 4.5 6.5 6.5 8.5 10.5 3.5" />
    <path d="M7.5 3.5h3v3" />
  </svg>
);

interface ElProps {
  b: SummaryBlock;
  f: Facts;
  roi: CalcPage | null | undefined;
  set: SetFn | null;
  contactName: string | null;
  onCalc?: () => void;
}

/** Whether an element has something to show on this deal (else: hidden from the prospect, a note in the editor). */
function missing(b: SummaryBlock, f: Facts, roi: CalcPage | null | undefined): string | null {
  const s = f.summary;
  if (ROI_KINDS.has(b.kind)) return roiFigs(roi, b.roiCase) ? null : 'Add the ROI calculator card to this deal: this shows its numbers.';
  if (b.kind === 'stat') return s.metrics[b.metric] ? null : `${METRIC_NAMES[b.metric]} isn’t on this deal.`;
  if (b.kind === 'pilot') return f.pilot ? null : 'This deal has no pilot.';
  if (b.kind === 'after' || b.kind === 'products') return s.rows.length ? null : 'The proposal has no products yet.';
  if (b.kind === 'payments') return s.nums.monthly > 0 || s.nums.oneTime > 0 ? null : 'Nothing is billed yet.';
  if (b.kind === 'compare') return s.compare ? null : 'Shows when the proposal offers both OpEx and CapEx.';
  if (b.kind === 'included') return b.items.length ? null : 'Add a line in the element’s settings.';
  return null;
}

function Element(p: ElProps) {
  return (
    <EdCtx.Provider value={{ b: p.b, set: p.set }}>
      <ElementBody {...p} />
    </EdCtx.Provider>
  );
}

function ElementBody({ b, f, roi, set, contactName, onCalc }: ElProps) {
  const s = f.summary;
  const $ = (n: number) => formatMoney(s.money, n);
  const box = `relative h-full overflow-hidden rounded-[16px] p-4 sm:p-5 ${toneCls(b)}`;
  const h3 = 'text-[15.5px] font-bold';
  const note = missing(b, f, roi);
  if (note)
    return (
      <div className="grid h-full min-h-[96px] place-items-center rounded-[16px] border border-dashed border-[#C9CDD3] px-4 py-5 text-center text-[13px] text-[#5A6270]">
        <span>
          <b className="block text-teton-ink">{kindName(b)}</b>
          {note} The prospect doesn’t see it.
        </span>
      </div>
    );

  if (b.kind === 'stat') {
    const m = s.metrics[b.metric]!;
    return (
      <div className={`${box} flex flex-col`}>
        <span className={`block text-[12.5px] font-semibold ${mutedCls(b)}`}>
          <Ed k="title" def={m.label} />
        </span>
        <b className="mt-1 block text-[24px] font-bold tracking-[-.02em] tabular-nums sm:text-[26px]">
          <Ed k="value" def={m.value} />
        </b>
        {b.sub && m.sub && (
          <span className="mt-auto block pt-2">
            <span className={`block border-t pt-2 text-[12.5px] ${lineCls(b)} ${b.tone === 'dark' ? 'text-white/75' : 'text-[#5A6270]'}`}>
              <Ed k="sub" def={m.sub} />
            </span>
          </span>
        )}
      </div>
    );
  }

  if (ROI_KINDS.has(b.kind)) {
    const r = roiFigs(roi, b.roiCase)!;
    const head = (
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center gap-1 text-[10.5px] font-extrabold uppercase tracking-[.1em] ${b.tone === 'dark' ? 'text-[#F0A08E]' : 'text-[#B8503A]'}`}>
          <RoiIcon />
          <Ed k="mark" def="ROI estimate" />
        </span>
        <span className={`ml-auto inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${b.tone === 'dark' ? 'bg-white/10 text-white/85' : 'bg-[#F1EEE8] text-[#4A515C]'}`}>
          <span className="h-1.5 w-1.5 rounded-full bg-[#2FA56A]" aria-hidden="true" />
          {r.name}
        </span>
      </div>
    );
    // A thin accent along the top marks ROI elements.
    const accent = <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-[#C0452F]/55 via-[#C0452F]/20 to-transparent" />;
    const list = (pre: string, l: RoiFigs['savings']) => (
      <ul className="text-[13px]">
        {l.map((x) => (
          <li key={x.id} className={`flex justify-between gap-3 border-t py-[7px] ${lineCls(b)}`}>
            <span className="min-w-0">
              <Ed k={`${pre}.${x.id}.n`} def={x.label} />
            </span>
            <b className="tabular-nums">
              <Ed k={`${pre}.${x.id}.v`} def={$(x.value)} />
            </b>
          </li>
        ))}
      </ul>
    );
    if (b.kind === 'savings' || b.kind === 'growth') {
      const sv = b.kind === 'savings';
      return (
        <div className={box}>
          {accent}
          {head}
          <span className={`mt-3 inline-block rounded-full px-2 py-0.5 text-[10.5px] font-extrabold uppercase tracking-[.08em] ${sv ? 'bg-[#E6F4EC] text-[#1F6B47]' : 'bg-[#E6EEFB] text-[#2F5E9E]'}`}>
            <Ed k="title" def={KIND_TITLE[b.kind]} />
          </span>
          <b className="mt-1.5 block text-[26px] font-bold tracking-[-.02em] tabular-nums">
            <Ed k="total" def={$(sv ? r.sv : r.gr)} />
          </b>
          {b.lines && <div className="mt-2">{list(sv ? 's' : 'r', sv ? r.savings : r.growth)}</div>}
        </div>
      );
    }
    const vals: Record<(typeof FIGS)[number], [string, string]> = {
      payback: [r.months ? `${r.months} month${r.months === 1 ? '' : 's'}` : '—', 'to pay for itself'],
      multiple: [r.multiple, 'return on cost'],
      annual: [$(r.ret), 'annual return'],
    };
    if (b.kind === 'payback') {
      const [lead, ...rest] = b.figs;
      const how = lead === 'payback' ? `${$(r.cost)} a year of Teton against ${$(r.ret / 12)} a month of return` : lead === 'multiple' ? `${$(r.ret)} a year against ${$(r.cost)} a year of Teton` : `Cost savings ${$(r.sv)} + revenue growth ${$(r.gr)}`;
      return (
        <div className={box}>
          {accent}
          {head}
          <span className={`mt-3 block text-[12.5px] font-semibold ${mutedCls(b)}`}>
            <Ed k="title" def={KIND_TITLE.payback} />
          </span>
          <b className={`mt-0.5 block text-[28px] font-bold tracking-[-.02em] tabular-nums ${b.tone === 'dark' ? '' : 'text-[#1F6B47]'}`}>
            <Ed k={`f.${lead}.v`} def={vals[lead][0]} />
          </b>
          {b.sub && (
            <span className={`mt-2 block border-t pt-2 text-[12.5px] ${lineCls(b)} ${b.tone === 'dark' ? 'text-white/75' : 'text-[#4A515C]'}`}>
              <Ed k="how" def={how} />
            </span>
          )}
          {rest.length > 0 && (
            <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(110px,1fr))] gap-2">
              {rest.map((x) => (
                <div key={x} className={`rounded-[12px] px-2 py-2.5 text-center ${b.tone === 'dark' ? 'bg-white/10' : 'bg-white/75'}`}>
                  <b className="block text-[17px] tabular-nums">
                    <Ed k={`f.${x}.v`} def={vals[x][0]} />
                  </b>
                  <span className={`text-[11.5px] ${mutedCls(b)}`}>
                    <Ed k={`f.${x}.l`} def={vals[x][1]} />
                  </span>
                </div>
              ))}
            </div>
          )}
          {onCalc && (
            <button type="button" onClick={set ? undefined : onCalc} className={`mt-3 text-[12.5px] font-semibold ${b.tone === 'dark' ? 'text-[#9FE0BD]' : 'text-[#1F6B47]'}`}>
              <Ed k="link" def="Open the ROI calculator →" />
            </button>
          )}
        </div>
      );
    }
    // Annual return: both tables, side by side or as one, with the return against what Teton costs.
    const max = Math.max(r.ret, r.cost) * 1.04 || 1;
    const costAt = (r.cost / max) * 100;
    const card = (sv: boolean) => (
      <div className="rounded-[14px] border border-[#EAE6DE] bg-white p-3.5 text-teton-ink">
        <span className={`inline-block rounded-full px-2 py-0.5 text-[10.5px] font-extrabold uppercase tracking-[.08em] ${sv ? 'bg-[#E6F4EC] text-[#1F6B47]' : 'bg-[#E6EEFB] text-[#2F5E9E]'}`}>
          <Ed k={sv ? 's.t' : 'r.t'} def={sv ? '1 · Cost savings / avoidance' : '2 · Revenue growth'} />
        </span>
        <b className="mb-1.5 mt-2 block text-[24px] font-bold tracking-[-.02em] tabular-nums">
          <Ed k={sv ? 's.tot' : 'r.tot'} def={$(sv ? r.sv : r.gr)} />
        </b>
        {b.lines && list(sv ? 's' : 'r', sv ? r.savings : r.growth)}
      </div>
    );
    const rows = (pre: string, l: RoiFigs['savings']) =>
      b.lines
        ? l.map((x) => (
            <tr key={x.id} className="border-t border-[#F1EEE8]">
              <td className="px-3 py-2">
                <Ed k={`${pre}.${x.id}.n`} def={x.label} />
              </td>
              <td className="px-3 py-2 text-right tabular-nums">
                <Ed k={`${pre}.${x.id}.v`} def={$(x.value)} />
              </td>
            </tr>
          ))
        : null;
    const grp = 'bg-[#FCFBF8] text-[11px] font-extrabold uppercase tracking-[.08em] text-[#5A6270]';
    return (
      <div className={`relative h-full overflow-hidden rounded-[16px] p-4 sm:p-5 ${b.tone === 'tint' ? 'border border-[#CFE9D8] bg-[#EEF8F1]' : 'border border-[#EFEBE4] bg-[#FDFCFA]'}`}>
        {accent}
        {head}
        <b className="mt-2 block text-[17px]">
          <Ed k="title" def={KIND_TITLE.roi} />
        </b>
        {b.sub && (
          <p className="text-[13px] text-[#5A6270]">
            <Ed k="subtitle" def="The annual impact we believe Teton will have across your community." />
          </p>
        )}
        {b.style === 'side' ? (
          <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(230px,1fr))] gap-2.5">
            {card(true)}
            {card(false)}
          </div>
        ) : (
          <div className="mt-3 overflow-x-auto rounded-[12px] border border-[#EAE6DE] bg-white">
            <table className="w-full min-w-[300px] text-[13.5px]">
              <thead>
                <tr className="bg-[#FAF8F4] text-left text-[12px] font-semibold text-[#6B7380]">
                  <th className="px-3 py-2">
                    <Ed k="th1" def="Where the return comes from" />
                  </th>
                  <th className="px-3 py-2 text-right">
                    <Ed k="th2" def="A year" />
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr className={grp}>
                  <td colSpan={2} className="px-3 py-2">
                    <Ed k="s.t" def="1 · Cost savings / avoidance" />
                  </td>
                </tr>
                {rows('s', r.savings)}
                <tr className="border-t border-[#F1EEE8] font-semibold">
                  <td className="px-3 py-2">
                    <Ed k="s.l" def="Cost savings" />
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    <Ed k="s.tot" def={$(r.sv)} />
                  </td>
                </tr>
                <tr className={grp}>
                  <td colSpan={2} className="px-3 py-2">
                    <Ed k="r.t" def="2 · Revenue growth" />
                  </td>
                </tr>
                {rows('r', r.growth)}
                <tr className="border-t border-[#F1EEE8] font-semibold">
                  <td className="px-3 py-2">
                    <Ed k="r.l" def="Revenue growth" />
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    <Ed k="r.tot" def={$(r.gr)} />
                  </td>
                </tr>
                <tr className="border-t border-[#E1DDD5] bg-[#FAF8F4] font-bold">
                  <td className="px-3 py-2">
                    <Ed k="ret.l" def="Annual return" />
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    <Ed k="ret.v" def={$(r.ret)} />
                  </td>
                </tr>
                <tr className="border-t border-[#F1EEE8] text-[#6B7380]">
                  <td className="px-3 py-2">
                    <Ed k="cost.l" def="Teton, a year" />
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    <Ed k="cost.v" def={`− ${$(r.cost)}`} />
                  </td>
                </tr>
                <tr className="border-t border-[#E1DDD5] bg-[#FAF8F4] font-bold">
                  <td className="px-3 py-2">
                    <Ed k="net.l" def="Net gain, a year" />
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#1F6B47]">
                    <Ed k="net.v" def={$(r.ret - r.cost)} />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        )}
        {b.bar && (
          <div className="mt-4">
            <div className="flex h-2.5 overflow-hidden rounded-full bg-[#EFEBE4]" aria-hidden="true">
              <span className="h-full bg-[#2FA56A] transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${(r.sv / max) * 100}%` }} />
              <span className="h-full bg-[#6E9DE6] transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${(r.gr / max) * 100}%` }} />
            </div>
            <div className="relative h-0" aria-hidden="true">
              <span className="absolute -top-[14px] h-[18px] w-[2px] bg-[#151517]" style={{ left: `${costAt}%` }} />
            </div>
            <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-[12px] text-[#6B7380]">
              <span>
                ▲ <Ed k="cap" def={`Teton costs ${$(r.cost)} a year`} />
              </span>
              <span>
                <Ed k="e1" def={`${$(r.ret)} annual return`} />
              </span>
            </div>
          </div>
        )}
        <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(110px,1fr))] gap-2">
          {(
            [
              ['k1', r.multiple, 'return on cost'],
              ['k2', $(r.ret - r.cost), 'net gain a year'],
              ['k3', r.months ? `${r.months} mo` : '—', 'to pay back'],
            ] as const
          ).map(([k, v, l]) => (
            <div key={k} className="rounded-[12px] bg-[#F4F1EB] px-2 py-2.5 text-center">
              <b className="block text-[17px] tabular-nums">
                <Ed k={k} def={v} />
              </b>
              <span className="text-[11.5px] text-[#6B7380]">
                <Ed k={`${k}l`} def={l} />
              </span>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (b.kind === 'pilot') {
    const p = f.pilot!;
    const size = [`${p.months} month${p.months === 1 ? '' : 's'}`, p.communities ? `${p.communities} communit${p.communities === 1 ? 'y' : 'ies'}` : null, p.beds ? `${p.beds.toLocaleString()} beds` : null, p.rate ? `${p.rate} per bed, per month` : null].filter(Boolean).join(' · ');
    const cols = b.cols.filter((c) => c !== 'unit' && c !== 'onetime');
    const cell = (l: (typeof p.lines)[number], c: SummaryCol) => (c === 'community' ? l.community : c === 'product' ? l.name : c === 'qty' ? l.qty.toLocaleString() : l.monthly);
    return (
      <div className={`${box} ${b.tone === 'light' ? '!border-[#CFE8D8] !bg-[#F4FAF6]' : ''}`}>
        <div className="flex flex-wrap items-center gap-2">
          <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-white text-[15px] text-[#2F7A52]" aria-hidden="true">
            ⚑
          </span>
          <b className={h3}>
            <Ed k="title" def={KIND_TITLE.pilot} />
          </b>
          <span className="rounded-full bg-white px-2.5 py-1 text-[12px] font-semibold text-[#2F7A52]">
            <Ed k="size" def={size} />
          </span>
        </div>
        {b.lines && p.lines.length > 0 && cols.length > 0 && (
          <>
            <p className={`mt-4 text-[11.5px] font-extrabold uppercase tracking-[1.4px] ${b.tone === 'dark' ? 'text-white/60' : 'text-[#4F7A60]'}`}>
              <Ed k="in" def="In the pilot" />
            </p>
            <div className="mt-2 overflow-x-auto rounded-[14px] border border-[#DDEEE3] bg-white text-teton-ink">
              <table className="w-full min-w-[420px] text-[14px]">
                <thead>
                  <tr className="bg-[#F7FBF8] text-left text-[12px] font-semibold text-[#5A6270]">
                    {cols.map((c) => (
                      <th key={c} className={`px-3 py-2.5 ${c === 'qty' || c === 'monthly' ? 'text-right' : ''}`}>
                        <Ed k={`h.${c}`} def={COL_NAMES[c]} />
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {p.lines.map((l, i) => (
                    <tr key={i} className="border-t border-[#EEF6F0]">
                      {cols.map((c) => (
                        <td key={c} className={`px-3 py-2.5 ${c === 'community' ? 'font-semibold' : ''} ${c === 'qty' || c === 'monthly' ? 'text-right tabular-nums' : ''}`}>
                          <Ed k={`r${i}.${c}`} def={cell(l, c)} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    );
  }

  if (b.kind === 'after' || b.kind === 'products') {
    // Without the community column, each product once (its communities added up).
    const byProduct = !b.cols.includes('community') || b.kind === 'products';
    const rows = byProduct
      ? f.lines.map((l) => {
          const r = s.rows.find((x) => x.name === l.name);
          return { community: '', name: l.name, card: r?.card ?? l.name, qty: l.qty, unit: r?.unit ?? '', monthly: l.monthly, oneTime: l.oneTime };
        })
      : s.rows;
    if (b.kind === 'products')
      return (
        <div className={box}>
          <b className={h3}>
            <Ed k="title" def={KIND_TITLE.products} />
          </b>
          <div className="mt-3 grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-2.5">
            {rows.map((r, i) => (
              <div key={i} className="rounded-[12px] border border-[#EFEBE4] bg-white p-3 text-teton-ink">
                <p className="text-[12.5px] font-semibold text-[#6B7380]">
                  <Ed k={`p${i}.n`} def={r.card} />
                </p>
                <p className="mt-0.5 text-[20px] font-bold tabular-nums">
                  <Ed k={`p${i}.v`} def={r.unit} />
                </p>
                <p className="text-[12px] text-[#8A919C]">
                  <Ed k={`p${i}.s`} def={`× ${r.qty.toLocaleString()} · ${r.monthly ? `${r.monthly}/mo` : `${r.oneTime ?? ''} once`}`} />
                </p>
              </div>
            ))}
          </div>
        </div>
      );
    const cell = (r: (typeof rows)[number], c: SummaryCol) => (c === 'community' ? r.community : c === 'product' ? r.name : c === 'qty' ? r.qty.toLocaleString() : c === 'unit' ? r.unit : c === 'monthly' ? r.monthly ?? '—' : r.oneTime ?? '—');
    const left = (c: SummaryCol) => c === 'community' || c === 'product';
    return (
      <div className={box}>
        <b className={h3}>
          <Ed k="title" def={f.pilot ? KIND_TITLE.after : 'Your products'} />
        </b>
        <div className="mt-3 overflow-x-auto rounded-[14px] border border-[#EFEBE4] bg-white text-teton-ink">
          <table className="w-full min-w-[420px] text-[14px]">
            <thead>
              <tr className="bg-[#FAF8F4] text-left text-[12px] font-semibold text-[#5A6270]">
                {b.cols.map((c) => (
                  <th key={c} className={`px-3 py-2.5 ${left(c) ? '' : 'text-right'}`}>
                    <Ed k={`h.${c}`} def={COL_NAMES[c]} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={i} className="border-t border-[#F3F0EA]">
                  {b.cols.map((c) => (
                    <td key={c} className={`px-3 py-2.5 ${c === 'product' || (c === 'community' && !b.cols.includes('product')) ? 'font-semibold' : ''} ${left(c) ? '' : 'text-right tabular-nums'}`}>
                      <Ed k={`${byProduct ? 'p' : 'r'}${i}.${c}`} def={cell(r, c)} />
                    </td>
                  ))}
                </tr>
              ))}
              {b.totals && (
                <tr className="border-t border-[#E1DDD5] bg-[#FAF8F4] font-bold">
                  {b.cols.map((c, i) => (
                    <td key={c} className={`px-3 py-2.5 ${i ? 'text-right tabular-nums' : ''}`}>
                      {i === 0 ? <Ed k="t.l" def="Total" /> : c === 'monthly' ? <Ed k="t.m" def={s.totals.monthly} /> : c === 'onetime' ? <Ed k="t.o" def={s.totals.oneTime} /> : null}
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

  if (b.kind === 'payments') {
    const n = s.nums;
    const from = n.pilotMonths + 1;
    const rows: Array<[string, string, string]> = [];
    if (n.oneTime > 0) rows.push(['At signing', 'One-time costs', $(n.oneTime)]);
    if (n.pilotMonthly > 0) rows.push([`Months 1–${n.pilotMonths}`, 'The pilot, each month', $(n.pilotMonthly)]);
    if (n.monthly > 0) {
      if (b.plan === 'monthly') rows.push([`From month ${from}`, 'Every month', $(n.monthly)]);
      if (b.plan === 'quarterly') rows.push([`From month ${from}`, 'Every quarter', $(n.monthly * 3)]);
      rows.push([b.plan === 'annual' ? `From month ${from}` : 'A year', b.plan === 'annual' ? 'Every year, up front' : `${b.plan === 'quarterly' ? '4' : '12'} payments`, $(n.monthly * 12)]);
    }
    return (
      <div className={box}>
        <b className={h3}>
          <Ed k="title" def={KIND_TITLE.payments} />
        </b>
        <p className={`text-[12.5px] ${mutedCls(b)}`}>
          <Ed k={`sub.${b.plan}`} def={b.plan === 'annual' ? 'Billed once a year' : b.plan === 'quarterly' ? 'Billed every quarter' : 'Billed monthly'} />
        </p>
        <ul className="mt-3 divide-y divide-[#F1EEE8] rounded-[12px] border border-[#EAE6DE] bg-white text-[13.5px] text-teton-ink">
          {rows.map(([d, w, v], i) => (
            <li key={`${b.plan}${i}`} className="flex flex-wrap items-center gap-x-3 gap-y-0.5 px-3 py-2.5">
              <span className="w-[104px] flex-none text-[12px] font-semibold text-[#8A919C]">
                <Ed k={`${b.plan}${i}.d`} def={d} />
              </span>
              <span className="min-w-0 flex-1">
                <Ed k={`${b.plan}${i}.w`} def={w} />
              </span>
              <b className="tabular-nums">
                <Ed k={`${b.plan}${i}.v`} def={v} />
              </b>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (b.kind === 'compare') {
    const c = s.compare!;
    return (
      <div className={box}>
        <b className={h3}>
          <Ed k="title" def={KIND_TITLE.compare} />
        </b>
        <div className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-2.5">
          {(['opex', 'capex'] as const).map((k) => (
            <div key={k} className={`rounded-[12px] border p-3 text-teton-ink ${c.pick === k ? 'border-[#151517] bg-white' : 'border-[#EFEBE4] bg-[#FDFCFA]'}`}>
              <p className="flex flex-wrap items-center gap-2 text-[12px] font-bold uppercase tracking-wide text-[#6B7380]">
                <Ed k={`${k}.n`} def={k === 'opex' ? 'Subscription (OpEx)' : 'Purchase (CapEx)'} />
                {c.pick === k && (
                  <span className="rounded-full bg-[#EEEBFB] px-2 py-0.5 text-[10.5px] normal-case tracking-normal text-[#5B4BC4]">
                    <Ed k={`${k}.r`} def="★ Recommended" />
                  </span>
                )}
              </p>
              <p className="mt-0.5 text-[20px] font-bold tabular-nums">
                <Ed k={`${k}.v`} def={c[k].value} />
              </p>
              <p className="text-[12px] text-[#6B7380]">
                <Ed k={`${k}.s`} def={c[k].sub} />
              </p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (b.kind === 'included')
    return (
      <div className={box}>
        <b className={h3}>
          <Ed k="title" def={KIND_TITLE.included} />
        </b>
        <ul className="mt-3 space-y-1.5 text-[14px]">
          {b.items.map((t, i) => (
            <li key={`${i}${t}`} className="flex gap-2">
              <span className={b.tone === 'dark' ? 'text-[#9FE0BD]' : 'text-[#2C8A57]'} aria-hidden="true">
                ✓
              </span>
              <span className="min-w-0">
                <Ed k={`item${i}`} def={t} />
              </span>
            </li>
          ))}
        </ul>
      </div>
    );

  // A note from the rep.
  const who = contactName?.trim() || 'Your Teton team';
  const initials = who
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
  return (
    <div className={box}>
      <div className="flex items-center gap-2.5">
        <span className="grid h-9 w-9 flex-none place-items-center rounded-full bg-[#DCE7F7] text-[12px] font-bold text-[#2F5E9E]" aria-hidden="true">
          {initials}
        </span>
        <span className="min-w-0">
          <b className="block text-[14px]">
            <Ed k="title" def={KIND_TITLE.note} />
          </b>
          <span className={`text-[12px] ${mutedCls(b)}`}>
            <Ed k="by" def={who} />
          </span>
        </span>
      </div>
      <p className="mt-3 whitespace-pre-wrap text-[14.5px] leading-relaxed">
        <Ed k="text" def={b.text || 'Happy to walk through any line of this with you.'} />
      </p>
    </div>
  );
}

/* ------------------------------------------------------------------ the rep's settings for one element */

function Inspector({ b, f, roi, set, onClose }: { b: SummaryBlock; f: Facts; roi: CalcPage | null | undefined; set: SetFn; onClose: () => void }) {
  const p = (x: Partial<SummaryBlock>) => set(b.id, x);
  const edited = Object.keys(b.ov).length;
  const cases = (roi?.cols ?? []).filter((c) => c.id !== 'yours');
  const modeled = cases.find((c) => c.modeled);
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-2">
        <span className="min-w-0 flex-1">
          <span className={lbl}>Element</span>
          <b className="text-[15px]">{kindName(b)}</b>
        </span>
        <button type="button" onClick={onClose} aria-label="Close the element’s settings" className="grid h-9 w-9 flex-none place-items-center rounded-full bg-[#F4F1EB] hover:bg-[#ECE8E0]">
          ✕
        </button>
      </div>
      {b.kind !== 'note' && (
        <label className="block">
          <span className={lbl}>Heading</span>
          <input value={b.title} maxLength={120} onChange={(e) => p({ title: e.target.value })} placeholder={b.kind === 'stat' ? f.summary.metrics[b.metric]?.label ?? METRIC_NAMES[b.metric] : KIND_TITLE[b.kind]} className="mt-1 w-full rounded-[10px] border border-[#E3DED4] bg-white px-3 py-2 text-[14px] outline-none focus:border-[#3F8CEA]" />
        </label>
      )}
      <div>
        <span className={`${lbl} mb-1`}>Width</span>
        <Seg label="Width" value={b.w} onChange={(w) => p({ w })} options={[['full', 'Full'], ['half', '½'], ['third', '⅓']]} />
      </div>
      <div>
        <span className={`${lbl} mb-1`}>Style</span>
        <Seg label="Style" value={b.tone} onChange={(tone) => p({ tone })} options={[['light', 'Light'], ['dark', 'Dark'], ['tint', 'Green']]} />
      </div>
      {ROI_KINDS.has(b.kind) && (
        <>
          <label className="block">
            <span className={lbl}>Which case</span>
            <select value={b.roiCase} onChange={(e) => p({ roiCase: e.target.value as SummaryCase })} className="mt-1 w-full rounded-[10px] border border-[#E3DED4] bg-white px-3 py-2 text-[14px]">
              <option value="deal">The deal’s case{modeled ? ` (${CASE_LABEL(modeled.id as RoiCase)})` : ''}</option>
              {cases.map((c) => (
                <option key={c.id} value={c.id}>
                  {CASE_LABEL(c.id as RoiCase)}
                </option>
              ))}
            </select>
          </label>
          <p className={hint}>{b.roiCase === 'deal' ? 'The case picked in the deal’s ROI inputs. What the prospect changes in the calculator doesn’t move it.' : 'Pinned: this case, whatever the deal’s ROI inputs pick.'}</p>
          {b.kind === 'payback' && (
            <div>
              <span className={`${lbl} mb-1.5`}>Figures (the first one leads)</span>
              <Chips all={FIGS} on={b.figs} names={FIG_NAMES} toggle={(x) => p({ figs: b.figs.includes(x) ? (b.figs.length > 1 ? b.figs.filter((y) => y !== x) : b.figs) : [...b.figs, x] })} />
            </div>
          )}
          {b.kind === 'roi' && (
            <div>
              <span className={`${lbl} mb-1`}>The two tables</span>
              <Seg label="The two tables" value={b.style} onChange={(style) => p({ style })} options={[['side', 'Side by side'], ['one', 'As one table']]} />
            </div>
          )}
          <div className="space-y-0.5">
            {b.kind !== 'payback' && <Switch on={b.lines} onClick={() => p({ lines: !b.lines })} label="Show each line" />}
            {b.kind === 'roi' && <Switch on={b.bar} onClick={() => p({ bar: !b.bar })} label="Return against cost bar" />}
            {(b.kind === 'roi' || b.kind === 'payback') && <Switch on={b.sub} onClick={() => p({ sub: !b.sub })} label={b.kind === 'roi' ? 'Show the subtitle' : 'Show how it’s worked out'} />}
          </div>
        </>
      )}
      {b.kind === 'stat' && (
        <>
          <label className="block">
            <span className={lbl}>Shows</span>
            <select value={b.metric} onChange={(e) => p({ metric: e.target.value as SummaryMetric, title: '', ov: {} })} className="mt-1 w-full rounded-[10px] border border-[#E3DED4] bg-white px-3 py-2 text-[14px]">
              {METRICS.map((m) => (
                <option key={m} value={m}>
                  {METRIC_NAMES[m]}
                  {f.summary.metrics[m] ? '' : ' (not on this deal)'}
                </option>
              ))}
            </select>
          </label>
          <Switch on={b.sub} onClick={() => p({ sub: !b.sub })} label="Show how it adds up" />
        </>
      )}
      {b.kind === 'pilot' && (
        <>
          <Switch on={b.lines} onClick={() => p({ lines: !b.lines })} label="Show what’s in it" />
          <Collapse open={b.lines}>
            <span className={`${lbl} mb-1.5`}>Columns</span>
            <Chips all={['community', 'product', 'qty', 'monthly'] as SummaryCol[]} on={b.cols} names={COL_NAMES} toggle={(c) => p({ cols: toggleCol(b.cols, c) })} />
          </Collapse>
        </>
      )}
      {b.kind === 'after' && (
        <>
          <div>
            <span className={`${lbl} mb-1.5`}>Columns</span>
            <Chips all={['community', 'product', 'qty', 'unit', 'monthly', 'onetime'] as SummaryCol[]} on={b.cols} names={COL_NAMES} toggle={(c) => p({ cols: toggleCol(b.cols, c) })} />
          </div>
          <Switch on={b.totals} onClick={() => p({ totals: !b.totals })} label="Totals row" />
          <p className={hint}>Rows come from the proposal the link shares. Without Community, each product shows once.</p>
        </>
      )}
      {b.kind === 'products' && <p className={hint}>A card per product in the proposal, with its card name and unit price.</p>}
      {b.kind === 'payments' && (
        <div>
          <span className={`${lbl} mb-1`}>Billed</span>
          <Seg label="Billed" value={b.plan} onChange={(plan) => p({ plan })} options={[['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['annual', 'Annually']]} />
        </div>
      )}
      {b.kind === 'compare' && <p className={hint}>Both ways to pay, from the proposal’s OpEx and CapEx pricing.</p>}
      {b.kind === 'included' && (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => p({ items: [...b.items, 'A new line'].slice(0, 12) })} disabled={b.items.length >= 12} className="min-h-[36px] rounded-[10px] border border-[#E1DDD5] bg-white px-3 text-[13px] font-semibold text-[#4A515C] disabled:opacity-50">
            + Add a line
          </button>
          <button type="button" onClick={() => p({ items: [...INCLUDED] })} className="min-h-[36px] rounded-[10px] px-2 text-[12.5px] font-semibold text-[#5A6270] hover:text-teton-ink">
            Start over
          </button>
          <p className={`${hint} w-full`}>Click a line to change it; empty it to take it away.</p>
        </div>
      )}
      {b.kind === 'note' && (
        <label className="block">
          <span className={lbl}>Your note</span>
          <textarea value={b.text} maxLength={2000} rows={5} onChange={(e) => p({ text: e.target.value })} className="mt-1 w-full rounded-[10px] border border-[#E3DED4] bg-white px-3 py-2 text-[14px] outline-none focus:border-[#3F8CEA]" />
        </label>
      )}
      <p className={hint}>✎ Click any text or figure in the element to type over it. Typed figures stay as typed until you reset them.</p>
      <Collapse open={edited > 0}>
        <button type="button" onClick={() => p({ ov: {} })} className="min-h-[38px] w-full rounded-[10px] border border-[#E1DDD5] bg-white text-[13px] font-semibold text-[#4A515C] hover:bg-[#F7F5F1]">
          ↺ Reset {edited} typed-over value{edited === 1 ? '' : 's'}
        </button>
      </Collapse>
    </div>
  );
}
const toggleCol = (cols: SummaryCol[], c: SummaryCol): SummaryCol[] => {
  const all: SummaryCol[] = ['community', 'product', 'qty', 'unit', 'monthly', 'onetime'];
  const next = cols.includes(c) ? cols.filter((x) => x !== c) : all.filter((x) => x === c || cols.includes(x));
  return next.length ? next : cols;
};

/** The settings panel: at the side (a sheet from the bottom on a phone), sliding in and out, not in the way of the page. */
function Panel({ open, children }: { open: boolean; children: React.ReactNode }) {
  const [shown, setShown] = useState(open);
  const last = useRef<React.ReactNode>(children);
  if (open) last.current = children;
  useEffect(() => {
    if (open) return setShown(true);
    const t = setTimeout(() => setShown(false), 200);
    return () => clearTimeout(t);
  }, [open]);
  if (!shown || typeof document === 'undefined') return null;
  return createPortal(
    <aside
      aria-label="Element settings"
      className={`fixed z-[105] overflow-y-auto overscroll-contain border border-[#E6E1D8] bg-white p-4 shadow-[0_14px_40px_rgba(21,24,29,.18)] max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[72vh] max-sm:rounded-t-[20px] max-sm:pb-[max(16px,env(safe-area-inset-bottom))] sm:bottom-4 sm:right-4 sm:top-[132px] sm:w-[320px] sm:rounded-[18px] ${open ? 'drawer-in' : 'drawer-out pointer-events-none'}`}
    >
      {open ? children : last.current}
    </aside>,
    document.body,
  );
}

/* ------------------------------------------------------------------ the section */

export function SummaryBuilder({ s, body, f, roi, edit, contactName, onCalc }: { s: RoomSection; body: SectionBodies['proposal']; f: Facts; roi: CalcPage | null | undefined; edit: SiteEdit | null; contactName: string | null; onCalc?: () => void }) {
  const has = useMemo(() => ({ pilot: !!f.pilot, monthly: !!f.summary.metrics.monthly, onetime: !!f.summary.metrics.onetime }), [f]);
  // No elements yet: today's layout (made once, so its ids hold while the rep starts changing it).
  const derived = useMemo(() => defaultBlocks(has, body.lines), [has, body.lines]);
  const blocks = body.blocks ?? derived;
  const [sel, setSel] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const cur = blocks.find((b) => b.id === sel) ?? null;
  useEffect(() => {
    if (!edit) setSel(null);
  }, [edit]);
  useEffect(() => {
    if (!sel) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && !(e.target instanceof HTMLElement && e.target.isContentEditable) && setSel(null);
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [sel]);
  const save = (list: SummaryBlock[]) => edit?.patch(s.id, { body: { ...body, blocks: list } });
  const set: SetFn = (id, p) => save(blocks.map((b) => (b.id === id ? { ...b, ...p } : b)));
  const move = (i: number, d: number) => {
    const n = [...blocks];
    const [x] = n.splice(i, 1);
    n.splice(Math.max(0, Math.min(n.length, i + d)), 0, x);
    save(n);
  };
  const add = (kind: SummaryKind, metric?: SummaryMetric) => {
    const b = newBlock(kind, metric ? { metric } : {});
    save([...blocks, b].slice(0, MAX_BLOCKS));
    setSel(b.id);
    setFresh(b.id);
    setAdding(false);
  };
  const layout = (id: string) => {
    const l = SUMMARY_LAYOUTS.find((x) => x.id === id)!;
    if (body.blocks && !window.confirm(`Start over from “${l.name}”? This summary’s elements are replaced.`)) return;
    save(l.blocks(has, !!roiFigs(roi, 'deal')));
    setSel(null);
  };
  // The prospect sees only what has something to show.
  const shown = edit ? blocks : blocks.filter((b) => !missing(b, f, roi));
  const span = (b: SummaryBlock) => (b.w === 'half' ? 'md:col-span-3' : b.w === 'third' ? 'md:col-span-2' : 'md:col-span-6');
  const elProps = { f, roi, contactName, onCalc };

  return (
    <div>
      {edit && (
        <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Start from a layout">
          <span className="text-[12.5px] font-semibold text-[#6B7380]">Start from</span>
          {SUMMARY_LAYOUTS.map((l) => (
            <button key={l.id} type="button" onClick={() => layout(l.id)} className="min-h-[40px] rounded-[12px] border border-[#E1DDD5] bg-white px-3 py-1 text-left transition-colors hover:border-[#8A919C]">
              <b className="block text-[12.5px] leading-tight">{l.name}</b>
              <span className="block text-[11px] leading-tight text-[#8A919C]">{l.sub}</span>
            </button>
          ))}
        </div>
      )}
      {shown.length > 0 ? (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-6">
          {shown.map((b, i) => (
            <div key={b.id} className={`${span(b)} relative min-w-0 ${fresh === b.id ? '[animation:fadeUp_.22s_ease-out] motion-reduce:[animation:none]' : ''}`}>
              {edit ? (
                <div
                  className={`group relative h-full rounded-[18px] outline outline-2 outline-offset-2 transition-[outline-color] duration-200 ${sel === b.id ? 'outline-[#3F8CEA]' : 'outline-transparent hover:outline-[#C9D9F0]'}`}
                  onClick={() => setSel(b.id)}
                  onFocusCapture={() => setSel(b.id)}
                >
                  <Element b={b} set={set} {...elProps} />
                  <span className={`absolute -top-3 right-3 z-[2] flex items-center gap-0.5 rounded-full border border-[#E1DDD5] bg-white p-0.5 shadow-sm transition-opacity duration-200 ${sel === b.id ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 focus-within:opacity-100'}`}>
                    {(
                      [
                        ['↑', 'Move up', () => move(i, -1), i === 0],
                        ['↓', 'Move down', () => move(i, 1), i === blocks.length - 1],
                        ['⧉', 'Duplicate', () => save([...blocks.slice(0, i + 1), copyBlock(b), ...blocks.slice(i + 1)].slice(0, MAX_BLOCKS)), blocks.length >= MAX_BLOCKS],
                        ['✕', 'Remove', () => (save(blocks.filter((x) => x.id !== b.id)), setSel(null)), false],
                      ] as const
                    ).map(([t, a, fn, off]) => (
                      <button
                        key={a}
                        type="button"
                        aria-label={`${a}: ${kindName(b)}`}
                        title={a}
                        disabled={off}
                        onClick={(e) => {
                          e.stopPropagation();
                          fn();
                        }}
                        className="grid h-8 w-8 place-items-center rounded-full text-[13px] text-[#5A6270] hover:bg-[#F4F1EB] disabled:opacity-30"
                      >
                        {t}
                      </button>
                    ))}
                  </span>
                </div>
              ) : (
                <Element b={b} set={null} {...elProps} />
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="rounded-2xl border border-dashed border-[#C9CDD3] px-5 py-8 text-center text-[14px] text-[#5A6270]">{edit ? 'No elements yet: add one, or start from a layout.' : 'Nothing here yet.'}</p>
      )}
      {edit && (
        <>
          <button type="button" onClick={() => setAdding(!adding)} aria-expanded={adding} className="mt-3 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[16px] border-2 border-dashed border-[#D5D0C6] text-[13.5px] font-semibold text-[#5A6270] transition-colors hover:border-[#8A919C] hover:text-teton-ink">
            + Add an element
          </button>
          <Collapse open={adding}>
            <div className="mt-3 rounded-[16px] border border-[#E8E4DC] bg-white p-4 shadow-[0_14px_36px_rgba(21,24,29,.10)]">
              <div className="mb-2 flex items-center">
                <b className="flex-1 text-[14.5px]">Add an element</b>
                <button type="button" onClick={() => setAdding(false)} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full bg-[#F4F1EB]">
                  ✕
                </button>
              </div>
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {PALETTE.map((g) => {
                  const off = g.roi && !roiFigs(roi, 'deal');
                  return (
                    <div key={g.group}>
                      <span className={`${lbl} mb-1.5`}>{g.group}</span>
                      {off && <p className="mb-1.5 text-[12px] text-[#8A919C]">Add the ROI calculator card to this deal to use these.</p>}
                      <div className="grid grid-cols-1 gap-1.5 min-[480px]:grid-cols-2">
                        {g.items.map((it) => (
                          <button key={it.name} type="button" disabled={off || blocks.length >= MAX_BLOCKS} onClick={() => add(it.kind, it.metric)} className="flex min-h-[52px] items-center gap-2.5 rounded-[12px] border border-[#EFEBE4] bg-[#FDFCFA] px-2.5 py-2 text-left transition-colors hover:border-[#C9CDD3] disabled:opacity-45">
                            <span className={`grid h-8 w-8 flex-none place-items-center rounded-[9px] text-[14px] font-bold ${g.roi ? 'bg-[#F8E7E2] text-[#B8503A]' : 'bg-[#EEEAE2] text-[#4A515C]'}`} aria-hidden="true">
                              {it.icon}
                            </span>
                            <span className="min-w-0">
                              <b className="block text-[13px] leading-tight">{it.name}</b>
                              <span className="block text-[11.5px] leading-tight text-[#8A919C]">{it.sub}</span>
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </Collapse>
          <Panel open={!!cur}>{cur && <Inspector b={cur} f={f} roi={roi} set={set} onClose={() => setSel(null)} />}</Panel>
        </>
      )}
    </div>
  );
}
