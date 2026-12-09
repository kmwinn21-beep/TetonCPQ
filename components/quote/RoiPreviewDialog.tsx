'use client';

/**
 * ROI preview & goal seek (Assumptions tab): the prospect's Measuring Success and ROI Scenarios sections, redrawn as
 * Teton improvement metrics change. Adjust: change any case's metrics by hand. Goal seek: type the return on cost
 * each case should show, choose which metrics may move and how, and it works the metrics out. Nothing reaches the
 * deal until Apply (anyone who can edit the deal's inputs).
 */
import { useDeferredValue, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { useFormContext } from 'react-hook-form';
import { ROI_CASES, type RoiCase } from '@/lib/model/types';
import type { PriceBook } from '@/lib/pricing/catalog';
import type { QuoteDraft } from '@/lib/quote/draft';
import { computeOutputs } from '@/lib/quote/outputs';
import { calcPage, times } from '@/lib/roiCalc/page';
import { caseMetricsOf, caseReturns, metricChanges, returnBasis, seekGoals, SEEK_METRICS, withCaseMetrics, type CaseTable, type MetricKey, type SeekHow } from '@/lib/roiCalc/goalSeek';
import { CalcSections } from '@/components/roiCalc/RoiCalcPage';
import { NumInput } from '@/components/form/NumInput';
import { SegGroup } from '@/components/form/SegGroup';

const SHORT: Record<RoiCase, string> = { stretch: 'Stretch', target: 'Target', base: 'Base', underperforming: 'Under' };
const pctTxt = (v: number, step: number) => `${(v * 100).toFixed(step < 0.01 ? 1 : 0)}%`;

export function RoiPreviewButton({ book }: { book: PriceBook }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        className="h-9 px-3 rounded-[9px] border border-[#D2D6DC] bg-white text-[12.5px] font-semibold text-teton-ink inline-flex items-center gap-1.5 whitespace-nowrap hover:bg-[#FAF8F4] transition-colors duration-150"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 3v18h18" />
          <path d="M7 15l4-4 3 3 5-6" />
        </svg>
        <span className="hidden sm:inline">Preview ROI &amp; goal seek</span>
        <span className="sm:hidden">ROI preview</span>
      </button>
      {open && createPortal(<RoiPreviewDialog book={book} onClose={() => setOpen(false)} />, document.body)}
    </>
  );
}

