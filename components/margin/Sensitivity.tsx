'use client';

/**
 * Sensitivity (Internal Cost Analysis): move cost book inputs or the deal's own terms and see the margin as it would
 * be, against the deal as it stands. Nothing here is saved; the what-if can be printed as an extra page of the PDF.
 */
import { useMoney } from '@/components/money';
import { useEffect, useMemo, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { Collapse } from '@/components/form/fields';
import { SourceChip } from '@/components/catalog/CostBook';
import { COST_DEF, COST_GROUPS, COST_KEYS, costValues, type CostKey } from '@/lib/margin/costBook';
import type { DealMargin, MarginBasis } from '@/lib/margin/dealMargin';
import { PRESETS, changeCount, changeImpacts, cleanWhatIf, dealInputsFor, formatValue, whatIfMargins, type DealInputDef, type DealKey, type WhatIf } from '@/lib/margin/sensitivity';
import type { PriceBook } from '@/lib/pricing/catalog';
import type { QuoteDraft } from '@/lib/quote/draft';
import { C, CashChart, WhatMoved, mo, pct } from './MarginParts';
import { useMarginMoney } from './MarginParts';
import type { MarginCostBook } from './DealMarginView';

const card = 'rounded-[14px] border border-[#ECE8DF] bg-white px-4 py-3.5';
const h3 = 'text-[14px] font-bold';
const ps = 'mt-0.5 mb-2.5 text-[12px] text-[#6B7380]';

/** Cost inputs that can be moved here (the target install rates are what the preset compares against). */
const COST_SENS = COST_KEYS.filter((k) => !COST_DEF[k].target);
const COST_UP: Partial<Record<CostKey, boolean>> = { hwReusable: true };
const RANGE: Partial<Record<CostKey | DealKey, [number, number, number]>> = { signToInstall: [0, 12, 1], paymentTerms: [0, 6, 1], pilotMonths: [1, 12, 1], termMonths: [12, 60, 6] };

function rangeOf(key: string, kind: 'money' | 'pct' | 'months', base: number, value: number): [number, number, number] {
  const r = RANGE[key as CostKey];
  if (r) return [r[0], Math.max(r[1], value), r[2]];
  if (kind === 'pct') return [0, 1, 0.05];
  if (kind === 'months') return [0, Math.max(12, base * 2, value), 1];
  const step = base >= 1000 ? 50 : base >= 100 ? 5 : base >= 10 ? 1 : 0.5;
  const max = Math.ceil(Math.max(base * 2, base + 10 * step, value) / step) * step;
  return [0, max, step];
}

export function Sensitivity({
  draft,
  book,
  cost,
  basis,
  base,
  scope,
  whatIf,
  setWhatIf,
  print,
  setPrint,
}: {
  draft: QuoteDraft;
  book: PriceBook;
  cost: MarginCostBook;
  basis: MarginBasis;
  base: { all: DealMargin; each: DealMargin[] };
  scope: 'all' | number;
  whatIf: WhatIf;
  setWhatIf: (w: WhatIf) => void;
  print: boolean;
  setPrint: (on: boolean) => void;
}) {
  const k = useMemo(() => costValues(cost.inputs), [cost.inputs]);
  const w = useMemo(() => cleanWhatIf(whatIf, k, draft), [whatIf, k, draft]);
  const n = changeCount(w);
  const r = useMemo(() => (n ? whatIfMargins(draft, book, k, basis, w) : null), [draft, book, k, basis, w, n]);
  const impacts = useMemo(() => (n ? changeImpacts(draft, book, k, basis, w, base.all) : []), [draft, book, k, basis, w, n, base.all]);
  const was = scope === 'all' ? base.all : base.each[scope] ?? base.all;
  const now = r?.all ? (scope === 'all' ? r.all : r.each[scope] ?? r.all) : was;
  const deals = useMemo(() => dealInputsFor(draft, basis), [draft, basis]);
  const [side, setSide] = useState<'cost' | 'deal'>('cost');
  const [preset, setPreset] = useState<string | null>(null);
  const presets = PRESETS.map((p) => ({ p, w: p.make(k, draft, basis) })).filter((x) => x.w);
  const nCost = Object.keys(w.cost).length;
  const nDeal = Object.keys(w.deal).length;

  const setCost = (key: CostKey, v: number) => (setPreset(null), setWhatIf({ ...whatIf, cost: { ...whatIf.cost, [key]: v } }));
  const setDeal = (key: DealKey, v: number) => (setPreset(null), setWhatIf({ ...whatIf, deal: { ...whatIf.deal, [key]: v } }));
  const tab = (on: boolean) => `relative z-[1] flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[8px] px-3 text-[12.5px] font-semibold whitespace-nowrap transition-colors duration-200 ${on ? 'text-teton-ink' : 'text-teton-ui-gray'}`;
  const Count = ({ v }: { v: number }) => (v ? <span className="rounded-full bg-[#FFF3DC] px-1.5 text-[10.5px] font-bold text-[#8A5A00]">{v}</span> : null);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 rounded-[14px] border border-[#ECE8DF] bg-white px-3.5 py-2.5">
        <b className="text-[13px]">What-if on costs and deal terms</b>
        <span className="text-[12px] text-[#6B7380]">Changes stay in this view. Nothing here changes the cost book or the deal.</span>
        <span className="rounded-full bg-[#FFF3DC] px-2 py-px text-[11px] font-bold text-[#8A5A00]">{n} changed</span>
        <div className="flex w-full flex-wrap items-center gap-1.5 lg:w-auto">
          {presets.map(({ p, w: pw }) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={preset === p.key}
              onClick={() => (setPreset(p.key), setWhatIf(pw!))}
              className={`rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition-colors duration-200 ${preset === p.key ? 'border-teton-ink bg-teton-ink text-white' : 'border-[#E2DED6] bg-[#F7F5F0] text-[#3C424C] hover:border-[#C9C3B8]'}`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <button type="button" disabled={!n} onClick={() => (setPreset(null), setWhatIf({ cost: {}, deal: {} }))} className="ml-auto text-[12px] font-semibold text-[#6B7380] hover:text-teton-ink disabled:opacity-40">
          ↺ Reset all
        </button>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-[360px_minmax(0,1fr)] lg:items-start">
        {/* Inputs: the cost book's and the deal's, one panel with a toggle. */}
        <div className="min-w-0 rounded-[14px] border border-[#ECE8DF] bg-white lg:sticky lg:top-0">
          <div className="px-3.5 pb-1 pt-3">
            <SegGroup className="relative flex rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]" label="Inputs">
              <button type="button" role="radio" aria-checked={side === 'cost'} onClick={() => setSide('cost')} className={tab(side === 'cost')}>
                Cost inputs <Count v={nCost} />
              </button>
              <button type="button" role="radio" aria-checked={side === 'deal'} onClick={() => setSide('deal')} className={tab(side === 'deal')}>
                Deal inputs <Count v={nDeal} />
              </button>
            </SegGroup>
            <p className="mb-1 mt-2 text-[12px] text-[#6B7380]">{side === 'cost' ? `From Cost book v${cost.versionNo}.` : 'As quoted in this deal.'} Drag or type; ↺ puts one back.</p>
          </div>
          {side === 'cost'
            ? COST_GROUPS.map((g) => {
                const keys = COST_SENS.filter((x) => COST_DEF[x].group === g.key);
                if (!keys.length) return null;
                return (
                  <Group key={g.key} label={g.label} changed={keys.filter((x) => x in w.cost).length} startOpen={g.key !== 'exit'}>
                    {keys.map((x) => (
                      <Row
                        key={x}
                        id={x}
                        label={COST_DEF[x].label}
                        chip={<SourceChip s={cost.inputs[x].source} />}
                        kind={COST_DEF[x].kind}
                        unit={COST_DEF[x].unit}
                        base={k[x]}
                        value={w.cost[x] ?? k[x]}
                        up={!!COST_UP[x]}
                        was="Book"
                        onChange={(v) => setCost(x, v)}
                      />
                    ))}
                  </Group>
                );
              })
            : (['Recurring fees', 'One-time fees', 'Term & pilot'] as const).map((g) => {
                const list = deals.filter((x) => x.group === g);
                if (!list.length) return null;
                return (
                  <Group key={g} label={g} changed={list.filter((x) => x.key in w.deal).length} startOpen>
                    {list.map((x: DealInputDef) => (
                      <Row
                        key={x.key}
                        id={x.key}
                        label={x.label}
                        chip={<span className="rounded-full bg-[#EEF0F3] px-1.5 py-px text-[10px] font-bold text-[#3C424C]">Deal</span>}
                        kind={x.kind}
                        unit={x.unit}
                        base={x.get(draft)}
                        value={w.deal[x.key] ?? x.get(draft)}
                        up={x.up}
                        was="In the deal"
                        onChange={(v) => setDeal(x.key, v)}
                      />
                    ))}
                  </Group>
                );
              })}
        </div>

        <div className="min-w-0">
          <Kpis was={was} now={now} changed={n > 0} />
          <div className={`${card} mt-3`}>
            <h3 className={h3}>Cumulative cash</h3>
            <p className={ps}>{n ? 'As the deal stands (dashed) against your changes (solid). ' : ''}Months after signing.</p>
            <CashChart m={now} ghost={n ? was : null} />
          </div>
          <div className={`${card} mt-3`}>
            <h3 className={h3}>What each change does</h3>
            <p className={ps}>Time to recoup, one change at a time against the deal as it stands.</p>
            <Impacts impacts={impacts} together={now.total.recoup != null && was.total.recoup != null ? now.total.recoup - was.total.recoup : null} />
          </div>
          {n > 0 && (
            <div className={`${card} mt-3`}>
              <div className="flex flex-wrap items-baseline gap-x-3">
                <h3 className={h3}>What moved, and by how much</h3>
                <p className="text-[12px] text-[#6B7380]">Each figure’s change against the deal as it stands, as a share of where it was. Sorted by size.</p>
              </div>
              <div className="mt-2">
                <WhatMoved was={was} now={now} />
              </div>
            </div>
          )}
          {base.all.communities.length > 1 && <ByCommunity was={base.all} now={r?.all ?? base.all} />}
          <label className="mt-3 flex flex-wrap items-center gap-2 rounded-[14px] border border-[#ECE8DF] bg-white px-3.5 py-2.5 text-[12.5px]">
            <input type="checkbox" checked={print} disabled={!n} onChange={(e) => setPrint(e.target.checked)} className="h-4 w-4 accent-[#15181d]" />
            <b>Include this what-if in the PDF report</b>
            <span className="text-[#6B7380]">Adds a page with what moved and the figures before and after.{!n ? ' (Change an input first.)' : ''}</span>
          </label>
        </div>
      </div>
    </div>
  );
}

function Group({ label, changed, startOpen, children }: { label: string; changed: number; startOpen: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(startOpen);
  return (
    <div className="border-t border-[#ECE8DF]">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 px-3.5 py-2.5 text-left text-[10.5px] font-bold uppercase tracking-[1.4px] text-[#8A919C]">
        <span className={`inline-block transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`}>▸</span>
        {label}
        {changed > 0 && <span className="ml-auto rounded-full bg-[#FFF3DC] px-1.5 text-[10px] normal-case tracking-normal text-[#8A5A00]">{changed} changed</span>}
      </button>
      <Collapse open={open}>
        <div>{children}</div>
      </Collapse>
    </div>
  );
}

function Row({ id, label, chip, kind, unit, base, value, up, was, onChange }: { id: string; label: string; chip: React.ReactNode; kind: 'money' | 'pct' | 'months'; unit: string; base: number; value: number; up: boolean; was: string; onChange: (v: number) => void }) {
  const sym = useMoney();
  const changed = Math.abs(value - base) > 1e-9;
  const [min, max, step] = rangeOf(id, kind, base, value);
  const shown = kind === 'pct' ? Math.round(value * 1000) / 10 : value;
  const [text, setText] = useState(String(shown));
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) setText(String(shown));
  }, [shown, focus]);
  const commit = (s: string) => {
    const v = Number(s);
    if (s.trim() !== '' && Number.isFinite(v) && v >= 0) onChange(kind === 'pct' ? Math.min(1, v / 100) : v);
  };
  const better = (value > base) === up;
  const delta = !changed ? '' : base ? `${value > base ? '+' : '−'}${Math.round((Math.abs(value - base) / base) * 100)}% vs ${was === 'Book' ? 'book' : 'deal'}` : `was ${formatValue(kind, base)}`;
  const suffix = kind === 'pct' ? `% ${unit === 'off' ? 'off' : ''}`.trim() : kind === 'months' ? 'months' : unit.replace(/^per /, '/ ');
  return (
    <div className={`border-t border-dashed border-[#F0ECE5] px-3.5 pb-2.5 pt-2 transition-colors duration-200 first:border-t-0 ${changed ? 'bg-[#FFFBF1]' : ''}`}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <span className="min-w-0 text-[12.5px] font-medium leading-snug">
          {label} {chip}
        </span>
        <span className="flex items-center gap-1">
          <button type="button" onClick={() => onChange(base)} title={`Back to ${formatValue(kind, base)}`} aria-label={`Put ${label} back`} className={`px-1 text-[13px] text-[#6B7380] hover:text-teton-ink ${changed ? '' : 'invisible'}`}>
            ↺
          </button>
          <span className={`inline-flex items-center overflow-hidden rounded-[8px] border bg-white transition-shadow duration-200 ${changed ? 'border-[#F2A93B] shadow-[0_0_0_3px_rgba(242,169,59,.15)]' : 'border-[#E2DED6]'}`}>
            {kind === 'money' && !sym.fmt.after && <span className="pl-2 text-[12px] text-[#6B7380]">{sym.symbol}</span>}
            <input
              inputMode="decimal"
              aria-label={label}
              value={text}
              onFocus={() => setFocus(true)}
              onBlur={() => (setFocus(false), commit(text))}
              onChange={(e) => (setText(e.target.value), commit(e.target.value))}
              onKeyDown={(e) => e.key === 'Enter' && (e.currentTarget as HTMLInputElement).blur()}
              className="w-[64px] bg-transparent py-1.5 pl-1 pr-1.5 text-right text-[12.5px] font-semibold tabular-nums outline-none"
            />
            <span className="whitespace-nowrap pr-2 text-[11px] text-[#6B7380]">{kind === 'money' && sym.fmt.after ? `${sym.symbol} ${suffix}` : suffix}</span>
          </span>
        </span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} aria-label={`${label} slider`} onChange={(e) => onChange(Number(e.target.value))} className="mt-1.5 h-5 w-full accent-[#15181d]" />
      <div className="flex justify-between text-[11px] text-[#6B7380]">
        <span>
          {was} {formatValue(kind, base)}
        </span>
        {changed && (
          <span className="font-bold" style={{ color: better ? '#17794A' : '#B4232C' }}>
            {delta}
          </span>
        )}
      </div>
    </div>
  );
}

function Delta({ d, good, fmt }: { d: number | null; good: boolean; fmt: (n: number) => string }) {
  if (d == null || Math.abs(d) < 1e-6) return <span className="rounded-full bg-[#F1EFEA] px-1.5 py-px text-[10.5px] font-bold text-[#6B7380]">no change</span>;
  return <span className={`rounded-full px-1.5 py-px text-[10.5px] font-bold ${good ? 'bg-[#EAF7EF] text-[#17794A]' : 'bg-[#FDEEEE] text-[#B4232C]'}`}>{`${d > 0 ? '+' : '−'}${fmt(Math.abs(d))}`}</span>;
}

function Kpis({ was, now, changed }: { was: DealMargin; now: DealMargin; changed: boolean }) {
  const { money, whole } = useMarginMoney();
  const a = was.total;
  const b = now.total;
  const rec = b.recoup != null && a.recoup != null ? b.recoup - a.recoup : null;
  const items: Array<{ label: string; v: string; w: string; d: React.ReactNode; dark?: boolean }> = [
    { label: `Margin over ${now.hasPilot ? 'the pilot and term' : 'the term'}`, v: money(b.margin), w: `${pct(b.marginPct)} · was ${money(a.margin)}`, d: <Delta d={b.margin - a.margin} good={b.margin >= a.margin} fmt={money} />, dark: true },
    { label: 'Net upfront investment', v: money(b.netUpfront), w: `was ${money(a.netUpfront)}`, d: <Delta d={b.netUpfront - a.netUpfront} good={b.netUpfront <= a.netUpfront} fmt={money} /> },
    { label: 'Time to recoup', v: mo(b.recoup), w: `was ${mo(a.recoup)}`, d: <Delta d={rec} good={(rec ?? 0) <= 0} fmt={(x) => mo(x)} /> },
    { label: 'Lowest cash', v: money(now.lowest.cash), w: `was ${money(was.lowest.cash)}`, d: <Delta d={now.lowest.cash - was.lowest.cash} good={now.lowest.cash >= was.lowest.cash} fmt={money} /> },
    ...(b.exit && a.exit ? [{ label: 'If pilots end', v: money(b.exit.net), w: `was ${money(a.exit.net)}`, d: <Delta d={b.exit.net - a.exit.net} good={b.exit.net >= a.exit.net} fmt={money} /> }] : []),
  ];
  return (
    <div className={`grid grid-cols-2 gap-2.5 ${items.length === 5 ? 'xl:grid-cols-5' : 'xl:grid-cols-4'}`}>
      {items.map((x, i) => (
        <div key={x.label} className={`rounded-[14px] px-3.5 py-3 ${x.dark ? 'bg-[#15181d] text-white' : 'border border-[#ECE8DF] bg-white'} ${i === 0 ? 'col-span-2 xl:col-span-1' : ''}`}>
          <p className={`text-[11.5px] ${x.dark ? 'text-[#B8BEC6]' : 'text-[#6B7380]'}`}>{x.label}</p>
          <b className={`mt-1 block text-[22px] font-extrabold tracking-tight ${x.dark ? 'text-[#7fe0a8]' : ''}`}>{x.v}</b>
          {changed && (
            <>
              <small className={`block text-[11.5px] ${x.dark ? 'text-[#B8BEC6]' : 'text-[#6B7380]'}`}>{x.w}</small>
              <span className="mt-1 inline-block">{x.d}</span>
            </>
          )}
        </div>
      ))}
    </div>
  );
}

function Impacts({ impacts, together }: { impacts: ReturnType<typeof changeImpacts>; together: number | null }) {
  const { money, whole } = useMarginMoney();
  if (!impacts.length) return <p className="py-6 text-center text-[12.5px] text-[#6B7380]">Change an input or pick a preset to see what it does.</p>;
  const max = Math.max(0.5, ...impacts.map((x) => Math.abs(x.recoup ?? 0)));
  return (
    <div>
      {impacts.map((x) => {
        const d = x.recoup ?? 0;
        const w = (Math.abs(d) / max) * 50;
        const good = d < 0 || (x.recoup == null && x.margin > 0);
        const none = Math.abs(d) < 0.05 && Math.abs(x.margin) < 1;
        return (
          <div key={`${x.side}${x.key}`} className="grid grid-cols-[minmax(0,1fr)_minmax(60px,2fr)_76px] items-center sm:grid-cols-[minmax(160px,260px)_minmax(0,1fr)_84px] gap-2 border-b border-[#F4F1EB] py-1.5 text-[12px]">
            <span className="min-w-0 leading-snug">{x.label}</span>
            <span className="relative h-2.5">
              <span className="absolute -bottom-1 -top-1 left-1/2 border-l border-[#C9C3B8]" />
              <span className="absolute top-0 h-2.5 rounded-[3px] transition-all duration-200" style={{ left: `${d < 0 ? 50 - w : 50}%`, width: `${w}%`, background: d < 0 ? C.good : C.crit }} />
            </span>
            <span className="whitespace-nowrap text-right font-bold tabular-nums" style={{ color: none ? '#8A919C' : good ? '#17794A' : '#B4232C' }}>
              {none ? 'no effect' : x.recoup == null ? `${x.margin >= 0 ? '+' : '−'}${money(Math.abs(x.margin))}` : `${d > 0 ? '+' : d < 0 ? '−' : ''}${mo(Math.abs(d), ' mo').replace('At signing', '0 mo')}`}
            </span>
          </div>
        );
      })}
      <div className="mt-2 flex flex-wrap gap-3 text-[11.5px] text-[#6B7380]">
        <span style={{ color: '#17794A' }}>● Recoups sooner</span>
        <span style={{ color: '#B4232C' }}>● Recoups later</span>
        {together != null && <span>Together: {`${together > 0 ? '+' : together < 0 ? '−' : ''}${(Math.round(Math.abs(together) * 10) / 10).toFixed(1)} mo`}</span>}
      </div>
    </div>
  );
}

function ByCommunity({ was, now }: { was: DealMargin; now: DealMargin }) {
  const { money, whole } = useMarginMoney();
  const cell = (b: number | null, a: number | null, f: (n: number) => string, eps = 0.5) => (
    <>
      {a != null && b != null && Math.abs(b - a) > eps && <s className="mr-1 text-[11px] text-[#A3A9B2]">{f(a)}</s>}
      {b == null ? '—' : f(b)}
    </>
  );
  const rows = [...now.communities.map((c, i) => ({ c, o: was.communities[i], tot: false })), { c: now.total, o: was.total, tot: true }];
  const td = 'whitespace-nowrap border-b border-[#F1EEE7] px-2 py-2 text-right';
  return (
    <div className={`${card} mt-3`}>
      <h3 className={h3}>By community</h3>
      <p className={ps}>The value before your changes is struck through where it moved.</p>
      <div className="-mx-4 overflow-x-auto px-4">
        <table className="w-full min-w-[720px] border-collapse text-[12.5px] tabular-nums">
          <thead>
            <tr className="text-[10px] uppercase tracking-[1.2px] text-[#8A919C]">
              {['Community', 'Upfront', 'Net upfront', 'Contribution / mo', 'Time to recoup', 'Margin', ...(was.total.exit ? ['If it ends in pilot'] : [])].map((h, i) => (
                <th key={h} className={`border-b border-[#ECE8DF] px-2 py-1.5 font-bold ${i ? 'text-right' : 'text-left'}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ c, o, tot }, i) => (
              <tr key={i} className={tot ? 'font-bold [&>td]:border-t [&>td]:border-t-[#15181d]' : ''}>
                <td className={`${td} !text-left`}>{tot ? 'Total' : <b>{c.name}</b>}</td>
                <td className={td}>{cell(c.upfront, o?.upfront ?? null, whole)}</td>
                <td className={td}>{cell(c.netUpfront, o?.netUpfront ?? null, whole)}</td>
                <td className={td}>{cell(c.contribution, o?.contribution ?? null, whole)}</td>
                <td className={td}>{cell(c.recoup, o?.recoup ?? null, (x) => mo(x), 0.05)}</td>
                <td className={td}>{cell(c.marginPct * 100, (o?.marginPct ?? 0) * 100, (x) => `${(Math.round(x * 10) / 10).toFixed(1)}%`, 0.05)}</td>
                {was.total.exit && <td className={`${td} text-[#B4232C]`}>{c.exit ? cell(c.exit.net, o?.exit?.net ?? null, whole) : '—'}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
