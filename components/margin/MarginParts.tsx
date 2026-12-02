'use client';

/**
 * Pieces of the internal deal margin, shared by the results page section and the 2-page PDF report: number formats,
 * the charts (cash curve, cost stack, pilot-exit waterfall, sensitivity tornado, bar rows) and the "Reading it" notes.
 */
import { useState } from 'react';
import { COST_DEF, COST_KEYS, formatCost, type CostInputs, type CostKey } from '@/lib/margin/costBook';
import type { CommunityMargin, DealMargin } from '@/lib/margin/dealMargin';

export const C = { good: '#2aac6b', crit: '#dc4c4d', ink: '#15181d', s1: '#3F8CEA', s2: '#7FB2F0', s3: '#2F9E62', s4: '#F2A93B', s5: '#8E7CE0', s6: '#A9B1BC' };

const sign = (n: number) => (n < 0 ? '−' : '');
/** $1.23M / $521.7K / $950. */
export const money = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e6) return `${sign(n)}$${(a / 1e6).toFixed(2)}M`;
  if (a >= 1e4) return `${sign(n)}$${(a / 1e3).toFixed(0)}K`;
  if (a >= 1e3) return `${sign(n)}$${(a / 1e3).toFixed(1)}K`;
  return `${sign(n)}$${Math.round(a)}`;
};
export const usd = (n: number) => `${sign(n)}$${Math.round(Math.abs(n)).toLocaleString('en-US')}`;
export const pct = (f: number) => `${Math.round(f * 1000) / 10}%`;
export const mo = (n: number | null, unit = ' mo') => (n == null ? 'Never' : n <= 0 ? (unit ? 'At signing' : '0') : `${(Math.round(n * 10) / 10).toFixed(1)}${unit}`);

/** The parts of the upfront cost, largest first. */
export function costParts(t: CommunityMargin): Array<{ label: string; value: number; color: string }> {
  return [
    { label: 'Installation labour', value: t.labour, color: C.s1 },
    { label: 'Compute units', value: t.computeHw, color: C.s2 },
    { label: 'Sensors', value: t.sensorHw, color: C.s3 },
    { label: 'Walkthrough & survey', value: t.survey, color: C.s4 },
    { label: 'Teton on-site travel', value: t.travel, color: C.s5 },
    { label: 'Freight', value: t.freight, color: C.s6 },
  ]
    .filter((p) => p.value > 0)
    .sort((a, b) => b.value - a.value);
}

/** A labelled horizontal bar (value against a max). */
export function BarRow({ label, value, max, color, text, bold }: { label: React.ReactNode; value: number; max: number; color: string; text?: React.ReactNode; bold?: boolean }) {
  return (
    <div className="my-1.5 grid grid-cols-[minmax(84px,auto)_minmax(0,1fr)_minmax(72px,auto)] items-center gap-2.5 text-[12.5px]">
      <span className={bold ? 'font-bold' : ''}>{label}</span>
      <span className="relative h-3 overflow-hidden rounded-full bg-[#F3F1EC]">
        <span className="block h-full rounded-r-full transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0}%`, background: color }} />
      </span>
      <span className="whitespace-nowrap text-right font-semibold tabular-nums">{text ?? money(value)}</span>
    </div>
  );
}

const niceStep = (span: number, n = 4) => {
  const raw = span / n;
  const p = 10 ** Math.floor(Math.log10(raw || 1));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((s) => s >= raw) ?? p * 10;
};

