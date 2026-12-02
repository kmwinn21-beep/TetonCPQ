'use client';

/**
 * Item drawer → Pricing → During a pilot: how pilot sites are charged for this item, its default pilot price or
 * credit for new deals, and whether reps can change it on a deal (lib/pricing/pilot). Fixed items show their rule.
 */
import { useEffect, useMemo, useState } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { NumInput } from '@/components/form/NumInput';
import type { PriceBookRow } from '@/lib/data/priceBook';
import type { PilotRule } from '@/lib/pricing/catalog';
import { PILOT_RULE_LABEL, pilotOf, type PilotSettings } from '@/lib/pricing/pilot';

const box = 'rounded-[14px] border border-[#E8E4DC] px-3.5 py-3 mb-3';
const h4 = 'mb-2 text-[10px] font-extrabold uppercase tracking-[1.5px] text-[#8A919C]';
const row = 'flex items-center justify-between gap-3 border-t border-[#F1EEE8] py-2.5 first:border-t-0';

function Switch({ on, disabled, label, onChange }: { on: boolean; disabled?: boolean; label: string; onChange: (v: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={`relative h-[20px] w-[34px] flex-none rounded-full transition-colors duration-200 disabled:opacity-60 ${on ? 'bg-teton-ink' : 'bg-[#D5D9DE]'}`}>
      <span className={`absolute left-0 top-[3px] h-[14px] w-[14px] rounded-full bg-white transition-transform duration-200 motion-reduce:transition-none ${on ? 'translate-x-[17px]' : 'translate-x-[3px]'}`} />
    </button>
  );
}

export function PilotBox({ r, canEdit, onSaved }: { r: PriceBookRow; canEdit: boolean; onSaved: (r: PriceBookRow) => void }) {
  const info = useMemo(() => pilotOf(r), [r]);
  const [f, setF] = useState<{ rule: PilotRule; price: number | null; credit: number | null; editable: boolean }>({ rule: info.rule, price: info.price, credit: info.credit, editable: info.editable });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => setF({ rule: info.rule, price: info.price, credit: info.credit, editable: info.editable }), [info]);
  const dirty = f.rule !== info.rule || f.price !== info.price || f.credit !== info.credit || f.editable !== info.editable;

  if (info.kind === 'fixed')
    return (
      <div className={box}>
        <p className={h4}>During a pilot</p>
        <p className="text-[12.5px] text-[#4E5562]">{info.text}</p>
      </div>
    );

  const unit = r.pricingModel.includes('bed') ? '/bed' : '/unit';
  const showsPrice = f.rule === 'priced';
  const credits = info.kind === 'install' || info.kind === 'sensor' || (info.kind === 'once' && f.rule === 'credited');
  const followsInstall = credits && info.kind !== 'install' && f.credit == null;
  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const body: PilotSettings = { rule: f.rule, price: f.price, credit: f.credit, editable: f.editable };
      const res = await fetch(`/api/catalog/${encodeURIComponent(r.sku)}/pilot`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? 'Could not save');
      onSaved(j as PriceBookRow);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };
  const hint: Record<PilotRule, string> = {
    free: 'Pilot sites pay nothing for it until the pilot ends.',
    charged: 'Pilot sites pay the deal price.',
    priced: 'Pilot sites pay this, never more than the deal price.',
    subPilot: 'The subscription’s pilot rate, or the SNF rate if that’s lower (as before).',
    credited: 'Taken off on pilot sites; repayable when the deal says so.',
    none: 'Pilot sites pay the full price.',
    waived: 'Pilot sites don’t pay for it.',
  };

  return (
    <div className={box}>
      <p className={h4}>During a pilot</p>
      {info.rules.length > 1 ? (
        <SegGroup label="During a pilot" className="relative inline-flex flex-wrap rounded-[10px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white shadow-sm rounded-[8px]">
          {info.rules.map((x) => (
            <button key={x} type="button" role="radio" aria-checked={f.rule === x} disabled={!canEdit} onClick={() => setF((v) => ({ ...v, rule: x }))} className={`relative z-[1] h-8 px-2.5 rounded-[8px] text-[12px] whitespace-nowrap transition-colors duration-200 ${f.rule === x ? 'font-semibold text-teton-ink' : 'text-[#5A6270]'}`}>
              {PILOT_RULE_LABEL[x]}
            </button>
          ))}
        </SegGroup>
      ) : (
        <p className="text-[12.5px] font-semibold">{PILOT_RULE_LABEL[info.rule]}</p>
      )}
      <p className="mt-1.5 text-[11.5px] text-[#6B7380]">{hint[f.rule]}</p>
      <div className="mt-2">
        {showsPrice && (
          <div className={row}>
            <div>
              <b className="block text-[12.5px]">Pilot price</b>
              <small className="text-[11.5px] text-[#8A919C]">The default for new deals{info.kind === 'monthly' || info.kind === 'snf' ? ' · blank: the deal price' : ''} · US</small>
            </div>
            <span className="inline-flex items-center gap-1 w-[120px]">
              <NumInput value={f.price} onChange={(n) => setF((v) => ({ ...v, price: n }))} nullable={info.kind === 'monthly' || info.kind === 'snf'} min={0} placeholder="—" disabled={!canEdit} aria-label="Pilot price" className="text-right h-8" />
              <span className="text-[11px] text-[#8A919C]">{unit}</span>
            </span>
          </div>
        )}
        {credits && (
          <>
            {info.kind !== 'install' && (
              <div className={row}>
                <div>
                  <b className="block text-[12.5px]">Uses the deal’s install credit</b>
                  <small className="text-[11.5px] text-[#8A919C]">Off: its own credit</small>
                </div>
                <Switch on={followsInstall} disabled={!canEdit} label="Uses the deal’s install credit" onChange={(on) => setF((v) => ({ ...v, credit: on ? null : 0.5 }))} />
              </div>
            )}
            {!followsInstall && (
              <div className={row}>
                <div>
                  <b className="block text-[12.5px]">{info.kind === 'install' ? 'Install credit' : 'Credit'}</b>
                  <small className="text-[11.5px] text-[#8A919C]">The default for new deals, on pilot sites</small>
                </div>
                <span className="inline-flex items-center gap-1 w-[100px]">
                  <NumInput value={f.credit == null ? null : Math.round(f.credit * 100)} onChange={(n) => setF((v) => ({ ...v, credit: n == null ? 0 : Math.min(100, n) / 100 }))} min={0} max={100} disabled={!canEdit} aria-label="Credit percent" className="text-right h-8" />
                  <span className="text-[11px] text-[#8A919C]">%</span>
                </span>
              </div>
            )}
          </>
        )}
        <div className={row}>
          <div>
            <b className="block text-[12.5px]">Reps can change it on a deal</b>
            <small className="text-[11.5px] text-[#8A919C]">Off: every deal uses the price book’s</small>
          </div>
          <Switch on={f.editable} disabled={!canEdit} label="Reps can change it on a deal" onChange={(on) => setF((v) => ({ ...v, editable: on }))} />
        </div>
      </div>
      {err && <p role="alert" className="mt-2 rounded-[8px] bg-[#FDEEEE] px-2.5 py-1.5 text-[11.5px] font-semibold text-[#B4232C]">{err}</p>}
      {canEdit && (
        <div className="mt-2 flex items-center justify-end gap-2">
          {dirty && <span className="mr-auto text-[11.5px] text-[#6B7380]">New deals start from this; open deals keep theirs.</span>}
          <button type="button" disabled={!dirty || busy} onClick={() => setF({ rule: info.rule, price: info.price, credit: info.credit, editable: info.editable })} className="h-8 rounded-[9px] border border-[#D5D9DE] bg-white px-3 text-[12px] font-semibold disabled:opacity-40">
            Reset
          </button>
          <button type="button" disabled={!dirty || busy} onClick={() => void save()} className="h-8 rounded-[9px] bg-teton-ink px-3 text-[12px] font-semibold text-white disabled:opacity-40">
            {busy ? 'Saving…' : 'Save'}
          </button>
        </div>
      )}
    </div>
  );
}
