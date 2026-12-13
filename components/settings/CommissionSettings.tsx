'use client';

/**
 * Settings → Commission (RevOps): the plan's default ARR rate and Logo Point value, Logo Points by account size, and
 * each rep's own rate (blank: the plan's) and year so far. The commission calculator starts from these; a rep can
 * change them for their own session there, which never changes what's saved here.
 */
import { useState } from 'react';
import type { CommissionPlan, RepNumbers } from '@/lib/data/commission';
import type { Tier } from '@/lib/commission/plan';

const show = (n: number | null | undefined) => (n == null ? '' : String(n));
const when = (s: string | null) => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '');

async function put(url: string, body: unknown) {
  const res = await fetch(url, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? 'Couldn’t save');
  return j;
}

function Box({ value, onChange, label, prefix, unit, placeholder }: { value: string; onChange: (v: string) => void; label: string; prefix?: string; unit?: string; placeholder?: string }) {
  return (
    <span className="flex items-center h-10 rounded-lg border border-[#DDD7CC] bg-white px-2.5 focus-within:border-[#3F8CEA] focus-within:shadow-[0_0_0_3px_rgba(63,140,234,.15)]">
      {prefix && <span className="text-[12px] text-[#8A919C]">{prefix}</span>}
      <input aria-label={label} inputMode="decimal" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className="w-full min-w-0 bg-transparent text-right text-[16px] sm:text-[13.5px] tabular-nums outline-none placeholder:text-[#B4B9C0]" />
      {unit && <span className="ml-1 text-[12px] text-[#8A919C]">{unit}</span>}
    </span>
  );
}

