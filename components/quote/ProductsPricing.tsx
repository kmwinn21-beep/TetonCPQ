'use client';

/**
 * Products & Pricing: the rep answers two questions (how the customer buys, and which core products they get) and the
 * price book items follow, each with its list and deal price; below them only the settings those items need.
 * Implementation is always included and can be credited, not removed. Choices write the draft fields the pricing
 * engine reads (lib/quote/products).
 */
import { pilotOf } from '@/lib/pricing/pilot';
import { useContext, useEffect, useMemo, useState } from 'react';
import { Controller, useFormContext, useWatch } from 'react-hook-form';
import { POLICY, SKU, purchaseSold, type PriceBook } from '@/lib/pricing/catalog';
import { clawbackOn, creditSplits, installCreditPhases, monitors, scopeOf, sensorCreditPhases, sensorCreditPctOf, type DraftCommunity, type QuoteDraft } from '@/lib/quote/draft';
import { sharedResidents } from '@/lib/quote/roomTypes';
import { applyChoices, applyKit, changeNote, choicesOf, clearSensors, commonAreaOffered, dealProducts, hasImplementation, hasSensors, KITS, sensorCounts, visibleSettings, type Choices, type DealProduct, type Structure } from '@/lib/quote/products';
import { activeItems, itemQty } from '@/lib/pricing/items';
import { COUNT_LABEL, type CountBasis } from '@/lib/pricing/catalog';
import { BUILTIN_CORES, CONVERTIBLE, isRemoved, lineupOf, offeredFor, removedRoles, ROLE_BY_SKU, sameLineup, SIDES, type ItemSpec, type Lineup } from '@/lib/pricing/lineup';
import { Collapse, DerivedField, ReadOnlyContext } from '@/components/form/fields';
import { NumInput } from '@/components/form/NumInput';
import { SegGroup } from '@/components/form/SegGroup';
import { usePriceBookLineup } from './LineupContext';
import { ItemIcon } from '@/components/catalog/ItemIcon';
import { PilotCredit, Seg, Switch, SwitchButton, type FieldName } from './sections';
import { useMoney, type Money } from '@/components/money';

/** An amount as typed (up to 2 decimals) in the deal's money, or a dash. */
const exactOf = (m: Money) => (n: number | null | undefined) => (n == null || !Number.isFinite(Number(n)) ? '—' : m(Number(n), { cents: 'upto' }));
const eyebrow = 'text-[10.5px] font-semibold uppercase tracking-[.14em] text-[#8A919C]';

/** Totals across the communities (for "Applies to"). */
function counts(d: QuoteDraft) {
  const ecallOn = d.commercial.ecall !== 'none';
  const cs = d.communities ?? [];
  const sum = (f: (c: DraftCommunity) => number) => cs.reduce((s, c) => s + (Number(f(c)) || 0), 0);
  return {
    communities: cs.length,
    monitored: sum((c) => scopeOf(c, ecallOn).monitored),
    monitoredEcall: sum((c) => scopeOf(c, ecallOn).monitoredEcall),
    // Residents sharing a room (one Edge unit and base package per room; installation is per bed).
    shared: sum((c) => sharedResidents(c, ecallOn).monitored),
    sharedEcall: sum((c) => sharedResidents(c, ecallOn).monitoredEcall),
    ecall: sum((c) => scopeOf(c, ecallOn).ecall),
    ecallOnly: sum((c) => scopeOf(c, ecallOn).ecallOnly),
    snf: sum((c) => (scopeOf(c, ecallOn).monitoredByCare.snf)),
    sensors: sum((c) => Number(c.additionalSensors)),
    commonArea: sum((c) => Number(c.commonAreaSensors)),
    pilotBeds: sum((c) => (c.pilot ? c.pilotUnits ?? scopeOf(c, ecallOn).monitored : 0)),
    pilotSensors: sum((c) => (c.pilot && monitors(c) ? Number(c.additionalSensors) : 0)),
    rooms: sum((c) => scopeOf(c, ecallOn).priced),
  };
}

/** The purchase sensors' conversion credit: the same as the base package's, or an amount of their own. */
function SensorConversionCredit({ base }: { base: number }) {
  const exact = exactOf(useMoney());
  const { control, setValue } = useFormContext<QuoteDraft>();
  const v = useWatch({ control, name: 'commercial.capex.sensorConversionCredit' }) as number | null | undefined;
  const same = v == null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SegGroup label="Sensor conversion credit" className="inline-flex rounded-lg bg-teton-off-white p-0.5">
        {([['same', `Same as base package${base ? ` (${exact(base)})` : ''}`], ['own', 'Its own']] as const).map(([key, text]) => {
          const on = (key === 'same') === same;
          return (
            <button
              key={key}
              type="button"
              role="radio"
              aria-checked={on}
              onClick={() => setValue('commercial.capex.sensorConversionCredit', key === 'same' ? null : base, { shouldDirty: true })}
              className={`px-3 py-1.5 sm:px-2.5 sm:py-1 text-[13px] rounded-md whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none ${on ? 'text-white font-medium' : 'text-teton-dark-gray hover:bg-white/70'}`}
            >
              {text}
            </button>
          );
        })}
      </SegGroup>
      {!same && <Price name="commercial.capex.sensorConversionCredit" label="Conversion credit per additional sensor" placeholder="0" />}
    </div>
  );
}

/** A price on a line or a setting: "$ [ 99 ]". */
function Price({ name, nullable, placeholder, suffix, label, list, pill = true }: { name: FieldName; nullable?: boolean; placeholder?: string; suffix?: string; label: string; list?: number | null; pill?: boolean }) {
  const money = useMoney();
  const exact = exactOf(money);
  const { control } = useFormContext<QuoteDraft>();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const v = field.value as number | null | undefined;
        const off = list != null && v != null && Math.abs(Number(v) - list) > 1e-9;
        return (
          <div className="flex items-center gap-2 min-w-0">
            <NumInput
              value={v}
              onChange={field.onChange}
              onBlur={field.onBlur}
              {...money.affix(suffix)}
              nullable={nullable}
              placeholder={placeholder}
              min={0}
              invalid={!!fieldState.error}
              aria-label={label}
              className={`${pill ? 'w-[118px]' : 'w-[112px]'} flex-shrink-0 ${off ? '' : '[&_input]:border-dashed'}`}
            />
            {off && pill && (
              <span className="hidden xl:inline-flex h-[22px] items-center px-2 rounded-[7px] bg-[#FBF0D9] text-[#9A6512] text-[11px] font-semibold whitespace-nowrap" title={`List ${exact(list)}`}>
                {Number(v) < list! ? '−' : '+'}
                {exact(Math.abs(Number(v) - list!))}
              </span>
            )}
          </div>
        );
      }}
    />
  );
}

interface Line {
  key: string;
  sku: string;
  name: string;
  unit: string;
  once: boolean;
  list: number | null;
  field?: FieldName;
  nullable?: boolean;
  placeholder?: string;
  suffix?: string;
  applies: string;
  /** Implementation: always included (credit it, don't remove it). */
  locked?: boolean;
  /** Shown instead of a price input. */
  text?: string;
  /** Additional sensors: set by the communities' counts; removed from the ⋯ menu. */
  sensors?: boolean;
  /** The Teton One + E-Call bundle: its price is the subscription + E-Call less the bundle saving. */
  bundle?: 'ble' | 'inovonics';
  /** The SKU reps see, when it isn't in the price book passed in (generic items carry their own). */
  code?: string;
  /** Items added in the price book: their details (pilot rule, default pilot price or credit). */
  spec?: ItemSpec;
}

