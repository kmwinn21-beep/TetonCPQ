'use client';

/**
 * A website room's List pricing: the deal's unit prices as cards, the deal's rate with the list price struck through
 * when it's lower, and a discount pill. Deals priced both ways have an OpEx and a CapEx side (a switch for the
 * prospect, or only the default side). In the rep's editor every word is typed over in place (a typed-over value
 * shows Custom ↺ to put the deal's or the price book's back), the deal's cards can be hidden and the rep's own blank
 * ones added, and cards drag to reorder, four to a row at most.
 */
import { useEffect, useMemo, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { Collapse } from '@/components/form/fields';
import { discountText, priceText, pricingCards, sidesOf, type PriceCardEdit, type PriceCardText, type PriceCardView, type PriceSide, type PriceTextKey, type PricingBody } from '@/lib/resources/pricing';
import type { PricingFacts, RoomSection } from '@/lib/resources/site';
import type { RoomCardGroup } from '@/lib/pricing/roomCard';
import { Grow, moveTo, useSort } from './parts';
import type { SiteEdit } from './SiteView';

const ul = 'border-b border-dotted border-[#B0B5BC] hover:border-[#3F8CEA] focus:border-[#3F8CEA]';

/** A one-line field as wide as its text (an input over a hidden copy of it). */
function Fit({ value, onChange, label, placeholder, className = '', inputMode }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string; className?: string; inputMode?: 'decimal' }) {
  return (
    <span className={`relative inline-grid max-w-full align-baseline ${className}`}>
      <span aria-hidden="true" className="invisible col-start-1 row-start-1 whitespace-pre pl-px pr-[3px]">{value || placeholder || ' '}</span>
      <input aria-label={label} size={1} value={value} placeholder={placeholder} inputMode={inputMode} onChange={(e) => onChange(e.target.value)} className={`col-start-1 row-start-1 w-full min-w-[1ch] bg-transparent px-px outline-none placeholder:text-[#B0B5BC] ${ul}`} />
    </span>
  );
}

function Custom({ onReset, what }: { onReset: () => void; what: string }) {
  return (
    <button type="button" onClick={onReset} title={`Put back the ${what}`} className="ml-1.5 inline-flex shrink-0 items-center gap-1 rounded-full bg-[#FFF4D6] px-1.5 py-px align-middle text-[10.5px] font-bold normal-case tracking-normal text-[#7A4B00] hover:bg-[#FCE9B5] [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
      Custom <span aria-hidden="true">↺</span>
    </button>
  );
}

function Switch({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick} className="flex min-h-[36px] items-center gap-2 rounded-[8px] px-1.5 text-[12.5px] font-semibold text-[#4A515C]">
      {label}
      <span className={`relative h-5 w-[34px] rounded-full transition-colors duration-200 motion-reduce:transition-none ${on ? 'bg-[#3FA672]' : 'bg-[#C9CDD3]'}`}>
        <span className={`absolute left-0 top-[3px] h-[14px] w-[14px] rounded-full bg-white transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-[17px]' : 'translate-x-[3px]'}`} />
      </span>
    </button>
  );
}

function Seg<T extends string>({ label, value, options, onPick, dark = false }: { label: string; value: T; options: ReadonlyArray<readonly [T, string]>; onPick: (v: T) => void; dark?: boolean }) {
  return (
    <SegGroup label={label} className={`relative inline-flex gap-0.5 rounded-[10px] p-[3px] ${dark ? 'border border-[#D5D9DE] bg-white' : 'bg-[#F1EEE8]'}`} thumbClass={dark ? 'bg-[#151517] rounded-[7px]' : 'bg-white shadow-sm rounded-[8px]'}>
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onPick(v)} className={`relative z-[1] min-h-[30px] rounded-[8px] px-3 text-[12.5px] font-semibold whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none ${value === v ? (dark ? 'text-white' : 'text-[#151517]') : 'text-[#5A6270]'}`}>
          {l}
        </button>
      ))}
    </SegGroup>
  );
}