export function CommissionSettings({ plan: initial, reps }: { plan: CommissionPlan; reps: RepNumbers[] }) {
  const [plan, setPlan] = useState(initial);
  const [rate, setRate] = useState(show(initial.arrRate));
  const [point, setPoint] = useState(show(initial.pointValue));
  const [tiers, setTiers] = useState<Array<{ minBeds: string; points: string }>>(initial.tiers.map((t) => ({ minBeds: String(t.minBeds), points: String(t.points) })));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const dirty = rate !== show(plan.arrRate) || point !== show(plan.pointValue) || JSON.stringify(tiers) !== JSON.stringify(plan.tiers.map((t) => ({ minBeds: String(t.minBeds), points: String(t.points) })));

  async function savePlan() {
    setBusy(true);
    setMsg(null);
    try {
      const body = { arrRate: rate, pointValue: point, tiers: tiers.filter((t) => t.minBeds.trim() || t.points.trim()).map((t): Tier => ({ minBeds: Number(t.minBeds), points: Number(t.points) })) };
      const { plan: p } = (await put('/api/commission/plan', body)) as { plan: CommissionPlan };
      setPlan(p);
      setRate(show(p.arrRate));
      setPoint(show(p.pointValue));
      setTiers(p.tiers.map((t) => ({ minBeds: String(t.minBeds), points: String(t.points) })));
      setMsg({ ok: true, text: 'Saved' });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="pb-24 max-w-5xl">
      <h1 className="text-2xl font-semibold">Commission</h1>
      <p className="text-sm text-teton-ui-gray max-w-3xl mt-1">
        The numbers the commission calculator starts from. Reps can change them for their own session to get an estimate, which never changes what’s saved here. The plan’s fixed rules (the $625K and 45-point kickers, 1% on expansions) are built in.
      </p>

      <section className="card mt-5 p-4 sm:p-5" aria-label="The plan">
        <h2 className="text-[15px] font-semibold">The plan’s rates</h2>
        <p className="text-[12.5px] text-teton-ui-gray">Every rep’s unless set for them below.</p>
        <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2 max-w-2xl">
          <label className="grid grid-cols-[minmax(0,1fr)_130px] items-center gap-3 text-[13px] font-medium">New Logo ARR rate<small className="col-start-1 -mt-2 block text-[11px] font-normal text-[#8A919C]">At target (1x)</small><span className="col-start-2 row-start-1 row-span-2"><Box label="New Logo ARR rate" value={rate} onChange={setRate} unit="%" /></span></label>
          <label className="grid grid-cols-[minmax(0,1fr)_130px] items-center gap-3 text-[13px] font-medium">Value of a Logo Point<small className="col-start-1 -mt-2 block text-[11px] font-normal text-[#8A919C]">At target (1x)</small><span className="col-start-2 row-start-1 row-span-2"><Box label="Value of a Logo Point" value={point} onChange={setPoint} prefix="$" /></span></label>
        </div>

        <h3 className="mt-5 text-[13.5px] font-semibold">Logo Points by account size</h3>
        <p className="text-[12.5px] text-teton-ui-gray">Account size is the Assisted Living and Memory Care beds at the account. The calculator fills in the points from it.</p>
        <div className="mt-2 max-w-md">
          <div className="grid grid-cols-[1fr_1fr_36px] gap-2 px-1 text-[10.5px] font-bold uppercase tracking-[1px] text-[#8A919C]"><span>From (beds)</span><span>Points</span><span /></div>
          {tiers.map((t, i) => (
            <div key={i} className="mt-1.5 grid grid-cols-[1fr_1fr_36px] gap-2 [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">
              <Box label={`Tier ${i + 1} from beds`} value={t.minBeds} onChange={(v) => setTiers(tiers.map((x, j) => (j === i ? { ...x, minBeds: v } : x)))} unit="beds" />
              <Box label={`Tier ${i + 1} points`} value={t.points} onChange={(v) => setTiers(tiers.map((x, j) => (j === i ? { ...x, points: v } : x)))} unit="pts" />
              <button type="button" aria-label={`Remove tier ${i + 1}`} onClick={() => setTiers(tiers.filter((_, j) => j !== i))} className="h-10 rounded-lg text-teton-ui-gray hover:bg-[#F3F1EC]">✕</button>
            </div>
          ))}
          <button type="button" onClick={() => setTiers([...tiers, { minBeds: '', points: '' }])} className="mt-2 min-h-[36px] rounded-lg border border-dashed border-[#CFC8BB] px-3 text-[12.5px] font-semibold text-teton-dark-gray hover:bg-[#FBFAF7]">＋ Add a size</button>
          {!tiers.length && <p className="mt-2 text-[12px] text-teton-ui-gray">No sizes yet: reps type their points in.</p>}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <button type="button" className="btn-primary text-sm" disabled={!dirty || busy} onClick={savePlan}>{busy ? 'Saving…' : 'Save the plan’s rates'}</button>
          {msg && <span className={`text-[12.5px] ${msg.ok ? 'text-[#1F6B3A]' : 'text-[#B4442C]'}`} role="status">{msg.text}</span>}
          {plan.updatedBy && <span className="ml-auto text-[11.5px] text-teton-ui-gray">Last changed by {plan.updatedBy}, {when(plan.updatedAt)}</span>}
        </div>
      </section>

      <section className="card mt-4 p-0" aria-label="Reps">
        <div className="px-4 sm:px-5 pt-4 pb-2">
          <h2 className="text-[15px] font-semibold">Reps</h2>
          <p className="text-[12.5px] text-teton-ui-gray">Everyone who can use the calculator. Leave a rate blank to use the plan’s. The year so far is before the deal being estimated.</p>
        </div>
        <div className="hidden md:grid grid-cols-[minmax(0,1.4fr)_110px_110px_150px_110px_96px] gap-2.5 px-5 py-2 border-y border-[#F1EEE7] text-[10.5px] font-bold uppercase tracking-[1px] text-[#8A919C]">
          <span>Rep</span><span>ARR rate</span><span>Point value</span><span>New Logo ARR this year</span><span>Points this year</span><span />
        </div>
        {reps.map((r) => <RepRow key={r.userId} r={r} plan={plan} />)}
        {!reps.length && <p className="px-5 py-4 text-[13px] text-teton-ui-gray">Nobody can use the calculator yet (Settings → Permissions → Commission).</p>}
      </section>
    </div>
  );
}

function RepRow({ r: initial, plan }: { r: RepNumbers; plan: CommissionPlan }) {
  const [r, setR] = useState(initial);
  const start = { arrRate: show(r.arrRate), pointValue: show(r.pointValue), ytdArr: show(r.ytdArr), ytdPoints: show(r.ytdPoints) };
  const [v, setV] = useState(start);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [saved, setSaved] = useState(false);
  const dirty = JSON.stringify(v) !== JSON.stringify(start);
  async function save() {
    setBusy(true);
    setErr('');
    try {
      const { rep } = (await put(`/api/commission/reps/${r.userId}`, v)) as { rep: RepNumbers };
      setR(rep);
      setV({ arrRate: show(rep.arrRate), pointValue: show(rep.pointValue), ytdArr: show(rep.ytdArr), ytdPoints: show(rep.ytdPoints) });
      setSaved(true);
      window.setTimeout(() => setSaved(false), 1800);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const cell = 'max-md:grid max-md:grid-cols-[minmax(0,1fr)_150px] max-md:items-center max-md:gap-3';
  const lbl = 'md:hidden text-[12.5px] font-medium';
  return (
    <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1.4fr)_110px_110px_150px_110px_96px] gap-2.5 items-center px-4 sm:px-5 py-3 border-b border-[#F1EEE7] last:border-b-0">
      <div className="min-w-0">
        <b className="block truncate text-[13.5px]">{r.name}</b>
        <small className="block truncate text-[11.5px] text-teton-ui-gray">{r.updatedAt ? `Updated ${when(r.updatedAt)}${r.updatedBy ? ` by ${r.updatedBy}` : ''}` : r.email}</small>
      </div>
      <div className={cell}><span className={lbl}>ARR rate</span><Box label={`${r.name} ARR rate`} value={v.arrRate} onChange={(x) => setV({ ...v, arrRate: x })} unit="%" placeholder={plan.arrRate == null ? '' : String(plan.arrRate)} /></div>
      <div className={cell}><span className={lbl}>Point value</span><Box label={`${r.name} point value`} value={v.pointValue} onChange={(x) => setV({ ...v, pointValue: x })} prefix="$" placeholder={plan.pointValue == null ? '' : String(plan.pointValue)} /></div>
      <div className={cell}><span className={lbl}>New Logo ARR this year</span><Box label={`${r.name} New Logo ARR this year`} value={v.ytdArr} onChange={(x) => setV({ ...v, ytdArr: x })} prefix="$" placeholder="0" /></div>
      <div className={cell}><span className={lbl}>Points this year</span><Box label={`${r.name} points this year`} value={v.ytdPoints} onChange={(x) => setV({ ...v, ytdPoints: x })} unit="pts" placeholder="0" /></div>
      <div className="flex items-center justify-end gap-2">
        {err && <span className="text-[11.5px] text-[#B4442C]" role="alert">{err}</span>}
        {saved && !dirty && <span className="text-[12px] text-[#1F6B3A] [animation:fadeIn_.2s_ease-out]" role="status">✓ Saved</span>}
        {dirty && <button type="button" disabled={busy} onClick={save} className="btn-primary min-h-[36px] px-3 text-[12.5px] [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]">{busy ? 'Saving…' : 'Save'}</button>}
      </div>
    </div>
  );
}
