'use client';

/**
 * The Usage dashboard: what the team uses, the sales cycle (with and without a shared deal room), where deals wait,
 * the team's handoffs and each person's activity. The numbers come from lib/data/usage.ts.
 */
import { useEffect, useMemo, useState, useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { SegGroup } from '@/components/form/SegGroup';
import { useInsightsNav } from '@/components/insights/InsightsShell';
import { Collapse } from '@/components/form/fields';
import { RANGES, RARELY_USED, SMALL_SAMPLE, STALLED_DAYS, daysLabel, ms, type CycleMeasure, type DealRef, type Insight, type Kpi, type Stat, type UsageReport } from '@/lib/usage/report';

const EYEBROW = 'text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray';
const CARD = 'rounded-2xl border border-[#E7E2D9] bg-white';
const ROOM = '#6A4FC9';
const NONE = '#C9C2B6';

type ListId = 'cycle-deals' | 'stalled' | 'no-room';

export function UsageDashboard({ view, report: r, insights: all, markets, roles, market, role }: { view: 'cycle' | 'team'; report: UsageReport; insights: Insight[]; markets: Array<{ code: string; name: string }>; roles: Array<{ key: string; name: string }>; market: string | null; role: string | null }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const nav = useInsightsNav();
  const [pending, start] = useTransition();
  const [avg, setAvg] = useState(false);
  const [list, setList] = useState<ListId | null>(null);
  const rangeLabel = RANGES.find((x) => x.key === r.range)!.label.toLowerCase();
  // "the last 30 days" / "the 30 days before"
  const last = `the last ${rangeLabel}`;
  const period = `the ${rangeLabel} before`;

  const go = (key: string, value: string | null) => {
    const q = new URLSearchParams(params.toString());
    if (value) q.set(key, value);
    else q.delete(key);
    const href = `${pathname}?${q.toString()}`;
    if (nav) nav(href);
    else start(() => router.push(href, { scroll: false }));
  };
  const show = (target: NonNullable<Insight['link']>['target']) => {
    if (target === 'cycle-deals' || target === 'stalled' || target === 'no-room') setList(target);
    setTimeout(() => document.getElementById(`u-${target}`)?.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }), 80);
  };
  // Feature findings belong with feature use (Team activity); the rest with the sales cycle.
  const insights = all.filter((x) => (x.link?.target === 'features') === (view === 'team'));
  const cycle = view === 'cycle';
  const toggle = (id: ListId) => setList((x) => (x === id ? null : id));

  return (
    <div className={`transition-opacity duration-200 ${pending ? 'opacity-60' : ''}`}>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
        <Seg label="Period" value={r.range} onChange={(v) => go('range', v === '30d' ? null : v)} options={RANGES.map((x) => [x.key, x.label])} />
        <div className="flex flex-wrap gap-2">
          {markets.length > 1 && (
            <select className="input-field !w-auto min-h-[40px] text-[13px]" aria-label="Market" value={market ?? ''} onChange={(e) => go('market', e.target.value || null)}>
              <option value="">All markets</option>
              {markets.map((m) => <option key={m.code} value={m.code}>{m.name}</option>)}
            </select>
          )}
          <select className="input-field !w-auto min-h-[40px] text-[13px]" aria-label="Role" value={role ?? ''} onChange={(e) => go('role', e.target.value || null)}>
            <option value="">All roles</option>
            {roles.map((x) => <option key={x.key} value={x.key}>{x.name}</option>)}
          </select>
        </div>
      </div>

      {/* Headline numbers */}
      {!cycle && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <Tile title="Active people" value={<>{r.active.now} <span className="text-[15px] font-medium text-teton-ui-gray">of {r.activeOf}</span></>} k={r.active} period={period} note={r.logSince ? null : 'Counting from today'} />
          <div className={`${CARD} p-4 sm:p-5`}>
            <p className={EYEBROW}>Share links opened</p>
            <p className="mt-1.5 text-[28px] font-bold tabular-nums leading-tight">{r.links.opened} <span className="text-[15px] font-medium text-teton-ui-gray">of {r.links.emailed}</span></p>
            <p className="text-[12px] font-semibold mt-0.5 text-teton-ui-gray">Emailed in {last}</p>
          </div>
        </div>
      )}

      {cycle && (<>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
        <Tile title="Proposals sent" value={r.proposals.now} k={r.proposals} period={period} />
        <Tile title="Deals signed" value={r.signed.now} k={r.signed} period={period} />
        <div className={`${CARD} p-4 sm:p-5`}>
          <p className={EYEBROW}>Waiting on the team</p>
          <p className="mt-1.5 text-[28px] font-bold tabular-nums leading-tight">{r.waiting.now}</p>
          <p className={`text-[12px] font-semibold mt-0.5 ${r.waiting.over3 ? 'text-[#B4372C]' : 'text-teton-ui-gray'}`}>{r.waiting.over3 ? `${r.waiting.over3} over 3 days` : r.waiting.now ? 'None over 3 days' : 'Nothing waiting'}</p>
          <button type="button" onClick={() => show('handoffs')} className="mt-3 text-[12px] font-semibold text-[#2F6FCB] hover:underline">See handoffs →</button>
        </div>
      </div>

      {/* Sales cycle */}
      <section id="u-cycle-deals" className={`${CARD} mt-4 p-4 sm:p-5 scroll-mt-4`} aria-label="Sales cycle">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-semibold">
              Sales cycle <span className="ml-1 text-[12.5px] font-normal text-teton-ui-gray">{avg ? 'average' : 'median'} days to signature · {r.cycle.deals.length} {r.cycle.deals.length === 1 ? 'deal' : 'deals'} signed in {last}</span>
            </h2>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-[#5D6470]">
              <span><Swatch c={ROOM} />Shared deal room</span>
              <span><Swatch c={NONE} />No shared deal room</span>
            </div>
          </div>
          <Seg label="Median or average" value={avg ? 'avg' : 'median'} onChange={(v) => setAvg(v === 'avg')} options={[['median', 'Median'], ['avg', 'Average']]} />
        </div>
        {r.cycle.deals.length ? (
          <Measures measures={r.cycle.measures} avg={avg} period={period} />
        ) : (
          <p className="mt-4 rounded-xl bg-[#F7F5F0] px-4 py-3 text-[13px] text-teton-ui-gray">No deals were signed in this period. Try a longer one.</p>
        )}
        <p className="mt-3.5 text-[12px] leading-relaxed text-teton-ui-gray">
          “Shared deal room” means the deal room was emailed to the prospect: for Quote → Sign, any time before signature; for the others, before the deal reached that stage. Signed is the countersignature date. With fewer than {SMALL_SAMPLE} deals on either side, the comparison is marked <Tag tone="grey">small sample</Tag>.{' '}
          {r.cycle.deals.length > 0 && (
            <button type="button" className="font-semibold text-[#2F6FCB] hover:underline" aria-expanded={list === 'cycle-deals'} onClick={() => toggle('cycle-deals')}>
              {list === 'cycle-deals' ? 'Hide the deals' : `See the ${r.cycle.deals.length} ${r.cycle.deals.length === 1 ? 'deal' : 'deals'} →`}
            </button>
          )}
        </p>
        <Collapse open={list === 'cycle-deals'}>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr><Th>Deal</Th><Th className="max-sm:hidden">Owner</Th><Th className="max-sm:hidden">Signed</Th><Th right>Quote</Th><Th right>Proposal</Th><Th right>Agreement</Th></tr>
              </thead>
              <tbody>
                {r.cycle.deals.map((d) => (
                  <tr key={d.dealId} className="border-b border-[#F3F0EA] last:border-0">
                    <Td><DealName name={d.name} quoteId={d.quoteId} /></Td>
                    <Td className="max-sm:hidden text-teton-ui-gray">{d.owner ?? '—'}</Td>
                    <Td className="max-sm:hidden text-teton-ui-gray">{shortDate(d.signedAt)}</Td>
                    {(['quote', 'proposal', 'agreement'] as const).map((k) => (
                      <Td key={k} right>
                        {d.days[k] == null ? <span className="text-teton-ui-gray">—</span> : <span className="inline-flex items-center gap-1.5 justify-end"><Swatch c={d.room[k] ? ROOM : NONE} title={d.room[k] ? 'Deal room shared in time to count' : 'No deal room shared in time to count'} />{daysLabel(d.days[k])}</span>}
                      </Td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Collapse>
      </section>

      {/* Where deals wait */}
      <section id="u-stages" className={`${CARD} mt-4 p-4 sm:p-5 scroll-mt-4`} aria-label="Where deals wait">
        <h2 className="text-[15px] font-semibold">Where deals wait <span className="ml-1 text-[12.5px] font-normal text-teton-ui-gray">open deals now · median days in their stage so far</span></h2>
        <Stages r={r} />
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1.5 text-[12.5px]">
          <button type="button" className="font-semibold text-[#2F6FCB] hover:underline disabled:text-teton-ui-gray disabled:no-underline" disabled={!r.stalled.length} aria-expanded={list === 'stalled'} onClick={() => toggle('stalled')}>
            {r.stalled.length ? `${list === 'stalled' ? 'Hide' : 'See'} ${r.stalled.length} stalled ${r.stalled.length === 1 ? 'deal' : 'deals'} (${STALLED_DAYS}+ days in a stage)` : `No deals stalled ${STALLED_DAYS}+ days`}
          </button>
          {r.proposalRooms.without.length > 0 && (
            <button type="button" className="font-semibold text-[#2F6FCB] hover:underline" aria-expanded={list === 'no-room'} onClick={() => toggle('no-room')}>
              {list === 'no-room' ? 'Hide' : 'See'} {r.proposalRooms.without.length} in Proposal without a shared deal room
            </button>
          )}
        </div>
        <div id="u-stalled" className="scroll-mt-4">
          <Collapse open={list === 'stalled'}>
            <DealList deals={r.stalled} />
          </Collapse>
        </div>
        <div id="u-no-room" className="scroll-mt-4">
          <Collapse open={list === 'no-room'}>
            <DealList deals={r.proposalRooms.without} />
          </Collapse>
        </div>
      </section>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-4">
        {/* Handoffs */}
        <section id="u-handoffs" className={`${CARD} p-4 sm:p-5 scroll-mt-4`} aria-label="Handoffs">
          <h2 className="text-[15px] font-semibold">Handoffs <span className="ml-1 text-[12.5px] font-normal text-teton-ui-gray">time for the team to act</span></h2>
          <table className="mt-2.5 w-full text-[13px]">
            <thead>
              <tr><Th>Step</Th><Th className="max-sm:hidden">Who</Th><Th right className="max-sm:hidden">Done</Th><Th right>{avg ? 'Average' : 'Median'}</Th><Th right>Waiting</Th></tr>
            </thead>
            <tbody>
              {r.handoffs.map((h) => {
                const d = avg ? h.avg : h.median;
                return (
                  <tr key={h.key} className="border-b border-[#F3F0EA] last:border-0">
                    <Td>{h.label}<span className="sm:hidden block text-[11.5px] text-teton-ui-gray">{h.who}</span></Td>
                    <Td className="max-sm:hidden text-teton-ui-gray">{h.who}</Td>
                    <Td right className="max-sm:hidden tabular-nums">{h.done}</Td>
                    <Td right>{d == null ? <span className="text-teton-ui-gray">—</span> : <Tag tone={d >= 3 ? 'red' : d >= 1 ? 'amber' : 'green'}>{daysLabel(d)}</Tag>}</Td>
                    <Td right className="tabular-nums">{h.waiting}{h.over3 > 0 && <span className="block text-[11px] text-[#B4372C]">{h.over3} over 3 days</span>}</Td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-2.5 text-[12px] text-teton-ui-gray">Pricing approvals aren’t here yet: the app records when one is needed, but not when it’s decided.</p>
        </section>

        {/* Worth a look */}
        <section className={`${CARD} p-4 sm:p-5`} aria-label="Worth a look">
          <h2 className="text-[15px] font-semibold">Worth a look</h2>
          {insights.length ? (
            <ul className="mt-1.5">
              {insights.map((x, i) => (
                <li key={i} className="flex gap-2.5 py-2.5 border-t border-dashed border-[#EEE9E0] first:border-0 text-[13px] leading-[1.5]">
                  <span className="mt-[7px] h-2 w-2 flex-none rounded-full" style={{ background: { amber: '#E0A030', red: '#B4372C', purple: ROOM, grey: '#8A919C' }[x.tone] }} aria-hidden="true" />
                  <span>
                    <b>{x.strong}</b>
                    {x.text}{' '}
                    {x.link && (
                      <button type="button" onClick={() => show(x.link!.target)} className="font-semibold text-[#2F6FCB] hover:underline whitespace-nowrap">
                        {x.link.label}
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[13px] text-teton-ui-gray">Nothing stands out in this period.</p>
          )}
        </section>
      </div>
      </>)}

      {!cycle && (<>
      <div className="mt-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] gap-4">
        {/* What gets used */}
        <section id="u-features" className={`${CARD} p-4 sm:p-5 scroll-mt-4`} aria-label="What gets used">
          <h2 className="text-[15px] font-semibold">What gets used <span className="ml-1 text-[12.5px] font-normal text-teton-ui-gray">people · uses</span></h2>
          <Features r={r} />
        </section>

        <div className="flex flex-col gap-4 min-w-0">
        {/* When people work */}
        <section className={`${CARD} p-4 sm:p-5`} aria-label="When people work">
          <h2 className="text-[15px] font-semibold">When people work <span className="ml-1 text-[12.5px] font-normal text-teton-ui-gray">uses by hour, weekdays, your time</span></h2>
          <Heat heat={r.heat} />
        </section>
          {insights.length > 0 && (<>
        {/* Worth a look */}
        <section className={`${CARD} p-4 sm:p-5`} aria-label="Worth a look">
          <h2 className="text-[15px] font-semibold">Worth a look</h2>
          {insights.length ? (
            <ul className="mt-1.5">
              {insights.map((x, i) => (
                <li key={i} className="flex gap-2.5 py-2.5 border-t border-dashed border-[#EEE9E0] first:border-0 text-[13px] leading-[1.5]">
                  <span className="mt-[7px] h-2 w-2 flex-none rounded-full" style={{ background: { amber: '#E0A030', red: '#B4372C', purple: ROOM, grey: '#8A919C' }[x.tone] }} aria-hidden="true" />
                  <span>
                    <b>{x.strong}</b>
                    {x.text}{' '}
                    {x.link && (
                      <button type="button" onClick={() => show(x.link!.target)} className="font-semibold text-[#2F6FCB] hover:underline whitespace-nowrap">
                        {x.link.label}
                      </button>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-3 text-[13px] text-teton-ui-gray">Nothing stands out in this period.</p>
          )}
        </section>
          </>)}
        </div>
      </div>

      {/* People */}
      <section className={`${CARD} mt-4 p-4 sm:p-5`} aria-label="People">
        <h2 className="text-[15px] font-semibold">People <span className="ml-1 text-[12.5px] font-normal text-teton-ui-gray">{last}</span></h2>
        <People r={r} />
      </section>
      </>)}

      <p className="mt-4 text-[12px] leading-relaxed text-teton-ui-gray">
        The sales cycle, stages, handoffs and share links come from history the app already keeps. What gets used, when people work, deals worked and last active come from a log of what people open{r.logSince ? `, kept since ${shortDate(r.logSince)}` : ', which starts today'}.
      </p>
    </div>
  );
}

function Seg({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: Array<readonly [string, string]> }) {
  return (
    <SegGroup label={label} thumbClass="bg-teton-ink" className="inline-flex rounded-xl bg-[#EEEBE4] p-1 gap-0.5">
      {options.map(([k, t]) => (
        <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => onChange(k)} className={`min-h-[36px] px-3 sm:px-3.5 rounded-lg text-[12.5px] font-semibold transition-colors duration-200 ${value === k ? 'text-white' : 'text-teton-ui-gray hover:text-teton-ink'}`}>
          {t}
        </button>
      ))}
    </SegGroup>
  );
}

function Tile({ title, value, k, period, note = null }: { title: string; value: React.ReactNode; k: Kpi; period: string; note?: string | null }) {
  const d = k.now - k.prev;
  const max = Math.max(1, ...k.spark);
  return (
    <div className={`${CARD} p-4 sm:p-5`}>
      <p className={EYEBROW}>{title}</p>
      <p className="mt-1.5 text-[28px] font-bold tabular-nums leading-tight">{value}</p>
      <p className={`text-[12px] font-semibold mt-0.5 ${note ? 'text-teton-ui-gray' : d > 0 ? 'text-[#1E7A45]' : d < 0 ? 'text-[#B4372C]' : 'text-teton-ui-gray'}`}>{note ?? (d === 0 ? `Same as ${period}` : `${d > 0 ? '▲' : '▼'} ${Math.abs(d)} vs. ${period}`)}</p>
      <div className="mt-3 flex h-[26px] items-end gap-[3px]" aria-hidden="true">
        {k.spark.map((n, i) => (
          <b key={i} className={`flex-1 rounded-sm ${i === 5 ? 'bg-teton-ink' : 'bg-[#D9D3C7]'}`} style={{ height: `${Math.max(8, (n / max) * 100)}%` }} />
        ))}
      </div>
    </div>
  );
}

function Measures({ measures, avg, period }: { measures: CycleMeasure[]; avg: boolean; period: string }) {
  const val = (s: Stat) => (avg ? s.avg : s.median);
  const max = Math.max(1, ...measures.flatMap((m) => [val(m.room) ?? 0, val(m.none) ?? 0]));
  return (
    <div className="mt-3.5 grid grid-cols-1 md:grid-cols-3 gap-3">
      {measures.map((m) => {
        const all = val(m.all);
        const prev = val(m.prev);
        const room = val(m.room);
        const none = val(m.none);
        const change = all != null && prev != null ? Math.round(all - prev) : null;
        const gap = room != null && none != null ? Math.round(none - room) : null;
        const small = m.room.n < SMALL_SAMPLE || m.none.n < SMALL_SAMPLE;
        return (
          <div key={m.key} className="rounded-xl border border-[#E7E2D9] p-4">
            <p className={EYEBROW}>{m.label}</p>
            <p className="mt-1 text-[26px] font-bold tabular-nums leading-tight">
              {all == null ? '—' : Math.round(all)} <span className="text-[13px] font-medium text-teton-ui-gray">{all != null && Math.round(all) === 1 ? 'day' : 'days'}</span>
            </p>
            <p className={`text-[12px] font-semibold ${change == null || change === 0 ? 'text-teton-ui-gray' : change > 0 ? 'text-[#B4372C]' : 'text-[#1E7A45]'}`}>
              {change == null ? `No signed deals ${period}` : change === 0 ? `Same as ${period}` : `${change > 0 ? '▲' : '▼'} ${Math.abs(change)} ${Math.abs(change) === 1 ? 'day' : 'days'} ${change > 0 ? 'slower' : 'faster'} than ${period}`}
            </p>
            <div className="mt-3 grid gap-2">
              <Bar label="Deal room" n={m.room.n} v={room} max={max} c={ROOM} />
              <Bar label="No deal room" n={m.none.n} v={none} max={max} c={NONE} />
            </div>
            <p className={`mt-2.5 text-[12.5px] font-semibold ${gap == null ? 'text-teton-ui-gray' : gap >= 1 ? 'text-[#1E7A45]' : gap <= -1 ? 'text-[#8A5A00]' : 'text-teton-ui-gray'}`}>
              {gap == null ? (m.room.n ? 'No deals without a deal room to compare' : 'No deals with a deal room to compare') : gap >= 1 ? `${gap} ${gap === 1 ? 'day' : 'days'} faster with a deal room` : gap <= -1 ? `${-gap} ${gap === -1 ? 'day' : 'days'} slower with a deal room` : 'About the same either way'}
              {gap != null && small && <> <Tag tone="grey">small sample</Tag></>}
            </p>
          </div>
        );
      })}
    </div>
  );
}

function Bar({ label, n, v, max, c }: { label: string; n: number; v: number | null; max: number; c: string }) {
  return (
    <div className="grid grid-cols-[104px_minmax(0,1fr)_64px] items-center gap-2 text-[12.5px]">
      <span>
        {label} <span className="text-teton-ui-gray">({n})</span>
      </span>
      <span className="h-3 overflow-hidden rounded-md bg-[#F0ECE4]">
        <i className="block h-full rounded-md transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${v == null ? 0 : Math.max(3, (v / max) * 100)}%`, background: c }} />
      </span>
      <span className="text-right tabular-nums">{v == null ? '—' : daysLabel(v)}</span>
    </div>
  );
}

function Stages({ r }: { r: UsageReport }) {
  const slowest = [...r.stages].filter((s) => s.count && s.median != null).sort((a, b) => b.median! - a.median!)[0]?.id;
  const max = Math.max(1, ...r.stages.map((s) => s.median ?? 0));
  const ag = r.stages.find((s) => s.id === 'agreement')!;
  const steps = r.steps.filter((s) => s.count > 0);
  const slowStep = [...steps].filter((s) => s.median != null).sort((a, b) => b.median! - a.median!)[0]?.id;
  return (
    <>
      <div className="mt-3.5 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        {r.stages.map((s) => {
          const hot = s.id === slowest && r.stages.filter((x) => x.count).length > 1;
          return (
            <div key={s.id} className={`rounded-xl border p-3 ${hot ? 'border-[#E0A030] bg-[#FFFBF0]' : 'border-[#E7E2D9]'}`}>
              <p className={EYEBROW}>
                {s.label} {hot && <Tag tone="amber">slowest</Tag>}
              </p>
              <p className="mt-1 text-[22px] font-bold tabular-nums">{s.count}</p>
              <p className="text-[12px] text-teton-ui-gray">{s.count === 1 ? 'deal' : 'deals'} · {s.median == null ? 'none now' : `median ${daysLabel(s.median)}`}</p>
              <div className="mt-2.5 h-1.5 overflow-hidden rounded bg-[#F0ECE4]">
                <i className={`block h-full ${hot ? 'bg-[#E0A030]' : 'bg-teton-ink'}`} style={{ width: `${((s.median ?? 0) / max) * 100}%` }} />
              </div>
            </div>
          );
        })}
      </div>
      {ag.count > 0 && (
        <>
          <p className={`${EYEBROW} mt-4`}>Inside Agreement</p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {steps.map((s) => (
              <div key={s.id} className={`min-w-[104px] flex-1 rounded-lg px-2.5 py-2 text-[12px] ${s.id === slowStep && steps.length > 1 ? 'bg-[#FFF3D6]' : 'bg-[#F7F5F0]'}`}>
                {s.label}
                <b className="block text-[15px]">{daysLabel(s.median)}</b>
                <span className="text-teton-ui-gray">{s.count} {s.count === 1 ? 'deal' : 'deals'}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}

function DealList({ deals }: { deals: DealRef[] }) {
  return (
    <table className="mt-3 w-full text-[13px]">
      <thead>
        <tr><Th>Deal</Th><Th className="max-sm:hidden">Owner</Th><Th>Stage</Th><Th right>In stage</Th></tr>
      </thead>
      <tbody>
        {deals.map((d) => (
          <tr key={d.dealId} className="border-b border-[#F3F0EA] last:border-0">
            <Td><DealName name={d.name} quoteId={d.quoteId} /></Td>
            <Td className="max-sm:hidden text-teton-ui-gray">{d.owner ?? '—'}</Td>
            <Td className="text-teton-ui-gray">{d.stage}</Td>
            <Td right className="tabular-nums">{daysLabel(d.days)}</Td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function Features({ r }: { r: UsageReport }) {
  const max = Math.max(1, ...r.features.map((f) => f.people));
  if (!r.logSince) return <p className="mt-3 rounded-xl bg-[#F7F5F0] px-4 py-3 text-[13px] text-teton-ui-gray">Counting starts now: this fills in as people open pages and features.</p>;
  return (
    <>
      <div className="mt-2.5">
        <div className="grid grid-cols-[minmax(0,150px)_minmax(0,1fr)_44px] sm:grid-cols-[150px_minmax(0,1fr)_56px_64px] gap-2.5 pb-1 text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray">
          <span />
          <span />
          <span className="text-right">People</span>
          <span className="text-right max-sm:hidden">Uses</span>
        </div>
        {r.features.map((f) => {
          const low = f.people < RARELY_USED;
          return (
            <div key={f.key} className="grid grid-cols-[minmax(0,150px)_minmax(0,1fr)_44px] sm:grid-cols-[150px_minmax(0,1fr)_56px_64px] items-center gap-2.5 border-t border-dashed border-[#EEE9E0] py-[7px] text-[13px]">
              <span className="leading-tight">{f.label}</span>
              <span className="h-2.5 overflow-hidden rounded bg-[#F0ECE4]">
                <i className={`block h-full rounded ${low ? 'bg-[#E0A030]' : 'bg-teton-ink'}`} style={{ width: `${(f.people / max) * 100}%` }} />
              </span>
              <span className="text-right tabular-nums">{f.people}</span>
              <span className="text-right tabular-nums text-teton-ui-gray max-sm:hidden">{f.uses.toLocaleString('en-US')}</span>
            </div>
          );
        })}
      </div>
      <p className="mt-3 text-[12px] text-teton-ui-gray">
        <Tag tone="amber">Rarely used</Tag> fewer than {RARELY_USED} people in this period. Worth training, or removing.
      </p>
    </>
  );
}

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];
const hourLabel = (h: number) => `${h % 12 || 12}`;
function Heat({ heat }: { heat: number[] }) {
  // In the viewer's time zone (worked out in the browser).
  const [offset, setOffset] = useState<number | null>(null);
  useEffect(() => setOffset(-new Date().getTimezoneOffset()), []);
  const local = useMemo(() => {
    if (offset == null) return null;
    const out = new Array(168).fill(0);
    heat.forEach((n, i) => {
      if (!n) return;
      const j = (((i * 60 + offset) / 60) | 0) % 168;
      out[(j + 168) % 168] += n;
    });
    return out;
  }, [heat, offset]);
  if (!local) return <div className="mt-3 h-[140px]" />;
  // Monday = 1 … Friday = 5 in the 0 = Sunday layout.
  const cell = (d: number, h: number) => local[(d + 1) * 24 + h];
  const max = Math.max(1, ...DAYS.flatMap((_, d) => HOURS.map((h) => cell(d, h))));
  let best: [number, number, number] = [0, 0, 0];
  DAYS.forEach((_, d) => HOURS.forEach((h) => cell(d, h) > best[2] && (best = [d, h, cell(d, h)])));
  const total = local.reduce((s, n) => s + n, 0);
  return (
    <>
      <div className="mt-3 grid grid-cols-[30px_repeat(12,minmax(0,1fr))] gap-[3px] text-[10.5px] text-teton-ui-gray" role="img" aria-label={total ? `Busiest ${DAYS[best[0]]} around ${hourLabel(best[1])}` : 'No activity yet'}>
        <span />
        {HOURS.map((h) => <span key={h} className="text-center">{hourLabel(h)}</span>)}
        {DAYS.map((day, d) => (
          <Row key={day} day={day}>
            {HOURS.map((h) => {
              const v = cell(d, h);
              return <i key={h} className="block h-[18px] rounded-[3px]" style={{ background: `rgba(31,31,31,${(0.06 + (v / max) * 0.85).toFixed(2)})` }} title={`${day} ${hourLabel(h)}${h < 12 ? 'am' : 'pm'}: ${v} ${v === 1 ? 'use' : 'uses'}`} />;
            })}
          </Row>
        ))}
      </div>
      <p className="mt-3 text-[12px] text-teton-ui-gray">{total ? `Busiest: ${DAYS[best[0]]}days around ${hourLabel(best[1])}${best[1] < 12 ? ' am' : ' pm'}.` : 'Nothing logged in this period yet.'}</p>
    </>
  );
}
function Row({ day, children }: { day: string; children: React.ReactNode }) {
  return (
    <>
      <span className="leading-[18px]">{day}</span>
      {children}
    </>
  );
}

function People({ r }: { r: UsageReport }) {
  const team = r.cycle.measures.find((m) => m.key === 'agreement')?.all.median ?? null;
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => setNow(Date.now()), []);
  return (
    <div className="mt-2.5 overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead>
          <tr>
            <Th>Person</Th>
            <Th className="max-sm:hidden">Role</Th>
            <Th right>Last active</Th>
            <Th right>Deals worked</Th>
            <Th right className="max-sm:hidden">Proposals sent</Th>
            <Th right className="max-sm:hidden">Median days in Agreement</Th>
          </tr>
        </thead>
        <tbody>
          {r.people.map((p) => {
            const slow = p.agreementDays != null && team != null && p.agreementDays > team * 1.5;
            const ago = now != null && p.lastActive ? Math.floor((startOfDay(now) - startOfDay(ms(p.lastActive)!)) / 86_400_000) : null;
            return (
              <tr key={p.id} className="border-b border-[#F3F0EA] last:border-0">
                <Td>
                  <span className="flex items-center gap-2">
                    <span className="grid h-[26px] w-[26px] flex-none place-items-center rounded-full bg-[#EEE9FB] text-[11px] font-bold text-[#6A4FC9]" aria-hidden="true">{initials(p.name)}</span>
                    {p.name}
                  </span>
                </Td>
                <Td className="max-sm:hidden text-teton-ui-gray">{p.role}</Td>
                <Td right>{!p.lastActive ? <span className="text-teton-ui-gray">Not yet</span> : ago == null ? '' : ago <= 0 ? 'Today' : ago === 1 ? 'Yesterday' : ago > 14 ? <Tag tone="grey">{ago} days ago</Tag> : `${ago} days ago`}</Td>
                <Td right className="tabular-nums">{p.deals}</Td>
                <Td right className="max-sm:hidden tabular-nums">{p.proposals}</Td>
                <Td right className="max-sm:hidden tabular-nums">{p.agreementDays == null ? <span className="text-teton-ui-gray">—</span> : slow ? <Tag tone="amber">{Math.round(p.agreementDays)}</Tag> : Math.round(p.agreementDays)}</Td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const startOfDay = (t: number) => {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
};
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');
function shortDate(at: string) {
  const t = ms(at);
  return t == null ? '' : new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

function DealName({ name, quoteId }: { name: string; quoteId: number | null }) {
  return quoteId ? <Link href={`/quotes/${quoteId}`} className="font-medium hover:underline">{name}</Link> : <span className="font-medium">{name}</span>;
}
function Swatch({ c, title }: { c: string; title?: string }) {
  return <span className="mr-1.5 inline-block h-[9px] w-[9px] rounded-[3px] align-[0px]" style={{ background: c }} title={title} aria-hidden={title ? undefined : true} />;
}
function Tag({ tone, children }: { tone: 'amber' | 'red' | 'green' | 'grey'; children: React.ReactNode }) {
  const cls = { amber: 'bg-[#FFF3D6] text-[#8A5A00]', red: 'bg-[#FDE7E4] text-[#A2322A]', green: 'bg-[#E5F4EA] text-[#1E7A45]', grey: 'bg-[#EFEDE8] text-[#5D6470]' }[tone];
  return <span className={`inline-block rounded-[5px] px-1.5 py-px text-[10.5px] font-bold ${cls}`}>{children}</span>;
}
function Th({ children, right = false, className = '' }: { children?: React.ReactNode; right?: boolean; className?: string }) {
  return <th className={`px-2 py-1.5 border-b border-[#EEE9E0] text-[10.5px] font-extrabold uppercase tracking-[.06em] text-teton-ui-gray ${right ? 'text-right' : 'text-left'} ${className}`}>{children}</th>;
}
function Td({ children, right = false, className = '' }: { children?: React.ReactNode; right?: boolean; className?: string }) {
  return <td className={`px-2 py-2 align-middle ${right ? 'text-right' : ''} ${className}`}>{children}</td>;
}