function Tick() {
  return (
    <span aria-hidden="true" className="mt-[3px] grid h-4 w-4 flex-none place-items-center rounded-full bg-[#E4F5EA] text-[#23774D]">
      <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="2"><path d="M2.5 6.2 5 8.5l4.5-5" strokeLinecap="round" strokeLinejoin="round" /></svg>
    </span>
  );
}

/** Phones fold each card's included lines away. */
function useWide() {
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const m = window.matchMedia('(min-width: 640px)');
    const f = () => setWide(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return wide;
}

/** Up to `n` cards a row, each at least 230px wide: narrower sections (and phones) wrap to fewer. */
const cols = (n: number): React.CSSProperties => ({ gridTemplateColumns: `repeat(auto-fill, minmax(max(min(230px, 100%), calc((100% - ${(n - 1) * 16}px) / ${n})), 1fr))` });
const num = (v: string) => {
  const n = Number(v.replace(/[^0-9.]/g, ''));
  return v.trim() && Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
};

/** The price as typed: the number while typing, back to the formatted price on leaving. */
function PriceField({ value, onSet, label, className }: { value: number | null; onSet: (n: number | null) => void; label: string; className: string }) {
  const [text, setText] = useState<string | null>(null);
  return (
    <span className={className} onBlur={() => setText(null)}>
      <Fit
        label={label}
        inputMode="decimal"
        value={text ?? (value == null ? '' : String(value))}
        placeholder="0"
        onChange={(v) => {
          setText(v);
          onSet(num(v));
        }}
      />
    </span>
  );
}

function Card({ c, body, money, edit, setText, setPrice, setGroups, reset, tools, sortKey }: {
  c: PriceCardView;
  body: PricingBody;
  money: PricingFacts['money'] | undefined;
  edit: boolean;
  setText: (k: PriceTextKey, v: string) => void;
  setPrice: (k: 'rate' | 'list', v: number | null) => void;
  setGroups: (g: RoomCardGroup[]) => void;
  reset: (...k: Array<keyof PriceCardText>) => void;
  tools?: React.ReactNode;
  sortKey?: string;
}) {
  const wide = useWide();
  const [open, setOpen] = useState(false);
  const own = !c.fact;
  const blank = own && !c.name && c.rate == null;
  const disc = body.discount ? discountText(c, body, money) : null;
  const struck = body.strike && c.list != null && c.rate != null && c.list > c.rate + 0.004;
  const atList = body.strike && !own && c.list != null && c.rate != null && Math.abs(c.list - c.rate) < 0.005;
  const range = c.rate != null && c.rateMax != null && c.rateMax > c.rate + 0.004;
  const per = `${c.unit}${c.recurring ? ' / month' : ''}`;
  const sym = priceText(money, 0).replace(/[0\s.,]/g, '') || '$';
  // The editor: the list price shows to edit where it's struck through, or the rep set one.
  const listField = edit && body.strike && c.list != null && (struck || own || c.custom.has('list'));
  const isC = (k: keyof PriceCardText) => edit && c.custom.has(k) && !own;
  const T = ({ k, v, label, placeholder, className = '' }: { k: PriceTextKey; v: string; label: string; placeholder?: string; className?: string }) =>
    edit ? (
      <>
        <Fit label={label} value={v} placeholder={placeholder} onChange={(x) => setText(k, x)} className={className} />
        {isC(k) && <Custom what={label.toLowerCase()} onReset={() => reset(k)} />}
      </>
    ) : (
      <span className={className}>{v}</span>
    );
  const groups = c.groups;
  const included = body.included && (groups.length > 0 || edit);
  const setGroup = (i: number, g: RoomCardGroup | null) => setGroups(g ? groups.map((x, j) => (j === i ? g : x)) : groups.filter((_, j) => j !== i));
  const list = (
    <>
      <div className="my-4 h-px bg-[#EFEBE4]" />
      <div className="flex flex-wrap items-center gap-1">
        <p className="text-[11px] font-bold uppercase tracking-[0.1em] text-[#8A919C]">{T({ k: 'incl', v: c.incl, label: 'Included lines label' })}</p>
        {edit && !own && c.custom.has('groups') && <Custom what="price book’s included lines" onReset={() => reset('groups')} />}
      </div>
      <div className="mt-2 flex flex-col gap-3">
        {groups.map((g, i) => (
          <div key={i}>
            {(g.head || edit) && (
              <p className="mb-1.5 text-[12.5px] font-semibold text-[#151517]">
                {edit ? <Fit label="Group name" value={g.head} placeholder="Group (optional)" onChange={(v) => setGroup(i, { ...g, head: v })} /> : g.head}
              </p>
            )}
            <ul className="flex flex-col gap-1.5">
              {g.items.map((it, j) => (
                <li key={j} className="group/li flex gap-2 text-[13px] leading-snug text-[#2E3440]">
                  <Tick />
                  {edit ? (
                    <>
                      <span className="min-w-0 flex-1"><Fit label="Included line" value={it} placeholder="A line" onChange={(v) => setGroup(i, { ...g, items: g.items.map((x, n) => (n === j ? v : x)) })} /></span>
                      <button type="button" aria-label="Remove this line" onClick={() => setGroup(i, { ...g, items: g.items.filter((_, n) => n !== j) })} className="h-5 w-5 flex-none rounded text-[12px] text-[#8A919C] hover:bg-[#F1EEE8] sm:opacity-0 sm:group-hover/li:opacity-100 focus:opacity-100">✕</button>
                    </>
                  ) : (
                    <span>{it}</span>
                  )}
                </li>
              ))}
              {edit && (
                <li>
                  <button type="button" onClick={() => setGroup(i, { ...g, items: [...g.items, ''] })} className="min-h-[28px] pl-6 text-[12px] font-semibold text-[#1F5FB5] hover:underline">+ Add a line</button>
                  {!g.items.length && <button type="button" onClick={() => setGroup(i, null)} className="ml-3 min-h-[28px] text-[12px] font-semibold text-[#B42318] hover:underline">Remove group</button>}
                </li>
              )}
            </ul>
          </div>
        ))}
        {edit && <button type="button" onClick={() => setGroups([...groups, { head: '', items: [''] }])} className="self-start min-h-[28px] text-[12px] font-semibold text-[#1F5FB5] hover:underline">+ Add a group</button>}
      </div>
    </>
  );
  return (
    <div data-sort={sortKey ? 'price-cards' : undefined} data-key={sortKey} className={`relative flex min-w-0 flex-col rounded-[18px] bg-white p-5 ${blank ? 'border-2 border-dashed border-[#B0B5BC]' : 'border border-[#E8E4DC]'}`}>
      {tools}
      <p className={`text-[11px] font-bold uppercase tracking-[0.1em] text-[#C0392B]`}>{T({ k: 'eyebrow', v: c.eyebrow, label: 'Eyebrow', placeholder: 'Eyebrow' })}</p>
      <h3 className="mt-1.5 text-[16px] font-bold text-[#151517]">{T({ k: 'name', v: c.name, label: 'Card title', placeholder: 'Card title' })}</h3>
      <div className="mt-3 flex flex-wrap items-end gap-x-2 gap-y-1">
        <span className="text-[30px] sm:text-[34px] font-bold leading-none tracking-[-0.02em] text-[#151517] tabular-nums">
          {edit ? (
            <span className="inline-flex items-baseline">
              <span className="text-[0.8em]">{sym}</span>
              <PriceField label="Rate" value={c.rate} onSet={(n) => setPrice('rate', n)} className="" />
            </span>
          ) : c.rate == null ? (
            '—'
          ) : range ? (
            `${priceText(money, c.rate)}–${priceText(money, c.rateMax!)}`
          ) : (
            priceText(money, c.rate)
          )}
        </span>
        {isC('rate') && <Custom what="deal’s rate" onReset={() => reset('rate')} />}
        {(edit ? listField : struck) && (
          <span className="pb-1 text-[16px] font-semibold text-[#8A919C] line-through decoration-[1.5px] tabular-nums">
            {edit ? <>{sym}<PriceField label="List price (struck through)" value={c.list} onSet={(n) => setPrice('list', n)} className="" /></> : priceText(money, c.list!)}
          </span>
        )}
        {isC('list') && <Custom what="price book’s list price" onReset={() => reset('list')} />}
        <span className="pb-1 text-[13px] font-semibold text-[#5A6270]">{edit ? <>{T({ k: 'unit', v: c.unit, label: 'Unit', placeholder: 'unit' })}{c.recurring ? ' / month' : ''}</> : per}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {disc && <span className="rounded-full bg-[#E4F5EA] px-2 py-0.5 text-[11.5px] font-bold text-[#23774D]">{disc}</span>}
        {atList && <span className="rounded-full bg-[#F1EEE8] px-2 py-0.5 text-[11.5px] font-semibold text-[#5A6270]">List price</span>}
        {(c.note || edit) && <span className="text-[12.5px] text-[#8A919C]">{T({ k: 'note', v: c.note, label: 'Billing line', placeholder: 'How it’s billed' })}</span>}
      </div>
      {edit && body.strike && c.list == null && own && (
        <button type="button" onClick={() => setPrice('list', c.rate ?? 0)} className="mt-1.5 self-start text-[12px] font-semibold text-[#1F5FB5] hover:underline">+ List price to strike through</button>
      )}
      {(c.desc || edit) &&
        (edit ? (
          <div className="mt-3">
            <Grow label="Description" value={c.desc} placeholder="A line or two about it." onChange={(v) => setText('desc', v)} className="!bg-transparent !px-0 !py-0.5 !text-[13.5px] !leading-snug !rounded-none border-0 border-b border-dotted !border-[#B0B5BC] focus:!border-[#3F8CEA]" />
            {isC('desc') && <Custom what="price book’s description" onReset={() => reset('desc')} />}
          </div>
        ) : (
          <p className="mt-3 text-[13.5px] leading-snug text-[#2E3440]">{c.desc}</p>
        ))}
      {included &&
        (wide || edit ? (
          list
        ) : (
          <>
            <Collapse open={open}>{list}</Collapse>
            <button type="button" aria-expanded={open} onClick={() => setOpen((x) => !x)} className="mt-3 inline-flex min-h-[40px] items-center gap-1 self-start text-[13px] font-semibold text-[#1F5FB5]">
              What’s included <span aria-hidden="true" className={`inline-block transition-transform duration-200 motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}>▾</span>
            </button>
          </>
        ))}
      {body.quantities && (c.qty || edit) && (
        <p className="mt-auto pt-4 text-[12px] font-semibold text-[#3FA672]">
          <span aria-hidden="true">● </span>
          {T({ k: 'qty', v: c.qty, label: 'Quantity line', placeholder: 'How many (optional)' })}
        </p>
      )}
    </div>
  );
}

export function PricingSection({ s, body, facts, edit, onProposal, loading }: { s: RoomSection; body: PricingBody; facts: PricingFacts | null | undefined; edit: SiteEdit | null; onProposal?: () => void; loading?: boolean }) {
  const sides = sidesOf(facts);
  const both = sides.length > 1;
  const [view, setView] = useState<PriceSide>(body.side);
  // The prospect: the switch when the rep turned it on; else the default side only.
  const side: PriceSide = !sides.length ? 'opex' : sides.includes(edit || (both && body.switcher) ? view : body.side) ? (edit || (both && body.switcher) ? view : body.side) : sides[0];
  const set = (p: Partial<PricingBody>) => edit?.patch(s.id, { body: { ...body, ...p } });
  const cards = useMemo(() => pricingCards(body, facts, side, !!edit), [body, facts, side, edit]);
  const shown = edit ? cards.filter((c) => !c.edit?.hidden) : cards;
  const hidden = edit ? cards.filter((c) => c.edit?.hidden) : [];
  const money = facts?.money;

  /** Every card on this side saved in its current order, so a change keeps it in place. */
  const placed = (): PriceCardEdit[] => {
    const mine = pricingCards(body, facts, side, true).map((c) => c.edit ?? { id: `k${c.fact!.key}`, key: c.fact!.key, side: 'both' as const, hidden: false, o: {} });
    return [...mine, ...body.cards.filter((e) => !mine.some((m) => m.id === e.id))];
  };
  const change = (c: PriceCardView, f: (e: PriceCardEdit) => PriceCardEdit | null) => {
    const id = c.edit?.id ?? `k${c.fact!.key}`;
    set({ cards: placed().flatMap((e) => (e.id === id ? (f(e) ? [f(e)!] : []) : [e])) });
  };
  const setO = (c: PriceCardView, p: PriceCardText) => change(c, (e) => ({ ...e, o: { ...e.o, ...p } }));
  const reset = (c: PriceCardView, ...ks: Array<keyof PriceCardText>) =>
    change(c, (e) => {
      const o = { ...e.o };
      for (const k of ks) delete o[k];
      if (ks.includes('groups')) delete o.incl;
      return { ...e, o };
    });
  const sort = useSort(`price-${s.id}`, shown.map((c) => c.id), (from, to) => {
    const all = placed();
    const idOf = (k: string) => all.findIndex((e) => e.id === k || `k:${e.key}` === k);
    set({ cards: moveTo(all, idOf(from), idOf(to)) });
  });
  const addCard = () => set({ cards: [...placed(), { id: `own${Date.now().toString(36)}`, key: null, side: 'both', recurring: false, hidden: false, o: { eyebrow: '', name: '', unit: 'unit', note: '', desc: '', incl: body.incl, qty: '', groups: [{ head: '', items: [''] }] } }] });

  const intro = side === 'capex' && body.capexText ? body.capexText : body.text;
  const tools = (c: PriceCardView) => {
    if (!edit) return null;
    const own = !c.fact;
    return (
      <div className="-mr-3 -mt-3 mb-1 flex flex-wrap items-center justify-end gap-0.5">
        {own && both && (
          <select aria-label="Shows on" value={c.edit?.side ?? 'both'} onChange={(e) => change(c, (x) => ({ ...x, side: e.target.value as PriceCardEdit['side'] }))} className="h-7 rounded-md border border-[#E3DED4] bg-white px-1 text-[11px] font-semibold text-[#5A6270]">
            <option value="both">Both</option>
            <option value="opex">{body.labels.opex} only</option>
            <option value="capex">{body.labels.capex} only</option>
          </select>
        )}
        {own && (
          <button type="button" onClick={() => change(c, (x) => ({ ...x, recurring: !x.recurring }))} title="One-time or monthly" className="h-7 rounded-md px-1.5 text-[11px] font-semibold text-[#5A6270] hover:bg-[#F1EEE8]">
            {c.recurring ? 'Monthly' : 'One-time'}
          </button>
        )}
        <button type="button" aria-label={`Move ${c.name || 'this card'}`} {...sort.handle(c.id)} className="grid h-7 w-7 cursor-grab place-items-center rounded-md text-[#8A919C] hover:bg-[#F1EEE8] active:cursor-grabbing">⋮⋮</button>
        <button type="button" onClick={() => (own ? change(c, () => null) : change(c, (x) => ({ ...x, hidden: true })))} className="h-7 rounded-md px-1.5 text-[11px] font-semibold text-[#B42318] hover:bg-[#FDF0EE]">
          {own ? 'Remove' : 'Hide'}
        </button>
      </div>
    );
  };
  const switcher = both && (edit || body.switcher) && (
    <Seg label={edit ? 'Which side you’re editing' : 'OpEx or CapEx'} value={side} options={sides.map((x) => [x, body.labels[x]] as const)} onPick={(x) => (setView(x), edit && !body.switcher && set({ side: x }))} />
  );

  if (!facts || !sides.length)
    return (
      <p className="rounded-2xl border border-dashed border-[#C9CDD3] px-5 py-8 text-center text-[14px] leading-relaxed text-[#5A6270]">
        {loading ? 'Loading the deal’s prices…' : edit ? 'The deal’s unit prices show here once the link shares a version with figures. Until then, this section stays hidden from the prospect.' : 'Nothing here yet.'}
      </p>
    );
  return (
    <div>
      {edit && (
        <div className="mb-4 rounded-[14px] border border-[#EFEBE4] bg-[#FAF8F4] px-3 py-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Switch label="List price struck through" on={body.strike} onClick={() => set({ strike: !body.strike })} />
            <span className="inline-flex items-center gap-1.5">
              <Switch label="Discount" on={body.discount} onClick={() => set({ discount: !body.discount })} />
              {body.discount && (
                <span className="[animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
                  <Seg label="Discount as" dark value={body.discountAs} options={[['pct', '%'], ['usd', money ? priceText(money, 0).replace(/[0\s]/g, '') || '$' : '$']]} onPick={(v) => set({ discountAs: v })} />
                </span>
              )}
            </span>
            <Switch label="What’s included" on={body.included} onClick={() => set({ included: !body.included })} />
            <Switch label="Quantities" on={body.quantities} onClick={() => set({ quantities: !body.quantities })} />
            <Switch label="Proposal link" on={body.proposalLink} onClick={() => set({ proposalLink: !body.proposalLink })} />
            {both && (
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <Switch label="OpEx / CapEx Switch" on={body.switcher} onClick={() => set({ switcher: !body.switcher })} />
                {body.switcher && (
                  <span className="inline-flex items-center gap-1.5 [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
                    <span className="text-[12.5px] font-semibold text-[#5A6270]">Default View:</span>
                    <Seg label="Default view" dark value={body.side} options={sides.map((x) => [x, body.labels[x]] as const)} onPick={(v) => set({ side: v })} />
                  </span>
                )}
              </span>
            )}
            <label className="inline-flex min-h-[36px] items-center gap-2 px-1.5 text-[12.5px] font-semibold text-[#4A515C]">
              Per row
              <select value={body.perRow} onChange={(e) => set({ perRow: Number(e.target.value) as PricingBody['perRow'] })} className="h-8 rounded-md border border-[#D5D9DE] bg-white px-1.5 text-[12.5px]">
                {[2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </label>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1.5 px-1.5 pb-1 text-[12px] text-[#5A6270]">
            {body.discount && (
              <label className="inline-flex items-center gap-1.5">Discount pill <Fit label="Discount wording" value={body.discountLabel} onChange={(v) => set({ discountLabel: v })} className="text-teton-ink" /></label>
            )}
            {body.quantities && (
              <label className="inline-flex items-center gap-1.5">Quantity line <Fit label="Quantity wording" value={body.qtyLabel} onChange={(v) => set({ qtyLabel: v })} className="text-teton-ink" /></label>
            )}
            {both && (
              <span className="inline-flex items-center gap-1.5">
                Switch labels <Fit label="OpEx label" value={body.labels.opex} onChange={(v) => set({ labels: { ...body.labels, opex: v } })} className="text-teton-ink" /> /{' '}
                <Fit label="CapEx label" value={body.labels.capex} onChange={(v) => set({ labels: { ...body.labels, capex: v } })} className="text-teton-ink" />
              </span>
            )}
          </div>
          <p className="px-1.5 pb-1 text-[11.5px] leading-snug text-[#8A919C]">
            Every word with a dotted underline can be typed over. Prices come from the deal and words from the price book until you change them.
            {both && (body.switcher ? ` The prospect can switch, starting on ${body.labels[body.side]}.` : ` The prospect sees ${body.labels[body.side]} only: pick it above the cards.`)}
          </p>
          {hidden.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 px-1.5 pb-1.5">
              <span className="text-[12px] font-semibold text-[#5A6270]">Hidden:</span>
              {hidden.map((c) => (
                <button key={c.id} type="button" onClick={() => change(c, (x) => ({ ...x, hidden: false }))} className="inline-flex h-8 items-center rounded-full border border-dashed border-[#B0B5BC] bg-white px-3 text-[12px] font-semibold text-[#2E3440] hover:border-[#3F8CEA]">
                  + {c.name}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div className="mb-4 flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1 basis-[260px]">
          {edit ? (
            <Grow label="Intro line" value={intro} placeholder={side === 'capex' ? body.text : 'A line above the prices (optional)'} onChange={(v) => set(side === 'capex' && both ? { capexText: v } : { text: v })} />
          ) : (
            intro && <p className="text-[15px] leading-relaxed text-[#2E3440] whitespace-pre-wrap">{intro}</p>
          )}
        </div>
        {switcher}
      </div>
      <div className="grid gap-4" style={cols(body.perRow)}>
        {shown.map((c) => (
          <Card
            key={c.id}
            c={c}
            body={body}
            money={money}
            edit={!!edit}
            sortKey={edit ? c.id : undefined}
            tools={tools(c)}
            setText={(k, v) => setO(c, { [k]: v })}
            setPrice={(k, v) => setO(c, k === 'rate' ? (v == null ? {} : { rate: v }) : { list: v })}
            setGroups={(g) => setO(c, { groups: g })}
            reset={(...k) => reset(c, ...k)}
          />
        ))}
        {edit && (
          <button type="button" onClick={addCard} className="grid min-h-[220px] place-items-center rounded-[18px] border-2 border-dashed border-[#CFE0F7] bg-[#F7FAFE] p-5 text-center transition-colors hover:border-[#2F7BEA]">
            <span>
              <span className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-[#EEF5FE] text-[20px] text-[#1F5FB5]">+</span>
              <span className="mt-2 block text-[14px] font-bold text-[#1F5FB5]">Add a card</span>
              <span className="mt-1 block text-[12px] text-[#5A6270]">A blank card you fill in</span>
            </span>
          </button>
        )}
      </div>
      {body.proposalLink && (
        <div className="mt-5 flex flex-col items-stretch gap-3 rounded-[14px] border border-dashed border-[#CFC8BA] px-5 py-3.5 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 text-[13.5px] text-[#5A6270]">
            {edit ? <Grow label="Footer text" value={body.footer} onChange={(v) => set({ footer: v })} className="!bg-transparent !p-0 !text-[13.5px] border-0 border-b border-dotted !rounded-none !border-[#B0B5BC]" /> : body.footer}
          </div>
          <button type="button" onClick={edit ? undefined : onProposal} disabled={!edit && !onProposal} className="inline-flex min-h-[42px] items-center justify-center gap-1 rounded-full bg-[#151517] px-5 text-[13.5px] font-semibold text-white disabled:opacity-60">
            {edit ? (
              <span className="text-white [&_input]:text-white [&_input]:border-white/40">
                <Fit label="Button" value={body.button} onChange={(v) => set({ button: v })} />
              </span>
            ) : (
              body.button
            )}{' '}
            <span aria-hidden="true">→</span>
          </button>
        </div>
      )}
    </div>
  );
}
