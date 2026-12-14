'use client';

/**
 * Pieces the Pricing and Pilots tabs share: cards, filters, findings, tables, and charts drawn at the width they
 * get (so labels stay the same size on a phone).
 */
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { SegGroup } from '@/components/form/SegGroup';
import { useInsightsNav } from './InsightsShell';
import { PERIODS, type Finding, type InsightsFilters } from '@/lib/insights/pricing';
import { formatMoney, formatMoneyShort, type MoneyFormat } from '@/lib/money';

export const EYEBROW = 'text-[10.5px] font-extrabold uppercase tracking-[1px] text-teton-ui-gray';
export const CARD = 'rounded-2xl border border-[#E7E2D9] bg-white';
export const MUTED = '#8A919C';
export const GRID = '#EEE9E0';

export const pct = (x: number | null | undefined) => (x == null ? '—' : `${Math.round(x * 100)}%`);
export const m = (f: MoneyFormat, n: number | null | undefined) => formatMoney(f, n);
export const mShort = (f: MoneyFormat, n: number) => formatMoneyShort(f, n);

export interface Common {
  filters: InsightsFilters;
  money: MoneyFormat;
  markets: Array<{ code: string; name: string }>;
  market: string | null;
  owners: Array<{ id: number; name: string }>;
  otherCurrency: number;
}

/** Period, deal type, market and owner. */
export function Filters({ filters: f, markets, market, owners, otherCurrency, money }: Common) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const nav = useInsightsNav();
  const [, start] = useTransition();
  const [period, setPeriod] = useState<string>(f.period);
  useEffect(() => setPeriod(f.period), [f.period]);
  const go = (key: string, value: string | null) => {
    const q = new URLSearchParams(params.toString());
    if (value) q.set(key, value);
    else q.delete(key);
    const href = `${pathname}?${q.toString()}`;
    if (nav) nav(href);
    else start(() => router.push(href, { scroll: false }));
  };
  return (
    <div className="mb-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <SegGroup label="Period" thumbClass="bg-teton-ink" className="inline-flex rounded-xl bg-[#EEEBE4] p-1 gap-0.5">
          {PERIODS.map((p) => (
            <button key={p.key} type="button" role="radio" aria-checked={period === p.key} onClick={() => { setPeriod(p.key); go('period', p.key === 'year' ? null : p.key); }} className={`min-h-[36px] px-3 sm:px-3.5 rounded-lg text-[12.5px] font-semibold transition-colors duration-200 ${period === p.key ? 'text-white' : 'text-teton-ui-gray hover:text-teton-ink'}`}>
              {p.label}
            </button>
          ))}
        </SegGroup>
        <div className="flex flex-wrap gap-2">
          <select className="input-field !w-auto min-h-[40px] text-[13px]" aria-label="Deal type" value={f.type ?? ''} onChange={(e) => go('type', e.target.value || null)}>
            <option value="">All deal types</option>
            <option value="opex">Opex (subscription)</option>
            <option value="capex">Capex (purchase)</option>
          </select>
          {markets.length > 1 && (
            <select className="input-field !w-auto min-h-[40px] text-[13px]" aria-label="Market" value={market ?? ''} onChange={(e) => go('market', e.target.value || null)}>
              <option value="">All markets</option>
              {markets.map((x) => <option key={x.code} value={x.code}>{x.name}</option>)}
            </select>
          )}
          {owners.length > 1 && (
            <select className="input-field !w-auto min-h-[40px] text-[13px]" aria-label="Owner" value={f.owner ?? ''} onChange={(e) => go('owner', e.target.value || null)}>
              <option value="">All owners</option>
              {owners.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          )}
        </div>
      </div>
      {otherCurrency > 0 && (
        <p className="mt-2 text-[12px] text-teton-ui-gray">
          Deals priced in {money.currency} only: {otherCurrency} {otherCurrency === 1 ? 'deal' : 'deals'} in other currencies left out. Pick a market to see its deals.
        </p>
      )}
    </div>
  );
}

export function Kpi({ title, value, unit, sub, delta, note }: { title: string; value: React.ReactNode; unit?: string; sub?: React.ReactNode; delta?: { text: string; good: boolean | null } | null; note?: React.ReactNode }) {
  return (
    <div className={`${CARD} p-4 sm:p-5 min-w-0`}>
      <p className={EYEBROW}>{title}</p>
      <p className="mt-1.5 text-[26px] sm:text-[28px] font-bold tabular-nums leading-tight">
        {value}
        {unit && <span className="ml-1 text-[14px] font-medium text-teton-ui-gray">{unit}</span>}
      </p>
      {sub && <p className="text-[12.5px] font-semibold text-teton-ink/80 mt-0.5">{sub}</p>}
      {delta && <p className={`text-[12px] font-semibold mt-0.5 ${delta.good == null ? 'text-teton-ui-gray' : delta.good ? 'text-[#1E7A45]' : 'text-[#B4372C]'}`}>{delta.text}</p>}
      {note && <p className="mt-1.5 text-[12px] text-teton-ui-gray">{note}</p>}
    </div>
  );
}

export function Section({ title, sub, children, className = '', id }: { title: string; sub?: string; children: React.ReactNode; className?: string; id?: string }) {
  return (
    <section id={id} className={`${CARD} p-4 sm:p-5 min-w-0 scroll-mt-4 ${className}`} aria-label={title}>
      <h2 className="text-[15px] font-semibold">
        {title}
        {sub && <span className="ml-1.5 text-[12.5px] font-normal text-teton-ui-gray">{sub}</span>}
      </h2>
      {children}
    </section>
  );
}

const TONE = { amber: '#E0A030', red: '#B4372C', blue: '#257de0', grey: MUTED };
export function Findings({ items, empty = 'Nothing stands out in this period.' }: { items: Finding[]; empty?: string }) {
  return items.length ? (
    <ul className="mt-1.5">
      {items.map((x, i) => (
        <li key={i} className="flex gap-2.5 py-2.5 border-t border-dashed border-[#EEE9E0] first:border-0 text-[13px] leading-[1.5]">
          <span className="mt-[7px] h-2 w-2 flex-none rounded-full" style={{ background: TONE[x.tone] }} aria-hidden="true" />
          <span>
            <b>{x.strong}</b>
            {x.text}
          </span>
        </li>
      ))}
    </ul>
  ) : (
    <p className="mt-3 text-[13px] text-teton-ui-gray">{empty}</p>
  );
}

export function Legend({ items }: { items: Array<{ label: string; color: string; hollow?: boolean; dash?: boolean }> }) {
  return (
    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-teton-ui-gray">
      {items.map((x) => (
        <span key={x.label} className="inline-flex items-center gap-1.5">
          {x.dash ? (
            <span className="inline-block w-4 border-t-2 border-dashed" style={{ borderColor: x.color }} aria-hidden="true" />
          ) : (
            <span className="inline-block h-[9px] w-[9px] rounded-[3px]" style={x.hollow ? { border: `1.5px solid ${x.color}` } : { background: x.color }} aria-hidden="true" />
          )}
          {x.label}
        </span>
      ))}
    </div>
  );
}

export function Empty({ children = 'No signed deals in this period.' }: { children?: React.ReactNode }) {
  return <p className="mt-4 rounded-xl bg-[#F7F5F0] px-3 py-6 text-center text-[13px] text-teton-ui-gray">{children}</p>;
}

/** The width an element gets (for charts drawn in pixels). */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T>, number] {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = () => setW(Math.floor(el.getBoundingClientRect().width));
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w];
}

