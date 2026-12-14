'use client';

/** Insights → Pricing: contract values (opex and capex), where rates land, discounts against deal size and win rate, and price by product. */
import { CAPEX_COLOR, OPEX_COLOR, PERIODS, type Finding, type PricingReport } from '@/lib/insights/pricing';
import type { MoneyFormat } from '@/lib/money';
import { Empty, Filters, Findings, GRID, HBars, Kpi, Legend, MUTED, Section, Td, Th, barPath, m, mShort, niceMax, pct, useWidth, type Common } from './ui';

const WON = '#257de0';
const LOST = '#f47230';
const OPEN = '#B9B2A6';

export function PricingTab({ report: r, findings, ...c }: { report: PricingReport; findings: Finding[] } & Common) {
  const f = c.money;
  const o = r.types.opex;
  const x = r.types.capex;
  const vsPrev = c.filters.period === 'all' ? null : `vs. the ${PERIODS.find((p) => p.key === c.filters.period)!.label.toLowerCase()} before`;
  const change = (now: number | null, prev: number | null) => {
    if (now == null || prev == null || !vsPrev || prev <= 0) return null;
    const d = now / prev - 1;
    return { text: Math.abs(d) < 0.005 ? `Same as ${vsPrev.slice(4)}` : `${d > 0 ? '▲' : '▼'} ${pct(Math.abs(d))} ${vsPrev}`, good: Math.abs(d) < 0.005 ? null : d > 0 };
  };

  return (
    <div>
      <Filters {...c} />

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <Kpi title="Avg opex contract" value={o.signed ? mShort(f, o.tcv.avg ?? 0) : '—'} sub={o.signed ? <>ARR {m(f, o.arr.avg)} / yr</> : undefined} delta={change(o.tcv.avg, o.prevTcv)} note={`Over the term · ${o.signed} signed`} />
        <Kpi title="Avg capex contract" value={x.signed ? mShort(f, x.tcv.avg ?? 0) : '—'} sub={x.signed ? <>ARR {m(f, x.arr.avg)} / yr</> : undefined} delta={change(x.tcv.avg, x.prevTcv)} note={`Over ownership · ${x.signed} signed`} />
        <Kpi title="Avg subscription rate" value={r.rate.avg != null ? m(f, r.rate.avg) : '—'} unit={r.rate.avg != null ? '/ bed / mo' : undefined} sub={r.rate.avg != null && r.rate.list ? `${pct(1 - r.rate.avg / r.rate.list)} off the ${m(f, r.rate.list)} list` : undefined} note="Signed opex deals, after the pilot" />
        <Kpi title="Needed pricing approval" value={<>{r.approval.needed}<span className="ml-1 text-[15px] font-medium text-teton-ui-gray">of {r.approval.of}</span></>} note="Deals with a version saved in this period" />
      </div>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] gap-4">
        <Section title="Contract value by quarter" sub="average per signed deal, over the term">
          <QuarterBars r={r} f={f} />
          <Legend items={[{ label: 'Opex (subscription)', color: OPEX_COLOR }, { label: 'Capex (purchase)', color: CAPEX_COLOR }]} />
        </Section>
        <Section title="Opex vs. capex" sub="this period">
          <OpexCapex r={r} f={f} />
        </Section>
      </div>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section title="Where subscription rates land" sub="per bed per month · signed opex deals">
          {r.rates.values.length ? (
            <>
              <RateHistogram r={r} f={f} />
              <p className="mt-2 text-[12px] text-teton-ui-gray">Each bar counts deals at that rate. The dashed lines mark the floor (half of list) and the list price.</p>
            </>
          ) : (
            <Empty />
          )}
        </Section>
        <Section title="Discount vs. deal size" sub="off list, by beds · deals worked this period">
          {r.scatter.length ? (
            <>
              <Scatter r={r} />
              <Legend items={[{ label: 'Won', color: WON }, { label: 'Lost', color: LOST }, { label: 'Open', color: OPEN, hollow: true }, { label: 'Trend', color: MUTED, dash: true }]} />
            </>
          ) : (
            <Empty>No priced deals in this period.</Empty>
          )}
        </Section>
      </div>

      <div className="mt-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Section title="Win rate by discount" sub="closed deals, won or lost">
          <p className="mt-1 text-[12.5px] text-teton-ui-gray">Does a deeper discount win more often?</p>
          <HBars label="Win rate by discount" max={1} format={(n) => pct(n)} rows={r.bands.map((b) => ({ key: b.key, label: b.label, value: b.winRate, color: WON, note: b.won + b.lost ? `${b.won + b.lost} closed` : undefined, title: `${b.label} off: ${b.won} won, ${b.lost} lost` }))} />
        </Section>
        <Section title="Worth a look">
          <Findings items={findings} />
        </Section>
      </div>

      <Section title="Price by product" sub="signed deals · what was charged against list" className="mt-4">
        <Products r={r} f={f} />
        <p className="mt-2.5 text-[12px] text-teton-ui-gray">
          Full prices after any pilot or introductory rate. Installation:{' '}
          {r.install.waived + r.install.credited + r.install.full ? `${r.install.waived} waived, ${r.install.credited} with a credit, ${r.install.full} at full price.` : 'none on signed deals.'}
        </p>
      </Section>

      <p className="mt-4 text-[12px] leading-relaxed text-teton-ui-gray">
        Contract values come from each deal’s active version: the total over the term (opex: pilot, one-time and subscription fees; capex: equipment, software and renewals over the ownership period), with its annual recurring value. Win rate counts deals signed against deals archived as lost.
      </p>
    </div>
  );
}