/** Cumulative cash by month after signing: red below zero, green above, the lowest point and break-even marked. */
export function CashChart({ m, interactive = true, height = 240, ghost }: { m: DealMargin; interactive?: boolean; height?: number; /** The deal as it stands, drawn dashed under a what-if. */ ghost?: DealMargin | null }) {
  const [hover, setHover] = useState<number | null>(null);
  const rows = m.cash;
  const W = 640;
  const H = height;
  const L = 52;
  const R = 12;
  const T = 16;
  const B = 24;
  const g = ghost?.cash ?? [];
  const last = Math.max(rows[rows.length - 1]?.month ?? 1, g[g.length - 1]?.month ?? 0);
  const lo = Math.min(0, ...rows.map((r) => r.cum), ...g.map((r) => r.cum));
  const hi = Math.max(0, ...rows.map((r) => r.cum), ...g.map((r) => r.cum));
  const step = niceStep(hi - lo || 1);
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step || step;
  const x = (mm: number) => L + (mm / Math.max(1, last)) * (W - L - R);
  const y = (v: number) => T + ((max - v) / (max - min || 1)) * (H - T - B);
  let d = `M${x(0)},${y(0)}`;
  rows.forEach((r, i) => (d += i ? ` H${x(r.month)} V${y(r.cum)}` : ` V${y(r.cum)}`));
  const area = `${d} H${x(last)} V${y(0)} Z`;
  let gd = '';
  g.forEach((r, i) => (gd += i ? ` H${x(r.month)} V${y(r.cum)}` : `M${x(0)},${y(0)} V${y(r.cum)}`));
  const ticks: number[] = [];
  for (let v = min; v <= max + 1e-6; v += step) ticks.push(v);
  const xStep = last > 48 ? 12 : 6;
  const id = `c${Math.round(Math.abs(lo) + hi) % 100000}`;
  const be = m.breakEvenMonth;
  const h = hover != null ? rows.find((r) => r.month === hover) : null;
  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Cumulative cash by month after signing" onMouseLeave={() => setHover(null)}>
        <defs>
          <clipPath id={`${id}n`}>
            <rect x="0" y={y(0)} width={W} height={H} />
          </clipPath>
          <clipPath id={`${id}p`}>
            <rect x="0" y="0" width={W} height={y(0)} />
          </clipPath>
        </defs>
        {ticks.map((v) => (
          <g key={v}>
            <line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke={Math.abs(v) < 1e-6 ? '#9AA3AE' : '#EEECE6'} />
            <text x={L - 6} y={y(v) + 3.5} textAnchor="end" fontSize="10" fill="#8A919C">
              {Math.abs(v) < 1e-6 ? '0' : money(v)}
            </text>
          </g>
        ))}
        {Array.from({ length: Math.floor(last / xStep) + 1 }, (_, i) => i * xStep).map((mm) => (
          <text key={mm} x={x(mm)} y={H - 6} textAnchor="middle" fontSize="10" fill="#8A919C">
            {mm}
          </text>
        ))}
        <path d={area} fill={C.crit} opacity=".12" clipPath={`url(#${id}n)`} />
        <path d={area} fill={C.good} opacity=".14" clipPath={`url(#${id}p)`} />
        {gd && <path d={gd} fill="none" stroke="#9AA3AE" strokeWidth="1.6" strokeDasharray="5 4" />}
        <path d={d} fill="none" stroke={C.crit} strokeWidth="2" clipPath={`url(#${id}n)`} />
        <path d={d} fill="none" stroke={C.good} strokeWidth="2" clipPath={`url(#${id}p)`} />
        {m.lowest.cash < 0 && (
          <g>
            <circle cx={x(m.lowest.month)} cy={y(m.lowest.cash)} r="4.5" fill={C.crit} stroke="#fff" strokeWidth="2" />
            <text x={x(m.lowest.month) + 8} y={Math.min(H - B - 4, y(m.lowest.cash) + 14)} fontSize="10.5" fontWeight="700" fill={C.ink}>
              Lowest {money(m.lowest.cash)} · month {m.lowest.month}
            </text>
          </g>
        )}
        {be != null && (
          <g>
            <line x1={x(be)} x2={x(be)} y1={T} y2={H - B} stroke={C.ink} strokeDasharray="3 3" opacity=".35" />
            <circle cx={x(be)} cy={y(rows.find((r) => r.month === be)?.cum ?? 0)} r="4.5" fill={C.good} stroke="#fff" strokeWidth="2" />
            <text x={x(be) + 6} y={T + 10} fontSize="10.5" fontWeight="700" fill={C.ink}>
              Break-even · month {be}
              {ghost && ghost.breakEvenMonth !== be ? ` (was ${ghost.breakEvenMonth ?? 'not in term'})` : ''}
            </text>
          </g>
        )}
        {m.termEndMonth <= last && (
          <g>
            <line x1={x(m.termEndMonth)} x2={x(m.termEndMonth)} y1={T} y2={H - B} stroke={C.ink} strokeDasharray="3 3" opacity=".2" />
            <text x={x(m.termEndMonth) - 6} y={T + 24} textAnchor="end" fontSize="10" fill="#6B7380">
              Term ends · month {m.termEndMonth}
            </text>
          </g>
        )}
        {interactive && (
          <>
            {h && <line x1={x(h.month)} x2={x(h.month)} y1={T} y2={H - B} stroke={C.ink} opacity=".3" />}
            <rect
              x={L}
              y={T}
              width={W - L - R}
              height={H - T - B}
              fill="transparent"
              onMouseMove={(e) => {
                const r = (e.currentTarget.ownerSVGElement as SVGSVGElement).getBoundingClientRect();
                const px = ((e.clientX - r.left) / r.width) * W;
                setHover(Math.max(0, Math.min(last, Math.round(((px - L) / (W - L - R)) * last))));
              }}
            />
          </>
        )}
      </svg>
      {h && (
        <div className="pointer-events-none absolute top-2 z-10 whitespace-nowrap rounded-lg bg-[#15181d] px-2.5 py-1.5 text-[11.5px] text-white shadow" style={{ left: `min(calc(${(x(h.month) / W) * 100}% + 10px), calc(100% - 190px))` }}>
          <b className="block text-[12px]">Month {h.month}</b>
          Cash out {usd(h.out)} · in {usd(h.in)}
          <br />
          Running total {usd(h.cum)}
        </div>
      )}
    </div>
  );
}

