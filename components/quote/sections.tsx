'use client';

import { Controller, useFormContext, useWatch } from 'react-hook-form';
import { ROI_CASES, STANDARD_CASE_METRICS, uniformCaseMetrics, type CaseMetrics, type ModelInputs, type ModelResult, type RoiCase } from '@/lib/model';
import { POLICY, SKU, type PriceBook } from '@/lib/pricing/catalog';
import { extraDevicePrice, minAfterCredit, pricedBedsOf, scopeOf, sensorCreditPctOf, type QuoteDraft } from '@/lib/quote/draft';
import { communityRates } from '@/lib/quote/toModelInputs';
import { count, dateLabel, pct } from '@/lib/format';
import { Collapse, DerivedField, Grid, MoneyField, NumberField, PercentField, ReadOnlyContext, ResetDefaults, Section, SegmentedField, ToggleField } from '@/components/form/fields';
import { NumInput } from '@/components/form/NumInput';
import { SegGroup } from '@/components/form/SegGroup';
import { dealProducts } from '@/lib/quote/products';
import { ProductsPricing } from './ProductsPricing';
import { RoiClassify, TagSummary, useRoiTag } from './RoiTagFields';
import type { RoiComponentKey } from '@/lib/quote/roiTags';
import { useSections } from '@/components/form/SectionsContext';
import { RoiPreviewButton } from './RoiPreviewDialog';
import { useContext, useEffect, useState } from 'react';
import { useMoney, type Money } from '@/components/money';

export interface SectionProps {
  inputs: ModelInputs | null;
  result: ModelResult | null;
  book: PriceBook;
}

const CASE_LABEL: Record<RoiCase, string> = { stretch: 'Stretch', target: 'Target', base: 'Base', underperforming: 'Underperforming' };

/** The whole draft, live — used for the one-line summaries shown on collapsed sections. */
function useDraft(): QuoteDraft {
  const { control } = useFormContext<QuoteDraft>();
  return useWatch({ control }) as QuoteDraft;
}
/** An amount as typed (up to 2 decimals) in the deal's money, or a dash. */
const exactOf = (m: Money) => (n: number | null | undefined) => (n == null || !Number.isFinite(Number(n)) ? '—' : m(Number(n), { cents: 'upto' }));
const dot = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' · ');

/** A small heading inside ROI Setup, so the case and the timeline still read as separate things. */
const PartHead = ({ children }: { children: React.ReactNode }) => (
  <h3 className="text-[10.5px] font-bold uppercase tracking-[.14em] text-[#8A919C] mb-3">{children}</h3>
);

/** ROI Setup: which ROI case and benefits count (Case & benefits), and when the return starts (Timeline & ramp). */
export function RoiSetupSection() {
  const d = useDraft();
  const on = Object.values(d.components ?? {}).filter(Boolean).length;
  const total = Object.keys(d.components ?? {}).length;
  return (
    <Section
      id="roisetup"
      title="ROI Setup"
      description="Which ROI case to present, which benefits count, what each one touches, and when the return starts."
      summary={dot(
        `${CASE_LABEL[d.roiCase] ?? d.roiCase} case`,
        `${on} of ${total} benefits included`,
        d.implementation?.desiredGoLive && `Go-live ${dateLabel(d.implementation.desiredGoLive)}`,
        `ROI after ${d.schedule?.roiStartDelayMonths} mo, ramp ${d.schedule?.rampMonths} mo`,
        `${d.schedule?.horizonMonths}-month model`,
      )}
    >
      <PartHead>Case &amp; benefits</PartHead>
      <CaseBody />
      <div className="h-px bg-[#ECE8DF] my-5" />
      <PartHead>Timeline &amp; ramp</PartHead>
      <TimelineBody />
    </Section>
  );
}

function CaseBody() {
  return (
      <div className="space-y-5">
        <SegmentedField name="roiCase" label="ROI case" options={ROI_CASES.map((c) => ({ value: c, label: CASE_LABEL[c] }))} />
        <div>
          <span className="label">ROI components included</span>
          <p className="text-xs text-teton-ui-gray -mt-0.5 mb-1">Each one&rsquo;s departments impacted and ROI type show on the proposal (the Measuring success page groups the return by ROI type).</p>
          <div className="mt-1">
            <ComponentRow k="careRevenueRecapture" label="Care Revenue Recapture" hint="Level-of-care gaps billed correctly" />
            <ComponentRow k="fallsHospitalization" label="Falls → Hospitalization" hint="Hospital costs avoided" />
            <ComponentRow k="fallsDischarge" label="Falls → Discharge" hint="Length of stay protected" />
            <ComponentRow k="staffingAlignment" label="Staffing Alignment" hint="Night shift cost" />
            <ComponentRow k="moveInImpact" label="Move-in Impact" hint="Incremental move-ins" />
            <ComponentRow k="techReplacement" label="Tech Replacement" hint="Supportive tech retired" />
          </div>
        </div>
      </div>
  );
}