/** The price book items on the deal, from the products (and structure) and the communities' counts. */
function linesOf(d: QuoteDraft, ps: DealProduct[], book: PriceBook): Line[] {
  const k = d.commercial;
  const n = counts(d);
  const L = (sku: string) => book[sku];
  const name = (sku: string, fb: string) => L(sku)?.name ?? fb;
  const list = (sku: string) => L(sku)?.list ?? null;
  const any = n.communities > 0;
  const beds = (x: number) => (any ? `${x.toLocaleString('en-US')} beds` : 'all beds');
  // Per room (Edge unit) when residents share rooms; per bed otherwise.
  const roomsOf = (x: number, shared: number) => (shared > 0 ? `${(x - shared).toLocaleString('en-US')} rooms` : beds(x));
  const opexSide = d.presentation !== 'capex';
  const capexSide = d.presentation !== 'opex';
  const sub = ps.includes('subscription');
  const cx = ps.includes('capex');
  const ec = ps.includes('ecall');
  const ino = k.ecall === 'inovonics';
  const perRoom = k.ecallBilling !== 'device';
  // Beds with monitoring but no E-Call, and E-Call without monitoring (shown only when the communities have some).
  const monOnly = Math.max(0, n.monitored - n.monitoredEcall);
  // Items the deal's line-up takes away aren't on the deal (they're free): their lines are left out.
  const removed = removedRoles(d.lineup);
  const out: Line[] = [];
  const ecallLine = (applies: string): Line => {
    const sku = ino ? SKU.ecallInovonics : SKU.ecallBle;
    return { key: 'ecall', sku, name: name(sku, ino ? 'E-Call (Inovonics)' : 'E-Call (Bluetooth)'), unit: `per ${perRoom ? 'room' : 'device'} / month`, once: false, list: list(sku), field: 'commercial.ecallRate', suffix: perRoom ? '/room' : '/dev', applies };
  };
  const subLine = (applies: string): Line => ({ key: 'sub', sku: SKU.platform, name: name(SKU.platform, 'Teton subscription'), unit: 'per bed / month', once: false, list: list(SKU.platform), field: 'commercial.platformRate', suffix: '/bed', applies });

  if (opexSide) {
    // The bundle (unless the line-up turns it off: then the subscription and E-Call are billed separately).
    const bundleOn = !isRemoved(removed, 'bundle', ino ? SKU.bundleInovonics : SKU.bundleBle);
    if (sub && ec && bundleOn) {
      const sku = ino ? SKU.bundleInovonics : SKU.bundleBle;
      out.push({ key: 'bundle', sku, name: name(sku, ino ? 'Teton One + E-Call (Inovonics)' : 'Teton One + E-Call (Bluetooth)'), unit: 'per bed / month', once: false, list: list(sku), applies: beds(any ? n.monitoredEcall : 0), bundle: ino ? 'inovonics' : 'ble' });
      if (any && monOnly > 0) out.push(subLine(`${beds(monOnly)} without E-Call`));
      if (any && n.ecallOnly > 0) out.push(ecallLine(`${beds(n.ecallOnly)} without monitoring`));
    } else if (sub) {
      // Skilled nursing beds are billed on their own line (at the SNF rate), so the subscription covers the rest.
      const snfOwn = ps.includes('snf') && k.snfRate != null && n.snf > 0 && Math.min(k.snfRate, k.platformRate) < k.platformRate;
      out.push(subLine(snfOwn ? `${beds(Math.max(0, n.monitored - n.snf))} not skilled nursing` : beds(n.monitored)));
      if (ec) out.push(ecallLine(beds(n.ecall)));
    } else if (ec && !cx) out.push(ecallLine(beds(n.ecall)));
    if (ps.includes('snf')) out.push({ key: 'snf', sku: SKU.snf, name: name(SKU.snf, 'Skilled nursing'), unit: 'per bed / month', once: false, list: list(SKU.snf), field: 'commercial.snfRate', nullable: true, placeholder: String(k.platformRate), suffix: '/bed', applies: beds(n.snf) });
  }
  if (capexSide) {
    const up = k.capex?.softwareBilling === 'upfront';
    if (cx && ec) {
      const sku = ino ? SKU.capexBaseInovonics : SKU.capexBaseBle;
      out.push({ key: 'capexEc', sku, name: name(sku, 'Base package + E-Call'), unit: 'per bed, one-time · installed', once: true, list: list(sku), field: ino ? 'commercial.capex.inovonicsBasePrice' : 'commercial.capex.bleBasePrice', applies: any ? roomsOf(n.monitoredEcall, n.sharedEcall) : beds(0) });
    }
    if (cx && (!ec || (any && monOnly > 0))) out.push({ key: 'capex', sku: SKU.capexBase, name: name(SKU.capexBase, 'Base package'), unit: 'per bed, one-time · edge unit + sensor, installed', once: true, list: list(SKU.capexBase), field: 'commercial.capex.basePrice', applies: ec ? `${roomsOf(monOnly, n.shared - n.sharedEcall)} without E-Call` : roomsOf(n.monitored, n.shared) });
    if (ec && (!cx || (any && n.ecallOnly > 0))) {
      const takeover = ino && k.capex?.ecallExisting === true;
      const sku = takeover ? SKU.capexEcallTakeover : ino ? SKU.capexEcallInstallInovonics : SKU.capexEcallInstallBle;
      const applies = cx ? `${beds(n.ecallOnly)} without monitoring` : beds(n.ecallOnly);
      out.push({ key: 'capexEo', sku, name: name(sku, takeover ? 'Inovonics takeover' : 'E-Call installation'), unit: takeover ? 'per room, one-time · existing system' : 'per bed, one-time · installed', once: true, list: list(sku), field: takeover ? 'commercial.capex.ecallTakeover' : ino ? 'commercial.capex.ecallInstallInovonics' : 'commercial.capex.ecallInstallBle', applies });
      const swSku = up ? SKU.capexEcallSoftwareUpfront : SKU.capexEcallSoftware;
      out.push({ key: 'capexEoSw', sku: swSku, name: name(swSku, 'E-Call software'), unit: up ? 'per bed, upfront (4 years)' : 'per bed / month', once: up, list: list(swSku), field: up ? 'commercial.capex.ecallSoftwareUpfront' : 'commercial.capex.ecallSoftware', suffix: up ? undefined : '/bed', applies });
    }
    if (cx) {
      const sku = up ? SKU.capexSoftwareUpfront : SKU.capexSoftware;
      out.push({ key: 'capexsw', sku, name: name(sku, 'Software & services'), unit: `${up ? 'per bed, upfront (4 years)' : 'per bed / month'}${ec ? ' · covers E-Call' : ''}`, once: up, list: list(sku), field: up ? 'commercial.capex.softwareUpfront' : 'commercial.capex.softwareRate', suffix: up ? undefined : '/bed', applies: beds(n.monitored) });
    }
    if (ec) {
      const sku = ino ? SKU.capexInovonicsRenewal : SKU.capexBleRenewal;
      out.push({ key: 'renewal', sku, name: name(sku, 'E-Call renewal'), unit: `per bed, every ${ino ? 3 : 4} years`, once: true, list: list(sku), field: ino ? 'commercial.capex.inovonicsRenewal' : 'commercial.capex.bleRenewal', applies: beds(n.ecall) });
    }
  }
  if (hasImplementation(ps)) {
    if (sub) out.push({ key: 'impl', sku: SKU.install, name: name(SKU.install, 'Installation & implementation'), unit: 'per bed, one-time', once: true, list: list(SKU.install), field: 'commercial.installRate', applies: beds(n.monitored), locked: true });
    else if (ec && opexSide && !cx) out.push({ key: 'impl', sku: SKU.install, name: 'E-Call installation & implementation', unit: 'per bed with E-Call only, one-time', once: true, list: null, field: 'commercial.ecallInstallRate', nullable: true, placeholder: '0', applies: beds(n.ecallOnly), locked: true });
    else out.push({ key: 'impl', sku: SKU.install, name: name(SKU.install, 'Installation & implementation'), unit: 'equipment purchase', once: true, list: null, applies: '', locked: true, text: 'Included in the base package' });
  }
  if (opexSide && ps.includes('commonArea')) {
    out.push({ key: 'ca2', sku: SKU.commonAreaMonthly, name: name(SKU.commonAreaMonthly, 'Common area sensor'), unit: 'per sensor / month', once: false, list: list(SKU.commonAreaMonthly), field: 'commercial.commonArea.monthly', suffix: '/mo', applies: `${n.commonArea} sensors` });
    out.push({ key: 'ca1', sku: SKU.commonAreaSetup, name: name(SKU.commonAreaSetup, 'Common area setup'), unit: 'per sensor, one-time', once: true, list: list(SKU.commonAreaSetup), field: 'commercial.commonArea.setup', applies: `${n.commonArea} sensors` });
  }
  // Additional sensors follow how the deal is sold: the subscription SKU, the purchase SKU, or a row for each.
  if (hasSensors(d)) {
    const both = opexSide && capexSide;
    const applies = `${n.sensors} ${n.sensors === 1 ? 'sensor' : 'sensors'}`;
    if (opexSide) out.push({ key: 'sensor', sku: SKU.sensor, name: both ? 'Additional sensor · subscription' : name(SKU.sensor, 'Additional sensor'), unit: `per sensor, one-time${both ? ' · OpEx' : ''}`, once: true, list: list(SKU.sensor), field: 'commercial.sensorPrice', applies, sensors: true });
    if (capexSide) out.push({ key: 'sensorCx', sku: SKU.capexSensor, name: both ? 'Additional sensor · purchase' : name(SKU.capexSensor, 'Additional sensor'), unit: `per sensor, one-time${both ? ' · CapEx' : ''}`, once: true, list: list(SKU.capexSensor), field: 'commercial.capex.sensorPrice', applies, sensors: true });
  }
  // Items priced generically (added in the price book): quantity from the communities × the deal price.
  const both = opexSide && capexSide;
  for (const it of activeItems(d)) {
    const qty = (d.communities ?? []).reduce((t, c) => t + itemQty(c, k.ecall !== 'none', it.spec.counted), 0);
    const every = it.spec.billing === 'years' ? `, every ${it.spec.everyYears ?? 1} ${(it.spec.everyYears ?? 1) === 1 ? 'year' : 'years'}` : it.spec.billing === 'once' ? ', one-time' : ' / month';
    out.push({
      key: `item:${it.side}:${it.sku}`,
      sku: it.sku,
      name: both ? `${it.spec.name} · ${it.side === 'capex' ? 'purchase' : 'subscription'}` : it.spec.name,
      unit: `${COUNT_LABEL[it.spec.counted]}${every}`,
      once: it.spec.billing !== 'monthly',
      list: it.spec.list,
      field: `commercial.items.${it.sku}` as FieldName,
      nullable: true,
      placeholder: String(it.spec.list),
      applies: any ? `${qty.toLocaleString('en-US')} ${UNIT_WORD[it.spec.counted][qty === 1 ? 0 : 1]}` : '',
      code: it.spec.code,
      spec: it.spec,
    });
  }
  if (!removed.size) return out;
  return out.filter((l) => {
    if (l.key === 'impl') return l.field === 'commercial.installRate' ? !isRemoved(removed, 'install') : l.field === 'commercial.ecallInstallRate' ? !isRemoved(removed, 'ecallInstall') : true;
    if (l.key.startsWith('item:')) return true; // generic: priced by its own details, not a built-in role
    const r = ROLE_BY_SKU[l.sku];
    return !r || !isRemoved(removed, r, l.sku);
  });
}