/** One stacked bar that adds up to the upfront cost. */
export function CostStack({ t }: { t: CommunityMargin }) {
  const parts = costParts(t);
  const total = parts.reduce((s, p) => s + p.value, 0) || 1;
  return (
    <div className="flex h-5 gap-[2px] overflow-hidden rounded-md">
      {parts.map((p) => (
        <span key={p.label} title={`${p.label}: ${usd(p.value)} (${pct(p.value / total)})`} style={{ flex: p.value, background: p.color }} />
      ))}
    </div>
  );
}

/** Sunk cost and removal down, fees kept and reusable hardware back up, to the net result. */
export function ExitWaterfall({ exit }: { exit: NonNullable<CommunityMargin['exit']> }) {
  const steps: Array<[string, number]> = [
    ['Sunk', -exit.sunk],
    ['Removal', -exit.removal],
    ['Fees kept', exit.kept],
    ['Hardware back', exit.reusable],
  ];
  const W = 360;
  const H = 170;
  const T = 14;
  const B = 24;
  let run = 0;
  const levels = [0];
  for (const [, v] of steps) levels.push((run += v));
  const min = Math.min(0, ...levels);
  const max = Math.max(0, ...levels);
  const span = max - min || 1;
  const y = (v: number) => T + ((max - v) / span) * (H - T - B);
  const bw = 54;
  const gap = (W - 5 * bw) / 6;
  run = 0;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="If communities end in the pilot">
      <line x1="0" x2={W} y1={y(0)} y2={y(0)} stroke="#9AA3AE" />
      {steps.map(([n, v], i) => {
        const a = run;
        const b = (run += v);
        const xx = gap + i * (bw + gap);
        const top = Math.min(y(a), y(b));
        const hgt = Math.max(1, Math.abs(y(a) - y(b)));
        return (
          <g key={n}>
            <rect x={xx} y={top} width={bw} height={hgt} rx="3" fill={v < 0 ? C.crit : C.good} opacity={v < 0 ? 1 : 0.85}>
              <title>{`${n}: ${usd(v)}`}</title>
            </rect>
            <text x={xx + bw / 2} y={H - 7} textAnchor="middle" fontSize="10" fill="#6B7380">
              {n}
            </text>
            <text x={xx + bw / 2} y={top - 4 >= T ? top - 4 : top + hgt + 12 <= H - B ? top + hgt + 12 : top + 13} textAnchor="middle" fontSize="10" fontWeight="700" fill={top - 4 < T && top + hgt + 12 > H - B ? '#fff' : C.ink}>
              {money(v)}
            </text>
          </g>
        );
      })}
      {(() => {
        const xx = gap + 4 * (bw + gap);
        const top = Math.min(y(0), y(run));
        const hgt = Math.max(1, Math.abs(y(run) - y(0)));
        return (
          <g>
            <rect x={xx} y={top} width={bw} height={hgt} rx="3" fill={C.ink}>
              <title>{`Net result: ${usd(run)}`}</title>
            </rect>
            <text x={xx + bw / 2} y={H - 7} textAnchor="middle" fontSize="10" fill="#6B7380">
              Net
            </text>
            <text x={xx + bw / 2} y={top - 4 >= T ? top - 4 : top + hgt + 12 <= H - B ? top + hgt + 12 : top + 13} textAnchor="middle" fontSize="10" fontWeight="700" fill={top - 4 < T && top + hgt + 12 > H - B ? '#fff' : C.ink}>
              {money(run)}
            </text>
          </g>
        );
      })()}
    </svg>
  );
}