/** One ROI component: its switch, its tags (departments impacted, ROI type) and an Edit button that opens the two pickers. */
function ComponentRow({ k, label, hint }: { k: RoiComponentKey; label: string; hint: string }) {
  const [open, setOpen] = useState(false);
  const readOnly = useContext(ReadOnlyContext);
  const tag = useRoiTag(k);
  return (
    <div className="border-t border-[#F1EEE8] py-2.5" data-roi-component={k}>
      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
        <div className="flex-1 min-w-0">
          <ToggleField name={`components.${k}`} label={label} hint={hint} />
        </div>
        <div className="flex flex-wrap items-center gap-1.5 pl-12 sm:pl-0 sm:justify-end">
          <TagSummary tag={tag} />
          {!readOnly && (
            <button
              type="button"
              aria-expanded={open}
              aria-label={`${open ? 'Close' : 'Edit'} departments and ROI type for ${label}`}
              onClick={() => setOpen((o) => !o)}
              className="ml-0.5 rounded-[7px] border border-[#DAD6CE] bg-white px-2.5 min-h-[30px] text-[12px] font-medium text-[#3A3F47] hover:bg-[#F6F4EF] transition-colors"
            >
              {open ? 'Done' : 'Edit'}
            </button>
          )}
        </div>
      </div>
      <Collapse open={open}>
        <div className="pt-3 sm:pl-12">
          <RoiClassify component={k} />
        </div>
      </Collapse>
    </div>
  );
}

/** The form fields behind one credit choice: installation or additional sensors, during the pilot or after it converts. */
function creditFields(kind: 'install' | 'sensor', phase: 'pilot' | 'after') {
  if (kind === 'install')
    return phase === 'pilot'
      ? ({ pct: 'commercial.installCreditPct', custom: 'commercial.installCreditCustom', customPct: 'commercial.installCreditCustomPct', same: null, label: 'Install credit on pilot sites', aria: 'Custom install credit' } as const)
      : ({ pct: 'commercial.installCreditAfterPct', custom: 'commercial.installCreditAfterCustom', customPct: 'commercial.installCreditAfterCustomPct', same: null, label: 'Install credit after the pilot converts', aria: 'Custom install credit after the pilot' } as const);
  return phase === 'pilot'
    ? ({ pct: 'commercial.sensorCreditPct', custom: 'commercial.sensorCreditCustom', customPct: 'commercial.sensorCreditCustomPct', same: 'commercial.sensorCreditSame', label: 'Additional sensor credit on pilot sites', aria: 'Custom sensor credit' } as const)
    : ({ pct: 'commercial.sensorCreditAfterPct', custom: 'commercial.sensorCreditAfterCustom', customPct: 'commercial.sensorCreditAfterCustomPct', same: 'commercial.sensorCreditAfterSame', label: 'Additional sensor credit after the pilot converts', aria: 'Custom sensor credit after the pilot' } as const);
}

/** A pilot-site credit: None, 50%, 100% or a custom percentage typed beside the buttons (required once Custom is chosen).
 *  `install` is the installation credit; `sensor` the additional-sensor credit (same choices, its own setting, or the
 *  same as installation). `phase` "after" is the credit on the charge billed when the pilot converts (at least `min`,
 *  so the pilot charge and that charge never add up to more than the price). */
export function InstallCreditChoice({ kind = 'install', phase = 'pilot', min = 0, sameLabel = 'Same as installation' }: { kind?: 'install' | 'sensor'; phase?: 'pilot' | 'after'; /** The least it can be (after the pilot: 100% less the pilot credit). */ min?: number; sameLabel?: string }) {
  const { control, setValue, getValues } = useFormContext<QuoteDraft>();
  const k = useWatch({ control, name: 'commercial' }) as QuoteDraft['commercial'];
  const f = creditFields(kind, phase);
  const read = (name: string) => (k as unknown as Record<string, unknown>)[name.replace('commercial.', '')];
  const value = Number(read(f.pct)) || 0;
  const custom = !!read(f.custom);
  const customPct = read(f.customPct) as number | null | undefined;
  const same = !!(f.same && read(f.same));
  const set = (name: string, v: unknown) => setValue(name as FieldName, v as never, { shouldDirty: true });
  const pick = (v: number | 'custom' | 'same') => {
    if (f.same) set(f.same, v === 'same');
    if (v === 'same') return;
    if (v === 'custom') {
      set(f.custom, true);
      set(f.pct, Math.max(min, customPct ?? min));
    } else {
      set(f.custom, false);
      set(f.pct, v);
    }
  };
  const opts: Array<[number | 'custom' | 'same', string]> = [...(f.same ? [['same', sameLabel] as ['same', string]] : []), [0, 'None'], [0.5, '50%'], [1, '100%'], ['custom', 'Custom']];
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SegGroup label={f.label} className="inline-flex rounded-lg bg-teton-off-white p-0.5">
        {opts.map(([v, text]) => {
          const on = v === 'same' ? same : !same && (v === 'custom' ? custom : !custom && value === v);
          // After the pilot: at least 100% less the pilot credit (both charges together stay within the price).
          const over = typeof v === 'number' && v < min - 1e-9;
          return (
            <button
              key={String(v)}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={over}
              title={over ? `At least ${Math.round(min * 100)}%: the pilot and conversion charges can’t add up to more than the price` : undefined}
              onClick={() => pick(v)}
              className={`px-3 py-1.5 sm:px-2.5 sm:py-1 text-[13px] rounded-md whitespace-nowrap transition-colors duration-200 disabled:opacity-40 disabled:cursor-not-allowed ${on ? 'text-white font-medium' : 'text-teton-dark-gray hover:bg-white/70'}`}
            >
              {text}
            </button>
          );
        })}
      </SegGroup>
      {custom && !same && (
        <Controller
          control={control}
          name={f.customPct}
          rules={{
            validate: (v) => {
              // An after-pilot credit only counts while its switch is on.
              if (phase === 'after' && !getValues(kind === 'install' ? 'commercial.installCreditSplit' : 'commercial.sensorCreditSplit')) return true;
              return (v != null && Number.isFinite(v as number)) || 'Enter the custom credit';
            },
          }}
          render={({ field, fieldState }) => (
            <div className="w-[5.5rem] drawer-in">
              <NumInput
                value={field.value as number | null | undefined}
                onChange={(v) => {
                  const pct = v == null ? null : Math.min(1, Math.max(min, v));
                  field.onChange(pct);
                  set(f.pct, pct ?? 0);
                }}
                onBlur={field.onBlur}
                scale={100}
                nullable
                suffix="%"
                min={Math.round(min * 100)}
                max={100}
                placeholder={String(Math.max(25, Math.round(min * 100)))}
                invalid={!!fieldState.error}
                aria-label={f.aria}
              />
            </div>
          )}
        />
      )}
    </div>
  );
}