/** What a generic item's quantity counts, for "Applies to". */
const UNIT_WORD: Record<CountBasis, [string, string]> = { monitoredBeds: ['bed', 'beds'], ecallBeds: ['bed', 'beds'], ecallOnlyBeds: ['bed', 'beds'], monitoredEcallBeds: ['bed', 'beds'], snfBeds: ['bed', 'beds'], rooms: ['room', 'rooms'], commonAreaSensors: ['sensor', 'sensors'], additionalSensors: ['sensor', 'sensors'], perCommunity: ['community', 'communities'] };

/** The bundle's deal price: subscription + E-Call less the bundle saving. Editing it changes the saving. */
function BundlePrice({ sys, list, label }: { sys: 'ble' | 'inovonics'; list: number | null; label: string }) {
  const money = useMoney();
  const { control, setValue } = useFormContext<QuoteDraft>();
  const k = useWatch({ control, name: 'commercial' }) as QuoteDraft['commercial'];
  const parts = (Number(k.platformRate) || 0) + (Number(k.ecallRate) || 0);
  const disc = Math.max(0, Number(k.bundleDiscount?.[sys]) || 0);
  const v = Math.round((parts - disc) * 100) / 100;
  const off = list != null && Math.abs(v - list) > 1e-9;
  return (
    <NumInput
      value={v}
      onChange={(x) => {
        const next = Math.max(0, Math.round((parts - (Number(x) || 0)) * 100) / 100);
        setValue(`commercial.bundleDiscount.${sys}` as FieldName, next as never, { shouldDirty: true });
      }}
      {...money.affix('/bed')}
      min={0}
      max={parts}
      aria-label={label}
      className={`w-[112px] flex-shrink-0 ${off ? '' : '[&_input]:border-dashed'}`}
    />
  );
}

const STRUCTURES: Array<[Structure, string]> = [
  ['subscription', 'Subscription'],
  ['capex', 'Equipment purchase'],
  ['both', 'Both'],
];

/** The two questions: how they buy, and what they're getting (plus options). */
function BuildPanel({ c, onChange, disabled, lineup, extra, onExtra, purchase = true }: { c: Choices; onChange: (next: Choices) => void; disabled: boolean; lineup: Lineup; extra: string[]; onExtra: (ids: string[]) => void; /** The deal's market sells equipment purchase. */ purchase?: boolean }) {
  // Core products added in the price book: cards (or option chips) of their own, picked per deal.
  const customs = lineup.cores.filter((x) => !BUILTIN_CORES.includes(x.id as never));
  const notOffered = (id: string) => !offeredFor(lineup, id, c.structure);
  const flip = (id: string) => onExtra(extra.includes(id) ? extra.filter((x) => x !== id) : [...extra, id]);
  const caOk = commonAreaOffered(c.structure, lineup);
  // Names and notes come from the line-up (admins can rename them in the price book).
  const core = (id: string, name: string, note: string) => {
    const x = lineup.cores.find((y) => y.id === id);
    return { name: x?.name || name, note: x?.note || note };
  };
  const mon = core('monitoring', 'Resident monitoring', 'Teton sensors in resident rooms');
  const ec = core('ecall', 'E-Call', 'Pendants and pull-cords');
  const ca = core('commonArea', 'Common area sensors', 'Dining, halls, lounges; count per community');
  const card = (on: boolean, off = false) =>
    `relative w-full rounded-[12px] border-[1.5px] px-3 py-2.5 text-left transition-colors duration-200 ${off ? 'border-[#ECE8DF] bg-[#FBFAF7] cursor-not-allowed' : on ? 'border-[#3F8CEA] bg-[#F3F8FE]' : 'border-[#E4E0D6] bg-white hover:bg-[#FBFAF7]'}`;
  const tick = (on: boolean) => (
    <span aria-hidden="true" className={`absolute top-2.5 right-2.5 w-[18px] h-[18px] rounded-[5px] border-[1.5px] grid place-items-center text-[11px] text-white transition-colors duration-200 ${on ? 'bg-[#3F8CEA] border-[#3F8CEA]' : 'border-[#C9C4BA] bg-white'}`}>
      {on ? '✓' : ''}
    </span>
  );
  return (
    <div className="px-4 py-3.5 border-b border-[#ECE8DF]">
      <p className={`${eyebrow} mb-2`}>1 · How do they buy?</p>
      <SegGroup label="How do they buy?" className="inline-flex max-w-full rounded-[11px] bg-[#F1EEE8] p-[3px] gap-0.5" thumbClass="bg-white">
        {STRUCTURES.filter(([v]) => purchase || v === 'subscription').map(([v, t]) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={c.structure === v}
            disabled={disabled}
            onClick={() => c.structure !== v && onChange({ ...c, structure: v })}
            className={`h-9 sm:h-8 px-3 sm:px-3.5 rounded-[8px] text-[12.5px] whitespace-nowrap transition-colors duration-200 ${c.structure === v ? 'font-semibold text-teton-ink' : 'text-[#4E5562] hover:text-teton-ink'}`}
          >
            {t}
          </button>
        ))}
      </SegGroup>
      {!purchase && <p className="mt-1.5 text-[12px] text-[#6B7380]">Equipment purchase isn’t sold in this deal’s market (price book).</p>}
      <p className={`${eyebrow} mt-4 mb-2`}>2 · What are they getting?</p>
      <div className="grid gap-2.5 sm:grid-cols-3">
        <button type="button" role="checkbox" aria-checked={c.monitoring} disabled={disabled} onClick={() => onChange({ ...c, monitoring: !c.monitoring })} className={card(c.monitoring)}>
          {tick(c.monitoring)}
          <b className="block pr-6 text-[13px]">{mon.name}</b>
          <small className="mt-0.5 block text-[11.5px] leading-snug text-[#6B7380]">{mon.note}</small>
        </button>
        <div className={card(c.ecall !== 'none')}>
          <button type="button" role="checkbox" aria-checked={c.ecall !== 'none'} disabled={disabled} onClick={() => onChange({ ...c, ecall: c.ecall === 'none' ? 'ble' : 'none' })} className="absolute inset-0 rounded-[12px]" aria-label={ec.name} />
          {tick(c.ecall !== 'none')}
          <b className="pointer-events-none relative block pr-6 text-[13px]">{ec.name}</b>
          <small className="pointer-events-none relative mt-0.5 block text-[11.5px] leading-snug text-[#6B7380]">{ec.note}</small>
          <Collapse open={c.ecall !== 'none'}>
            <SegGroup label="E-Call system" className="relative mt-2 inline-flex rounded-[9px] bg-white p-[2px] shadow-[0_0_0_1px_#D3D6DA]" thumbClass="bg-teton-ink">
              {(
                [
                  ['ble', 'Bluetooth'],
                  ['inovonics', 'Inovonics'],
                ] as const
              ).map(([v, t]) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={c.ecall === v}
                  disabled={disabled}
                  onClick={() => c.ecall !== v && onChange({ ...c, ecall: v })}
                  className={`h-8 sm:h-7 px-2.5 rounded-[7px] text-[12px] transition-colors duration-200 ${c.ecall === v ? 'font-semibold text-white' : 'text-[#4E5562]'}`}
                >
                  {t}
                </button>
              ))}
            </SegGroup>
          </Collapse>
        </div>
        <button
          type="button"
          role="checkbox"
          aria-checked={caOk && c.commonArea}
          aria-disabled={!caOk}
          disabled={disabled || !caOk}
          onClick={() => onChange({ ...c, commonArea: !c.commonArea })}
          className={card(caOk && c.commonArea, !caOk)}
          title={caOk ? undefined : 'Not offered on equipment purchase'}
        >
          {tick(caOk && c.commonArea)}
          <b className={`block pr-6 text-[13px] ${caOk ? '' : 'text-[#9AA0A8]'}`}>{ca.name}</b>
          <small className="mt-0.5 block text-[11.5px] leading-snug text-[#6B7380]">{caOk ? ca.note : 'Not offered on equipment purchase'}</small>
        </button>
        {customs
          .filter((x) => x.kind === 'core')
          .map((x) => {
            const off = notOffered(x.id);
            const on = !off && extra.includes(x.id);
            return (
              <button key={x.id} type="button" role="checkbox" aria-checked={on} aria-disabled={off} disabled={disabled || off} onClick={() => flip(x.id)} className={card(on, off)} title={off ? `Not offered with ${c.structure === 'capex' ? 'equipment purchase' : 'the subscription'}` : undefined}>
                {tick(on)}
                <b className={`block pr-6 text-[13px] ${off ? 'text-[#9AA0A8]' : ''}`}>{x.name}</b>
                <small className="mt-0.5 block text-[11.5px] leading-snug text-[#6B7380]">{off ? `Not offered with ${c.structure === 'capex' ? 'equipment purchase' : 'the subscription'}` : x.note}</small>
              </button>
            );
          })}
      </div>
      {customs.some((x) => x.kind === 'option' && !notOffered(x.id)) && (
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className={`${eyebrow} mr-1`}>Options</span>
        {customs
          .filter((x) => x.kind === 'option' && !notOffered(x.id))
          .map((x) => {
            const on = extra.includes(x.id);
            return (
              <button key={x.id} type="button" aria-pressed={on} disabled={disabled} onClick={() => flip(x.id)} title={x.note || undefined} className={`h-8 rounded-full px-3 text-[12px] transition-colors duration-200 ${on ? 'border border-teton-ink bg-teton-ink text-white' : 'border border-dashed border-[#C9C4BA] text-[#4E5562] hover:bg-[#FBFAF7]'}`}>
                {on ? `✓ ${x.name}` : `+ ${x.name}`}
              </button>
            );
          })}
      </div>
      )}
    </div>
  );
}