/** Time to recoup with each cost or price 20% lower / higher, longest bar first. */
export function Tornado({ m, compact }: { m: DealMargin; compact?: boolean }) {
  const base = m.total.recoup;
  const rows = m.sensitivity.filter((s) => s.low != null && s.high != null);
  if (base == null || !rows.length) return <p className="text-[12.5px] text-[#6B7380]">This deal doesn’t recoup, so there’s nothing to compare.</p>;
  if (base <= 0) return <p className={`text-[#6B7380] ${compact ? 'text-[10px]' : 'text-[12.5px]'}`}>The fees up front already cover the cost to deliver, so it’s recouped at signing.</p>;
  const lo = Math.floor(Math.min(base, ...rows.map((s) => s.low!)));
  const hi = Math.ceil(Math.max(base, ...rows.map((s) => s.high!)));
  const at = (v: number) => ((v - lo) / (hi - lo || 1)) * 100;
  return (
    <div>
      {rows.map((s) => (
        <div key={s.key} className={`grid grid-cols-[minmax(110px,auto)_minmax(0,1fr)_76px] items-center gap-2.5 ${compact ? 'my-[3px] text-[10px]' : 'my-2 text-[12.5px]'}`}>
          <span>{s.label}</span>
          <span className={`relative ${compact ? 'h-2.5' : 'h-3.5'}`}>
            <span className="absolute top-0 h-full rounded-l-[3px]" style={{ left: `${at(s.low!)}%`, width: `${at(base) - at(s.low!)}%`, background: C.good }} title={`${s.label}: ${mo(s.low, ' months')}`} />
            <span className="absolute top-0 h-full rounded-r-[3px]" style={{ left: `${at(base)}%`, width: `${at(s.high!) - at(base)}%`, background: C.crit }} title={`${s.label}: ${mo(s.high, ' months')}`} />
            <span className="absolute -bottom-1 -top-1 w-[2px] bg-[#15181d]" style={{ left: `${at(base)}%` }} />
          </span>
          <span className="text-right tabular-nums text-[#4E5562]">
            {mo(s.low, '')}–{mo(s.high, '')}
          </span>
        </div>
      ))}
      <p className={`flex flex-wrap gap-3 text-[#6B7380] ${compact ? 'mt-1.5 text-[9px]' : 'mt-2 text-[11.5px]'}`}>
        <span>
          <i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-[-1px]" style={{ background: C.good }} />
          Recoups sooner
        </span>
        <span>
          <i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm align-[-1px]" style={{ background: C.crit }} />
          Recoups later
        </span>
        <span>
          Scale {lo}–{hi} months · base {mo(base, ' months')}
        </span>
      </p>
    </div>
  );
}

