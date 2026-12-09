'use client';

/**
 * The communities and products the ROI calculator covers: its own choice (the deal room card's Settings, and the Share
 * dialog when sharing the calculator only), separate from the proposal's. Products: Resident Monitoring is always in;
 * E-Call and common area sensors can be left out where it starts, and the prospect can be let turn them on and off.
 */
import { useState } from 'react';
import { Collapse } from '@/components/form/fields';
import { SegGroup } from '@/components/form/SegGroup';
import { RoiProductChecks, optionalNames, type RoiProductsInfo } from '@/components/proposal/RoiProducts';
import type { RoiProduct } from '@/lib/proposal/roiProducts';

export type CalcComm = { id: string; name: string };
export type CalcCommsValue = { comms: string[] | null; line: boolean; out?: RoiProduct[]; prodSwitch?: boolean };
/** The products the deal's return can leave out, and their names (none: no products section). */
export type CalcProducts = Omit<RoiProductsInfo, 'out'>;

/** "Without E-Call", or null when every product is in. */
export function calcProductsLabel(p: CalcProducts | null | undefined, out: readonly string[] | null | undefined): string | null {
  const o = p ? p.optional.filter((k) => out?.includes(k)) : [];
  if (!p || !o.length) return null;
  const n = o.map((k) => p.names[k]);
  return `Without ${n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]}` : n[0]}`;
}

function Sw({ on, onChange, label, disabled }: { on: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={`relative flex-none w-[34px] h-5 rounded-full transition-colors duration-200 disabled:opacity-50 ${on ? 'bg-[#3F8CEA]' : 'bg-[#D5D9DE]'}`}>
      <span className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-[14px]' : ''}`} />
    </button>
  );
}

/** "2 of 3 communities", or null for every one. */
export function calcCommsLabel(all: CalcComm[], comms: string[] | null | undefined): string | null {
  const n = comms ? all.filter((c) => comms.includes(c.id)).length : 0;
  return n && n < all.length ? `${n} of ${all.length} communities` : null;
}

export function CalcCommsPicker({ all, products, value, onChange, disabled, hint, row = 'flex items-center gap-3 py-2.5 border-t border-[#F0EDE7]' }: { all: CalcComm[]; products?: CalcProducts | null; value: CalcCommsValue; onChange: (v: CalcCommsValue) => void; disabled?: boolean; hint: string; row?: string }) {
  const [warn, setWarn] = useState(false);
  const showComms = all.length > 1;
  const prods = products?.optional.length ? { ...products, out: products.optional.filter((k) => value.out?.includes(k)) } : null;
  if (!showComms && !prods) return null;
  const ids = value.comms?.filter((id) => all.some((c) => c.id === id)) ?? [];
  const pick = ids.length > 0;
  const on = (id: string) => !pick || ids.includes(id);
  const toggle = (id: string) => {
    const cur = all.filter((c) => on(c.id)).map((c) => c.id);
    const next = cur.includes(id) ? cur.filter((x) => x !== id) : all.filter((c) => c.id === id || cur.includes(c.id)).map((c) => c.id);
    if (!next.length) return setWarn(true);
    setWarn(false);
    onChange({ ...value, comms: next });
  };
  return (
    <div data-calc-comms>
      {showComms && (
      <>
      <div className={row}>
        <div className="flex-1 min-w-0">
          <b className="block text-[13px] font-semibold">Communities in the calculator</b>
          <span className="text-[12px] text-[#6B7380] leading-snug">{calcCommsLabel(all, ids) ?? `All ${all.length} communities`}</span>
        </div>
        <SegGroup className="relative inline-flex flex-none rounded-[8px] bg-[#F3F2EF] p-[2px]" thumbClass="bg-teton-ink rounded-[6px]" label="Communities in the calculator">
          {(['all', 'pick'] as const).map((k) => (
            <button
              key={k}
              type="button"
              role="radio"
              aria-checked={(k === 'pick') === pick}
              disabled={disabled}
              onClick={() => {
                setWarn(false);
                onChange({ ...value, comms: k === 'all' ? null : all.map((c) => c.id) });
              }}
              className={`relative z-[1] h-7 px-2.5 rounded-[6px] text-[12px] font-medium transition-colors duration-200 disabled:cursor-not-allowed ${(k === 'pick') === pick ? 'text-white' : 'text-[#6B7380]'}`}
            >
              {k === 'all' ? 'All' : 'Choose'}
            </button>
          ))}
        </SegGroup>
      </div>
      <Collapse open={pick}>
        <div className="pb-1" role="group" aria-label="Communities in the calculator">
          {all.map((c) => {
            const yes = on(c.id);
            return (
              <button key={c.id} type="button" role="checkbox" aria-checked={yes} disabled={disabled} onClick={() => toggle(c.id)} className="w-full flex items-center gap-2.5 min-h-[38px] px-1.5 rounded-lg text-left hover:bg-teton-almost-white disabled:cursor-not-allowed">
                <span className={`w-4 h-4 flex-shrink-0 rounded-[4px] border-[1.5px] flex items-center justify-center transition-colors duration-150 motion-reduce:transition-none ${yes ? 'bg-teton-ink border-teton-ink' : 'border-[#B9BEC5] bg-white'}`}>
                  {yes && <svg viewBox="0 0 10 10" width="9" height="9" aria-hidden="true"><path d="M2 5.2l2 2 4-4.4" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" /></svg>}
                </span>
                <span className="min-w-0 text-[13px] font-medium text-teton-ink truncate">{c.name}</span>
              </button>
            );
          })}
          {warn && <p className="text-[11.5px] text-[#C2412D] px-1.5">Keep at least one community.</p>}
        </div>
      </Collapse>
      </>
      )}
      {prods && (
        <>
          <div className={row}>
            <div className="flex-1 min-w-0">
              <b className="block text-[13px] font-semibold">Products in the calculator</b>
              <span className="text-[12px] text-[#6B7380] leading-snug">{calcProductsLabel(prods, prods.out) ?? `All ${1 + prods.optional.length} products`} · where it starts</span>
            </div>
          </div>
          <RoiProductChecks className="pb-1" p={prods} onChange={disabled ? undefined : (out) => onChange({ ...value, out })} />
          <div className={row}>
            <div className="flex-1 min-w-0">
              <b className="block text-[13px] font-semibold">Prospect can turn products on and off</b>
              <span className="text-[12px] text-[#6B7380] leading-snug">
                {value.prodSwitch !== false ? `They get checkboxes for ${optionalNames(prods)}. ${prods.names.monitoring} is always in.` : 'Off: their return covers the products ticked here.'}
              </span>
            </div>
            <Sw on={value.prodSwitch !== false} disabled={disabled} onChange={(v) => onChange({ ...value, prodSwitch: v })} label="Prospect can turn products on and off" />
          </div>
        </>
      )}
      {showComms && (
      <div className={row}>
        <div className="flex-1 min-w-0">
          <b className="block text-[13px] font-semibold">Name them under the headings</b>
          <span className="text-[12px] text-[#6B7380] leading-snug">“Based on …” under Measuring success and ROI scenarios</span>
        </div>
        <Sw on={value.line} disabled={disabled} onChange={(v) => onChange({ ...value, line: v })} label="Name them under the headings" />
      </div>
      )}
      <p className="text-[11.5px] text-[#8A919C] leading-snug pb-2.5">
        {hint}
        {prods && ' Products are their own choice too: leaving one out takes its cost out of the return; the value is unchanged.'}
      </p>
    </div>
  );
}
