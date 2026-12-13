'use client';

/**
 * The Scenarios editor, shared by the deal inputs (Products & pricing) and the proposal's Options drawer: the deal as
 * the first option, then each scenario with what's different from the deal (products, how they buy, prices of its
 * own), its live figures, and whether it's in the proposal. Product names come from the price book.
 */
import { useMemo, useState } from 'react';
import { useMoney } from '@/components/money';
import { SKU, type PriceBook } from '@/lib/pricing/catalog';
import type { EcallOption, QuoteDraft } from '@/lib/quote/draft';
import { baseRates, buyLabel, dealOption, generateScenarios, optionFigures, optionName, productLabel, sameOption, scenarioDraft, type Scenario, type ScenarioRates } from '@/lib/quote/scenarios';
import { cardName, displayName } from '@/lib/proposal/names';
import { Collapse } from '@/components/form/fields';
import { SegGroup } from '@/components/form/SegGroup';
import { SwitchButton } from './sections';

const seg = 'justify-self-start w-fit inline-flex flex-wrap rounded-lg border border-teton-pale-gray bg-white p-0.5';
const segBtn = (on: boolean) => `px-2.5 py-1 text-[12.5px] rounded-md transition-colors duration-200 motion-reduce:transition-none ${on ? 'text-white' : 'text-teton-dark-gray hover:bg-teton-off-white'}`;

function Seg<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Array<[T, string]>; onChange: (v: T) => void }) {
  return (
    <SegGroup label={label} className={seg} thumbClass="bg-teton-ink">
      {options.map(([v, l]) => (
        <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onChange(v)} className={segBtn(value === v)}>
          {l}
        </button>
      ))}
    </SegGroup>
  );
}

/** "Compare options": add the standard scenarios (with E-Call, as a purchase, or both for the 2×2). */
export function CompareOptions({ base, scenarios, onAdd, onCancel }: { base: QuoteDraft; scenarios: Scenario[]; onAdd: (list: Scenario[]) => void; onCancel?: () => void }) {
  const deal = dealOption(base);
  const [ecall, setEcall] = useState(true);
  const [buy, setBuy] = useState(true);
  const [sys, setSys] = useState<Exclude<EcallOption, 'none'>>(base.commercial.ecall === 'inovonics' ? 'inovonics' : 'ble');
  const next = generateScenarios(base, scenarios, { ecall, buy }, sys);
  const added = next.length - scenarios.length;
  const ck = (on: boolean, set: (v: boolean) => void, title: string, sub: string) => (
    <label className="flex items-start gap-2.5 rounded-lg border border-teton-off-white px-2.5 py-2 cursor-pointer hover:bg-teton-almost-white">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="mt-0.5 h-4 w-4 accent-teton-ink" />
      <span className="min-w-0">
        <b className="block text-[13px] font-semibold">{title}</b>
        <small className="block text-[11.5px] text-teton-ui-gray">{sub}</small>
      </span>
    </label>
  );
  return (
    <div className="space-y-2">
      <p className="text-[12.5px] text-teton-dark-gray">
        The deal is <b>{optionName(base, deal)}</b>. Add the options they asked about; each is worked out from the same deal and price book.
      </p>
      {ck(ecall, setEcall, deal.ecall === 'none' ? `With ${productLabel(base, sys)}` : `Without E-Call (${productLabel(base, 'none')})`, deal.ecall === 'none' ? 'E-Call on every bed in scope' : 'Resident monitoring only')}
      {ecall && deal.ecall === 'none' && (
        <div className="pl-1">
          <Seg label="E-Call system" value={sys} options={[['ble', 'Bluetooth'], ['inovonics', 'Inovonics']]} onChange={setSys} />
        </div>
      )}
      {ck(buy, setBuy, deal.buy === 'capex' ? 'As a subscription' : 'As an equipment purchase', deal.buy === 'capex' ? 'Monthly per bed, equipment stays Teton’s' : 'Base package bought upfront, software monthly')}
      <div className="flex items-center justify-end gap-2 pt-1">
        {onCancel && (
          <button type="button" className="h-8 px-3 rounded-lg border border-teton-pale-gray text-[12.5px] font-semibold" onClick={onCancel}>
            Cancel
          </button>
        )}
        <button type="button" disabled={added <= 0} className="h-8 px-3 rounded-lg bg-teton-ink text-white text-[12.5px] font-semibold disabled:opacity-40" onClick={() => onAdd(next)}>
          {added > 0 ? `Add ${added} option${added === 1 ? '' : 's'}` : 'Already added'}
        </button>
      </div>
    </div>
  );
}