export function ProductsPricing({ book }: { book: PriceBook }) {
  const exact = exactOf(useMoney());
  const money = useMoney();
  const { control, getValues, setValue } = useFormContext<QuoteDraft>();
  const d = useWatch({ control }) as QuoteDraft;
  const readOnly = useContext(ReadOnlyContext);
  const ps = useMemo(() => dealProducts(d), [d]);
  const choices = useMemo(() => choicesOf(d), [d]);
  // The deal prices with its own copy of the line-up; the price book's may have changed since.
  const dealLineup = lineupOf(d);
  const current = usePriceBookLineup();
  const outdated = current.version > dealLineup.version && !sameLineup(current, dealLineup);
  const vis = visibleSettings(ps, d.presentation);
  const lines = linesOf(d, ps, book);
  const [implOpen, setImplOpen] = useState(false);
  // The additional-sensor rows open the same way: their own credit at pilot sites.
  const [sensorOpen, setSensorOpen] = useState<Record<string, boolean>>({});
  const sensorPct = sensorCreditPctOf(d.commercial);
  // The pilot credits in two parts: during the pilot, and (with a separate after-pilot credit) on the charge billed
  // when the pilot converts.
  const instPh = installCreditPhases(d.commercial);
  const senPh = sensorCreditPhases(d.commercial);
  const ph = (p: { pilot: number; after: number | null }) => `${Math.round(p.pilot * 100)}%${p.after != null ? ` → ${Math.round(p.after * 100)}%` : ''}`;
  const cx = d.commercial.capex ?? ({} as NonNullable<QuoteDraft['commercial']['capex']>);
  const convBase = Math.max(0, Number(cx.conversionCredit) || 0);
  const convSensor = cx.sensorConversionCredit == null ? convBase : Math.max(0, Number(cx.sensorConversionCredit) || 0);
  const [err, setErr] = useState<string | null>(null);
  const k = d.commercial;
  const n = counts(d);
  const pilot = !!d.schedule?.withPilot;
  // The table's columns: a Pilot column joins when the deal has a pilot.
  const cols = pilot ? 'md:grid-cols-[28px_minmax(0,2fr)_78px_62px_124px_132px_minmax(76px,.8fr)_26px]' : 'md:grid-cols-[28px_minmax(0,2fr)_78px_62px_124px_minmax(76px,.8fr)_26px]';
  const pinfo = (sku: string, generic = false) => pilotOf(book[sku] ?? { sku, pricingModel: 'per_bed_month', generic });
  const pilotMonths = Math.max(0, Number(d.schedule?.pilotLengthMonths) || 0);

  /** Write a changed draft back to the form (only the parts products touch). */
  const write = (next: QuoteDraft) => {
    const cur = getValues();
    const o = { shouldDirty: true } as const;
    if (JSON.stringify(cur.products) !== JSON.stringify(next.products)) setValue('products', next.products, o);
    if (cur.presentation !== next.presentation) setValue('presentation', next.presentation, o);
    if (JSON.stringify(cur.commercial) !== JSON.stringify(next.commercial)) setValue('commercial', next.commercial, o);
    if (JSON.stringify(cur.schedule) !== JSON.stringify(next.schedule)) setValue('schedule', next.schedule, o);
    if (JSON.stringify(cur.communities) !== JSON.stringify(next.communities)) setValue('communities', next.communities, o);
    if (JSON.stringify(cur.lineup ?? null) !== JSON.stringify(next.lineup ?? null)) setValue('lineup', next.lineup, o);
    if (JSON.stringify(cur.extraCores ?? null) !== JSON.stringify(next.extraCores ?? null)) setValue('extraCores', next.extraCores, o);
  };
  const [ask, setAsk] = useState<null | 'sensors'>(null);
  const [toast, setToast] = useState<{ text: string; undo: QuoteDraft } | null>(null);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 12000);
    return () => clearTimeout(t);
  }, [toast]);
  /** Apply new choices; say what changed, with Undo. */
  const choose = (next: Choices) => {
    const before = getValues();
    const a = choicesOf(before);
    write(applyChoices(before, next, book));
    setErr(null);
    const note = changeNote(a, next, book, lineupOf(before));
    setToast(note ? { text: note, undo: before } : null);
  };

  // The concealed finish: an upgrade of the installation (cables behind the wall or above the ceiling), quoted as a
  // range per room after the site survey. Outside the equipment price and the ROI, as before.
  const fin = k.finish ?? { concealed: false, low: 0, high: 0, credit: 0 };
  const finishUpgrade = (
    <div className="px-4 md:pl-[58px] py-2.5 border-b border-[#F1EEE7] bg-[#FCFBF8]">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <SwitchButton label="Upgrade to concealed finish" on={choices.finish} disabled={readOnly} onChange={(on) => choose({ ...choices, finish: on })} />
        <span className="min-w-0 flex-1">
          <b className="block text-[12.5px] font-semibold">Upgrade to concealed finish</b>
          <small className="block text-[11.5px] leading-snug text-[#8A919C]">Cables behind the wall or above the ceiling, no raceway · quoted per room after the site survey</small>
        </span>
        {choices.finish && <span className="max-sm:basis-full max-sm:pl-[48px] text-[12.5px] font-semibold tabular-nums whitespace-nowrap">{exact(fin.low)}–{exact(fin.high)} / room</span>}
      </div>
      <Collapse open={choices.finish}>
        <div className="mt-2.5 grid gap-x-4 gap-y-2.5 sm:grid-cols-3">
          <label className="block">
            <span className="block mb-1 text-[11.5px] font-semibold text-[#4E5562]">Low / room</span>
            <Price name="commercial.finish.low" label="Concealed finish low per room" list={book[SKU.finishConcealedLow]?.list ?? null} pill={false} />
          </label>
          <label className="block">
            <span className="block mb-1 text-[11.5px] font-semibold text-[#4E5562]">High / room</span>
            <Price name="commercial.finish.high" label="Concealed finish high per room" list={book[SKU.finishConcealedHigh]?.list ?? null} pill={false} />
          </label>
          <label className="block">
            <span className="block mb-1 text-[11.5px] font-semibold text-[#4E5562]">Standard install credit / room</span>
            <Price name="commercial.finish.credit" label="Standard credit per room" list={book[SKU.finishStandardCredit]?.list ?? null} pill={false} />
          </label>
        </div>
        <p className="mt-2 text-[12px] text-[#6B7380]">
          Add-on for the deal: <b className="text-teton-ink tabular-nums">{exact(n.rooms * Math.max(0, (fin.low ?? 0) - (fin.credit ?? 0)))} to {exact(n.rooms * Math.max(0, (fin.high ?? 0) - (fin.credit ?? 0)))}</b> · {n.rooms} rooms × (concealed price − standard credit)
        </p>
      </Collapse>
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="rounded-[14px] border border-[#ECE8DF] bg-white overflow-hidden">
        <Collapse open={outdated}>
          <div role="status" className="mx-4 mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[10px] border border-[#CFE2F8] bg-[#F3F8FE] px-3 py-2.5 text-[12.5px]">
            <span aria-hidden="true">ⓘ</span>
            <span className="flex-1 min-w-[200px]">
              <b>The core products changed in the price book</b> (version {current.version}). This deal still prices with {dealLineup.version ? `version ${dealLineup.version}` : 'the standard line-up'}.
            </span>
            {!readOnly && (
              <button
                type="button"
                className="h-8 rounded-[8px] bg-teton-ink px-3 text-[12px] font-semibold text-white"
                onClick={() => {
                  const before = getValues();
                  setValue('lineup', structuredClone(current), { shouldDirty: true });
                  // Built-in items the price book switched to their own details: keep this deal's price for them.
                  const carried: Record<string, number> = { ...(before.commercial.items ?? {}) };
                  for (const sku of Object.keys(CONVERTIBLE)) {
                    const was = dealLineup.cores.some((x) => SIDES.some((s) => x.sides[s].items.some((e) => e.sku === sku && !e.item)));
                    const now = current.cores.some((x) => SIDES.some((s) => x.sides[s].items.some((e) => e.sku === sku && e.item)));
                    const v = CONVERTIBLE[sku].dealPrice(before.commercial);
                    if (was && now && carried[sku] == null && v != null) carried[sku] = Number(v);
                  }
                  if (JSON.stringify(carried) !== JSON.stringify(before.commercial.items ?? {})) setValue('commercial.items', carried, { shouldDirty: true });
                  setToast({ text: `Updated to the price book’s core products (version ${current.version}). Prices follow it.`, undo: before });
                }}
              >
                Update this deal
              </button>
            )}
          </div>
        </Collapse>
        <BuildPanel
          c={choices}
          onChange={choose}
          disabled={readOnly}
          lineup={dealLineup}
          extra={(d.extraCores ?? []).filter((id) => dealLineup.cores.some((x) => x.id === id))}
          onExtra={(ids) => setValue('extraCores', ids, { shouldDirty: true })}
          purchase={purchaseSold(book)}
        />
        <Collapse open={!!toast}>
          {toast && (
            <div role="status" className="mx-4 mt-3 flex items-center gap-3 rounded-[10px] bg-teton-ink px-3 py-2 text-[12.5px] text-white">
              <span aria-hidden="true">⇄</span>
              <span className="flex-1">{toast.text}</span>
              <button type="button" className="font-semibold text-[#9FC7F2] hover:underline" onClick={() => (write(toast.undo), setToast(null))}>Undo</button>
              <button type="button" aria-label="Dismiss" className="text-white/60 hover:text-white" onClick={() => setToast(null)}>✕</button>
            </div>
          )}
        </Collapse>
        {!ps.length && !lines.length ? (
          <div className="px-4 py-6 text-center">
            <p className="text-[13px] text-[#6B7380]">Pick a core product above. Its price book items, and implementation, are added for you.</p>
            {!readOnly && KITS.filter((x) => x.mostUsed).map((kit) => (
              <button key={kit.id} type="button" onClick={() => write(applyKit(getValues(), kit.id, book))} className="mx-auto mt-3 block max-w-md rounded-xl border-[1.5px] border-[#6E5BD0] bg-[#F7F5FE] px-3 py-2.5 text-left transition-colors hover:bg-[#F0ECFD]">
                <b className="block text-[12.5px]">Or start from the most used deal: {kit.label}</b>
                <small className="mt-0.5 block text-[11.5px] leading-snug text-[#8A919C]">{kit.note}</small>
              </button>
            ))}
          </div>
        ) : (
          <>
            <div className="flex items-center gap-2 px-4 pt-3 pb-1.5">
              <p className={eyebrow}>On the deal · {lines.length}</p>
              <span className="ml-auto text-[11.5px] text-[#8A919C]">Prices start at list; edit any deal price</span>
            </div>
            <div className={`hidden md:grid ${cols} gap-3 items-center px-4 h-8 border-y border-[#ECE8DF] text-[10.5px] font-semibold uppercase tracking-[.12em] text-[#8A919C]`}>
              <span /><span>Item</span><span>Billing</span><span className="text-right">List</span><span>Deal price</span>{pilot && <span>Pilot</span>}<span>Applies to</span><span />
            </div>
            {lines.map((l) => (
              <div key={l.key}>
                <div className={`grid grid-cols-[30px_minmax(0,1fr)_30px] ${cols} gap-x-3 gap-y-2 items-center px-4 py-2.5 border-b border-[#F1EEE7] ${l.locked ? 'bg-[#FCFBF8]' : ''}`}>
                  <ItemIcon sku={l.sku} item={book[l.sku]} size="w-[28px] h-[28px]" />
                  <div className="min-w-0">
                    {l.locked && l.field ? (
                      <button type="button" onClick={() => setImplOpen(!implOpen)} aria-expanded={implOpen} aria-controls="impl-credit" className="text-left group">
                        <b className="text-[13px] font-semibold group-hover:underline underline-offset-2">{l.name}</b>
                      </button>
                    ) : l.sensors && pilot ? (
                      <button type="button" onClick={() => setSensorOpen((o) => ({ ...o, [l.key]: !o[l.key] }))} aria-expanded={!!sensorOpen[l.key]} aria-controls={`${l.key}-credit`} className="text-left group">
                        <b className="text-[13px] font-semibold group-hover:underline underline-offset-2">{l.name}</b>
                      </button>
                    ) : (
                      <b className="block text-[13px] font-semibold">{l.name}</b>
                    )}
                    <small className="block text-[11.5px] text-[#8A919C] mt-0.5">
                      <span className="font-mono">{book[l.sku]?.itemCode ?? l.code ?? l.sku}</span> · {l.unit}
                      {l.bundle && <> · subscription {exact(k.platformRate)} + E-Call {exact(k.ecallRate)} − saving</>}
                    </small>
                  </div>
                  <span className="md:hidden col-start-3 row-start-1 justify-self-end">{action(l)}</span>
                  <span className={`max-md:col-start-2 justify-self-start inline-flex h-[22px] items-center rounded-[7px] px-2 text-[11.5px] font-semibold ${l.once ? 'bg-[#FBF0D9] text-[#9A6512]' : 'bg-[#E6F1FC] text-[#2F78C8]'}`}>{l.once ? 'One-time' : 'Monthly'}</span>
                  <ListCell l={l} />
                  <div className="max-md:col-start-2 min-w-0">
                    {l.text ? (
                      <span className="text-[12.5px] text-[#4E5562]">{l.text}</span>
                    ) : l.bundle ? (
                      <BundlePrice sys={l.bundle} list={l.list} label={`${l.name} deal price`} />
                    ) : (
                      l.field && <Price name={l.field} label={`${l.name} deal price`} nullable={l.nullable} placeholder={l.placeholder} suffix={l.suffix} list={l.list} pill={false} />
                    )}
                  </div>
                  {pilot && <div className="max-md:col-start-2 min-w-0 max-md:flex max-md:items-start max-md:gap-2"><span className="md:hidden pt-1 text-[10.5px] font-semibold uppercase tracking-[.12em] text-[#8A919C]">Pilot</span>{pilotCell(l)}</div>}
                  <span className="max-md:col-start-2 text-[12px] text-[#6B7380]">{l.applies}</span>
                  <span className="max-md:hidden justify-self-end">{action(l)}</span>
                </div>
                {l.key === 'impl' && finishUpgrade}
                {l.sensors && pilot && (
                  <Collapse open={!!sensorOpen[l.key]} id={`${l.key}-credit`}>
                    <div className="px-4 md:pl-[58px] pb-3 pt-1 bg-[#FCFBF8] border-b border-[#ECE8DF] space-y-2.5">
                      {l.key === 'sensor' ? (
                        <SettingRow label="Credit on pilot sites" hint="Additional sensors beyond the one per bed that installation includes">
                          <PilotCredit kind="sensor" />
                        </SettingRow>
                      ) : (
                        <SettingRow label="Conversion credit" hint="Off each additional sensor at pilot sites">
                          <SensorConversionCredit base={convBase} />
                        </SettingRow>
                      )}
                      <SettingRow label="Price per sensor" hint={`List ${exact(l.list ?? 0)}`}>
                        <Price name={l.field!} label={`${l.name} deal price`} list={l.list ?? null} />
                      </SettingRow>
                      {n.pilotSensors > 0 && (() => {
                        const price = l.key === 'sensor' ? k.sensorPrice : cx.sensorPrice ?? 0;
                        const off = l.key === 'sensor' ? price * sensorPct : Math.min(price, convSensor);
                        return (
                          <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-[10px] border border-[#ECE8DF] bg-white px-3 py-2 text-[12px] text-[#6B7380]">
                            <span>List value <b className="tabular-nums text-teton-ink">{money(n.pilotSensors * price)}</b></span>
                            {l.key === 'sensor' && senPh.after != null ? (
                              <SplitStrip units={n.pilotSensors} price={price} p={{ pilot: senPh.pilot, after: senPh.after }} />
                            ) : (
                              <>
                                <span>Credit <b className="tabular-nums text-[#2F8F5B]">−{money(n.pilotSensors * off)}</b></span>
                                <span>They pay <b className="tabular-nums text-teton-ink">{money(n.pilotSensors * (price - off))}</b></span>
                              </>
                            )}
                            <span className="sm:ml-auto">{n.pilotSensors} pilot sensors × {exact(price)}</span>
                          </div>
                        );
                      })()}
                    </div>
                  </Collapse>
                )}
                {l.key === 'impl' && l.field === 'commercial.installRate' && (
                  <Collapse open={implOpen} id="impl-credit">
                    <div className="px-4 md:pl-[58px] pb-3 pt-1 bg-[#FCFBF8] border-b border-[#ECE8DF] space-y-2.5">
                      <SettingRow label="Credit on pilot sites" hint="Discount it; implementation is never removed">
                        {pilot ? <PilotCredit /> : <span className="text-[12.5px] text-[#6B7380]">Turn on a pilot below to credit pilot sites.</span>}
                      </SettingRow>
                      {/* No clawback with a separate after-pilot credit: stopping costs the pilot charge. */}
                      {pilot && !creditSplits(k) && (
                        <SettingRow label="Clawback" hint="Charged if they don’t convert">
                          <Switch name="commercial.installClawback" label="Clawback if they don’t convert" disabled={!k.installCreditPct && !(hasSensors(d) && sensorPct)} />
                        </SettingRow>
                      )}
                      <SettingRow label="Price per bed" hint={`List ${exact(book[SKU.install]?.list)}`}>
                        <Price name="commercial.installRate" label="Implementation price per bed" list={book[SKU.install]?.list ?? null} />
                      </SettingRow>
                      {pilot && n.pilotBeds > 0 && (
                        <div className="flex flex-wrap gap-x-5 gap-y-1 rounded-[10px] border border-[#ECE8DF] bg-white px-3 py-2 text-[12px] text-[#6B7380]">
                          <span>List value <b className="tabular-nums text-teton-ink">{money(n.pilotBeds * k.installRate)}</b></span>
                          {instPh.after != null ? (
                            <SplitStrip units={n.pilotBeds} price={k.installRate} p={{ pilot: instPh.pilot, after: instPh.after }} />
                          ) : (
                            <>
                              <span>Credit <b className="tabular-nums text-[#2F8F5B]">−{money(n.pilotBeds * k.installRate * k.installCreditPct)}</b></span>
                              <span>They pay <b className="tabular-nums text-teton-ink">{money(n.pilotBeds * k.installRate * (1 - k.installCreditPct))}</b></span>
                            </>
                          )}
                          <span className="sm:ml-auto">{n.pilotBeds} pilot beds × {exact(k.installRate)}</span>
                        </div>
                      )}
                    </div>
                  </Collapse>
                )}
              </div>
            ))}
            {!lines.some((l) => l.key === 'impl') && finishUpgrade}
            {err && <p role="alert" className="mx-4 my-2 rounded-lg bg-[#FDF0EE] px-3 py-2 text-[12px] text-[#B4442C]">{err}</p>}
            <Collapse open={!!ask}>
              {ask && (
                <AskPanel
                  d={d}
                  onCancel={() => setAsk(null)}
                  onClearSensors={() => {
                    const r = clearSensors(getValues());
                    write(r.draft);
                    setAsk(null);
                    setErr(r.kept.length ? `Sensors at ${r.kept.join(', ')} come from their floor plan room types; change them in Scope.` : null);
                  }}
                />
              )}
            </Collapse>
            {lines.some((l) => l.key === 'impl' && l.field) && !implOpen && (
              <p className="px-4 py-2 text-[11.5px] text-[#6B7380] bg-[#F6F3EE]">🔒 Implementation can’t be removed. Credit it in the Pilot column (for example 100% on pilot sites).</p>
            )}
          </>
        )}
      </div>

      {/* The settings those items need */}
      {ps.length > 0 && (
        <div className="rounded-[14px] border border-[#ECE8DF] bg-white overflow-hidden">
          {vis.pilot && (
            <Group title="Pilot">
              <SettingRow label="Start with a pilot" hint="Pilot sites are marked per community">
                <Switch name="schedule.withPilot" label="Start with a pilot" />
              </SettingRow>
              {/* Both ways to buy: an equipment purchase's pilot is billed at this rate too (the proposal's pilot section). */}
              {pilot && !lines.some((l) => l.key === 'sub') && (
                <SettingRow label="Pilot rate per bed / month" hint={`Standard ${money(POLICY.standardPilotRate)}${!ps.includes('subscription') ? ' · billed during the pilot, before the purchase' : ''}`} note={Number(k.pilotRate) === 0 ? <Tag tone="amber">Free pilot</Tag> : null}>
                  <Price name="commercial.pilotRate" label="Pilot rate per bed / month" suffix="/bed" />
                </SettingRow>
              )}
              {pilot && (
                <SettingRow label="Pilot length" hint={`Standard ${POLICY.standardPilotMonths}, then the ${d.schedule.horizonMonths >= 36 ? 36 : d.schedule.horizonMonths}-month term at the deal price`}>
                  <Months name="schedule.pilotLengthMonths" />
                </SettingRow>
              )}
              {pilot && vis.ecall && !lines.some((l) => l.key === 'ecall') && (
                <SettingRow label="E-Call during the pilot" hint="Standard: free">
                  <Price name="commercial.ecallPilotRate" label="E-Call during pilot" suffix={k.ecallBilling === 'device' ? '/dev' : '/room'} />
                </SettingRow>
              )}
              {pilot && vis.capex && (
                <SettingRow label="Conversion credit" hint={cx.sensorConversionCredit == null ? 'Off each base package & additional sensor at pilot sites' : 'Off each base package at pilot sites (sensors: their own, in their row)'}>
                  <Price name="commercial.capex.conversionCredit" label="Conversion credit" nullable placeholder="0" />
                </SettingRow>
              )}
            </Group>
          )}
          {vis.introRate && (
            <Group title="Introductory rate">
              <SettingRow label="Introductory rate" hint="A lower rate for the first months after the pilot">
                <Controller
                  control={control}
                  name="commercial.specialRate"
                  render={({ field }) => (
                    <SwitchButton
                      label="Introductory rate"
                      on={field.value != null}
                      onChange={(on) => {
                        field.onChange(on ? k.platformRate : null);
                        if (on && !k.specialTermMonths) setValue('commercial.specialTermMonths', 6, { shouldDirty: true });
                      }}
                    />
                  )}
                />
              </SettingRow>
              {k.specialRate != null && (
                <>
                  <SettingRow label="Intro rate per bed / month">
                    <Price name="commercial.specialRate" label="Intro rate per bed / month" suffix="/bed" />
                  </SettingRow>
                  <SettingRow label="Intro term">
                    <Months name="commercial.specialTermMonths" />
                  </SettingRow>
                </>
              )}
            </Group>
          )}
          {vis.ecall && <EcallSettings book={book} opex={d.presentation !== 'capex'} />}
          {vis.capex && <CapexSettings book={book} />}
          {d.communities?.some((c) => c.coverage === 'full_facility') && (
            <Group title="Older deal">
              <SettingRow label="Full-facility multiplier" hint="Communities still on full facility">
                <Controller
                  control={control}
                  name="commercial.fullFacilityMultiplier"
                  render={({ field }) => <NumInput value={field.value as number} onChange={field.onChange} onBlur={field.onBlur} suffix="×" min={1} className="w-[118px]" aria-label="Full-facility multiplier" />}
                />
              </SettingRow>
            </Group>
          )}
        </div>
      )}
    </div>
  );

  /** The Pilot column: what pilot sites pay for this line, editable where the price book lets reps change it. */
  function pilotCell(l: Line): React.ReactNode {
    // Just the value: no notes under it (the subtitle-free cells match the editable ones).
    const text = (main: React.ReactNode, _sub?: React.ReactNode) => <span className="block text-[12.5px] leading-tight font-semibold tabular-nums">{main}</span>;
    const credit = (p: { pilot: number; after: number | null }, onOpen: (() => void) | null, sub: string, editable: boolean) => {
      const label = (
        <>
          {ph(p)} <small className="font-normal text-[#8A919C]">credit{clawbackOn(k) && p.pilot > 0 ? ' · repayable' : ''}</small>
        </>
      );
      return editable && onOpen && !readOnly ? (
        <button type="button" onClick={onOpen} className="block text-left text-[12.5px] leading-tight group">
          <span className="inline-flex items-center gap-1 rounded-[8px] border border-dashed border-[#B9A8EE] bg-[#F6F3FE] px-2 py-1 font-semibold tabular-nums group-hover:bg-[#EFEAFC]">{label}</span>
        </button>
      ) : (
        text(label, sub)
      );
    };
    const rate = (name: FieldName, label: string, suffix: string | undefined, editable: boolean, value: number, opts: { nullable?: boolean; placeholder?: string; sub?: string } = {}) =>
      editable && !readOnly ? (
        <div className="min-w-0">
          <Price name={name} label={label} suffix={suffix} nullable={opts.nullable} placeholder={opts.placeholder} pill={false} />
        </div>
      ) : (
        text(`${exact(value)}${suffix ? ` ${suffix}` : ''}`, opts.sub ?? `${pilotMonths} mo · set in the price book`)
      );
    const months = `${pilotMonths} mo`;
    switch (l.key) {
      case 'sub':
        return rate('commercial.pilotRate', 'Subscription pilot rate', '/bed', pinfo(SKU.platform).editable, k.pilotRate, { sub: months });
      case 'snf': {
        const fallback = Math.min(k.snfRate ?? k.platformRate, k.pilotRate);
        const now = k.snfPilotRate != null ? Math.min(k.snfRate ?? k.platformRate, k.snfPilotRate) : fallback;
        return rate('commercial.snfPilotRate', 'Skilled nursing pilot rate', '/bed', pinfo(SKU.snf).editable, now, { nullable: true, placeholder: String(fallback), sub: k.snfPilotRate == null ? `${months} · as the subscription pilot` : months });
      }
      case 'ecall':
        return rate('commercial.ecallPilotRate', 'E-Call pilot rate', l.suffix, pinfo(l.sku).editable, k.ecallPilotRate, { sub: k.ecallPilotRate ? months : `${months} · free` });
      case 'bundle': {
        const disc = Math.max(0, Number(k.bundleDiscount?.[l.bundle === 'inovonics' ? 'inovonics' : 'ble']) || 0);
        return text(exact(k.pilotRate + k.ecallPilotRate - Math.min(disc, Math.max(0, k.ecallPilotRate))), 'subscription + E-Call pilot rates');
      }
      case 'impl':
        if (!l.field) return text('—');
        return credit(instPh, () => setImplOpen((o) => !o), instPh.pilot > 0 ? `${exact((l.field === 'commercial.installRate' ? k.installRate : Number(k.ecallInstallRate) || 0) * (1 - instPh.pilot))} on pilot sites` : 'Full price on pilot sites', pinfo(SKU.install).editable);
      case 'sensor':
        return credit(senPh, () => setSensorOpen((o) => ({ ...o, [l.key]: !o[l.key] })), senPh.pilot > 0 ? `${exact(k.sensorPrice * (1 - senPh.pilot))} on pilot sites` : '', pinfo(SKU.sensor).editable);
      case 'sensorCx':
        return text(`${exact(convSensor)} credit`, 'per sensor on pilot sites');
      case 'capex':
      case 'capexEc':
        return text(`${exact(convBase)} credit`, 'conversion credit');
      case 'ca2':
        return text('Free', 'billing starts after the pilot');
      case 'ca1':
        return text(`${ph(instPh)} credit`, 'uses the install credit');
    }
    if (l.spec) {
      const sp = l.spec;
      const editable = pinfo(l.sku, true).editable;
      const dealPrice = Number(k.items?.[l.sku] ?? sp.list);
      if (sp.billing === 'monthly') {
        if (sp.pilot === 'free') return text('Free', months);
        if (sp.pilot === 'charged') return text('Deal price', months);
        const own = k.pilotPrices?.[l.sku];
        const now = Math.min(dealPrice, own ?? sp.pilotPrice ?? dealPrice);
        return rate(`commercial.pilotPrices.${l.sku}` as FieldName, `${l.name} pilot price`, undefined, editable, now, { nullable: true, placeholder: String(Math.min(dealPrice, sp.pilotPrice ?? dealPrice)), sub: months });
      }
      if (sp.pilot === 'none') return text('Full price');
      if (sp.pilot === 'waived') return text('Free', 'on pilot sites');
      const own = k.pilotCredits?.[l.sku];
      const pct = Math.min(1, own ?? sp.pilotCredit ?? k.installCreditPct ?? 0);
      return editable && !readOnly ? (
        <Controller
          control={control}
          name={`commercial.pilotCredits.${l.sku}` as FieldName}
          render={({ field }) => (
            <div className="min-w-0">
              <NumInput value={field.value as number | null | undefined} onChange={field.onChange} onBlur={field.onBlur} scale={100} nullable suffix="%" min={0} max={100} placeholder={String(Math.round((sp.pilotCredit ?? k.installCreditPct ?? 0) * 100))} aria-label={`${l.name} pilot credit`} className="w-[96px] [&_input]:border-dashed" />
            </div>
          )}
        />
      ) : (
        text(`${Math.round(pct * 100)}% credit`, `${exact(dealPrice * (1 - pct))} on pilot sites`)
      );
    }
    return <span className="text-[12px] text-[#C9CDD3]">—</span>;
  }

  function action(l: Line) {
    if (l.locked)
      return (
        <span className="w-[26px] h-[26px] grid place-items-center text-[#8A919C]" title="Always included: credit it instead of removing it" aria-label="Always included">
          <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="7" width="10" height="7" rx="1.5" /><path d="M5.5 7V5a2.5 2.5 0 015 0v2" /></svg>
        </span>
      );
    if (l.sensors && !readOnly)
      return (
        <button type="button" onClick={() => setAsk(ask === 'sensors' ? null : 'sensors')} title="Additional sensors are set per community" aria-label="Additional sensor options" aria-expanded={ask === 'sensors'} className="w-[26px] h-[26px] grid place-items-center rounded-[7px] text-[#8A919C] hover:bg-[#F6F3EE] hover:text-teton-ink">
          ⋯
        </button>
      );
    return null;
  }
}