function RoiPreviewDialog({ book, onClose }: { book: PriceBook; onClose: () => void }) {
  const { getValues, setValue } = useFormContext<QuoteDraft>();
  // The deal as it is when the preview opens: everything here is measured against it.
  const [draft0] = useState<QuoteDraft>(() => structuredClone(getValues()));
  const outputs0 = useMemo(() => computeOutputs(draft0, book).outputs, [draft0, book]);
  const basis = useMemo(() => returnBasis(draft0, outputs0), [draft0, outputs0]);
  const m0 = useMemo(() => caseMetricsOf(draft0), [draft0]);
  const r0 = useMemo(() => caseReturns(draft0, m0, basis), [draft0, m0, basis]);
  const sel = draft0.roiCase;

  const [mode, setMode] = useState<'adjust' | 'seek'>('adjust');
  const [metrics, setMetrics] = useState<CaseTable>(m0);
  const [goals, setGoals] = useState<Record<RoiCase, string>>(() => Object.fromEntries(ROI_CASES.map((c) => [c, r0[c].toFixed(1)])) as Record<RoiCase, string>);
  const [levers, setLevers] = useState<Set<MetricKey>>(() => new Set(SEEK_METRICS.map((m) => m.key)));
  const [how, setHow] = useState<SeekHow>('together');
  const [closing, setClosing] = useState(false);

  const close = () => {
    setClosing(true);
    window.setTimeout(onClose, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180);
  };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', esc);
      document.body.style.overflow = prev;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Goal seek: solve whenever the goals, the metrics it may move or the way it solves change.
  const goalNums = useMemo(() => {
    const g: Partial<Record<RoiCase, number>> = {};
    for (const c of ROI_CASES) {
      const n = Number(goals[c]);
      if (goals[c].trim() !== '' && Number.isFinite(n) && n > 0) g[c] = n;
    }
    return g;
  }, [goals]);
  const dGoals = useDeferredValue(goalNums);
  const seek = useMemo(() => (mode === 'seek' ? seekGoals(draft0, outputs0, dGoals, [...levers], how) : null), [mode, draft0, outputs0, dGoals, levers, how]);
  useEffect(() => {
    if (seek) setMetrics(seek.metrics);
  }, [seek]);

  // The prospect's view with these metrics.
  const dMetrics = useDeferredValue(metrics);
  const changes = metricChanges(m0, metrics);
  const view = useMemo(() => {
    const d = metricChanges(m0, dMetrics) ? withCaseMetrics(draft0, dMetrics) : draft0;
    const out = d === draft0 ? outputs0 : computeOutputs(d, book).outputs;
    return { pg: calcPage(d, out, {}), returns: caseReturns(draft0, dMetrics, basis) };
  }, [dMetrics, m0, draft0, outputs0, book, basis]);

  const apply = () => {
    setValue('customizeCaseMetrics', true, { shouldDirty: true });
    setValue('caseMetrics', structuredClone(metrics), { shouldDirty: true });
    close();
  };
  const order = ROI_CASES.every((c, i) => i === 0 || goalNums[c] == null || goalNums[ROI_CASES[i - 1]] == null || goalNums[c]! <= goalNums[ROI_CASES[i - 1]]!);
  const misses = seek ? ROI_CASES.filter((c) => goalNums[c] != null && !seek.hit[c]) : [];

  return (
    <div className={`fixed inset-0 z-[80] flex items-end sm:items-center justify-center sm:p-4 lg:p-6 ${closing ? 'opacity-0 transition-opacity duration-150 motion-reduce:transition-none' : ''}`} role="dialog" aria-modal="true" aria-labelledby="roi-preview-title">
      <button type="button" className="absolute inset-0 bg-teton-ink/45 [animation:fadeIn_.2s_ease-out] motion-reduce:[animation:none]" aria-label="Close" tabIndex={-1} onClick={close} />
      <div className="sheet-or-dialog relative w-full max-w-[1320px] h-[calc(100dvh-var(--mobile-header-h,56px))] sm:h-[min(900px,94dvh)] bg-[#F7F5F0] rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col overflow-hidden">
        <div className="sheet-handle flex-none bg-white" aria-hidden="true" />
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 sm:px-5 py-3 bg-white border-b border-[#ECE8DF]">
          <div className="flex-1 min-w-0 sm:min-w-[12rem]">
            <h2 id="roi-preview-title" className="text-[16px] font-bold text-teton-ink">ROI preview</h2>
            <p className="text-[12.5px] text-[#6B7380]">{draft0.customerName || 'This deal'} · what the prospect sees in the ROI calculator</p>
          </div>
          <SegGroup label="Mode" thumbClass="bg-white shadow-sm" className="order-3 sm:order-none w-full sm:w-auto flex sm:inline-flex rounded-[11px] bg-[#F1EEE8] p-[3px] gap-0.5">
            {(
              [
                ['adjust', 'Adjust'],
                ['seek', 'Goal seek'],
              ] as const
            ).map(([k, t]) => (
              <button key={k} type="button" role="radio" aria-checked={mode === k} onClick={() => setMode(k)} className={`relative z-[1] flex-1 sm:flex-none px-3.5 h-9 rounded-[9px] text-[13px] font-semibold transition-colors duration-200 ${mode === k ? 'text-teton-ink' : 'text-[#6B7380]'}`}>
                {t}
              </button>
            ))}
          </SegGroup>
          <button type="button" onClick={close} aria-label="Close" className="order-2 sm:order-none w-9 h-9 rounded-[9px] text-[20px] text-[#6B7380] hover:bg-[#F1EEE8]">
            ×
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto lg:overflow-hidden lg:grid lg:grid-cols-[440px_minmax(0,1fr)]">
          {/* Inputs */}
          <div className="bg-white lg:border-r border-[#ECE8DF] lg:overflow-y-auto px-4 sm:px-5 py-4">
            {mode === 'adjust' ? (
              <>
                <Eyebrow>Teton improvement metrics</Eyebrow>
                <p className="text-[12.5px] text-[#6B7380] leading-snug mb-3">How well Teton performs in each case. {SHORT[sel]} is the selected case, so it drives Measuring Success; all four feed the scenarios table.</p>
                <MetricsGrid metrics={metrics} m0={m0} sel={sel} onSet={(c, k, v) => setMetrics((t) => ({ ...t, [c]: { ...t[c], [k]: v } }))} />
              </>
            ) : (
              <>
                <Eyebrow>Return on cost goals</Eyebrow>
                <p className="text-[12.5px] text-[#6B7380] leading-snug mb-3">Type the return you want for each case. Each case is solved on its own, moving only the metrics you allow.</p>
                <div className="grid grid-cols-4 gap-2 mb-3">
                  {ROI_CASES.map((c) => {
                    const g = goalNums[c];
                    const hit = seek && g != null ? seek.hit[c] : null;
                    return (
                      <label key={c} className={`rounded-[10px] border px-2 sm:px-2.5 py-2 min-w-0 ${c === sel ? 'border-[#C9BEF5] bg-[#F3F0FF]' : 'border-[#ECE8DF] bg-white'}`}>
                        <span className="block text-[10.5px] font-extrabold tracking-[1px] uppercase text-[#5D636C]">{SHORT[c]}</span>
                        <span className="block text-[11px] text-[#8A919C] mb-1.5">now {times(r0[c])}</span>
                        <span className="flex items-center rounded-lg border border-[#D9D4CA] bg-white px-1.5 focus-within:border-[#6A5BC7]">
                          <input
                            inputMode="decimal"
                            aria-label={`${SHORT[c]} return on cost goal`}
                            value={goals[c]}
                            onChange={(e) => setGoals((x) => ({ ...x, [c]: e.target.value.replace(/[^\d.]/g, '') }))}
                            className="w-full min-w-0 py-1.5 text-[15px] font-bold bg-transparent outline-none tabular-nums"
                          />
                          <span className="text-[#8A919C] text-[13px]">×</span>
                        </span>
                        {hit != null && <span className={`block mt-1 text-[11px] font-semibold ${hit ? 'text-[#22764A]' : 'text-[#C2412D]'}`}>{hit ? `✓ ${times(seek!.reach[c])}` : `Best ${times(seek!.reach[c])}`}</span>}
                      </label>
                    );
                  })}
                </div>
                {!order && <Warn>The goals should go Stretch ≥ Target ≥ Base ≥ Under, or the scenarios table will read oddly to the prospect.</Warn>}

                <Eyebrow>How it solves</Eyebrow>
                <SegGroup label="How it solves" thumbClass="bg-white shadow-sm" className="flex rounded-[11px] bg-[#F1EEE8] p-[3px] gap-0.5">
                  {(
                    [
                      ['together', 'Move together'],
                      ['fewest', 'Fewest changes'],
                    ] as const
                  ).map(([k, t]) => (
                    <button key={k} type="button" role="radio" aria-checked={how === k} onClick={() => setHow(k)} className={`relative z-[1] flex-1 h-9 rounded-[9px] text-[13px] font-semibold transition-colors duration-200 ${how === k ? 'text-teton-ink' : 'text-[#6B7380]'}`}>
                      {t}
                    </button>
                  ))}
                </SegGroup>
                <p className="text-[12px] text-[#6B7380] leading-snug mt-1.5 mb-3.5">
                  {how === 'together' ? 'Every metric it may move shifts in proportion to where it is now, so each case keeps its shape and nothing is pushed to an extreme.' : 'Moves as few metrics as it can: the one that gets there with the smallest change first, adding another only when one can’t reach the goal alone.'}
                </p>

                <Eyebrow>Metrics it can move</Eyebrow>
                <div className="flex flex-wrap gap-1.5 mb-1.5">
                  {SEEK_METRICS.map((m) => {
                    const on = levers.has(m.key);
                    return (
                      <button
                        key={m.key}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          setLevers((s) => {
                            const n = new Set(s);
                            if (on) n.delete(m.key);
                            else n.add(m.key);
                            return n;
                          })
                        }
                        className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-full border text-[12.5px] font-semibold transition-colors duration-150 ${on ? 'border-[#6A5BC7] bg-[#F3F0FF] text-[#3B2A99]' : 'border-[#D9D4CA] bg-white text-[#3F4752]'}`}
                      >
                        <span className={`w-3.5 h-3.5 rounded-[4px] border-[1.5px] grid place-items-center text-[9px] text-white transition-colors duration-150 ${on ? 'bg-[#6A5BC7] border-[#6A5BC7]' : 'border-[#B9B3A8]'}`} aria-hidden="true">
                          {on ? '✓' : ''}
                        </span>
                        {m.label}
                      </button>
                    );
                  })}
                </div>
                <p className="text-[12px] text-[#6B7380] leading-snug mb-3.5">Turn off any metric you’ve agreed with the prospect and it stays as it is.</p>

                {changes > 0 && (
                  <>
                    <Eyebrow>Suggested metrics</Eyebrow>
                    <SuggestTable metrics={metrics} m0={m0} sel={sel} />
                  </>
                )}
                {misses.length > 0 && (
                  <Warn>
                    {misses.map((c) => (
                      <span key={c} className="block">
                        <b>{SHORT[c]}</b> can’t reach {times(goalNums[c]!)} with the metrics it may move (best {times(seek!.reach[c])}). Allow another metric or change the goal.
                      </span>
                    ))}
                  </Warn>
                )}
              </>
            )}
          </div>

          {/* The prospect's view */}
          <div className="lg:overflow-y-auto px-3 sm:px-5 py-4 min-w-0">
            <div className="flex items-center gap-2 mb-2.5">
              <span className="text-[12.5px] text-[#6B7380] flex-1">
                Prospect view · selected case: <b className="text-teton-ink">{SHORT[sel]}</b>
              </span>
              <span className={`rounded-full border px-2.5 py-0.5 text-[12px] font-semibold transition-colors duration-200 ${changes ? 'border-[#F2D29B] bg-[#FFF8EC] text-[#7A4A00]' : 'border-[#E3DED4] bg-white text-[#6B7380]'}`}>{changes ? `${changes} metric${changes === 1 ? '' : 's'} changed` : 'No changes'}</span>
            </div>
            <div className="grid grid-cols-4 gap-1.5 sm:gap-2 mb-3" aria-label="Return on cost by case">
              {ROI_CASES.map((c) => {
                const now = view.returns[c];
                const moved = times(now) !== times(r0[c]);
                const g = mode === 'seek' ? goalNums[c] : undefined;
                return (
                  <div key={c} className={`rounded-xl border px-2 sm:px-3 py-2 min-w-0 ${c === sel ? 'border-[#C9BEF5] bg-[#F3F0FF]' : 'border-[#ECE8DF] bg-white'}`}>
                    <div className="text-[9.5px] sm:text-[10px] font-extrabold tracking-[1px] uppercase text-[#5D636C]">{SHORT[c]}</div>
                    <div className="flex items-baseline gap-1 flex-wrap">
                      {moved && <s className="text-[11px] text-[#A3A9B2] tabular-nums">{times(r0[c])}</s>}
                      <b className={`text-[17px] sm:text-[19px] tabular-nums ${c === sel ? 'text-[#4B32B8]' : 'text-teton-ink'}`}>{times(now)}</b>
                    </div>
                    {g != null && <div className={`text-[10.5px] font-semibold ${Math.abs(now - g) < 0.05 ? 'text-[#22764A]' : 'text-[#C2412D]'}`}>{Math.abs(now - g) < 0.05 ? 'goal ✓' : `goal ${times(g)}`}</div>}
                  </div>
                );
              })}
            </div>
            <CalcSections pg={view.pg} />
          </div>
        </div>

        <footer className="flex flex-wrap items-center gap-2 px-4 sm:px-5 py-3 bg-white border-t border-[#ECE8DF] pb-safe sm:pb-3">
          <p className="flex-1 min-w-[14rem] text-[12px] text-[#6B7380] leading-snug">
            {changes ? 'Applying updates the deal’s Teton improvement metrics' + (draft0.customizeCaseMetrics ? '' : ' and turns on Customize case metrics') + '. Save a version to share it.' : 'Changes stay in this preview until you apply them.'}
          </p>
          <button type="button" disabled={!changes} onClick={() => setMetrics(m0)} className="h-9 px-3 rounded-[9px] text-[13px] font-semibold text-[#6B7380] hover:bg-[#F1EEE8] disabled:opacity-40">
            Reset
          </button>
          <button type="button" onClick={close} className="h-9 px-3.5 rounded-[9px] border border-[#D2D6DC] bg-white text-[13px] font-semibold">
            Cancel
          </button>
          <button type="button" disabled={!changes} onClick={apply} className="h-9 px-3.5 rounded-[9px] bg-brand-secondary text-white text-[13px] font-semibold disabled:opacity-45">
            {changes ? `Apply ${changes} change${changes === 1 ? '' : 's'}` : 'Apply'}
          </button>
        </footer>
      </div>
    </div>
  );
}

function Eyebrow({ children }: { children: React.ReactNode }) {
  return <p className="text-[10.5px] font-extrabold tracking-[1.4px] uppercase text-[#80858D] mb-1.5">{children}</p>;
}

function Warn({ children }: { children: React.ReactNode }) {
  return <div className="rounded-[10px] border border-[#F3C9C2] bg-[#FFF4F2] text-[#8A2A20] text-[12px] leading-snug px-3 py-2 mb-3">{children}</div>;
}

function MetricsGrid({ metrics, m0, sel, onSet }: { metrics: CaseTable; m0: CaseTable; sel: RoiCase; onSet: (c: RoiCase, k: MetricKey, v: number) => void }) {
  return (
    <div className="overflow-x-auto -mx-1 px-1">
      <table className="w-full min-w-[380px] text-[12px] border-separate border-spacing-y-1">
        <thead>
          <tr className="text-left text-[11px] text-[#80858D] align-bottom">
            <th className="font-medium pr-1.5 pb-1">Case</th>
            {SEEK_METRICS.map((m) => (
              <th key={m.key} className="font-medium px-0.5 pb-1 leading-tight">
                {m.label} (%)
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROI_CASES.map((c) => (
            <tr key={c} className={c === sel ? '[&>td]:bg-[#F3F0FF] [&>td:first-child]:rounded-l-lg [&>td:last-child]:rounded-r-lg' : ''}>
              <td className="font-semibold pr-1.5 pl-1 whitespace-nowrap">{SHORT[c]}</td>
              {SEEK_METRICS.map((m) => {
                const moved = Math.abs(metrics[c][m.key] - m0[c][m.key]) > 1e-9;
                return (
                  <td key={m.key} className="px-0.5 py-0.5">
                    <NumInput
                      value={metrics[c][m.key]}
                      onChange={(v) => onSet(c, m.key, Math.max(0, Math.min(m.max, Number(v) || 0)))}
                      scale={100}
                      min={0}
                      aria-label={`${SHORT[c]} ${m.label}`}
                      className={moved ? '!border-[#E9B949] !bg-[#FFFBF0]' : ''}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function SuggestTable({ metrics, m0, sel }: { metrics: CaseTable; m0: CaseTable; sel: RoiCase }) {
  return (
    <div className="overflow-x-auto -mx-1 px-1 mb-3">
      <table className="w-full min-w-[380px] text-[12px] tabular-nums">
        <thead>
          <tr className="text-[10.5px] text-[#80858D] align-bottom">
            <th className="text-left font-medium pb-1 pr-1.5">Case</th>
            {SEEK_METRICS.map((m) => (
              <th key={m.key} className="text-right font-medium pb-1 px-1 leading-tight">
                {m.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROI_CASES.map((c) => (
            <tr key={c} className={c === sel ? 'bg-[#F3F0FF]' : ''}>
              <td className="font-semibold py-1 pr-1.5 pl-1">{SHORT[c]}</td>
              {SEEK_METRICS.map((m) => {
                const a = m0[c][m.key];
                const b = metrics[c][m.key];
                const same = Math.abs(a - b) < 1e-9;
                return (
                  <td key={m.key} className="text-right py-1 px-1 whitespace-nowrap">
                    {same ? (
                      <span className="text-[#A3A9B2]">{pctTxt(b, m.step)}</span>
                    ) : (
                      <>
                        <s className="text-[#A3A9B2] text-[10.5px] mr-1">{pctTxt(a, m.step)}</s>
                        <b className={b > a ? 'text-[#22764A]' : 'text-[#C2412D]'}>{pctTxt(b, m.step)}</b>
                        {b >= m.max && <span className="ml-0.5 rounded bg-[#FDE8E4] px-1 text-[9.5px] font-bold text-[#8A2A20]">max</span>}
                      </>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