function QuarterBars({ r, f }: { r: PricingReport; f: MoneyFormat }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const H = 220;
  const L = 48;
  const B = 24;
  const T = 18;
  const top = niceMax(Math.max(1, ...r.quarters.flatMap((q) => [q.opex.avg ?? 0, q.capex.avg ?? 0])));
  const pw = Math.max(0, w - L - 4);
  const gw = pw / r.quarters.length;
  const bw = Math.min(40, gw * 0.3);
  const y = (v: number) => T + (H - T - B) * (1 - v / top);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => t * top);
  const labels = gw >= 110;
  const none = r.quarters.every((q) => !q.opex.n && !q.capex.n);
  return (
    <div ref={ref} className="mt-3 w-full">
      {none ? (
        <Empty>No deals signed in the last four quarters.</Empty>
      ) : (
        w > 0 && (
          <svg width={w} height={H} role="img" aria-label="Average contract value per signed deal by quarter, opex and capex">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={L} x2={w} y1={y(t)} y2={y(t)} stroke={GRID} />
                <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill={MUTED}>{mShort(f, t)}</text>
              </g>
            ))}
            {r.quarters.map((q, i) => {
              const cx = L + gw * i + gw / 2;
              const bars = [
                { k: 'opex', s: q.opex, c: OPEX_COLOR, x: cx - bw - 1 },
                { k: 'capex', s: q.capex, c: CAPEX_COLOR, x: cx + 1 },
              ];
              return (
                <g key={q.key}>
                  {bars.map((b) =>
                    b.s.avg != null ? (
                      <g key={b.k}>
                        <path d={barPath(b.x, y(b.s.avg), bw, y(0) - y(b.s.avg))} fill={b.c}>
                          <title>{`${q.label} · ${b.k === 'opex' ? 'Opex' : 'Capex'}: ${m(f, b.s.avg)} average over ${b.s.n} signed`}</title>
                        </path>
                        {labels && <text x={b.x + bw / 2} y={y(b.s.avg) - 5} textAnchor="middle" fontSize={11} fontWeight={600} fill="#2B2F36">{mShort(f, b.s.avg)}</text>}
                      </g>
                    ) : null,
                  )}
                  <text x={cx} y={H - 6} textAnchor="middle" fontSize={11} fill={MUTED}>{q.label}</text>
                </g>
              );
            })}
          </svg>
        )
      )}
    </div>
  );
}