/** Inline question under the items: remove all additional sensors. */
function AskPanel({ d, onCancel, onClearSensors }: { d: QuoteDraft; onCancel: () => void; onClearSensors: () => void }) {
  const btn = 'h-9 rounded-[10px] px-3 text-[12.5px] font-semibold';
  const box = 'mx-4 my-2 rounded-[12px] border border-[#E4D6B5] bg-[#FFFAF0] px-3.5 py-3';
  const c = sensorCounts(d);
  const total = c.reduce((s, x) => s + x.sensors, 0);
  if (!total)
    return (
      <div className={box} role="alertdialog" aria-label="Remove additional sensors">
        <p className="text-[13px] font-semibold">Remove the additional sensor row?</p>
        <p className="mt-0.5 text-[12px] text-[#6B7380]">No communities have additional sensors yet. Set them per community in Communities; the row comes back when they do.</p>
        <div className="mt-2.5 flex flex-wrap gap-2">
          <button type="button" className={`${btn} bg-teton-ink text-white`} onClick={onClearSensors}>Remove</button>
          <button type="button" className={`${btn} border border-[#E4E0D6] bg-white`} onClick={onCancel}>Keep it</button>
        </div>
      </div>
    );
  return (
    <div className={box} role="alertdialog" aria-label="Remove all additional sensors">
      <p className="text-[13px] font-semibold">Remove all additional sensors?</p>
      <p className="mt-0.5 text-[12px] text-[#6B7380]">
        {total} {total === 1 ? 'sensor is' : 'sensors are'} set across {c.length} {c.length === 1 ? 'community' : 'communities'} ({c.map((x) => `${x.name} ${x.sensors}`).join(', ')}). This sets them to 0 and removes the row.
        {c.some((x) => x.fromRooms) && ' Communities whose sensors come from floor plan room types keep theirs.'}
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        <button type="button" className={`${btn} bg-teton-ink text-white`} onClick={onClearSensors}>Remove and set to 0</button>
        <button type="button" className={`${btn} border border-[#E4E0D6] bg-white`} onClick={onCancel}>Keep them</button>
      </div>
    </div>
  );
}