/** Round "nice" upper bound for an axis. */
export function niceMax(v: number): number {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
}

/** A bar with rounded data end (4px) and a square base. Vertical: grows up from y0. */
export function barPath(x: number, y: number, w: number, h: number, r = 4): string {
  if (h <= 0 || w <= 0) return '';
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}
/** Horizontal: grows right from x. */
export function hbarPath(x: number, y: number, w: number, h: number, r = 4): string {
  if (h <= 0 || w <= 0) return '';
  const rr = Math.min(r, h / 2, w);
  return `M${x},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h - rr}Q${x + w},${y + h} ${x + w - rr},${y + h}H${x}Z`;
}

/** Horizontal bars, one per row, with the value at the end. */
export function HBars({ rows, max, format, label }: { rows: Array<{ key: string; label: string; value: number | null; color: string; note?: string; title?: string }>; max?: number; format: (n: number) => string; label: string }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value ?? 0));
  return (
    <div className="mt-3 space-y-2.5" role="list" aria-label={label}>
      {rows.map((r) => (
        <div key={r.key} role="listitem" className="grid grid-cols-[92px_minmax(0,1fr)] sm:grid-cols-[110px_minmax(0,1fr)] items-center gap-2.5" title={r.title}>
          <span className="text-[12.5px] font-semibold truncate">{r.label}</span>
          <span className="flex items-center gap-2 min-w-0">
            {r.value == null ? (
              <span className="text-[12px] text-teton-ui-gray">{r.note ?? 'None closed'}</span>
            ) : (
              <>
                <span className="h-[14px] rounded-r-[4px] transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${Math.max(2, (r.value / top) * 82)}%`, background: r.color }} aria-hidden="true" />
                <span className="text-[12.5px] font-semibold tabular-nums whitespace-nowrap">
                  {format(r.value)}
                  {r.note && <span className="ml-1.5 font-normal text-teton-ui-gray">{r.note}</span>}
                </span>
              </>
            )}
          </span>
        </div>
      ))}
    </div>
  );
}

export function DealName({ name, quoteId }: { name: string; quoteId: number | null }) {
  return quoteId ? <Link href={`/quotes/${quoteId}`} className="font-medium hover:underline">{name}</Link> : <span className="font-medium">{name}</span>;
}
export function Th({ children, right = false, className = '' }: { children?: React.ReactNode; right?: boolean; className?: string }) {
  return <th className={`px-2 py-1.5 border-b border-[#EEE9E0] text-[10.5px] font-extrabold uppercase tracking-[.06em] text-teton-ui-gray ${right ? 'text-right' : 'text-left'} ${className}`}>{children}</th>;
}
export function Td({ children, right = false, className = '' }: { children?: React.ReactNode; right?: boolean; className?: string }) {
  return <td className={`px-2 py-2 align-middle ${right ? 'text-right' : ''} ${className}`}>{children}</td>;
}