function OpexCapex({ r, f }: { r: PricingReport; f: MoneyFormat }) {
  const o = r.types.opex;
  const c = r.types.capex;
  const split = (a: number, b: number, label: string) => {
    const t = a + b;
    return (
      <div className="grid grid-cols-[58px_minmax(0,1fr)] items-center gap-2.5">
        <span className="text-[12.5px] font-semibold">{label}</span>
        {t ? (
          <span className="flex h-[22px] gap-[2px] overflow-hidden rounded-[5px] text-[11px] font-bold text-white" title={`${label}: ${a} opex, ${b} capex`}>
            {a > 0 && <span className="flex items-center px-1.5 whitespace-nowrap" style={{ width: `${(a / t) * 100}%`, background: OPEX_COLOR }}>{a / t >= 0.18 ? `${a} · ${pct(a / t)}` : ''}</span>}
            {b > 0 && <span className="flex items-center justify-end px-1.5 whitespace-nowrap" style={{ width: `${(b / t) * 100}%`, background: CAPEX_COLOR }}>{b / t >= 0.18 ? `${b} · ${pct(b / t)}` : ''}</span>}
          </span>
        ) : (
          <span className="text-[12px] text-teton-ui-gray">None</span>
        )}
      </div>
    );
  };
  const days = (n: number | null) => (n == null ? '—' : `${Math.round(n)}`);
  const rows: Array<[string, string, string]> = [
    ['Win rate', pct(o.winRate), pct(c.winRate)],
    ['Median days to sign', days(o.daysToSign), days(c.daysToSign)],
    ['Avg beds', o.beds == null ? '—' : String(Math.round(o.beds)), c.beds == null ? '—' : String(Math.round(c.beds))],
    ['Avg ARR', o.arr.avg == null ? '—' : m(f, o.arr.avg), c.arr.avg == null ? '—' : m(f, c.arr.avg)],
    ['First-year value per bed', o.perBed == null ? '—' : m(f, o.perBed), c.perBed == null ? '—' : m(f, c.perBed)],
  ];
  return (
    <div className="mt-3">
      <div className="space-y-2">
        {split(o.quoted, c.quoted, 'Quoted')}
        {split(o.signed, c.signed, 'Signed')}
      </div>
      <Legend items={[{ label: 'Opex', color: OPEX_COLOR }, { label: 'Capex', color: CAPEX_COLOR }]} />
      <table className="mt-3 w-full text-[13px]">
        <thead>
          <tr><Th /><Th right>Opex</Th><Th right>Capex</Th></tr>
        </thead>
        <tbody>
          {rows.map(([k, a, b]) => (
            <tr key={k} className="border-b border-[#F3F0EA] last:border-0">
              <Td className="text-teton-ui-gray">{k}</Td>
              <Td right className="tabular-nums font-semibold">{a}</Td>
              <Td right className="tabular-nums font-semibold">{b}</Td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function niceStep(span: number): number {
  const raw = span / 10;
  const p = Math.pow(10, Math.floor(Math.log10(raw || 1)));
  const n = raw / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function RateHistogram({ r, f }: { r: PricingReport; f: MoneyFormat }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const v = r.rates.values;
  const marks = [r.rates.floor, r.rates.list].filter((x): x is number => x != null);
  const rawLo = Math.min(...v, ...marks);
  const rawHi = Math.max(...v, ...marks);
  const step = niceStep(Math.max(1, rawHi - rawLo));
  const lo = Math.floor(rawLo / step) * step;
  const hi = Math.floor(rawHi / step) * step + step;
  const n = Math.max(1, Math.round((hi - lo) / step));
  const counts = new Array(n).fill(0);
  for (const x of v) counts[Math.min(n - 1, Math.floor((x - lo) / step))]++;
  const H = 200;
  const L = 28;
  const B = 24;
  const T = 22;
  const pw = Math.max(0, w - L - 6);
  const top = Math.max(1, ...counts);
  const xs = (val: number) => L + ((val - lo) / (hi - lo)) * pw;
  const y = (c: number) => T + (H - T - B) * (1 - c / top);
  const bw = pw / n;
  const tickEvery = Math.ceil(n / Math.max(2, Math.floor(pw / 56)));
  return (
    <div ref={ref} className="mt-3 w-full">
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label="How many signed opex deals landed at each subscription rate">
          {[0, Math.ceil(top / 2), top].filter((t, i, a) => a.indexOf(t) === i).map((t) => (
            <g key={t}>
              <line x1={L} x2={w} y1={y(t)} y2={y(t)} stroke={GRID} />
              <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill={MUTED}>{t}</text>
            </g>
          ))}
          {counts.map((c, i) =>
            c ? (
              <path key={i} d={barPath(L + bw * i + 1, y(c), Math.max(1, bw - 2), y(0) - y(c))} fill={OPEX_COLOR}>
                <title>{`${m(f, lo + step * i)}–${m(f, lo + step * (i + 1))}: ${c} ${c === 1 ? 'deal' : 'deals'}`}</title>
              </path>
            ) : null,
          )}
          {counts.map((_, i) => (i % tickEvery === 0 ? <text key={i} x={L + bw * i} y={H - 6} textAnchor="middle" fontSize={11} fill={MUTED}>{m(f, lo + step * i)}</text> : null))}
          {r.rates.floor != null && <Mark x={xs(r.rates.floor)} label="Floor" color="#B4372C" T={T} H={H - B} anchor="start" />}
          {r.rates.list != null && <Mark x={xs(r.rates.list)} label="List" color="#2B2F36" T={T} H={H - B} anchor="end" />}
          {r.rates.median != null && (
            <g>
              <path d={`M${xs(r.rates.median) - 5},${H - B + 9}L${xs(r.rates.median)},${H - B + 2}L${xs(r.rates.median) + 5},${H - B + 9}Z`} fill="#2B2F36">
                <title>{`Median ${m(f, r.rates.median)}`}</title>
              </path>
            </g>
          )}
        </svg>
      )}
      {r.rates.median != null && <p className="text-[12px] text-teton-ui-gray">▲ Median {m(f, r.rates.median)}</p>}
    </div>
  );
}
function Mark({ x, label, color, T, H, anchor }: { x: number; label: string; color: string; T: number; H: number; anchor: 'start' | 'end' }) {
  return (
    <g>
      <line x1={x} x2={x} y1={T - 4} y2={H} stroke={color} strokeWidth={1.5} strokeDasharray="4 3" />
      <text x={anchor === 'start' ? x + 4 : x - 4} y={T - 8} textAnchor={anchor} fontSize={11} fontWeight={600} fill={color}>{label}</text>
    </g>
  );
}

function Scatter({ r }: { r: PricingReport }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const pts = r.scatter;
  const H = 230;
  const L = 40;
  const B = 34;
  const T = 12;
  const bigX = Math.max(...pts.map((p) => p.beds));
  const xStep = bigX > 400 ? 100 : 50;
  const maxX = Math.max(xStep, Math.ceil(bigX / xStep) * xStep);
  const maxY = Math.max(0.1, Math.ceil(Math.max(...pts.map((p) => p.discount)) * 10) / 10);
  const minY = Math.min(0, Math.floor(Math.min(...pts.map((p) => p.discount)) * 20) / 20);
  const pw = Math.max(0, w - L - 10);
  const x = (b: number) => L + (b / maxX) * pw;
  const y = (d: number) => T + (H - T - B) * (1 - (d - minY) / (maxY - minY));
  // Least-squares trend over every point.
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p.beds, 0) / n;
  const my = pts.reduce((s, p) => s + p.discount, 0) / n;
  const sxx = pts.reduce((s, p) => s + (p.beds - mx) ** 2, 0);
  const slope = sxx ? pts.reduce((s, p) => s + (p.beds - mx) * (p.discount - my), 0) / sxx : 0;
  const lineAt = (b: number) => Math.max(minY, Math.min(maxY, my + slope * (b - mx)));
  const xMin = Math.min(...pts.map((p) => p.beds));
  const xMax = Math.max(...pts.map((p) => p.beds));
  const yTicks = [...(minY < 0 ? [minY] : []), 0, maxY / 2, maxY];
  const xTicks = [0, maxX / 2, maxX];
  const color = { won: WON, lost: LOST, open: OPEN };
  return (
    <div ref={ref} className="mt-3 w-full">
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label="Each deal's discount off list against its beds, won, lost or open">
          {yTicks.map((t) => (
            <g key={t}>
              <line x1={L} x2={w} y1={y(t)} y2={y(t)} stroke={GRID} />
              <text x={L - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill={MUTED}>{pct(t)}</text>
            </g>
          ))}
          {xTicks.map((t) => (
            <text key={t} x={x(t)} y={H - B + 16} textAnchor={t === 0 ? 'start' : t === maxX ? 'end' : 'middle'} fontSize={11} fill={MUTED}>{Math.round(t)}</text>
          ))}
          <text x={L + pw / 2} y={H - 3} textAnchor="middle" fontSize={11} fill={MUTED}>Beds</text>
          {n >= 4 && xMax > xMin && <line x1={x(xMin)} x2={x(xMax)} y1={y(lineAt(xMin))} y2={y(lineAt(xMax))} stroke={MUTED} strokeWidth={1.5} strokeDasharray="5 4" />}
          {pts.map((p) => (
            <a key={p.dealId} href={p.quoteId ? `/quotes/${p.quoteId}` : undefined}>
              <circle cx={x(p.beds)} cy={y(p.discount)} r={5} fill={p.outcome === 'open' ? '#fff' : color[p.outcome]} stroke={p.outcome === 'open' ? OPEN : '#fff'} strokeWidth={p.outcome === 'open' ? 1.75 : 1}>
                <title>{`${p.name} · ${p.beds} beds · ${pct(p.discount)} off list · ${p.outcome === 'won' ? 'Won' : p.outcome === 'lost' ? 'Lost' : 'Open'}`}</title>
              </circle>
            </a>
          ))}
        </svg>
      )}
    </div>
  );
}

function Products({ r, f }: { r: PricingReport; f: MoneyFormat }) {
  if (!r.products.length) return <Empty />;
  return (
    <div className="mt-2.5 overflow-x-auto">
      <table className="w-full text-[13px]">
        <thead>
          <tr>
            <Th>Product</Th>
            <Th right>On deals</Th>
            <Th right>Avg price</Th>
            <Th right className="max-sm:hidden">List</Th>
            <Th right>Off list</Th>
            <Th right className="max-sm:hidden">Below floor</Th>
            <Th className="max-md:hidden w-[200px]">Spread (lowest–highest, ● avg)</Th>
          </tr>
        </thead>
        <tbody>
          {r.products.map((p) => {
            const span = Math.max(p.list, p.max) || 1;
            return (
              <tr key={p.sku} className="border-b border-[#F3F0EA] last:border-0">
                <Td className="font-medium">{p.name}</Td>
                <Td right className="tabular-nums">{p.deals}</Td>
                <Td right className="tabular-nums whitespace-nowrap">{m(f, p.avg)}<span className="ml-0.5 text-[11.5px] text-teton-ui-gray">{p.unit}</span></Td>
                <Td right className="tabular-nums max-sm:hidden">{m(f, p.list)}</Td>
                <Td right className={`tabular-nums font-semibold ${p.off >= 0.2 ? 'text-[#B4372C]' : ''}`}>{pct(Math.max(0, p.off))}</Td>
                <Td right className="tabular-nums max-sm:hidden">{p.belowFloor}</Td>
                <Td className="max-md:hidden">
                  <span className="relative block h-[14px]" title={`${m(f, p.min)} to ${m(f, p.max)}, average ${m(f, p.avg)}, list ${m(f, p.list)}`}>
                    <span className="absolute top-[6px] h-[3px] rounded-full bg-[#C7DDF6]" style={{ left: `${(p.min / span) * 100}%`, width: `${Math.max(1, ((p.max - p.min) / span) * 100)}%` }} />
                    <span className="absolute top-[2.5px] h-[9px] w-[9px] -ml-[4.5px] rounded-full" style={{ left: `${(p.avg / span) * 100}%`, background: OPEX_COLOR }} />
                    <span className="absolute top-0 h-[14px] w-[2px] -ml-px bg-[#2B2F36]" style={{ left: `${(p.list / span) * 100}%` }} />
                  </span>
                </Td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