/** Cost inputs behind each sensitivity row (to flag the ones that are assumptions). */
const SENS_COSTS: Record<string, CostKey[]> = { labour: ['installRoom', 'installSensor'], computeUnit: ['computeUnit'], sensor: ['sensor'], support: ['support'], cloud: ['cloud'] };

export interface Reading {
  tone: 'ok' | 'warn';
  title: string;
  text: string;
}

/** Three short notes on what matters most for this deal. */
export function readingOf(m: DealMargin, inputs: CostInputs): Reading[] {
  const t = m.total;
  const out: Reading[] = [];
  const base = t.recoup;
  const sens = m.sensitivity.filter((s) => s.low != null && s.high != null);
  if (base == null) {
    out.push({ tone: 'warn', title: 'It doesn’t recoup.', text: `Running costs (${money(t.runningMonthly)} a month) are at or above the recurring fees (${money(t.recurringMonthly)}), so the upfront cost is never paid back.` });
  } else if (base <= 0) {
    out.push({ tone: 'ok', title: 'Recouped at signing.', text: `One-time fees (${money(t.oneTime)}) cover the upfront cost (${money(t.upfront)}), so Teton has nothing to win back.` });
  } else if (sens[0]) {
    const s = sens[0];
    const name = s.key === 'recurring' || s.key === 'oneTime' ? `The ${s.label.toLowerCase()}` : s.label;
    out.push({ tone: 'ok', title: `${name} matter${s.key === 'recurring' || s.key === 'oneTime' ? '' : 's'} most.`, text: `A 20% move shifts time to recoup by about ${mo(base - s.low!, '')} to ${mo(s.high! - base, '')} months (base ${mo(base, ' months')}).` });
  }
  const parts = costParts(t);
  const big = parts[0];
  if (big && t.upfront > 0) {
    const share = pct(big.value / t.upfront);
    const extra = big.label === 'Installation labour' && t.target.saving > 0 && t.target.recoup != null ? `, and target install rates alone take recoup to ${mo(t.target.recoup, ' months')}` : '';
    out.push({ tone: 'ok', title: `${big.label} is the biggest cost to manage.`, text: `It’s ${share} of the upfront cost${extra}.` });
  }
  const assumed = COST_KEYS.filter((k) => inputs[k].source === 'assumption');
  if (assumed.length) {
    const moving = sens.filter((s) => (SENS_COSTS[s.key] ?? []).some((k) => assumed.includes(k)));
    const top = moving[0];
    out.push({
      tone: 'warn',
      title: `${assumed.length} of ${COST_KEYS.length} costs are assumptions.`,
      text: top && base != null && base > 0 ? (top.high! - top.low! < 0.2 ? `None of them moves recoup much (${top.label.toLowerCase()}: ${mo(top.low, '')}–${mo(top.high, ' months')}), but firm them up before quoting at scale.` : `Of those, ${top.label.toLowerCase()} moves recoup most (${mo(top.low, '')}–${mo(top.high, ' months')}). Firm them up before quoting at scale.`) : `${assumed.slice(0, 3).map((k) => COST_DEF[k].label).join(', ')}${assumed.length > 3 ? '…' : ''}. Firm them up before quoting at scale.`,
    });
  } else {
    out.push({ tone: 'ok', title: 'No assumptions.', text: 'Every cost input is measured, a partner list price or derived.' });
  }
  return out;
}

export const inputLine = (inputs: CostInputs, k: CostKey) => `${formatCost(k, inputs[k].value)} ${COST_DEF[k].kind === 'months' ? '' : COST_DEF[k].unit.replace(/^per /, '/ ')}`.trim();
