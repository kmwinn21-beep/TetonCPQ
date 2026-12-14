'use client';

/** Insights → Pilots: how often deals pilot, what pilots are priced at, and whether free pilots sign faster or win more. */
import { PERIODS, PILOT_TYPES, SMALL, type Finding, type PilotReport } from '@/lib/insights/pricing';
import { EYEBROW, Empty, Filters, Findings, GRID, HBars, Kpi, Legend, MUTED, Section, Td, Th, m, mShort, pct, useWidth, type Common } from './ui';

export function PilotsTab({ report: r, findings, ...c }: { report: PilotReport; findings: Finding[] } & Common) {
  const f = c.money;
  const prevLabel = c.filters.period === 'all' ? null : `the ${PERIODS.find((p) => p.key === c.filters.period)!.label.toLowerCase()} before`;
  const freeDelta = r.free.share != null && r.free.prevShare != null && prevLabel ? (() => {
    const d = Math.round((r.free.share - r.free.prevShare) * 100);
    return { text: d === 0 ? `Same as ${prevLabel}` : `${d > 0 ? '▲' : '▼'} from ${pct(r.free.prevShare)} ${prevLabel}`, good: null };
  })() : null;
  const closed = r.byType.map((t) => `${t.label} ${t.won + t.lost}`).join(', ');
  const small = r.byType.some((t) => t.won + t.lost > 0 && t.won + t.lost < SMALL);

  return (
    <div>
      <Filters {...c} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Kpi title="Deals with a pilot" value={r.signed ? pct(r.withPilot / r.signed) : '—'} unit={r.signed ? 'of signed' : undefined} sub={`${r.withPilot} of ${r.signed}`} note={r.withPilot ? `Median ${r.medianMonths ?? '—'} months, ${r.medianBeds == null ? '—' : Math.round(r.medianBeds)} beds` : undefined} />
        <Kpi title="Free pilots" value={pct(r.free.share)} unit={r.free.share != null ? 'of pilots' : undefined} delta={freeDelta} note={`${r.free.n} of ${r.withPilot} pilots`} />
        <Kpi title="Avg paid pilot rate" value={r.paidRate.avg != null ? m(f, r.paidRate.avg) : '—'} unit={r.paidRate.avg != null ? '/ bed / mo' : undefined} sub={r.paidRate.pctOfFull != null ? `${pct(r.paidRate.pctOfFull)} of the full rate` : undefined} note={`${r.paidRate.n} deals with a pilot price`} />
        <Kpi title="Pilot value given up" value={mShort(f, r.givenUp.total)} sub={r.givenUp.free > 0 ? `${mShort(f, r.givenUp.free)} of it on free pilots` : undefined} note="Against the full rate, signed deals" />
      </div>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section title="Do free pilots sign faster?" sub="median days, quote to signature">
          <HBars label="Median days to sign by pilot type" format={(n) => `${Math.round(n)} days`} rows={r.byType.map((t) => ({ key: t.key, label: t.label, value: t.days, color: t.color, note: t.won ? `${t.won} signed` : undefined, title: `${t.label}: ${t.won} signed` }))} />
          <p className="mt-3 text-[12px] text-teton-ui-gray">Read it beside the win rate and contract value: faster isn’t better if fewer sign or they sign for less.</p>
        </Section>
        <Section title="Win rate by pilot type" sub="closed deals, won or lost">
          <HBars label="Win rate by pilot type" max={1} format={(n) => pct(n)} rows={r.byType.map((t) => ({ key: t.key, label: t.label, value: t.winRate, color: t.color, note: t.won + t.lost ? `${t.won + t.lost} closed` : undefined, title: `${t.label}: ${t.won} won, ${t.lost} lost` }))} />
          {small && <p className="mt-3 text-[12px] text-teton-ui-gray">Small samples: {closed} closed.</p>}
        </Section>
      </div>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section title="Pilot pricing mix by quarter" sub="share of deals signed">
          <Mix r={r} />
          <Legend items={PILOT_TYPES.map((t) => ({ label: t.label, color: t.color }))} />
        </Section>
        <Section title="Pilot size and length" sub="signed deals with a pilot">
          <Size r={r} />
        </Section>
      </div>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] gap-4">
        <Section title="Worth a look">
          <Findings items={findings} />
        </Section>
        <Section title="Pilots by type" sub="signed and lost deals this period">
          <div className="mt-2.5 overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead>
                <tr>
                  <Th>Pilot</Th>
                  <Th right>Deals</Th>
                  <Th right className="max-sm:hidden">Avg pilot beds</Th>
                  <Th right className="max-sm:hidden">Avg pilot rate</Th>
                  <Th right>Days to sign</Th>
                  <Th right>Win rate</Th>
                  <Th right className="max-md:hidden">Avg contract</Th>
                </tr>
              </thead>
              <tbody>
                {r.byType.map((t) => (
                  <tr key={t.key} className="border-b border-[#F3F0EA] last:border-0">
                    <Td className="font-medium whitespace-nowrap"><span className="mr-1.5 inline-block h-[9px] w-[9px] rounded-[3px]" style={{ background: t.color }} aria-hidden="true" />{t.label}</Td>
                    <Td right className="tabular-nums">{t.won + t.lost}</Td>
                    <Td right className="tabular-nums max-sm:hidden">{t.beds == null ? '—' : Math.round(t.beds)}</Td>
                    <Td right className="tabular-nums max-sm:hidden whitespace-nowrap">{t.rate == null ? '—' : <>{m(f, t.rate)}<span className="text-[11.5px] text-teton-ui-gray">/bed/mo</span></>}</Td>
                    <Td right className="tabular-nums">{t.days == null ? '—' : Math.round(t.days)}</Td>
                    <Td right className="tabular-nums font-semibold">{pct(t.winRate)}</Td>
                    <Td right className="tabular-nums max-md:hidden">{t.tcv == null ? '—' : m(f, t.tcv)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2.5 text-[12px] text-teton-ui-gray">Avg contract: total contract value over the term of the signed deals. Days to sign: median, quote to signature.</p>
        </Section>
      </div>

      <p className="mt-4 text-[12px] leading-relaxed text-teton-ui-gray">
        Pilot type comes from each deal’s pilot rate against its subscription rate: free at no charge, full price at the subscription rate, a pilot price in between. Value given up is the difference from the full rate over the pilot’s beds and months.
      </p>
    </div>
  );
}

function Mix({ r }: { r: PilotReport }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const H = 210;
  const L = 36;
  const B = 24;
  const T = 8;
  const pw = Math.max(0, w - L - 4);
  const gw = pw / r.mix.length;
  const bw = Math.min(56, gw * 0.55);
  const y = (v: number) => T + (H - T - B) * (1 - v);
  if (r.mix.every((q) => !q.total)) return <Empty>No deals signed in the last four quarters.</Empty>;
  return (
    <div ref={ref} className="mt-3 w-full">
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label="Share of deals signed each quarter by pilot type">
          {[0, 0.5, 1].map((t) => (
            <g key={t}>
              <line x1={L} x2={w} y1={y(t)} y2={y(t)} stroke={GRID} />
              <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill={MUTED}>{pct(t)}</text>
            </g>
          ))}
          {r.mix.map((q, i) => {
            const x = L + gw * i + (gw - bw) / 2;
            let acc = 0;
            const parts = PILOT_TYPES.filter((t) => q.counts[t.key] > 0);
            return (
              <g key={q.key}>
                {parts.map((t, j) => {
                  const share = q.counts[t.key] / q.total;
                  const y0 = y(acc + share);
                  const hgt = y(acc) - y0;
                  acc += share;
                  const last = j === parts.length - 1;
                  return (
                    <g key={t.key}>
                      <rect x={x} y={y0 + (last ? 0 : 1)} width={bw} height={Math.max(0, hgt - (last ? 0 : 2) - (j === 0 ? 0 : 0))} rx={last ? 4 : 0} fill={t.color}>
                        <title>{`${q.label} · ${t.label}: ${q.counts[t.key]} of ${q.total} (${pct(share)})`}</title>
                      </rect>
                      {hgt >= 18 && bw >= 30 && <text x={x + bw / 2} y={y0 + hgt / 2 + 4} textAnchor="middle" fontSize={11} fontWeight={700} fill={t.key === 'none' ? '#2B2F36' : '#fff'}>{q.counts[t.key]}</text>}
                    </g>
                  );
                })}
                {!q.total && <text x={x + bw / 2} y={y(0) - 6} textAnchor="middle" fontSize={11} fill={MUTED}>None</text>}
                <text x={L + gw * i + gw / 2} y={H - 6} textAnchor="middle" fontSize={11} fill={MUTED}>{q.label}</text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}

function Size({ r }: { r: PilotReport }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const s = r.size;
  if (!r.withPilot) return <Empty>No signed deals with a pilot in this period.</Empty>;
  const stat = (k: string, v: React.ReactNode, sub: React.ReactNode) => (
    <div className="rounded-xl bg-[#F7F5F0] p-3 min-w-0">
      <p className={EYEBROW}>{k}</p>
      <p className="mt-1 text-[20px] font-bold tabular-nums leading-tight">{v}</p>
      <p className="mt-0.5 text-[12px] text-teton-ui-gray">{sub}</p>
    </div>
  );
  const H = 54;
  const pad = 8;
  const x = (v: number) => pad + v * (w - pad * 2);
  return (
    <div className="mt-3">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {stat('Median pilot beds', r.medianBeds == null ? '—' : Math.round(r.medianBeds), s.medianShare == null ? '' : `${pct(s.medianShare)} of the account`)}
        {stat('Typical length', `${r.medianMonths ?? '—'} months`, `${s.standard} of ${r.withPilot}${s.longer ? ` · ${s.longer} ran longer` : ''}`)}
        {stat('Longer pilots', s.longerDays == null ? '—' : `${s.longerDays > 0 ? '+' : s.longerDays < 0 ? '−' : ''}${Math.abs(Math.round(s.longerDays))} days`, s.longerDays == null ? 'Too few to compare' : 'to sign, median')}
      </div>
      <p className="mt-3.5 text-[12px] font-semibold">Pilot beds as a share of the account</p>
      <div ref={ref} className="w-full">
        {w > 0 && (
          <svg width={w} height={H} role="img" aria-label="Each pilot's beds as a share of the whole account">
            <line x1={pad} x2={w - pad} y1={24} y2={24} stroke={GRID} strokeWidth={2} />
            {s.shareOfAccount.map((v, i) => (
              <circle key={i} cx={x(v)} cy={24 + ((i % 3) - 1) * 6} r={5} fill="#257de0" fillOpacity={0.75} stroke="#fff">
                <title>{pct(v)} of the account</title>
              </circle>
            ))}
            {s.medianShare != null && <line x1={x(s.medianShare)} x2={x(s.medianShare)} y1={10} y2={38} stroke="#2B2F36" strokeWidth={2} />}
            {[0, 0.5, 1].map((t) => (
              <text key={t} x={x(t)} y={H - 2} textAnchor={t === 0 ? 'start' : t === 1 ? 'end' : 'middle'} fontSize={11} fill={MUTED}>{pct(t)}</text>
            ))}
          </svg>
        )}
      </div>
      <p className="text-[12px] text-teton-ui-gray">Each dot is a pilot; the line is the median.</p>
    </div>
  );
}