export function ScenariosEditor({
  base,
  book,
  scenarios,
  onChange,
  onMakeDeal,
  readOnly = false,
}: {
  base: QuoteDraft;
  book: PriceBook;
  scenarios: Scenario[];
  onChange: (list: Scenario[]) => void;
  /** Deal inputs only: the deal's inputs follow this scenario (the old deal stays as a scenario). */
  onMakeDeal?: (id: string) => void;
  readOnly?: boolean;
}) {
  const money = useMoney();
  const deal = dealOption(base);
  const [open, setOpen] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const figs = useMemo(() => {
    const out: Record<string, ReturnType<typeof optionFigures>> = { deal: optionFigures(base, book) };
    for (const s of scenarios) out[s.id] = optionFigures(scenarioDraft(base, s, book), book);
    return out;
  }, [base, book, scenarios]);
  const set = (id: string, patch: Partial<Scenario>) => onChange(scenarios.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const setRate = (s: Scenario, k: keyof ScenarioRates, v: string) => {
    const r: ScenarioRates = { ...(s.rates ?? {}) };
    const n = Number(v);
    if (v.trim() === '' || !Number.isFinite(n) || n < 0) delete r[k];
    else r[k] = n;
    set(s.id, { rates: Object.keys(r).length ? r : undefined });
  };
  const fig = (id: string) => figs[id];
  // With a pilot, options compare over the pilot plus four full years at the monthly price.
  const pm = figs.deal?.pilotMonths ?? 0;
  const windowShort = pm > 0 ? `${pm}-mo pilot + 48 mo` : 'over 4 years';
  const exact = (n: number) => money(n);
  const sysWord = (e: EcallOption) => (e === 'inovonics' ? 'Inovonics' : 'Bluetooth');
  const diffChips = (s: Scenario) => {
    const out: Array<[string, string]> = [];
    if (s.ecall !== deal.ecall) out.push([s.ecall === 'none' ? 'Without E-Call' : `+ E-Call (${sysWord(s.ecall)})`, 'bg-[#EEF4FD] text-[#1F4F96]']);
    if (s.buy !== deal.buy) out.push([buyLabel(s.buy), 'bg-[#F3EEFD] text-[#5B48B8]']);
    const n = Object.keys(s.rates ?? {}).length;
    if (n) out.push([`${n} price${n === 1 ? '' : 's'}`, 'bg-[#FFF4D6] text-[#8A5A00]']);
    if (sameOption(s, deal)) out.push(['Same as the deal', 'bg-teton-off-white text-teton-ui-gray']);
    return out;
  };
  const figCells = (id: string) => {
    const f = fig(id);
    return (
      <>
        <span className="text-right tabular-nums">{exact(f.upfront)}</span>
        <span className="text-right tabular-nums">{exact(f.monthly)}</span>
        <span className="text-right tabular-nums font-semibold">
          {exact(f.total)}
          {pm > 0 && <small className="block whitespace-nowrap text-[10.5px] font-normal text-teton-ui-gray">{windowShort}</small>}
        </span>
      </>
    );
  };
  const rateField = (s: Scenario, k: keyof ScenarioRates, label: string, unit: string) => {
    const dealVal = baseRates(base, s.ecall === 'none' ? base.commercial.ecall : s.ecall)[k];
    const v = s.rates?.[k];
    return (
      <label key={k} className="flex items-center gap-2 py-1.5 border-b border-teton-off-white last:border-b-0">
        <span className="flex-1 min-w-0 text-[12.5px]">{label}</span>
        <span className="inline-flex items-center h-8 rounded-lg border border-teton-pale-gray bg-white px-2 focus-within:border-[#3F8CEA]">
          {!money.fmt.after && <span className="text-teton-ui-gray text-[12.5px]">{money.symbol}</span>}
          <input
            type="number"
            inputMode="decimal"
            min={0}
            step="any"
            disabled={readOnly}
            value={v ?? ''}
            placeholder={String(Math.round(dealVal * 100) / 100)}
            onChange={(e) => setRate(s, k, e.target.value)}
            className="w-20 bg-transparent text-right text-[12.5px] outline-none placeholder:text-teton-light-gray"
            aria-label={`${label} for this scenario`}
          />
          {money.fmt.after && <span className="text-teton-ui-gray text-[12.5px]">{money.symbol}</span>}
        </span>
        <span className="w-16 text-[11px] text-teton-ui-gray">{unit}</span>
      </label>
    );
  };
  const rateFields = (s: Scenario) =>
    s.buy === 'subscription'
      ? [rateField(s, 'platform', displayName(base, SKU.platform, 'Teton One subscription'), '/ bed / mo'), ...(s.ecall !== 'none' ? [rateField(s, 'ecall', displayName(base, s.ecall === 'inovonics' ? SKU.ecallInovonics : SKU.ecallBle, 'E-Call'), '/ mo')] : [])]
      : [
          s.ecall === 'none' ? rateField(s, 'base', displayName(base, SKU.capexBase, 'Base package'), '/ room') : rateField(s, 'baseEcall', displayName(base, s.ecall === 'inovonics' ? SKU.capexBaseInovonics : SKU.capexBaseBle, 'Base package + E-Call'), '/ room'),
          rateField(s, 'software', displayName(base, SKU.capexSoftware, 'Software & services'), '/ bed / mo'),
        ];

  const head = 'grid grid-cols-[minmax(0,1fr)_auto] sm:grid-cols-[minmax(0,1fr)_88px_88px_116px_44px_64px] items-center gap-x-3';
  return (
    <div className="text-teton-ink">
      <div className={`${head} hidden sm:grid px-3 pb-1 text-[10.5px] font-bold uppercase tracking-[.8px] text-teton-ui-gray`}>
        <span>Option</span>
        <span className="text-right">Upfront</span>
        <span className="text-right">Per month</span>
        <span className="text-right whitespace-nowrap">{pm > 0 ? 'Pilot + 4 years' : 'Over 4 years'}</span>
        <span className="text-center">Shown</span>
        <span />
      </div>
      {/* The deal: always the first option. */}
      <div className={`${head} rounded-xl border border-teton-ink/80 bg-teton-almost-white px-3 py-2.5`}>
        <span className="min-w-0">
          <b className="block truncate text-[13px]">{optionName(base, deal)}</b>
          <small className="block text-[11.5px] text-teton-ui-gray">The deal · results, ROI and the agreement use this</small>
        </span>
        <span className="hidden sm:contents">{figCells('deal')}</span>
        <span className="sm:hidden text-right text-[12px] tabular-nums">{exact(fig('deal').total)}<small className="block text-teton-ui-gray">{windowShort}</small></span>
        <span className="hidden sm:block text-center text-[11px] text-teton-ui-gray">Always</span>
        <span className="hidden sm:block" />
      </div>
      {scenarios.length === 0 && <p className="px-3 py-4 text-[12.5px] text-teton-ui-gray">No scenarios yet. Compare options adds the standard ones; + Add scenario adds one of your own.</p>}
      <ul className="mt-1.5 space-y-1.5">
        {scenarios.map((s) => {
          const isOpen = open === s.id;
          return (
            <li key={s.id} className={`rounded-xl border transition-colors duration-200 ${isOpen ? 'border-teton-pale-gray bg-white shadow-sm' : 'border-teton-off-white bg-white'}`}>
              <div className={`${head} px-3 py-2.5`}>
                <span className="min-w-0">
                  <b className={`block truncate text-[13px] ${s.on ? '' : 'text-teton-ui-gray'}`}>{optionName(base, s)}</b>
                  <span className="mt-0.5 flex flex-wrap gap-1">
                    {diffChips(s).map(([t, c]) => (
                      <span key={t} className={`rounded-full px-1.5 py-[1px] text-[10.5px] font-semibold ${c}`}>{t}</span>
                    ))}
                  </span>
                </span>
                <span className="hidden sm:contents">{figCells(s.id)}</span>
                <span className="sm:hidden flex items-center gap-2">
                  <span className="text-right text-[12px] tabular-nums">{exact(fig(s.id).total)}<small className="block text-teton-ui-gray">{windowShort}</small></span>
                </span>
                <span className="hidden sm:flex justify-center"><SwitchButton label={`Show ${optionName(base, s)} in the proposal`} on={s.on} disabled={readOnly} onChange={(on) => set(s.id, { on })} /></span>
                <button type="button" className="hidden sm:inline-flex justify-center h-7 px-2 rounded-lg border border-teton-pale-gray text-[12px] font-semibold hover:bg-teton-almost-white" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.id)}>
                  {isOpen ? 'Done' : 'Edit'}
                </button>
                {/* Phones: the switch and Edit on their own row. */}
                <span className="sm:hidden col-span-2 mt-2 flex items-center gap-2">
                  <SwitchButton label={`Show ${optionName(base, s)} in the proposal`} on={s.on} disabled={readOnly} onChange={(on) => set(s.id, { on })} />
                  <span className="text-[12px] text-teton-ui-gray">{s.on ? 'Shown' : 'Hidden'}</span>
                  <button type="button" className="ml-auto h-9 px-3 rounded-lg border border-teton-pale-gray text-[12.5px] font-semibold" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : s.id)}>
                    {isOpen ? 'Done' : 'Edit'}
                  </button>
                </span>
              </div>
              <Collapse open={isOpen}>
                <div className="border-t border-teton-off-white px-3 py-3 space-y-3">
                  <label className="block">
                    <span className="block text-[10.5px] font-bold uppercase tracking-[.8px] text-teton-ui-gray mb-1">Name</span>
                    <input
                      type="text"
                      disabled={readOnly}
                      value={s.name ?? ''}
                      placeholder={`${productLabel(base, s.ecall)} · ${buyLabel(s.buy)}`}
                      onChange={(e) => set(s.id, { name: e.target.value || undefined })}
                      maxLength={80}
                      className="w-full h-9 rounded-lg border border-teton-pale-gray px-2.5 text-[13px] outline-none focus:border-[#3F8CEA]"
                    />
                  </label>
                  <div className="grid gap-2 sm:grid-cols-[120px_minmax(0,1fr)] sm:items-center text-[12.5px]">
                    <span className="text-teton-ui-gray">Products</span>
                    <Seg
                      label="Products"
                      value={s.ecall === 'none' ? 'mon' : 'ec'}
                      options={[['mon', cardName(base, SKU.platform, 'Teton One')], ['ec', productLabel(base, s.ecall === 'none' ? (base.commercial.ecall === 'inovonics' ? 'inovonics' : 'ble') : s.ecall)]]}
                      onChange={(v) => set(s.id, { ecall: v === 'mon' ? 'none' : base.commercial.ecall !== 'none' ? base.commercial.ecall : 'ble', rates: undefined })}
                    />
                    {s.ecall !== 'none' && (
                      <>
                        <span className="text-teton-ui-gray">E-Call system</span>
                        <Seg label="E-Call system" value={s.ecall} options={[['ble', 'Bluetooth'], ['inovonics', 'Inovonics']]} onChange={(v) => set(s.id, { ecall: v })} />
                      </>
                    )}
                    <span className="text-teton-ui-gray">How they buy</span>
                    <Seg label="How they buy" value={s.buy} options={[['subscription', 'Subscription'], ['capex', 'Purchase']]} onChange={(v) => set(s.id, { buy: v, rates: undefined })} />
                  </div>
                  <div>
                    <p className="text-[10.5px] font-bold uppercase tracking-[.8px] text-teton-ui-gray mb-1">Prices for this scenario</p>
                    <div className="rounded-lg border border-teton-off-white px-2.5">{rateFields(s)}</div>
                    <p className="mt-1 text-[11.5px] text-teton-ui-gray">Blank prices follow the deal. A price set here applies to this scenario only.</p>
                  </div>
                  {!readOnly && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" className="h-8 px-3 rounded-lg border border-teton-pale-gray text-[12.5px] font-semibold text-[#A63A22] hover:bg-[#FDF0EE]" onClick={() => onChange(scenarios.filter((x) => x.id !== s.id))}>
                        Remove
                      </button>
                      {onMakeDeal && (
                        <button type="button" className="ml-auto h-8 px-3 rounded-lg bg-teton-ink text-white text-[12.5px] font-semibold" onClick={() => setConfirm(s.id)}>
                          Make this the deal…
                        </button>
                      )}
                    </div>
                  )}
                  {onMakeDeal && (
                    <Collapse open={confirm === s.id}>
                      <div className="rounded-lg border border-[#F3D9A6] bg-[#FFF7E8] p-3 text-[12.5px]">
                        <p>
                          The deal inputs change to <b>{optionName(base, s)}</b>. The old deal (<b>{optionName(base, deal)}</b>) stays as a scenario, so the comparison still works. Results, ROI, scope and the agreement follow the new deal; save a version to keep it.
                        </p>
                        <div className="mt-2 flex justify-end gap-2">
                          <button type="button" className="h-8 px-3 rounded-lg border border-teton-pale-gray bg-white font-semibold" onClick={() => setConfirm(null)}>
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="h-8 px-3 rounded-lg bg-teton-ink text-white font-semibold"
                            onClick={() => {
                              setConfirm(null);
                              setOpen(null);
                              onMakeDeal(s.id);
                            }}
                          >
                            Make it the deal
                          </button>
                        </div>
                      </div>
                    </Collapse>
                  )}
                </div>
              </Collapse>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** A new scenario of the rep's own: the deal's products, bought the other way (they change it from there). */
export function newScenario(base: QuoteDraft): Scenario {
  const deal = dealOption(base);
  return { id: `s${Date.now().toString(36)}`, ecall: deal.ecall, buy: deal.buy === 'capex' ? 'subscription' : 'capex', on: true };
}