/** The list price; amber (with the difference on hover) when the deal price is different. */
function ListCell({ l }: { l: Line }) {
  const exact = exactOf(useMoney());
  const { control } = useFormContext<QuoteDraft>();
  const v = useWatch({ control, name: (l.field ?? 'customerName') as FieldName }) as unknown;
  if (l.list == null) return <span className="max-md:hidden" />;
  const n = Number(v);
  const off = !!l.field && v != null && Number.isFinite(n) && Math.abs(n - l.list) > 1e-9;
  return (
    <span className={`max-md:hidden text-right tabular-nums ${off ? 'text-[#9A6512] font-semibold' : 'text-[#8A919C]'}`} title={off ? `List ${exact(l.list)} · deal ${n < l.list ? '−' : '+'}${exact(Math.abs(n - l.list))}` : 'List price'}>
      {exact(l.list)}
    </span>
  );
}

function Tag({ tone, children }: { tone: 'amber' | 'green' | 'blue'; children: React.ReactNode }) {
  const t = { amber: 'bg-[#FBF0D9] text-[#9A6512]', green: 'bg-[#E4F4EC] text-[#2F8F5B]', blue: 'bg-[#E6F1FC] text-[#2F78C8]' }[tone];
  return <span className={`inline-flex h-[22px] items-center rounded-[7px] px-2 text-[11.5px] font-semibold ${t}`}>{children}</span>;
}