/**
 * A pilot-site credit with its "Separate after-pilot credit" switch. Off (the usual case): one credit, kept after the
 * pilot converts. On: a credit during the pilot and a smaller (or equal) one kept once it converts; the difference
 * is billed at conversion.
 */
export function PilotCredit({ kind = 'install' }: { kind?: 'install' | 'sensor' }) {
  const { control, setValue } = useFormContext<QuoteDraft>();
  const k = useWatch({ control, name: 'commercial' }) as QuoteDraft['commercial'];
  const split = !!(kind === 'install' ? k.installCreditSplit : k.sensorCreditSplit);
  const pilotPct = kind === 'install' ? k.installCreditPct ?? 0 : sensorCreditPctOf(k);
  const minAfter = minAfterCredit(pilotPct);
  // A lower pilot credit raises the least the after-pilot credit can be: move it up to that.
  const afterPct = kind === 'install' ? k.installCreditAfterPct : k.sensorCreditAfterSame ? null : k.sensorCreditAfterPct;
  useEffect(() => {
    if (!split || afterPct == null || afterPct >= minAfter - 1e-9) return;
    const opts = { shouldDirty: true } as const;
    const round = [0, 0.5, 1].includes(minAfter);
    const pre = kind === 'install' ? 'installCreditAfter' : 'sensorCreditAfter';
    setValue(`commercial.${pre}Pct` as FieldName, minAfter as never, opts);
    setValue(`commercial.${pre}Custom` as FieldName, !round as never, opts);
    setValue(`commercial.${pre}CustomPct` as FieldName, (round ? null : minAfter) as never, opts);
  }, [split, afterPct, minAfter, kind, setValue]);
  const turn = (on: boolean) => {
    const opts = { shouldDirty: true } as const;
    if (kind === 'install') {
      setValue('commercial.installCreditSplit', on, opts);
      // Starts at 100% after the pilot (nothing more billed at conversion): nothing changes until a lower one is picked.
      if (on && k.installCreditAfterPct == null) {
        setValue('commercial.installCreditAfterPct', 1, opts);
        setValue('commercial.installCreditAfterCustom', false, opts);
        setValue('commercial.installCreditAfterCustomPct', null, opts);
      }
    } else {
      setValue('commercial.sensorCreditSplit', on, opts);
      if (on && k.sensorCreditAfterPct == null && k.sensorCreditAfterSame == null) {
        setValue('commercial.sensorCreditAfterSame', !!k.sensorCreditSame, opts);
        setValue('commercial.sensorCreditAfterPct', 1, opts);
        setValue('commercial.sensorCreditAfterCustom', false, opts);
        setValue('commercial.sensorCreditAfterCustomPct', null, opts);
      }
    }
  };
  const row = 'flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4 py-2 border-t border-[#F1EEE8] first:border-t-0';
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <label className="inline-flex items-center gap-2 text-[12.5px] text-[#4E5562] whitespace-nowrap">
          <SwitchButton label="Separate after-pilot credit" on={split} onChange={turn} />
          Separate after-pilot credit
        </label>
        {!split && (
          <>
            <span className="max-sm:hidden w-px h-6 bg-[#E3DED4]" aria-hidden="true" />
            <InstallCreditChoice kind={kind} />
          </>
        )}
      </div>
      <Collapse open={split}>
        <div className="rounded-[10px] border border-[#ECE8DF] bg-white px-3 py-1">
          <div className={row}>
            <div>
              <p className="text-[12.5px] font-semibold">During the pilot</p>
              <p className="text-[11px] text-[#8A919C]">What they’d owe if they stop at the end of the pilot</p>
            </div>
            <InstallCreditChoice kind={kind} sameLabel="Same" />
          </div>
          <div className={row}>
            <div>
              <p className="text-[12.5px] font-semibold">After the pilot converts</p>
              <p className="text-[11px] text-[#8A919C]">Credit on the charge billed when it converts{minAfter > 0 ? `; at least ${Math.round(minAfter * 100)}% so both stay within the price` : ''}</p>
            </div>
            <InstallCreditChoice kind={kind} phase="after" min={minAfter} sameLabel="Same" />
          </div>
        </div>
      </Collapse>
    </div>
  );
}

