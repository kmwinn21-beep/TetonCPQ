'use client';

/**
 * The commission calculator: what a deal could earn under the plan, from one of the rep's deals or any numbers they
 * type. RevOps' numbers (Settings → Commission) fill in the rep's rate, point value and year so far; the rep can change
 * any of them for this session (kept in the browser tab, never saved). Nothing here changes a deal.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { SegGroup } from '@/components/form/SegGroup';
import { Collapse } from '@/components/form/fields';
import { PLAN, calculate, pointsFor, type DealKind, type Flag } from '@/lib/commission/plan';
import type { CommissionDeal, CommissionPlan, RepNumbers } from '@/lib/data/commission';

const money = (n: number) => `${n < 0 ? '−' : ''}$${Math.round(Math.abs(n)).toLocaleString('en-US')}`;
const toNum = (s: string) => {
  const n = Number(String(s).replace(/[$,%\s]/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const show = (n: number | null | undefined) => (n == null ? '' : String(n));
const same = (a: string, b: string) => toNum(a) === toNum(b) && (a.trim() === '') === (b.trim() === '');

type Mine = { arrRate: string; pointValue: string; ytdArr: string; ytdPoints: string };
type Numbers = { beds: string; rate: string; months: string; waiver: string; som: string; points: string };
const BLANK: Numbers = { beds: '', rate: '', months: '3', waiver: '0', som: '', points: '' };

/** A deal's numbers for the calculator. */
function fromDeal(d: CommissionDeal | undefined, kind: DealKind): Pick<Numbers, 'beds' | 'rate' | 'months'> {
  if (!d) return { beds: '', rate: '', months: '3' };
  if (kind === 'expansion') return { beds: show(d.service?.beds), rate: show(d.service?.rate), months: '3' };
  return { beds: show(d.pilot?.beds), rate: show(d.pilot?.rate), months: show(d.pilot?.months ?? 3) };
}