function Months({ name }: { name: FieldName }) {
  const { control } = useFormContext<QuoteDraft>();
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => <NumInput value={field.value as number} onChange={field.onChange} onBlur={field.onBlur} suffix="months" min={0} className="w-[130px]" aria-label={String(name)} />}
    />
  );
}

/** A group of settings with an eyebrow header. */
function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="border-b border-[#ECE8DF] last:border-b-0">
      <p className={`${eyebrow} flex flex-wrap items-center gap-1.5 px-4 py-2.5 border-b border-[#F1EEE7]`}>
        {title}
      </p>
      <div className="divide-y divide-[#F1EEE7]">{children}</div>
    </div>
  );
}

/** One setting: name and hint · control · note. */
function SettingRow({ label, hint, note, children }: { label: string; hint?: string; note?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="grid gap-2 sm:grid-cols-[minmax(190px,1fr)_minmax(0,1.3fr)_auto] sm:items-center px-4 py-2.5 min-h-[52px]">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold">{label}</p>
        {hint && <p className="text-[11.5px] text-[#8A919C] mt-0.5 leading-snug">{hint}</p>}
      </div>
      <div className="min-w-0 max-w-full overflow-x-auto">{children}</div>
      {note ? <div className="sm:text-right">{note}</div> : <span className="max-sm:hidden" />}
    </div>
  );
}