/* ---------- Pricing section pieces ---------- */

/** One row of the Deal setup panel: the setting's name and note on the left, its control on the right. */
export function SetupRow({ label, hint, sub, disabled, stack, children }: { label: string; hint?: string; sub?: boolean; disabled?: boolean; /** Phones: put the control under the name (button groups). */ stack?: boolean; children: React.ReactNode }) {
  return (
    // Phones: the control sits under its name so button groups keep their full width.
    <div className={`flex ${stack ? 'flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-4' : 'items-center gap-4'} justify-between py-2.5 border-t border-teton-off-white first-of-type:border-t-0 ${sub ? 'pl-4' : ''} ${disabled ? 'opacity-50' : ''}`}>
      <div className="min-w-0">
        <p className={`text-sm text-teton-ink ${sub ? '' : 'font-medium'}`}>{label}</p>
        {hint && <p className="text-xs text-teton-ui-gray mt-0.5">{hint}</p>}
      </div>
      <div className="flex-shrink-0 max-w-full overflow-x-auto">{children}</div>
    </div>
  );
}

/** On/off switch. It never shrinks in a tight row; `lg` is a larger one for drawers and settings. */
export function SwitchButton({ label, on, onChange, disabled, lg }: { label: string; on: boolean; onChange: (on: boolean) => void; disabled?: boolean; lg?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative inline-flex shrink-0 rounded-full transition-colors duration-200 motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-accent disabled:cursor-not-allowed ${lg ? 'h-7 w-12' : 'h-5 w-9'} ${on ? 'bg-brand-secondary' : lg ? 'bg-[#C9CED5]' : 'bg-teton-pale-gray'}`}
    >
      <span
        className={`inline-block rounded-full bg-white shadow transition-transform duration-200 ease-out motion-reduce:transition-none ${lg ? 'h-6 w-6 mt-0.5' : 'h-4 w-4 mt-0.5'} ${
          on ? (lg ? 'translate-x-[22px]' : 'translate-x-[18px]') : 'translate-x-0.5'
        }`}
      />
    </button>
  );
}

export type FieldName = Parameters<typeof Controller<QuoteDraft>>[0]['name'];

export function Switch({ name, label, disabled }: { name: FieldName; label: string; disabled?: boolean }) {
  const { control } = useFormContext<QuoteDraft>();
  return <Controller control={control} name={name} render={({ field }) => <SwitchButton label={label} on={!!field.value} onChange={field.onChange} disabled={disabled} />} />;
}

/** One-click choice between a few options. */
export function Seg<V extends string | number>({ name, label, options, onPick }: { name: FieldName; label: string; options: Array<readonly [V, string]>; onPick?: (v: V) => void }) {
  const { control } = useFormContext<QuoteDraft>();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <SegGroup label={label} className="inline-flex rounded-lg bg-teton-off-white p-0.5">
          {options.map(([v, text]) => {
            const on = field.value === v;
            return (
              <button
                key={String(v)}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => {
                  field.onChange(v);
                  onPick?.(v);
                }}
                className={`px-3 py-1.5 sm:px-2.5 sm:py-1 text-[13px] rounded-md whitespace-nowrap transition-colors duration-200 ${on ? 'text-white font-medium' : 'text-teton-dark-gray hover:bg-white/70'}`}
              >
                {text}
              </button>
            );
          })}
        </SegGroup>
      )}
    />
  );
}

/** A group of prices, shown only when it applies to the deal. */
function PriceGroup({ title, tag, tone, note, children }: { title: string; tag?: string; tone?: 'op' | 'cx' | 'pl'; note?: string; children: React.ReactNode }) {
  const tones = { op: 'bg-[#EEF0FF] text-[#3B4BB8]', cx: 'bg-[#FFEDE8] text-[#B5432A]', pl: 'bg-teton-pale-green text-[#256B41]' };
  return (
    <div>
      <h3 className="text-sm font-semibold flex items-center gap-2">
        {title}
        {tag && tone && <span className={`text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full ${tones[tone]}`}>{tag}</span>}
      </h3>
      {note && <p className="hint mt-0.5 mb-3">{note}</p>}
      <Grid cols={3}>{children}</Grid>
    </div>
  );
}

/** Scroll the inputs to a section, just under the sticky tab bar (the inputs scroll inside their own panel). */
function scrollToSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  let sc = el.parentElement;
  while (sc && !/(auto|scroll)/.test(getComputedStyle(sc).overflowY)) sc = sc.parentElement;
  const scroller = sc ?? document.scrollingElement;
  if (!scroller) return;
  const bar = document.querySelector<HTMLElement>('[role="tablist"][aria-label="Deal inputs"]')?.parentElement;
  const barBottom = bar ? bar.getBoundingClientRect().bottom : sc ? sc.getBoundingClientRect().top : 0;
  scroller.scrollBy({ top: el.getBoundingClientRect().top - barBottom - 12, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

export function PricingSection({ book }: SectionProps) {
  const exact = exactOf(useMoney());
  const money = useMoney();
  const { control, setValue } = useFormContext<QuoteDraft>();
  const d = useWatch({ control }) as QuoteDraft;
  const k = d.commercial;
  const listPlatform = book[SKU.platform]?.list ?? 99;
  const listInstall = book[SKU.install]?.list ?? 400;
  const ecallList = (o: QuoteDraft['commercial']['ecall']) => (o === 'ble' ? book[SKU.ecallBle]?.list ?? 10 : o === 'inovonics' ? book[SKU.ecallInovonics]?.list ?? 15 : 0);
  const sample = (coverage: 'rooms_only' | 'full_facility') => communityRates(d, { coverage, ecall: true } as never);
  const rooms = sample('rooms_only');
  const full = sample('full_facility');
  const usesFull = d.communities?.some((c) => c.coverage === 'full_facility');
  const roomCount = (d.communities ?? []).reduce((n, c) => n + pricedBedsOf(c, k.ecall !== 'none'), 0);
  const pilot = !!d.schedule?.withPilot;
  const opex = d.presentation !== 'capex';
  const capex = d.presentation !== 'opex';
  const ecallOn = k.ecall !== 'none';
  const perRoom = k.ecallBilling !== 'device';
  const unitWord = perRoom ? 'room' : 'device';
  const extraDevice = extraDevicePrice(k);
  const anySnf = (d.communities ?? []).some((c) => (Number(c.snfBeds) || 0) > 0) || k.snfRate != null;
  const anyMonitored = (d.communities ?? []).some((c) => scopeOf(c, ecallOn).monitored > 0 || scopeOf(c, ecallOn).priced === 0);
  const bundleKey = k.ecall === 'inovonics' ? 'inovonics' : 'ble';
  const bundleList = book[k.ecall === 'inovonics' ? SKU.bundleInovonics : SKU.bundleBle]?.list;
  const products = dealProducts(d);

  return (
    <Section
      id="pricing"
      title="Products & Pricing"
      description="Pick how they buy and what they’re getting; the price book items follow. The live preview updates as you type."
      summary={products.length ? dot(
        `${exact(k.platformRate)}/bed`,
        d.schedule?.withPilot ? `pilot ${exact(k.pilotRate)} for ${d.schedule.pilotLengthMonths} mo` : 'no pilot',
        k.ecall === 'none' ? 'no E-Call' : `E-Call ${k.ecall === 'ble' ? 'Bluetooth' : 'Inovonics'} ${exact(k.ecallRate)}`,
        `install ${exact(k.installRate)}${k.installCreditPct ? ` (${Math.round(k.installCreditPct * 100)}%${k.installCreditSplit ? ` → ${Math.round((k.installCreditAfterPct ?? 0) * 100)}%` : ''} credit)` : ''}`,
        d.presentation === 'capex' ? 'equipment purchase' : d.presentation === 'both' ? 'subscription + equipment purchase' : false,
        k.finish?.concealed ? 'concealed finish offered' : false,
      ) : 'No products yet'}
      aside={
        <button type="button" className="h-9 px-3 rounded-lg border border-teton-pale-gray bg-white text-[12.5px] font-semibold hover:bg-teton-almost-white inline-flex items-center gap-1.5" onClick={() => scrollToSection('scenarios')} title="Go to the Scenarios section">
          <span aria-hidden="true">⇄</span> Scenarios
        </button>
      }
    >
      <div className="space-y-6">
        <ProductsPricing book={book} />

        {opex && products.includes('subscription') && (
        <div className="rounded-lg bg-teton-almost-white border border-teton-off-white p-3 overflow-x-auto">
          <table className="text-sm w-full min-w-[480px]">
            <caption className="text-left text-xs font-medium text-teton-dark-gray pb-2">Effective per-bed rates (platform × coverage + e-call)</caption>
            <thead className="text-xs text-teton-ui-gray text-left">
              <tr>
                <th className="font-medium py-1">Coverage</th>
                <th className="font-medium py-1 text-right">Pilot / mo</th>
                <th className="font-medium py-1 text-right">Post-pilot / mo</th>
                <th className="font-medium py-1 text-right">Install, pilot site</th>
                <th className="font-medium py-1 text-right">Install, other sites</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {[['Rooms only', rooms] as const, ...(usesFull ? [['Full facility', full] as const] : [])].map(([label, r]) => (
                <tr key={label} className="border-t border-teton-off-white">
                  <td className="py-1.5">{label}</td>
                  <td className="py-1.5 text-right">{d.schedule?.withPilot ? money(r.pilotFeePerBedMonth, { cents: true }) : '—'}</td>
                  <td className="py-1.5 text-right">{money(r.postPilotFeePerBedMonth, { cents: true })}</td>
                  <td className="py-1.5 text-right">{money(r.pilotInstallPerBed, { cents: true })}</td>
                  <td className="py-1.5 text-right">{money(r.postPilotInstallPerBed, { cents: true })}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        )}
      </div>
    </Section>
  );
}

function TimelineBody() {
  const { register, formState } = useFormContext<QuoteDraft>();
  return (
      <div className="space-y-5">
        <Grid cols={4}>
          <div>
            <label className="label" htmlFor="golive">Desired go-live date</label>
            <input id="golive" type="date" className="input-field" aria-invalid={formState.errors.implementation?.desiredGoLive ? true : undefined} {...register('implementation.desiredGoLive', { required: 'Required' })} />
          </div>
          <NumberField name="schedule.roiStartDelayMonths" label="ROI start delay" suffix="months" hint="After go-live, before benefits count" min={0} />
          <NumberField name="schedule.rampMonths" label="Time to full ROI" suffix="months" hint="Benefits ramp linearly" min={1} />
          <Controller
            name="schedule.horizonMonths"
            render={({ field }) => (
              <div>
                <label className="label" htmlFor="horizon">Model horizon</label>
                <select id="horizon" className="input-field" value={String(field.value)} onChange={(e) => field.onChange(Number(e.target.value))}>
                  {[12, 24, 36, 48, 60].map((m) => (
                    <option key={m} value={m}>{m} months</option>
                  ))}
                </select>
              </div>
            )}
          />
        </Grid>
        <p className="text-[12px] text-[#8A919C]">Month 1 of the cash flow is the desired go-live month, or an earlier community go-live if one is set. Each community can go live later.</p>
      </div>
  );
}

export function ValuationSection() {
  const d = useDraft();
  return (
    <RoiGroup id="valuation" title="Valuation & margin" summary={dot(`${pct(d.valuation?.capRate)} cap rate`, `${pct(d.valuation?.operatingMargin)} operating margin`, `change of condition noticed after ${d.monthsUntilCocNoticed} mo`)}>
      <Grid cols={3}>
        <PercentField name="valuation.capRate" label="Cap rate" cell="Assumptions!E9" min={0.0001} />
        <PercentField name="valuation.operatingMargin" label="Operating margin" cell="Assumptions!G9" />
        <NumberField name="monthsUntilCocNoticed" label="Months until change of condition noticed" suffix="months" cell="Assumptions!C21" hint="Without Teton" min={0} />
      </Grid>
    </RoiGroup>
  );
}

const METRICS: Array<{ key: keyof CaseMetrics; label: string }> = [
  { key: 'fallReduction', label: 'Fall reduction' },
  { key: 'locGapIdentifiedPerMonth', label: 'LOC gaps identified / mo' },
  { key: 'moveInUplift', label: 'Move-in uplift' },
  { key: 'staffingAlignment', label: 'Staffing alignment' },
  { key: 'techReplacement', label: 'Tech replacement' },
];

export function MetricsSection({ inputs }: SectionProps) {
  const { control, setValue } = useFormContext<QuoteDraft>();
  const customize = useWatch({ control, name: 'customizeCaseMetrics' });
  const roiCase = useWatch({ control, name: 'roiCase' });
  const uniform = inputs ? uniformCaseMetrics(inputs.client, inputs.caseMetrics) : null;
  return (
    <RoiGroup
      id="metrics"
      title="Teton improvement metrics"
      description="How well Teton performs in each case. The selected case drives the proposal; all four feed the comparison."
      summary={(() => {
        const m = (customize ? inputs?.caseMetrics : uniform)?.[roiCase];
        return dot(
          customize ? 'Customized per case' : 'Uniform (workbook default)',
          m && `${CASE_LABEL[roiCase]}: falls −${pct(m.fallReduction, 0)}, move-ins +${pct(m.moveInUplift, 0)}, staffing ${pct(m.staffingAlignment, 0)}, tech ${pct(m.techReplacement, 0)}`,
        );
      })()}
      reset={
        <ResetDefaults onClick={() => setValue('caseMetrics', structuredClone(STANDARD_CASE_METRICS), { shouldDirty: true })} />
      }
    >
      <div className="mb-4">
        <ToggleField
          name="customizeCaseMetrics"
          label="Customize case metrics?"
          hint="Off = the workbook’s uniform values: 10% move-in uplift, 100% tech replacement and staffing derived from the night ratios, for every case."
        />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[640px]">
          <thead>
            <tr className="text-xs text-teton-dark-gray text-left">
              <th className="font-medium py-1.5 pr-3">Case</th>
              {METRICS.map((m) => (
                <th key={m.key} className="font-medium py-1.5 px-1">{m.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {ROI_CASES.map((c) => (
              <tr key={c} className={c === roiCase ? 'bg-teton-pale-purple/60' : ''}>
                <td className="py-1.5 pr-3 font-medium whitespace-nowrap">
                  {CASE_LABEL[c]}
                  {c === roiCase && <span className="badge-purple ml-2">selected</span>}
                </td>
                {METRICS.map((m) => {
                  const locked = !customize && (m.key === 'moveInUplift' || m.key === 'staffingAlignment' || m.key === 'techReplacement');
                  return (
                    <td key={m.key} className="py-1 px-1">
                      {locked ? (
                        <div className="derived" title="Uniform value (customize is off)">{pct(uniform?.[c][m.key] ?? null)}</div>
                      ) : (
                        <Controller
                          control={control}
                          name={`caseMetrics.${c}.${m.key}`}
                          render={({ field }) => (
                            <NumInput value={field.value} onChange={field.onChange} onBlur={field.onBlur} scale={100} suffix="%" aria-label={`${CASE_LABEL[c]} ${m.label}`} min={0} />
                          )}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </RoiGroup>
  );
}

export function ClientSection({ inputs, result }: SectionProps) {
  const exact = exactOf(useMoney());
  const { control } = useFormContext<QuoteDraft>();
  const client = useWatch({ control, name: 'client' });
  const occTotal = result?.kpis.totalOccupiedUnits ?? 0;
  const derivedStaffing = client ? 1 - client.nightResidentToStaffRatio / client.newNightResidentToStaffRatio : null;
  return (
    <>
      <RoiGroup id="revenue" title="Client — revenue" summary={client && dot(`${pct(client.occupancy)} occupancy`, `${exact(client.avgRent)} rent`, `${exact(client.careRevenuePerResident)} care`, `${exact(client.locGapUpliftPerTierStep)} LOC uplift`)}>
        <Grid cols={4}>
          <PercentField name="client.occupancy" label="Occupancy" cell="Assumptions!C29" min={0} max={1} hint="Communities can override" />
          <MoneyField name="client.avgRent" label="Avg rent / resident / mo" cell="Assumptions!C30" min={0} />
          <MoneyField name="client.careRevenuePerResident" label="Care revenue / resident / mo" cell="Assumptions!C31" min={0} />
          <MoneyField name="client.locGapUpliftPerTierStep" label="LOC gap uplift per tier step" suffix="/res/mo" cell="Assumptions!C32" min={0} />
        </Grid>
      </RoiGroup>
      <RoiGroup
        id="movein"
       
        title="Client — move-in impact"
        summary={client && dot(`${pct(client.moveInRatePerMonth)} of occupied move in each month`, `${client.yr1RevenueMonthsPerMoveIn} revenue months per move-in`)}
      >
        <Grid cols={4}>
          <PercentField name="client.moveInRatePerMonth" label="Move-ins per month (% of occupied)" cell="Assumptions!C34" min={0} />
          <NumberField name="client.yr1RevenueMonthsPerMoveIn" label="Yr-1 revenue months per move-in" suffix="months" cell="Assumptions!C35" min={0} />
          <MoneyField
            name="client.avgRevenuePerResidentOverride"
            label="Avg revenue / resident / mo"
            nullable
            placeholder={inputs ? String(inputs.client.avgRent + inputs.client.careRevenuePerResident) : ''}
            hint="Blank = rent + care revenue"
            cell="Assumptions!C36"
            min={0}
          />
        </Grid>
      </RoiGroup>
      <RoiGroup
        id="falls"
       
        title="Client — falls"
        summary={client && dot(`${client.fallsPerResidentYear} per resident / yr`, `${pct(client.pctFallsHospitalization)} hospitalized at ${exact(client.costPerHospitalization)}`, `${pct(client.pctFallsDischarge)} discharged`)}
      >
        <Grid cols={4}>
          <NumberField name="client.fallsPerResidentYear" label="Falls per resident per year" cell="Assumptions!E29" min={0} />
          <PercentField name="client.pctFallsHospitalization" label="% of falls → hospitalization" cell="Assumptions!E31" min={0} max={1} />
          <MoneyField name="client.costPerHospitalization" label="Cost per hospitalization" cell="Assumptions!E33" min={0} />
          <PercentField name="client.pctFallsDischarge" label="% of falls → discharge" cell="Assumptions!E34" min={0} max={1} />
          <NumberField name="client.losIncreaseMonths" label="LOS increase" suffix="months" cell="Assumptions!E35" min={0} />
          <DerivedField
            label="Total falls per year"
            value={client ? count(occTotal * client.fallsPerResidentYear) : '—'}
            formula={`Occupied units (${count(occTotal)}) × falls per resident per year`}
          />
        </Grid>
      </RoiGroup>
      <RoiGroup
        id="staffing"
       
        title="Client — night staffing"
        summary={client && dot(`1 staff : ${client.nightResidentToStaffRatio} residents → 1 : ${client.newNightResidentToStaffRatio}`, `${exact(client.nightHourlyWage)}/hr`, `${client.nightShiftHours}-hr shift`)}
      >
        <Grid cols={4}>
          <NumberField name="client.nightResidentToStaffRatio" label="Residents per staff (night)" cell="Assumptions!G29" min={1} />
          <NumberField name="client.nightShiftHours" label="Night shift hours" suffix="hours" cell="Assumptions!G30" min={0} />
          <MoneyField name="client.nightHourlyWage" label="Hourly wage, night staff" cell="Assumptions!G31" min={0} />
          <NumberField name="client.newNightResidentToStaffRatio" label="New residents per staff ratio" cell="Assumptions!G32" min={1} />
          <MoneyField name="client.supportiveTechSpendPerResident" label="Supportive tech spend / resident / yr" cell="Assumptions!G33" min={0} />
          <DerivedField label="Night staff savings %" value={pct(derivedStaffing)} formula="1 − current ratio ÷ new ratio (used when case metrics aren’t customized)" />
        </Grid>
      </RoiGroup>
    </>
  );
}

export function CfoSection({ inputs }: SectionProps) {
  const exact = exactOf(useMoney());
  const d = useDraft();
  return (
    <RoiGroup
      id="cfo"
      title="CFO inputs"
      summary={dot(
        `${pct(d.cfo?.annualDiscountRate)} discount rate`,
        `${(d.cfo?.portfolioUnitsOverride ?? inputs?.cfo.portfolioUnits ?? 0).toLocaleString('en-US')} portfolio units`,
        d.schedule?.includeReimbursement ? `reimbursement ${exact(d.cfo?.reimbursementPerOccupiedUnitMonth)}/occupied unit` : 'no reimbursement',
      )}
    >
      <Grid cols={3}>
        <PercentField name="cfo.annualDiscountRate" label="Annual discount rate" cell="Assumptions!C40" hint="The customer’s cost of money" min={0} />
        <NumberField
          name="cfo.portfolioUnitsOverride"
          label="Total portfolio units"
          nullable
          placeholder={inputs ? String(inputs.communities.reduce((s, c) => s + c.units, 0)) : ''}
          hint="Blank = units in this deal. Include communities outside the deal for a per-door view."
          cell="Assumptions!C41"
          min={1}
        />
        <MoneyField name="cfo.reimbursementPerOccupiedUnitMonth" label="Reimbursement per occupied unit / mo" cell="Assumptions!C42" min={0} />
        <ToggleField name="schedule.includeReimbursement" label="Include reimbursement" hint="Offsets fees once each site is post-pilot" />
      </Grid>
    </RoiGroup>
  );
}

/**
 * One collapsible group inside ROI Assumptions. Opening one (a link, a failed check) opens ROI Assumptions too.
 * (Departments impacted and ROI type sit on the ROI components in ROI Setup, not here.)
 */
function RoiGroup({ id, title, description, summary, reset, children }: { id: string; title: string; description?: string; summary?: React.ReactNode; reset?: React.ReactNode; children: React.ReactNode }) {
  const { isOpen, setOpen } = useSections();
  const readOnly = useContext(ReadOnlyContext);
  const open = isOpen(id);
  useEffect(() => {
    if (open) setOpen('roiassumptions', true);
  }, [open, setOpen]);
  return (
    <div id={id} data-group={id} data-subgroup data-title={title} className={`scroll-mt-4 rounded-[12px] border bg-white transition-colors duration-300 ${open ? 'border-[#D6DEEC]' : 'border-[#ECE8DF]'}`}>
      <button type="button" className="w-full flex items-start gap-3 px-3.5 sm:px-4 py-3 text-left group" aria-expanded={open} aria-controls={`${id}-body`} onClick={() => setOpen(id, !open)}>
        <svg className={`w-3.5 h-3.5 mt-[3px] flex-shrink-0 text-[#8A919C] transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
          <path fillRule="evenodd" d="M7.2 4.2a.75.75 0 011.06 0l5.25 5.25a.75.75 0 010 1.06l-5.25 5.25a.75.75 0 11-1.06-1.06L11.92 10 7.2 5.28a.75.75 0 010-1.06z" clipRule="evenodd" />
        </svg>
        <span className="flex-1 min-w-0 flex flex-col lg:flex-row lg:items-start gap-x-4 gap-y-1.5">
          <span className="flex-1 min-w-0">
            <span className="block text-[14px] font-semibold text-teton-ink">{title}</span>
            {(open ? description : summary) && <span className="block text-[12.5px] text-[#6B7380] mt-0.5">{open ? description : summary}</span>}
          </span>
        </span>
      </button>
      <Collapse open={open} id={`${id}-body`}>
        {readOnly ? (
          <fieldset disabled className="px-3.5 sm:px-4 pb-4 pt-1 min-w-0 border-t border-[#F1EEE8]">
            {children}
          </fieldset>
        ) : (
          <div className="px-3.5 sm:px-4 pb-4 pt-4 border-t border-[#F1EEE8]">
            {reset && <div className="-mt-1 mb-3">{reset}</div>}
            {children}
          </div>
        )}
      </Collapse>
    </div>
  );
}

/** ROI Assumptions: the numbers behind each benefit, in groups. */
export function RoiAssumptionsSection(props: SectionProps) {
  const d = useDraft();
  return (
    <Section
      id="roiassumptions"
      title="ROI Assumptions"
      description="The numbers behind each benefit."
      summary={dot('7 groups', `${pct(d.valuation?.capRate)} cap rate`, d.client && `${pct(d.client.occupancy)} occupancy`, d.client && `${d.client.fallsPerResidentYear} falls / resident / yr`)}
      interactive
      aside={d.communities?.length ? <RoiPreviewButton book={props.book} /> : undefined}
    >
      <div className="space-y-2.5">
        <ValuationSection />
        <MetricsSection {...props} />
        <ClientSection {...props} />
        <CfoSection {...props} />
      </div>
    </Section>
  );
}