export function CommissionCalculator({ plan, rep, self, reps, deals, otherCurrency, canManage }: { plan: CommissionPlan; rep: RepNumbers; self: boolean; reps: Array<{ id: number; name: string }> | null; deals: CommissionDeal[]; otherCurrency: number; canManage: boolean }) {
  const router = useRouter();
  const saved: Mine = useMemo(
    () => ({ arrRate: show(rep.arrRate ?? plan.arrRate), pointValue: show(rep.pointValue ?? plan.pointValue), ytdArr: show(rep.ytdArr ?? 0), ytdPoints: show(rep.ytdPoints ?? 0) }),
    [rep, plan],
  );
  const store = `teton.commission.${rep.userId}`;
  const [mine, setMineState] = useState<Mine>(saved);
  const [pacing, setPacingState] = useState(true);
  // Kept as they change (not from an effect, which would write the starting numbers over the session's on load).
  const keep = (m: Mine, p: boolean) => {
    try {
      sessionStorage.setItem(store, JSON.stringify({ mine: m, pacing: p }));
    } catch {}
  };
  const setMine = (m: Mine) => (setMineState(m), keep(m, pacing));
  const setPacing = (p: boolean) => (setPacingState(p), keep(mine, p));
  const [src, setSrc] = useState<'deal' | 'own'>(deals.length ? 'deal' : 'own');
  const [kind, setKind] = useState<DealKind>('pilot');
  // Open on a deal with a pilot when there is one: the plan pays new logos on the pilot.
  const first = deals.find((d) => d.pilot) ?? deals[0];
  const [dealId, setDealId] = useState<number | null>(first?.dealId ?? null);
  const deal = deals.find((d) => d.dealId === dealId);
  const [n, setN] = useState<Numbers>(() => ({ ...BLANK, ...(deals.length ? fromDeal(first, 'pilot') : {}) }));
  const [pointsTouched, setPointsTouched] = useState(false);

  // This session's own numbers (the browser tab), over RevOps'.
  useEffect(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem(store) ?? 'null') as { mine?: Mine; pacing?: boolean } | null;
      if (s?.mine) setMineState({ ...saved, ...s.mine });
      if (typeof s?.pacing === 'boolean') setPacingState(s.pacing);
    } catch {}
  }, [store, saved]);

  // Logo Points follow the account size until typed over.
  useEffect(() => {
    if (pointsTouched || !plan.tiers.length || !n.som.trim()) return;
    setN((x) => ({ ...x, points: String(pointsFor(plan.tiers, toNum(n.som))) }));
  }, [n.som, plan.tiers, pointsTouched]);

  const pick = (id: number, k = kind) => {
    setDealId(id);
    setN((x) => ({ ...x, ...fromDeal(deals.find((d) => d.dealId === id), k) }));
  };
  const switchKind = (k: DealKind) => {
    setKind(k);
    if (src === 'deal' && deal) setN((x) => ({ ...x, ...fromDeal(deal, k) }));
  };

  const r = calculate({
    kind,
    beds: toNum(n.beds),
    rate: toNum(n.rate),
    months: toNum(n.months),
    waiverDeduction: toNum(n.waiver),
    points: toNum(n.points),
    arrRate: toNum(mine.arrRate) / 100,
    pointValue: toNum(mine.pointValue),
    ytdArr: toNum(mine.ytdArr),
    ytdPoints: toNum(mine.ytdPoints),
    pacing,
  });

  const orig = src === 'deal' ? fromDeal(deal, kind) : null;
  const dealChanged = (k: 'beds' | 'rate' | 'months') => !!orig && !same(n[k], orig[k]);
  const anyDealChange = !!orig && (['beds', 'rate', 'months'] as const).some(dealChanged);
  const mineChanged = (k: keyof Mine) => !same(mine[k], saved[k]);
  const anyMineChange = (Object.keys(mine) as Array<keyof Mine>).some(mineChanged);
  const missing = [!mine.arrRate.trim() && kind === 'pilot' && 'your ARR rate', !mine.pointValue.trim() && kind === 'pilot' && 'a Logo Point’s value'].filter(Boolean) as string[];
  const pilotMissing = src === 'deal' && deal && kind === 'pilot' && !deal.pilot;
  const title = src === 'own' ? 'This scenario could earn' : deal ? `${deal.name}${anyDealChange ? ', with your changes,' : ''} could earn` : 'Pick a deal';

  return (
    <div className="max-w-[1240px] mx-auto pb-24">
      <div className="mb-5 flex flex-wrap items-start gap-3">
        <div className="flex-1 min-w-[260px]">
          <h1 className="text-2xl font-semibold">Commission calculator</h1>
          <p className="text-sm text-teton-ui-gray max-w-3xl mt-1">See what a deal could earn under the plan. Start from one of {self ? 'your' : `${rep.name}’s`} deals, or type in any numbers to try a scenario. Nothing here changes a deal.</p>
        </div>
        {reps && (
          <label className="flex items-center gap-2 text-[12.5px] font-semibold text-teton-ui-gray">
            Viewing as
            <select className="input-field !w-auto min-h-[40px] text-[13px] font-semibold text-teton-ink" value={rep.userId} onChange={(e) => router.push(`/commission?rep=${e.target.value}`)} aria-label="Viewing as">
              {reps.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </label>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-5 items-start">
        <div className="space-y-4 min-w-0">
          <section className="rounded-2xl border border-[#E7E2D9] bg-white" aria-label="The deal">
            <div className="px-4 sm:px-5 py-4 border-b border-[#F1EEE7]">
              <h2 className="text-[15px] font-semibold">The deal</h2>
              <div className="mt-3 flex flex-wrap gap-2.5">
                <Seg label="Where the numbers come from" value={src} onChange={(v) => setSrc(v as 'deal' | 'own')} options={[['deal', 'Use one of my deals'], ['own', 'Enter my own numbers']]} />
                <Seg label="Kind of deal" value={kind} onChange={(v) => switchKind(v as DealKind)} options={[['pilot', 'New logo pilot'], ['expansion', 'Expansion']]} />
              </div>
              <Collapse open={src === 'deal'}>
                <div className="pt-3">
                  {deals.length ? <DealMenu deals={deals} value={dealId} onPick={(id) => pick(id)} /> : <p className="text-[12.5px] text-teton-ui-gray">No open deals of {self ? 'yours' : rep.name + '’s'} priced in US dollars yet. Enter your own numbers instead.</p>}
                  {otherCurrency > 0 && <p className="mt-2 text-[11.5px] text-teton-ui-gray">{otherCurrency} deal{otherCurrency === 1 ? ' is' : 's are'} priced in another currency and not listed: the plan is in US dollars.</p>}
                </div>
              </Collapse>
            </div>
            <div className="px-4 sm:px-5 py-4">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                <h3 className="text-[15px] font-semibold">Deal numbers</h3>
                <span className="text-[12px] text-teton-ui-gray">{src === 'deal' && deal ? `from ${deal.name} · change any to try a what-if` : 'any numbers you like'}</span>
                {src === 'deal' && anyDealChange && <button type="button" onClick={() => deal && pick(deal.dealId)} className="ml-auto text-[12px] font-semibold text-[#3F6FB5] hover:underline">Reset to deal</button>}
              </div>
              {pilotMissing && <p className="mt-2 rounded-lg bg-[#FFF3D6] px-3 py-2 text-[12px] text-[#5E3E00]">{deal!.name} has no pilot priced yet. Type the pilot’s beds and rate, or switch to Expansion.</p>}
              <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-x-7">
                <Field label="Beds" hint={kind === 'pilot' ? 'Live pilot beds' : 'Beds added'} tag={src === 'deal'} changed={dealChanged('beds')} value={n.beds} onChange={(v) => setN({ ...n, beds: v })} unit="beds" />
                <Field label="Rate" hint={kind === 'pilot' ? 'Pilot rate per bed per month' : 'Per bed per month'} tag={src === 'deal'} changed={dealChanged('rate')} value={n.rate} onChange={(v) => setN({ ...n, rate: v })} prefix="$" />
                <Collapse open={kind === 'pilot'}>
                  <Field label="Pilot length" hint="Standard is 3 months, paid" tag={src === 'deal'} changed={dealChanged('months')} value={n.months} onChange={(v) => setN({ ...n, months: v })} unit="mo" />
                </Collapse>
                <Collapse open={kind === 'pilot'}>
                  <Field label="Installation waiver deduction" hint="Usually $0. Case by case: 50% of any install fee waived or credited" value={n.waiver} onChange={(v) => setN({ ...n, waiver: v })} prefix="$" />
                </Collapse>
                <Collapse open={kind === 'pilot'}>
                  <Field label="Account size (SOM)" hint="Assisted Living + Memory Care beds at the account" value={n.som} onChange={(v) => setN({ ...n, som: v })} unit="beds" />
                </Collapse>
                <Collapse open={kind === 'pilot'}>
                  <Field
                    label="Logo Points for this deal"
                    hint={plan.tiers.length ? (n.som.trim() && !pointsTouched ? 'From the account size' : 'Set by the account size, or type your own') : 'From your tier for that account size'}
                    value={n.points}
                    onChange={(v) => (setPointsTouched(true), setN({ ...n, points: v }))}
                    unit="pts"
                  />
                </Collapse>
              </div>
            </div>
          </section>

          <section className="rounded-2xl border border-[#E7E2D9] bg-white px-4 sm:px-5 py-4" aria-label="Your year so far">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
              <h2 className="text-[15px] font-semibold">{self ? 'Your' : `${rep.name}’s`} rates and year so far</h2>
              <span className="text-[12px] text-teton-ui-gray">{anyMineChange ? 'changed for this session only' : `from RevOps${rep.updatedAt ? ` · updated ${day(rep.updatedAt)}` : ''}`}</span>
              {anyMineChange && <button type="button" onClick={() => setMine(saved)} className="ml-auto text-[12px] font-semibold text-[#3F6FB5] hover:underline">Back to RevOps’ numbers</button>}
            </div>
            <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-x-7">
              <Field label="New Logo ARR rate" hint="At target (1x)" changed={mineChanged('arrRate')} value={mine.arrRate} onChange={(v) => setMine({ ...mine, arrRate: v })} unit="%" />
              <Field label="Value of a Logo Point" hint="At target (1x)" changed={mineChanged('pointValue')} value={mine.pointValue} onChange={(v) => setMine({ ...mine, pointValue: v })} prefix="$" />
              <Field label="New Logo ARR closed" hint="This year, before this deal" changed={mineChanged('ytdArr')} value={mine.ytdArr} onChange={(v) => setMine({ ...mine, ytdArr: v })} prefix="$" />
              <Field label="Logo Points earned" hint="This year, before this deal" changed={mineChanged('ytdPoints')} value={mine.ytdPoints} onChange={(v) => setMine({ ...mine, ytdPoints: v })} unit="pts" />
            </div>
            <div className="mt-2 flex items-center justify-between gap-3 py-1.5">
              <span>
                <span className="block text-[13px] font-medium">At 50%+ of {self ? 'your' : 'their'} year-to-date target this quarter</span>
                <span className="block text-[11.5px] text-teton-ui-gray">Below 50% pays $0 that quarter; it’s paid once back above, and nothing is clawed back</span>
              </span>
              <button type="button" role="switch" aria-checked={pacing} aria-label="At 50% or more of the year-to-date target" onClick={() => setPacing(!pacing)} className={`relative inline-flex h-6 w-11 flex-none items-center rounded-full transition-colors duration-200 ${pacing ? 'bg-[#1F6B3A]' : 'bg-[#D5CFC5]'}`}>
                <span className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow transition-transform duration-200 motion-reduce:transition-none ${pacing ? 'translate-x-[23px]' : 'translate-x-[3px]'}`} />
              </button>
            </div>
            {!plan.arrRate && !rep.arrRate && <p className="mt-1 text-[11.5px] text-teton-ui-gray">RevOps hasn’t set {self ? 'your' : 'this rep’s'} rates yet{canManage ? <> (<Link href="/settings/commission" className="text-[#3F6FB5] hover:underline">Settings → Commission</Link>)</> : ''}. Type them in to estimate.</p>}
          </section>
        </div>

        <aside className="lg:sticky lg:top-4 min-w-0" aria-label="Estimate">
          <div className="rounded-2xl border border-[#E7E2D9] bg-white">
            <div className="px-4 sm:px-5 py-4 border-b border-[#F1EEE7]">
              <p className="text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">{title}</p>
              <p className="text-[36px] font-bold tracking-tight leading-tight mt-1 tabular-nums" aria-live="polite">{money(r.total)}</p>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <div className="rounded-xl bg-[#F7F5F0] px-3 py-2"><b className="block text-[16px] tabular-nums">{money(r.firstHalf)}</b><span className="text-[11.5px] text-teton-ui-gray">At signature, once paid</span></div>
                <div className="rounded-xl bg-[#F7F5F0] px-3 py-2"><b className="block text-[16px] tabular-nums">{money(r.secondHalf)}</b><span className="text-[11.5px] text-teton-ui-gray">{kind === 'pilot' ? 'At pilot conversion' : 'At community go-live'}</span></div>
              </div>
              <Banner r={r} pacing={pacing} missing={missing} />
            </div>
            <div className="px-4 sm:px-5 py-4 border-b border-[#F1EEE7]">
              <p className="text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray mb-1.5">How it’s worked out</p>
              <table className="w-full text-[12.5px]">
                <tbody>
                  {((kind === 'pilot'
                    ? [
                        ['New Logo ARR', toNum(n.months) === 3 ? `${money(r.contract)} pilot value × 4` : `${n.beds || 0} beds × $${n.rate || 0} × 12`, money(r.arr)],
                        r.arr !== r.commissionableArr ? ['Installation waiver deduction', 'Entered above', <span key="d" className="text-[#B4442C]">{money(r.commissionableArr - r.arr)}</span>] : null,
                        ['Commissionable ARR', '', money(r.commissionableArr)],
                        ['ARR commission', `${money(r.commissionableArr)} × ${(r.arrRateUsed * 100).toFixed(1)}%${r.arrRateUsed === PLAN.arrKickerRate ? ' (kicker rate)' : ''}`, money(r.arrCommission)],
                        r.arrCatchUp > 0 ? ['ARR kicker catch-up', `Passes $625K: 6.5% on all ${money(r.arrKicker.after)} this year`, <span key="c" className="text-[#1F6B3A]">+{money(r.arrCatchUp)}</span>] : null,
                        ['Logo Points', `${toNum(n.points)} pts × ${money(toNum(mine.pointValue) * (r.pointsKicker.before >= PLAN.pointsKicker ? PLAN.pointsKickerMultiple : 1))}`, money(r.pointsCommission)],
                        r.pointsCatchUp > 0 ? ['Logo Points kicker catch-up', `Passes 45: 1.25× on all ${r.pointsKicker.after} points this year`, <span key="p" className="text-[#1F6B3A]">+{money(r.pointsCatchUp)}</span>] : null,
                      ]
                    : [
                        ['First-Year ARR', `${n.beds || 0} beds × $${n.rate || 0} × 12 (no hardware or fees)`, money(r.arr)],
                        ['Expansion commission', 'Always 1%, no kicker', money(r.arrCommission)],
                      ]) as Array<[string, string, React.ReactNode] | null>)
                    .filter((x): x is [string, string, React.ReactNode] => !!x)
                    .map(([a, sub, v]) => (
                      <tr key={a} className="border-b border-dashed border-[#EEEAE2]">
                        <td className="py-1.5 pr-3 align-top">{a}{sub && <small className="block text-[11px] text-[#8A919C]">{sub}</small>}</td>
                        <td className="py-1.5 text-right align-top font-semibold tabular-nums whitespace-nowrap">{v}</td>
                      </tr>
                    ))}
                  <tr>
                    <td className="pt-2 font-bold border-t border-[#E1DDD3]">Total</td>
                    <td className="pt-2 text-right font-bold tabular-nums border-t border-[#E1DDD3]">{money(r.total)}</td>
                  </tr>
                </tbody>
              </table>
            </div>
            <Collapse open={kind === 'pilot'}>
              <div className="px-4 sm:px-5 py-4 border-b border-[#F1EEE7]">
                <p className="text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray mb-1.5">Kickers this year, with this deal</p>
                <Kicker label="New Logo ARR" before={r.arrKicker.before} after={r.arrKicker.after} of={PLAN.arrKicker} text={`${money(r.arrKicker.after)} of $625K${r.arrKicker.reached ? ' · reached' : ''}`} />
                <Kicker label="Logo Points" before={r.pointsKicker.before} after={r.pointsKicker.after} of={PLAN.pointsKicker} text={`${r.pointsKicker.after} of 45 pts${r.pointsKicker.reached ? ' · reached' : ` · ${Math.max(0, PLAN.pointsKicker - r.pointsKicker.after)} to go`}`} />
              </div>
            </Collapse>
            <div className="px-4 sm:px-5 py-4">
              <p className="text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray mb-1">Checks</p>
              {r.flags.map((f) => <FlagRow key={f.text} f={f} />)}
            </div>
          </div>
          <p className="mt-2 px-1 text-[11px] leading-relaxed text-[#8A919C]">An estimate under the plan, not a payout statement. Finance is the system of record; payouts follow cash received.</p>
        </aside>
      </div>
    </div>
  );
}

const day = (s: string) => new Date(s.replace(' ', 'T') + (s.includes('Z') ? '' : 'Z')).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

function Seg({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: Array<[string, string]> }) {
  return (
    <SegGroup label={label} thumbClass="bg-teton-ink" className="inline-flex rounded-xl bg-[#EEEBE4] p-1 gap-0.5 max-sm:w-full">
      {options.map(([k, t]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)} className={`min-h-[36px] px-3.5 rounded-lg text-[12.5px] font-semibold transition-colors duration-200 max-sm:flex-1 ${value === k ? 'text-white' : 'text-teton-ui-gray hover:text-teton-ink'}`}>
          {t}
        </button>
      ))}
    </SegGroup>
  );
}

function Field({ label, hint, value, onChange, unit, prefix, tag = false, changed = false }: { label: string; hint?: string; value: string; onChange: (v: string) => void; unit?: string; prefix?: string; tag?: boolean; changed?: boolean }) {
  const id = `cc-${label.replace(/\W+/g, '-').toLowerCase()}`;
  const [editing, setEditing] = useState(false);
  // Thousands separators while not typing (560,000), the plain number while typing.
  const plain = value.replace(/,/g, '');
  const shown = editing || !/^\d+(\.\d+)?$/.test(plain) ? value : Number(plain).toLocaleString('en-US', { maximumFractionDigits: 2 });
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_140px] items-center gap-3 py-1.5">
      <label htmlFor={id} className="text-[13px] font-medium leading-snug">
        {label}
        {tag && <span className={`ml-1.5 rounded px-1.5 py-px text-[10px] font-bold align-[1px] ${changed ? 'bg-[#FFF3D6] text-[#8A5A00]' : 'bg-[#EEE9FB] text-[#6A4FC9]'}`}>{changed ? 'changed' : 'deal'}</span>}
        {!tag && changed && <span className="ml-1.5 rounded px-1.5 py-px text-[10px] font-bold align-[1px] bg-[#FFF3D6] text-[#8A5A00]">this session</span>}
        {hint && <small className="block text-[11px] font-normal text-[#8A919C]">{hint}</small>}
      </label>
      <span className={`flex items-center h-10 rounded-lg border px-2.5 transition-colors duration-200 focus-within:border-[#3F8CEA] focus-within:shadow-[0_0_0_3px_rgba(63,140,234,.15)] ${changed ? 'border-[#E0A030] bg-[#FFFBF0]' : 'border-[#DDD7CC] bg-white'}`}>
        {prefix && <span className="text-[12px] text-[#8A919C]">{prefix}</span>}
        <input id={id} inputMode="decimal" value={shown} onFocus={() => setEditing(true)} onBlur={() => setEditing(false)} onChange={(e) => onChange(e.target.value.replace(/,/g, ''))} className="w-full min-w-0 bg-transparent text-right text-[16px] sm:text-[14px] tabular-nums outline-none" />
        {unit && <span className="ml-1 text-[12px] text-[#8A919C]">{unit}</span>}
      </span>
    </div>
  );
}

function Banner({ r, pacing, missing }: { r: ReturnType<typeof calculate>; pacing: boolean; missing: string[] }) {
  const [tone, text] = missing.length
    ? ['amber', `Add ${missing.join(' and ')} to see the full amount.`]
    : r.kind === 'expansion'
      ? ['green', 'Counts if signed within 12 months of the pilot contract signature.']
      : !pacing
        ? ['red', 'Below 50% of the year-to-date target: $0 this quarter. It’s paid once back above; nothing is clawed back.']
        : r.arrKicker.crossed
          ? ['green', `Passes the $625K ARR kicker: 6.5% on all New Logo ARR this year (+${money(r.arrCatchUp)} catch-up).`]
          : r.arrKicker.reached
            ? ['green', 'Already past the $625K ARR kicker: this deal earns 6.5%.']
            : ['green', `${money(PLAN.arrKicker - r.arrKicker.after)} more New Logo ARR reaches the 6.5% kicker.`];
  const cls = { green: 'bg-[#E3F4E8] text-[#1F6B3A]', red: 'bg-[#FDEDE8] text-[#A63A22]', amber: 'bg-[#FFF3D6] text-[#5E3E00]' }[tone];
  return <p className={`mt-2.5 rounded-xl px-3 py-2 text-[12px] leading-snug font-medium ${cls}`}>{text}</p>;
}

function Kicker({ label, before, after, of, text }: { label: string; before: number; after: number; of: number; text: string }) {
  const a = Math.min(100, (before / of) * 100);
  const b = Math.min(100, (after / of) * 100);
  return (
    <div className="mb-2.5 last:mb-0">
      <div className="flex justify-between gap-2 text-[12px]"><span className="text-teton-dark-gray">{label}</span><span className="text-teton-ui-gray text-right">{text}</span></div>
      <div className="relative mt-1 h-2 overflow-hidden rounded-full bg-[#EEEAE2]" aria-hidden="true">
        <span className="absolute inset-y-0 left-0 bg-teton-ink transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${a}%` }} />
        <span className="absolute inset-y-0 bg-[#E8664A] transition-[left,width] duration-300 motion-reduce:transition-none" style={{ left: `${a}%`, width: `${b - a}%` }} />
      </div>
    </div>
  );
}

function FlagRow({ f }: { f: Flag }) {
  const [mark, cls] = f.tone === 'ok' ? ['✓', 'text-teton-dark-gray [&>b]:text-[#1F6B3A]'] : f.tone === 'warn' ? ['!', 'text-[#8A5A00] [&>b]:text-[#B5762A]'] : ['✕', 'text-[#A63A22] [&>b]:text-[#B4442C]'];
  return (
    <p className={`flex gap-2 py-1 text-[12px] leading-snug ${cls}`}>
      <b className="w-3.5 flex-none">{mark}</b>
      <span>{f.text}</span>
    </p>
  );
}

/** The deal picker: searchable, grouped by stage. */
function DealMenu({ deals, value, onPick }: { deals: CommissionDeal[]; value: number | null; onPick: (id: number) => void }) {
  const [open, setOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const sel = deals.find((d) => d.dealId === value);
  const close = () => {
    setLeaving(true);
    window.setTimeout(() => (setOpen(false), setLeaving(false), setQ('')), 150);
  };
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && close();
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', down);
    window.addEventListener('keydown', key);
    return () => (document.removeEventListener('mousedown', down), window.removeEventListener('keydown', key));
  }, [open]);
  const list = deals.filter((d) => d.name.toLowerCase().includes(q.trim().toLowerCase()));
  const stages = [...new Set(list.map((d) => d.stage || 'Other'))];
  const sub = (d: CommissionDeal) => (d.pilot ? `${d.pilot.beds.toLocaleString('en-US')} pilot beds · $${d.pilot.rate}/bed/mo` : d.service ? `${d.service.beds.toLocaleString('en-US')} beds · no pilot` : 'Not priced yet');
  const badge = (name: string) => name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-haspopup="listbox" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))} className="flex w-full items-center gap-3 rounded-xl border border-[#DDD7CC] bg-white px-3 min-h-[52px] text-left hover:border-[#C9C2B5]">
        <span className="grid h-8 w-8 flex-none place-items-center rounded-lg bg-[#EEE9FB] text-[11px] font-bold text-[#6A4FC9]">{sel ? badge(sel.name) : '—'}</span>
        <span className="min-w-0 flex-1">
          <b className="block truncate text-[13.5px]">{sel?.name ?? 'Pick a deal'}</b>
          {sel && <small className="block truncate text-[11.5px] text-teton-ui-gray">{[sel.stage, sub(sel)].filter(Boolean).join(' · ')}</small>}
        </span>
        <svg className={`h-3 w-3 flex-none text-[#8A919C] transition-transform duration-200 ${open && !leaving ? 'rotate-180' : ''}`} viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path d="M5 7l5 6 5-6z" /></svg>
      </button>
      {open && (
        <div className={`absolute inset-x-0 top-[calc(100%+6px)] z-30 max-h-[min(420px,60vh)] overflow-y-auto overscroll-contain rounded-xl border border-[#E1DDD3] bg-white p-1.5 shadow-[0_14px_34px_rgba(15,23,32,.16)] ${leaving ? '[animation:bcImpOut_.15s_ease-in_forwards]' : '[animation:bcImpIn_.18s_ease-out]'} motion-reduce:[animation:none]`} role="listbox" aria-label="Your deals">
          {deals.length > 6 && <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search your deals…" className="input-field mb-1 min-h-[36px] text-[13px]" aria-label="Search your deals" />}
          {stages.map((s) => (
            <div key={s}>
              <p className="px-2.5 pt-2 pb-1 text-[10.5px] font-extrabold uppercase tracking-[1px] text-[#8A919C]">{s}</p>
              {list.filter((d) => (d.stage || 'Other') === s).map((d) => (
                <button key={d.dealId} type="button" role="option" aria-selected={d.dealId === value} onClick={() => (onPick(d.dealId), close())} className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-[#F4F2ED] ${d.dealId === value ? 'bg-[#F4F2ED]' : ''}`}>
                  <span className="grid h-7 w-7 flex-none place-items-center rounded-md bg-[#EEE9FB] text-[10.5px] font-bold text-[#6A4FC9]">{badge(d.name)}</span>
                  <span className="min-w-0 flex-1"><b className="block truncate text-[13px]">{d.name}</b><small className="block truncate text-[11.5px] text-teton-ui-gray">{sub(d)}</small></span>
                  {d.pilot && <span className="text-right text-[11.5px] text-teton-ui-gray tabular-nums">{money(d.pilot.beds * d.pilot.rate * 12)}<br />New Logo ARR</span>}
                </button>
              ))}
            </div>
          ))}
          {!list.length && <p className="px-2.5 py-3 text-[12.5px] text-teton-ui-gray">No deals match “{q}”.</p>}
        </div>
      )}
    </div>
  );
}