function EcallSettings({ book, opex }: { book: PriceBook; opex: boolean }) {
  const money = useMoney();
  const { control } = useFormContext<QuoteDraft>();
  const k = useWatch({ control, name: 'commercial' }) as QuoteDraft['commercial'];
  const products = useWatch({ control, name: 'products' }) as DealProduct[] | undefined;
  const perRoom = k.ecallBilling !== 'device';
  const unit = perRoom ? 'room' : 'device';
  const listOf = (o: 'ble' | 'inovonics') => (o === 'ble' ? book[SKU.ecallBle]?.list ?? 10 : book[SKU.ecallInovonics]?.list ?? 15);
  const other = k.ecall === 'ble' ? 'inovonics' : 'ble';
  return (
    <Group title="E-Call">
      {opex && (
        <SettingRow label="Monthly fee counted" hint={perRoom ? 'Rate × beds (each covers a wearable and a wall device) + common areas; devices beyond that are one-time extras.' : 'Rate × each covered device set; no separate charge for extra devices.'}>
          <Seg name="commercial.ecallBilling" label="E-Call pricing" options={[['room', 'Per bed / mo'], ['device', 'Per device set / mo']]} />
        </SettingRow>
      )}
      {(['wear', 'wall'] as const).map((kind) => {
        const ino = k.ecall === 'inovonics';
        const sku = ino ? (kind === 'wear' ? SKU.ecallInoPendant : SKU.ecallInoPullcord) : kind === 'wear' ? SKU.ecallBleWearable : SKU.ecallBleButton;
        const field = (ino ? (kind === 'wear' ? 'commercial.ecallDevices.inoPendant' : 'commercial.ecallDevices.inoPullcord') : kind === 'wear' ? 'commercial.ecallDevices.bleWearable' : 'commercial.ecallDevices.bleButton') as FieldName;
        const one = ino ? (kind === 'wear' ? 'Pendant' : 'Pull-cord') : kind === 'wear' ? 'Wearable' : 'Wall button';
        return (
          <SettingRow key={kind} label={`${one} price`} hint={opex ? 'Each, one-time · devices beyond what each bed’s price covers, and common area devices' : 'Each, one-time · every device is bought'}>
            <Price name={field} label={`${one} price`} list={book[sku]?.list ?? null} />
          </SettingRow>
        );
      })}
      {opex && (products ?? []).includes('subscription') && (
        <SettingRow label="E-Call installation per bed" hint="One-time, on beds with E-Call only">
          <Price name="commercial.ecallInstallRate" label="E-Call installation per bed" nullable placeholder="0" />
        </SettingRow>
      )}
      <SettingRow label="Compare both systems" hint="E-Call-only deals: the business case shows Bluetooth and Inovonics side by side">
        <Switch name="commercial.ecallCompare" label="Compare Bluetooth and Inovonics" />
      </SettingRow>
      {k.ecallCompare && (
        <SettingRow label={`${other === 'ble' ? 'Bluetooth' : 'Inovonics'} per ${unit} / month`} hint={`For the comparison · list ${money(listOf(other))}`}>
          <Price name="commercial.ecallCompareRate" label="Comparison rate" nullable placeholder={String(listOf(other))} suffix={`/${unit === 'room' ? 'room' : 'dev'}`} />
        </SettingRow>
      )}
    </Group>
  );
}

function CapexSettings({ book }: { book: PriceBook }) {
  const money = useMoney();
  const { control, setValue } = useFormContext<QuoteDraft>();
  const k = useWatch({ control, name: 'commercial' }) as QuoteDraft['commercial'];
  const existing = k.capex?.ecallExisting === true;
  const install = k.capex?.ecallInstallInovonics ?? book[SKU.capexEcallInstallInovonics]?.list ?? 170;
  const takeover = k.capex?.ecallTakeover ?? book[SKU.capexEcallTakeover]?.list ?? 100;
  return (
    <Group title="Equipment purchase">
      {k.ecall === 'inovonics' && (
        <SettingRow label="Inovonics system" hint={existing ? 'Teton takes over the system already in the building: priced per room, devices bought as needed' : 'A new system: infrastructure and installation per bed'}>
          <SegGroup label="Inovonics system" className="inline-flex max-w-full rounded-lg bg-teton-off-white p-0.5">
            {(
              [
                [false, `New system · ${money(install)}/bed`],
                [true, `Existing (takeover) · ${money(takeover)}/room`],
              ] as const
            ).map(([v, text]) => (
              <button
                key={String(v)}
                type="button"
                role="radio"
                aria-checked={existing === v}
                onClick={() => setValue('commercial.capex.ecallExisting', v || undefined, { shouldDirty: true })}
                className={`px-3 py-1.5 sm:px-2.5 sm:py-1 text-[13px] rounded-md whitespace-nowrap transition-colors duration-200 ${existing === v ? 'text-white font-medium' : 'text-teton-dark-gray hover:bg-white/70'}`}
              >
                {text}
              </button>
            ))}
          </SegGroup>
        </SettingRow>
      )}
      <SettingRow label="Software & services billed" hint="Title passes at install; no install charge or license fee">
        <Seg name="commercial.capex.softwareBilling" label="Software & services billed" options={[['monthly', 'Monthly'], ['upfront', 'Upfront']]} />
      </SettingRow>
    </Group>
  );
}

/** With a separate after-pilot credit: what pilot units are charged for the pilot and again when it converts. */
function SplitStrip({ units, price, p }: { units: number; price: number; p: { pilot: number; after: number } }) {
  const money = useMoney();
  const pilotCharge = units * price * (1 - p.pilot);
  const atConversion = units * price * (1 - p.after);
  return (
    <>
      <span>Pilot charge ({Math.round(p.pilot * 100)}% credit) <b className="tabular-nums text-teton-ink">{money(pilotCharge)}</b></span>
      <span>At conversion ({Math.round(p.after * 100)}% credit) <b className="tabular-nums text-teton-ink">{money(atConversion)}</b></span>
      <span>Total billed <b className="tabular-nums text-teton-ink">{money(pilotCharge + atConversion)}</b></span>
    </>
  );
}
