'use client';

/**
 * The ROI calculator's page in the deal room ("Your numbers"): the Annual Return and What happens if… pages on one page,
 * with the panel beside it where every assumption behind the return can be changed. Phones get the panel as a sheet
 * from a "Adjust the Numbers" button. Read only (the rep looking at someone's numbers) when there's no `onChange`.
 */
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { QuoteDraft } from '@/lib/quote/draft';
import type { StoredOutputs } from '@/lib/quote/outputs';
import { CALC_INPUTS, LINES, changedKeys, fmtValue, sanitizeOverrides, trimOverrides, type CalcKey, type CalcKind, type LineId, type Overrides } from '@/lib/roiCalc/calc';
import { Collapse } from '@/components/form/fields';
import { SwipeSheet, usePhone } from '@/components/form/SwipeSheet';
import { RoiProductChecks, optionalNames } from '@/components/proposal/RoiProducts';
import type { RoiProduct } from '@/lib/proposal/roiProducts';
import { calcPage, changeWords, signedPct, times, type CalcPage } from '@/lib/roiCalc/page';
import { useMoney } from '@/components/money';

const KIND: Record<CalcKind, { name: string; chip: string; ink: string; note: string }> = {
  perf: { name: 'Teton Performance', chip: 'text-[#6C4FE0] bg-[#F0ECFF] border-[#D5CAFA]', ink: '#6C4FE0', note: 'From Teton results at other operators.' },
  you: { name: 'Your Numbers', chip: 'text-[#2563B8] bg-[#E8F1FD] border-[#BCD5F5]', ink: '#2563B8', note: 'Change it if yours is different.' },
  ind: { name: 'Industry Benchmark', chip: 'text-[#5E6672] bg-[#EFEFED] border-[#D9D9D5]', ink: '#5E6672', note: 'A benchmark Teton uses; change it if yours is different.' },
};
const chipBase = 'inline-flex items-center gap-0.5 border rounded-[7px] px-1.5 font-bold text-[11.5px] leading-[1.75] whitespace-nowrap tabular-nums align-baseline';
const isPct = (k: CalcKey) => CALC_INPUTS[k].fmt === 'pct' || CALC_INPUTS[k].fmt === 'pct1';
const n1 = (x: number) => (Math.round(x * 10) / 10).toLocaleString('en-US');

/** The calculator on its own link (no proposal): its wording doesn't mention the proposal. */
const Standalone = createContext(false);

export interface RoiCalcProps {
  draft: QuoteDraft;
  outputs: StoredOutputs;
  overrides: Overrides;
  /** Absent: read only. */
  onChange?: (o: Overrides) => void;
  lockPerf: boolean;
  /** The card's title (the page's heading). */
  title: string;
  /** Read only: whose numbers these are ("Dana Lee"); null for Teton's case. */
  whose?: string | null;
  /** First visit: show the welcome note (until they dismiss it or change something). */
  welcome?: boolean;
  onWelcomeDone?: () => void;
  /** Inside the rep's editor (its own scroller): the panel sticks to the top, and on narrow screens sits under the page. */
  embedded?: boolean;
  /** The person these numbers belong to, for the PDF's header and file name ("Dana Lee"). */
  person?: string | null;
  /** Download PDF was used (the deal room counts it). */
  onDownload?: () => void;
  /** Shared on its own (calculator-only link): no mention of a proposal, and read only means the prospect can't change numbers. */
  standalone?: boolean;
  /** Under the heading ("Prepared for … by Kevin at Teton"). */
  byline?: ReactNode;
  /** More buttons beside Download PDF (Share). */
  actions?: ReactNode;
  /**
   * Where to get the PDF as a file (made on the server, the same two landscape pages): phones get a real file to
   * share or print, whatever their browser does with print. Without it (or if it fails), the browser prints.
   */
  pdfFile?: (overrides: Overrides) => string;
  /** Video and audio notes: the rep's add buttons and note bars, or the prospect's play buttons. */
  notes?: CalcNoteSlots;
}

/** Where the calculator's notes go: under the heading, in a section's header, on a line, and on the welcome card. */
export interface CalcNoteSlots {
  top?: ReactNode;
  section?: (id: 'measuring' | 'scenarios') => ReactNode;
  line?: (id: LineId, label: string) => ReactNode;
  welcome?: ReactNode;
}
const Notes = createContext<CalcNoteSlots | null>(null);

export function RoiCalcPage(p: RoiCalcProps) {
  const pg = useMemo(() => calcPage(p.draft, p.outputs, p.overrides), [p.draft, p.outputs, p.overrides]);
  const ro = !p.onChange;
  const changed = pg.changed > 0 || pg.prodChanges.length > 0;
  const who = ro ? (p.whose ? `${p.whose}’s numbers` : `Teton’s ${pg.caseName} case`) : 'Your numbers';
  const [open, setOpen] = useState<Set<LineId>>(() => new Set());
  const [pulse, setPulse] = useState<CalcKey | null>(null);
  const [pop, setPop] = useState<{ k: CalcKey; el: HTMLElement } | null>(null);
  const [sheet, setSheet] = useState(false);
  const wide = !usePhone('(max-width: 1023px)');
  const set = (k: CalcKey, v: number | undefined) => {
    if (!p.onChange) return;
    const next = { ...p.overrides };
    if (v === undefined) delete next[k];
    else next[k] = v;
    p.onChange(trimOverrides(pg.baseValues, sanitizeOverrides(next, { lockPerf: p.lockPerf })));
    p.onWelcomeDone?.();
  };
  const resetLine = (id: LineId) => {
    if (!p.onChange) return;
    const keys = new Set(LINES.find((l) => l.id === id)!.keys);
    p.onChange(Object.fromEntries(Object.entries(p.overrides).filter(([k]) => !keys.has(k as CalcKey))) as Overrides);
  };
  const resetAll = () => p.onChange?.({});
  // Products in their return (where the rep lets them choose): saved with their numbers.
  const setProducts = (out: RoiProduct[]) => {
    if (!p.onChange) return;
    p.onChange({ ...p.overrides, prodOut: out });
    p.onWelcomeDone?.();
  };
  // A product back to Teton's case (the card's choice); with nothing else changed, their own choice goes.
  const resetProduct = (id: RoiProduct) => {
    if (!p.onChange) return;
    const cur = pg.products.out;
    const next: Overrides = { ...p.overrides, prodOut: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] };
    if (pg.prodChanges.length === 1) delete next.prodOut;
    p.onChange(next);
  };
  const toggle = (id: LineId) => setOpen((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const showMe = () => {
    const first = pg.mine.lines.find((l) => l.id === 'care') ?? pg.mine.lines[0];
    if (!first) return;
    setOpen((o) => new Set([...o, first.id]));
    setPulse(first.id === 'care' ? 'locUplift' : LINES.find((l) => l.id === first.id)!.keys.find((k) => CALC_INPUTS[k].kind === 'you') ?? null);
    p.onWelcomeDone?.();
  };
  const ctx: PanelCtx = { pg, ro, lockPerf: p.lockPerf, open, toggle, pulse, onChip: (k, el) => setPop((cur) => (cur?.k === k ? null : { k, el })), resetLine, setProducts: ro ? undefined : setProducts };
  const keys = useMemo(() => changedKeys(pg.baseValues, p.overrides), [pg.baseValues, p.overrides]);
  // "What changed" → the line it's in, opened in the panel with that number pulsing.
  const find = (k: CalcKey) => {
    const line = pg.mine.lines.find((l) => LINES.find((x) => x.id === l.id)!.keys.includes(k));
    if (!line) return;
    setOpen((o) => new Set([...o, line.id]));
    setPulse(k);
    if (!wide && !p.embedded) setSheet(true);
    window.setTimeout(() => document.querySelector(`[data-chip="${k}"]`)?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 320);
    window.setTimeout(() => setPulse((cur) => (cur === k ? null : cur)), 4000);
  };
  const [printing, setPrinting] = useState(false);
  const [pdfBusy, setPdfBusy] = useState(false);
  const download = () => {
    p.onDownload?.();
    if (p.pdfFile) void downloadFile(p.pdfFile(p.overrides));
    else setPrinting(true);
  };
  const downloadFile = async (url: string) => {
    setPdfBusy(true);
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error('pdf');
      const blob = await res.blob();
      const m = /filename\*=UTF-8''([^;]+)/.exec(res.headers.get('content-disposition') ?? '');
      const name = m ? decodeURIComponent(m[1]) : 'Teton ROI.pdf';
      const file = new File([blob], name, { type: 'application/pdf' });
      // Phones and tablets: the share sheet (Print, AirDrop, Mail, Save to Files).
      if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: name });
          return;
        } catch (e) {
          if (e instanceof DOMException && e.name === 'AbortError') return;
        }
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    } catch {
      // The file couldn't be made: the browser's print, as before.
      setPrinting(true);
    } finally {
      setPdfBusy(false);
    }
  };
  const changes: ChangesProps = { pg, keys, ro, onReset: (k) => set(k, undefined), onFind: find, onResetProduct: resetProduct };

  const panel = (
    <Panel ctx={ctx} who={who} welcome={!ro && !!p.welcome && !changed} onShowMe={showMe} onGotIt={() => p.onWelcomeDone?.()} onResetAll={resetAll} roName={p.whose ?? null} />
  );
  return (
    <Standalone.Provider value={!!p.standalone}>
    <Notes.Provider value={p.notes ?? null}>
    <div className={`lg:grid ${p.standalone ? 'lg:grid-cols-[minmax(0,1fr)_400px] xl:grid-cols-[minmax(0,1fr)_440px] min-[1700px]:grid-cols-[minmax(0,1fr)_480px]' : 'lg:grid-cols-[minmax(0,1fr)_360px]'} lg:items-stretch bg-[#FAF8F4] min-w-0`} style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <Doc pg={pg} title={p.title} who={who} ro={ro} changed={changed} onResetAll={resetAll} changes={changes} onDownload={download} byline={p.byline} actions={p.actions} busy={pdfBusy} />
      {wide || p.embedded ? (
        // The column runs the page's full height (white, its border all the way down); what's in it stays in view.
        <aside aria-label={who} className={`${wide ? '' : 'border-t'} bg-white lg:border-l border-[#E9E7E2] min-w-0`}>
          <div className={`${wide ? (p.embedded ? 'sticky top-0 max-h-[100dvh]' : 'sticky top-[61px] max-h-[calc(100dvh-61px)]') : ''} overflow-y-auto overscroll-contain px-[18px] pt-5 pb-6`}>{panel}</div>
        </aside>
      ) : (
        <>
          <div className={`fixed left-3.5 bottom-3.5 z-40 ${ro || p.standalone ? "right-3.5" : "right-[84px]"}`}>
            <button type="button" onClick={() => setSheet(true)} className="w-full h-[46px] rounded-xl bg-[#1B2430] text-white font-bold text-[14px] inline-flex items-center justify-center gap-2 shadow-[0_8px_20px_rgba(0,0,0,.25)]">
              ⇅ {ro ? 'See the numbers' : 'Adjust the Numbers'}
            </button>
          </div>
          <SwipeSheet open={sheet} onClose={() => (setSheet(false), setPop(null))} title={who} eyebrow={`${times(pg.mine.total / (pg.cost || 1))} · ${changed ? (ro ? 'their numbers' : 'yours') : `Teton’s case`}`}>
            <div className="px-4 pb-6">{panel}</div>
          </SwipeSheet>
        </>
      )}
      {pop && <ChipEditor k={pop.k} anchor={pop.el} pg={pg} value={pg.mine.values[pop.k]} locked={p.lockPerf && CALC_INPUTS[pop.k].kind === 'perf'} ro={ro} onSet={(v) => set(pop.k, v)} onClose={() => setPop(null)} />}
      {printing && <CalcPrint pg={pg} keys={keys} customer={p.draft.customerName} person={ro ? p.whose ?? null : p.person ?? null} onDone={() => setPrinting(false)} />}
    </div>
    </Notes.Provider>
    </Standalone.Provider>
  );
}

/**
 * The PDF's two landscape pages on their own (the server's headless browser prints this page to make the file):
 * the same pages Download PDF prints, with the numbers given.
 */
export function CalcPdf({ draft, outputs, overrides, person, standalone }: { draft: QuoteDraft; outputs: StoredOutputs; overrides: Overrides; person: string | null; standalone: boolean }) {
  const pg = useMemo(() => calcPage(draft, outputs, overrides), [draft, outputs, overrides]);
  const keys = useMemo(() => changedKeys(pg.baseValues, overrides), [pg.baseValues, overrides]);
  return (
    <Standalone.Provider value={standalone}>
      <CalcPrint pg={pg} keys={keys} customer={draft.customerName} person={person} onDone={() => {}} headless />
    </Standalone.Provider>
  );
}

/**
 * The prospect's two sections, view only: the deal page's ROI preview (Teton's figures as they stand), and the deal
 * room's ROI snapshot (either part, the scenario table or not, and the prospect's own numbers once they've changed
 * some: `changed` marks what moved, and `label` names whose they are).
 */
export function CalcSections({ pg, measuring = true, scenarios = true, table = true, changed = false, label = '', tag = true, gap = 'mt-3.5' }: { pg: CalcPage; measuring?: boolean; scenarios?: boolean; table?: boolean | 'wide'; changed?: boolean; label?: string; /** Mark them for the calculator's notes (not in a copy of them elsewhere on the page). */ tag?: boolean; gap?: string }) {
  return (
    <>
      {measuring && (
        <section data-calc-note={tag ? 'measuring' : undefined} className="bg-white border border-[#ECE8DF] rounded-[14px] p-4 sm:p-[18px] transition-shadow duration-300">
          <SectionHead eyebrow="Measuring success" title="Annual Return on Teton Analysis" sub="The annual impact we believe Teton will have across your community." scope={pg.scope} />
          <MeasuringBody pg={pg} changed={changed} who="" bare />
        </section>
      )}
      {scenarios && (
        <section data-calc-note={tag ? 'scenarios' : undefined} className={`bg-white border border-[#ECE8DF] rounded-[14px] p-4 sm:p-[18px] transition-shadow duration-300 ${measuring ? gap : ''}`}>
          <SectionHead eyebrow="ROI scenarios" title="What happens if…" sub="The best case scenario looks good on paper, but Teton specializes in reality." scope={pg.scope} note={tag ? 'scenarios' : undefined} />
          <StressLabel pg={pg} changed={changed} label={label} />
          <ScenariosBody pg={pg} changed={changed} table={table} />
        </section>
      )}
    </>
  );
}

// ---------------------------------------------------------------- what changed

interface ChangesProps {
  pg: CalcPage;
  keys: CalcKey[];
  ro: boolean;
  onReset: (k: CalcKey) => void;
  onFind: (k: CalcKey) => void;
  onResetProduct?: (id: RoiProduct) => void;
}

/** Numbers and products changed. */
const countOf = (c: ChangesProps) => c.keys.length + c.pg.prodChanges.length;

/** "E-Call left out", "Common area sensors added". */
const prodWords = (pg: CalcPage) => pg.prodChanges.map((x) => `${pg.products.names[x.id]} ${x.out ? 'left out' : 'added'}`).join(', ');

/** Each product put in or left out, then what Teton costs now against Teton's case. */
function ProductItems({ c, print = false }: { c: ChangesProps; print?: boolean }) {
  const money = useMoney();
  const { pg } = c;
  if (!pg.prodChanges.length) return null;
  const whose = c.ro ? 'their' : 'your';
  return (
    <>
      {pg.prodChanges.map((x, i) =>
        print ? (
          <div key={x.id} className={`flex items-center gap-1.5 py-[5px] ${i ? 'border-t border-[#F5E6C8]' : ''}`}>
            <i className="w-1.5 h-1.5 rounded-full flex-none bg-[#2563B8]" aria-hidden="true" />
            <b className="flex-1 min-w-0 text-[11px] font-semibold leading-tight">{pg.products.names[x.id]}</b>
            <span className="flex items-center gap-1 text-[11px] whitespace-nowrap">
              <s className="text-[#A3A9B2]">{x.out ? 'In' : 'Out'}</s>
              <span aria-hidden="true">→</span>
              <span className={`${chipBase} ${KIND.you.chip} !text-[10.5px] !leading-[1.55] !px-[5px]`}>{x.out ? 'Left out' : 'Added'}</span>
            </span>
          </div>
        ) : (
          <div key={x.id} className={`py-2 ${i ? 'border-t border-[#F5E6C8]' : ''}`}>
            <span className="block text-[9px] font-extrabold tracking-[.8px] uppercase text-[#2563B8]">Product</span>
            <b className="block text-[12px] font-semibold leading-snug">{pg.products.names[x.id]}</b>
            <small className="block text-[10.5px] text-[#8A919C] mt-px mb-1">
              {x.out ? `Left out of ${whose} return: its cost comes off, the value doesn’t change` : `Added to ${whose} return: its cost goes on, the value doesn’t change`}
            </small>
            <div className="flex items-center gap-1.5 text-[12px]">
              <s className="text-[#A3A9B2]">{x.out ? 'In' : 'Out'}</s>
              <span aria-hidden="true">→</span>
              <span className={`${chipBase} ${KIND.you.chip} shadow-[0_0_0_2px_#fff,0_0_0_4px_#F2A93B]`}>{x.out ? 'Left out' : 'Added'}</span>
              {!c.ro && c.onResetProduct && (
                <button type="button" onClick={() => c.onResetProduct!(x.id)} className="ml-auto text-[11.5px] font-semibold text-[#2563B8] hover:underline" aria-label={`Put ${pg.products.names[x.id]} back as in Teton’s case`}>
                  Reset
                </button>
              )}
            </div>
          </div>
        ),
      )}
      <div className={`flex justify-between gap-2 tabular-nums text-[#3F4752] ${print ? 'text-[10.5px] pb-[5px]' : 'text-[11px] pb-2'}`}>
        <span>Teton cost</span>
        <span>
          <s className="text-[#A3A9B2]">{money(pg.baseCost)}</s> → <b>{money(pg.cost)}</b>
        </span>
      </div>
      {c.keys.length > 0 && <div className="border-t border-[#F5E6C8]" />}
    </>
  );
}

/** The lines a number feeds ("Care Revenue Capture"), from the page's own (display) names. */
function feeds(pg: CalcPage, k: CalcKey): string {
  const names = pg.mine.lines.filter((l) => LINES.find((x) => x.id === l.id)!.keys.includes(k)).map((l) => l.label);
  return names.length > 2 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(' and ');
}

/** Each number changed: Teton's struck through, theirs, the line it feeds, and Reset (not in print or read only). */
function ChangeItems({ c, print = false }: { c: ChangesProps; print?: boolean }) {
  const money = useMoney();
  const { pg } = c;
  if (print)
    return (
      <>
        <ProductItems c={c} print />
        {c.keys.map((k, i) => {
          const kind = CALC_INPUTS[k].kind === 'perf' ? 'perf' : 'you';
          return (
            <div key={k} className={`flex items-center gap-1.5 py-[5px] ${i ? 'border-t border-[#F5E6C8]' : ''}`}>
              <i className={`w-1.5 h-1.5 rounded-full flex-none ${kind === 'perf' ? 'bg-[#6C4FE0]' : 'bg-[#2563B8]'}`} aria-hidden="true" />
              <b className="flex-1 min-w-0 text-[11px] font-semibold leading-tight">{CALC_INPUTS[k].label}</b>
              <span className="flex items-center gap-1 text-[11px] tabular-nums whitespace-nowrap">
                <s className="text-[#A3A9B2]">{fmtValue(k, pg.baseValues[k], money)}</s>
                <span aria-hidden="true">→</span>
                <span className={`${chipBase} ${KIND[kind].chip} !text-[10.5px] !leading-[1.55] !px-[5px]`}>{fmtValue(k, pg.mine.values[k], money)}</span>
              </span>
            </div>
          );
        })}
      </>
    );
  return (
    <>
      <ProductItems c={c} />
      {c.keys.map((k, i) => {
        const kind = CALC_INPUTS[k].kind;
        const inner = (
          <>
            {kind === 'perf' && <span className="block text-[9px] font-extrabold tracking-[.8px] uppercase text-[#6C4FE0]">Teton Performance</span>}
            <b className="block text-[12px] font-semibold leading-snug">{CALC_INPUTS[k].label}</b>
            <small className="block text-[10.5px] text-[#8A919C] mt-px mb-1">feeds {feeds(pg, k)}</small>
          </>
        );
        return (
          <div key={k} className={`py-2 ${i ? 'border-t border-[#F5E6C8]' : ''}`}>
            {print ? (
              inner
            ) : (
              <button type="button" onClick={() => c.onFind(k)} className="block w-full text-left rounded-md hover:bg-[#FFF3DC] -mx-1 px-1 transition-colors duration-150" title="Show it in the panel">
                {inner}
              </button>
            )}
            <div className="flex items-center gap-1.5 text-[12px] tabular-nums">
              <s className="text-[#A3A9B2]">{fmtValue(k, pg.baseValues[k], money)}</s>
              <span aria-hidden="true">→</span>
              <span className={`${chipBase} ${KIND[kind === 'perf' ? 'perf' : 'you'].chip} shadow-[0_0_0_2px_#fff,0_0_0_4px_#F2A93B]`}>{fmtValue(k, pg.mine.values[k], money)}</span>
              {!print && !c.ro && (
                <button type="button" onClick={() => c.onReset(k)} className="ml-auto text-[11.5px] font-semibold text-[#2563B8] hover:underline" aria-label={`Reset ${CALC_INPUTS[k].label} to Teton’s number`}>
                  Reset
                </button>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}

const returnFoot = (pg: CalcPage) => (
  <div className="border-t border-[#F5E6C8] pt-2 mt-1 text-[11px] text-[#8A6A35] flex justify-between">
    <span>Return</span>
    <span className="tabular-nums">
      <s className="text-[#A3A9B2]">{times(pg.base.total / (pg.baseCost || 1))}</s> → <b className="text-[#4B32B8]">{times(pg.mine.total / (pg.cost || 1))}</b>
    </span>
  </div>
);

/** Beside a section on wide screens: the same list in both sections, sticking while the section scrolls by. */
function ChangesRail({ c, title, print = false }: { c: ChangesProps; title: string; print?: boolean }) {
  if (!countOf(c))
    return (
      <div className="border-[1.5px] border-dashed border-[#DAD4C8] bg-white rounded-xl px-3 py-3">
        <h4 className="text-[12.5px] font-bold">{title}</h4>
        <p className="text-[11px] text-[#6B7380] leading-snug mt-1">
          {c.ro ? `Nothing changed. This is Teton’s ${c.pg.caseName} case.` : `Nothing changed yet. You’re looking at Teton’s ${c.pg.caseName} case. ${c.pg.products.canChoose ? 'Numbers and products' : 'Numbers'} you change in the panel will be listed here.`}
        </p>
      </div>
    );
  return (
    <div className={`border border-[#F2D29B] bg-[#FFFBF3] rounded-xl px-3 pt-3 pb-2.5 ${print ? '' : 'sticky top-3'}`}>
      <h4 className="text-[12.5px] font-bold flex items-center gap-1.5">
        <span aria-hidden="true">✎</span> {title}
        <span className="ml-auto bg-[#FFE9C2] text-[#7A4A00] rounded-full text-[10.5px] px-[7px] py-px">{countOf(c)}</span>
      </h4>
      <p className="text-[11px] text-[#8A6A35] leading-snug mt-0.5 mb-1">
        Compared against Teton’s {c.pg.caseName} case.
        {print && (
          <>
            {' '}
            <span className="whitespace-nowrap">
              <i className="inline-block w-1.5 h-1.5 rounded-full bg-[#2563B8] align-middle" aria-hidden="true" /> yours
            </span>{' '}
            <span className="whitespace-nowrap">
              <i className="inline-block w-1.5 h-1.5 rounded-full bg-[#6C4FE0] align-middle" aria-hidden="true" /> Teton Performance
            </span>
          </>
        )}
      </p>
      <ChangeItems c={c} print={print} />
      {returnFoot(c.pg)}
    </div>
  );
}

/** Narrower screens: a strip at the top of the section that opens to the same list. */
function ChangesStrip({ c, title }: { c: ChangesProps; title: string }) {
  const [open, setOpen] = useState(false);
  if (!countOf(c)) return null;
  return (
    <div className="border border-[#F2D29B] bg-[#FFFBF3] rounded-[10px] mb-3">
      <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="w-full flex items-center gap-2 px-3 py-2 text-[12px] font-semibold text-[#7A4A00] text-left">
        <span aria-hidden="true">✎</span>
        <span>{title}</span>
        <span className={`ml-auto text-[10px] transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} aria-hidden="true">
          ▶
        </span>
      </button>
      <Collapse open={open}>
        <div className="px-3 pb-2.5 border-t border-[#F5E6C8]">
          <ChangeItems c={c} />
          {returnFoot(c.pg)}
        </div>
      </Collapse>
    </div>
  );
}

/** A section's content with "What changed" beside it (wide) or above it (narrower). */
function WithChanges({ c, children, title, stripTitle }: { c: ChangesProps; children: React.ReactNode; title: string; stripTitle: string }) {
  // Calculator-only links give the list more room: it's the page's main story there.
  const alone = useContext(Standalone);
  return (
    <>
      <div className="min-[1480px]:hidden">
        <ChangesStrip c={c} title={stripTitle} />
      </div>
      <div className={`min-[1480px]:grid ${alone ? 'min-[1480px]:grid-cols-[minmax(0,1fr)_280px] min-[1700px]:grid-cols-[minmax(0,1fr)_330px]' : 'min-[1480px]:grid-cols-[minmax(0,1fr)_230px]'} min-[1480px]:gap-4 min-[1480px]:items-start`}>
        <div className="min-w-0">{children}</div>
        <div className="hidden min-[1480px]:block self-stretch">
          <ChangesRail c={c} title={title} />
        </div>
      </div>
    </>
  );
}

// ---------------------------------------------------------------- the PDF (2 landscape pages)

function CalcPrint({ pg, keys, customer, person, onDone, headless = false }: { pg: CalcPage; keys: CalcKey[]; customer: string; person: string | null; onDone: () => void; headless?: boolean }) {
  const alone = useContext(Standalone);
  const [mount, setMount] = useState<HTMLElement | null>(null);
  useEffect(() => setMount(document.body), []);
  useEffect(() => {
    if (!mount) return;
    const html = document.documentElement;
    html.setAttribute('data-print-doc', '');
    // Made on the server: the headless browser prints it; say when it's on the page.
    // Wait for the logo (and any other image) so it's in the PDF.
    const images = Promise.all([...document.querySelectorAll<HTMLImageElement>('.calc-print-page img')].map((i) => i.decode().catch(() => undefined)));
    if (headless) {
      void images.then(() => html.setAttribute('data-calc-pdf-ready', ''));
      return;
    }
    const prev = document.title;
    const day = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    document.title = [customer || 'Teton', person ? `${person}’s numbers` : `Teton’s ${pg.caseName} case`, day].join(' – ');
    const done = () => {
      html.removeAttribute('data-print-doc');
      document.title = prev;
      onDone();
    };
    window.addEventListener('afterprint', done, { once: true });
    let t = 0;
    void images.then(() => (t = window.setTimeout(() => window.print(), 250)));
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('afterprint', done);
    };
  }, [mount]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!mount) return null;
  const day = new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  const whose = person ? `${person}’s numbers` : `Teton’s ${pg.caseName} case`;
  const c: ChangesProps = { pg, keys, ro: true, onReset: () => {}, onFind: () => {} };
  const page = (n: number, hd: React.ReactNode, body: React.ReactNode) => (
    <section className="calc-print-page w-[11in] h-[8.5in] px-[0.4in] pt-[0.32in] pb-[0.24in] flex flex-col overflow-hidden bg-white text-[#1B2430]" style={{ breakAfter: n === 1 ? 'page' : 'auto' }}>
      <header className="flex items-center gap-3 border-b-2 border-[#1B2430] pb-2 mb-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/TetonLogoWordmark.png" alt="Teton" width={3037} height={686} className="h-[18px] w-auto flex-none" />
        <div className="flex-1 min-w-0">
          <b className="block text-[13px]">Your numbers{customer ? ` · ${customer}` : ''}</b>
          <span className="text-[11px] text-[#6B7380]">
            {whose} · {day} · compared against Teton’s {pg.caseName} case
          </span>
        </div>
        <span className="text-[10.5px] text-[#8A919C]">Page {n} of 2</span>
      </header>
      <div className="flex-1 min-h-0 grid grid-cols-[minmax(0,1fr)_2.9in] grid-rows-[auto_minmax(0,1fr)] gap-x-4">
        <div className="col-start-1 row-start-1">{hd}</div>
        <div className="col-start-1 row-start-2 min-w-0 min-h-0 flex flex-col">{body}</div>
        <div className="col-start-2 row-start-2 self-start">
          <ChangesRail c={c} title="What changed" print />
        </div>
      </div>
      <footer className="border-t border-[#E6E2DA] mt-2 pt-1.5 text-[9.5px] text-[#8A919C] flex justify-between gap-3">
        <span>{person ? `These are ${person}’s numbers from the ROI calculator${alone ? '' : ', not Teton’s proposal'}.` : `Teton’s ${pg.caseName} case${alone ? '' : ', as in the proposal'}.`}</span>
        <span>Teton Performance · Your Numbers · Industry Benchmark</span>
      </footer>
    </section>
  );
  return createPortal(
    <div data-print-doc-portal style={{ fontFamily: 'Inter, system-ui, sans-serif' }}>
      <style>{'@page { size: letter landscape; margin: 0; }'}</style>
      {page(
        1,
        <SectionHead eyebrow="Measuring success" title="Annual Return on Teton Analysis" sub="The annual impact we believe Teton will have across your community." scope={pg.scope} />,
        <MeasuringBody pg={pg} changed={keys.length > 0 || pg.prodChanges.length > 0} who={person ? `${person}’s numbers` : 'Your numbers'} fill />,
      )}
      {page(
        2,
        <>
          <SectionHead eyebrow="ROI scenarios" title="What happens if…" sub="The best case scenario looks good on paper, but Teton specializes in reality." scope={pg.scope} />
          <StressLabel pg={pg} changed={keys.length > 0 || pg.prodChanges.length > 0} label={person ? `${person}’s numbers` : 'your numbers'} />
        </>,
        <ScenariosBody pg={pg} changed={keys.length > 0 || pg.prodChanges.length > 0} print />,
      )}
    </div>,
    mount,
  );
}

// ---------------------------------------------------------------- the page

function SectionHead({ eyebrow, title, sub, scope, note }: { eyebrow: string; title: string; sub: string; /** The communities it covers, when it isn't every one. */ scope?: string | null; /** Its video or audio note. */ note?: 'measuring' | 'scenarios' }) {
  const notes = useContext(Notes);
  const slot = note ? notes?.section?.(note) : null;
  return (
    <>
      <div className="flex flex-col-reverse items-start gap-2 sm:flex-row sm:gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] font-extrabold tracking-[1.8px] uppercase text-[#D9483B]">{eyebrow}</p>
          <h2 className="text-[18px] font-bold tracking-[-.3px] mt-1 mb-0.5">{title}</h2>
        </div>
        {slot && <div className="no-print flex-none">{slot}</div>}
      </div>
      <p className={`text-[12.5px] text-[#6B7380] ${scope ? 'mb-1' : 'mb-3'}`}>{sub}</p>
      {scope && <p className="text-[11.5px] text-[#8A919C] mb-3">{scope}</p>}
    </>
  );
}

function StressLabel({ pg, changed, label }: { pg: CalcPage; changed: boolean; label: string }) {
  return (
    <p className="text-[10.5px] font-extrabold tracking-[1.8px] uppercase text-[#8A919C] mb-2">
      Stress test scenarios (1.0× is break even) · {changed ? label : `Teton’s ${pg.caseName} case`}
    </p>
  );
}

/** Measuring success: the two value cards, the cost bar and What moved (or its placeholder). */
function MeasuringBody({ pg, changed, who, ro = true, fill = false, bare = false }: { pg: CalcPage; changed: boolean; who: string; ro?: boolean; fill?: boolean; bare?: boolean }) {
  const money = useMoney();
  const S = pg.mine.lines.filter((l) => l.group === 's');
  const R = pg.mine.lines.filter((l) => l.group === 'r');
  const baseOf = (id: LineId) => pg.base.lines.find((l) => l.id === id)?.value ?? 0;
  const max = Math.max(pg.mine.total, pg.base.total, pg.cost) * 1.03 || 1;
  const w = (n: number) => `${Math.max(0, (n / max) * 100)}%`;
  const costPct = (pg.cost / max) * 100;
  const card = (tag: string, cls: string, lines: typeof S, total: number, was: number) => (
    <div className="border border-[#ECE8DF] rounded-xl px-3.5 py-3 min-w-0">
      <span className={`inline-block text-[9px] font-extrabold tracking-[1.2px] rounded-full px-2 py-[3px] ${cls}`}>{tag}</span>
      <div className="text-[22px] font-bold my-1.5 tabular-nums">
        {money(total)}
        {changed && Math.round(total) !== Math.round(was) && <s className="text-[11px] text-[#8A919C] font-medium ml-1.5">{money(was)}</s>}
      </div>
      {lines.map((l) => (
        <div key={l.id} className="flex justify-between gap-2 border-t border-[#EFECE6] px-0.5 py-1.5 text-[12px]">
          <span>{l.label}</span>
          <b className={`tabular-nums ${changed && Math.round(l.value) !== Math.round(baseOf(l.id)) ? 'text-[#B26A00]' : ''}`}>{money(l.value)}</b>
        </div>
      ))}
    </div>
  );
  return (
    <>
      <div className={`grid gap-2.5 ${fill ? 'grid-cols-2' : 'sm:grid-cols-2'}`}>
        {card('1 · COST SAVINGS / AVOIDANCE', 'bg-[#E3F4EA] text-[#22764A]', S, pg.mine.savings, pg.base.savings)}
        {card('2 · REVENUE GROWTH', 'bg-[#E1ECFB] text-[#2F64B5]', R, pg.mine.growth, pg.base.growth)}
      </div>
      <div className="relative h-2.5 rounded-full bg-[#E9E6DF] mt-4 mb-1" aria-hidden="true">
        <div className="absolute inset-y-0 left-0 bg-[#2E9E62] rounded-l-full transition-[width] duration-300 motion-reduce:transition-none" style={{ width: w(pg.mine.savings) }} />
        <div className="absolute inset-y-0 bg-[#7FA8E8] rounded-r-full transition-[left,width] duration-300 motion-reduce:transition-none" style={{ left: w(pg.mine.savings), width: w(pg.mine.growth) }} />
        <div className="absolute -top-[5px] w-0.5 h-5 bg-[#1B2430]" style={{ left: w(pg.cost) }} />
      </div>
      {/* The cost label hangs off the black line: its arrow sits right under it, the words running away from the nearer end. */}
      <div className="relative h-4 mt-1.5 text-[11px] text-[#6B7380]">
        <span className="absolute top-0 inline-flex items-center whitespace-nowrap transition-[left] duration-300 motion-reduce:transition-none" style={{ left: w(pg.cost), transform: costPct > 60 ? 'translateX(calc(-100% + 5px))' : 'translateX(-3px)', flexDirection: costPct > 60 ? 'row-reverse' : 'row' }}>
          <span className="w-2 text-center text-[9px] leading-none" aria-hidden="true">▲</span>
          <span className={costPct > 60 ? 'mr-1' : 'ml-1'}>Teton costs {money(pg.cost)} a year</span>
        </span>
      </div>
      <div className="flex justify-between gap-2 text-[11px] text-[#6B7380] mt-0.5">
        <span>{money(0)}</span>
        <span>{money(pg.mine.total)} annual return</span>
      </div>
      {bare ? null : changed ? (
        <Moved pg={pg} who={who} fill={fill} />
      ) : (
        <div className="border-[1.5px] border-dashed border-[#DAD4C8] rounded-xl p-4 mt-3.5 flex gap-3 items-center text-[12.5px] text-[#6B7380] leading-normal">
          <span className="w-9 h-9 rounded-[9px] bg-[#F0ECFF] text-[#5B3FD0] grid place-items-center font-extrabold flex-none" aria-hidden="true">⇅</span>
          <span>
            <b className="text-[#1B2430]">What moved, and by how much</b>
            <br />
            {ro ? `Once someone changes a number, this shows each line against Teton’s ${pg.caseName} case.` : `Change any number in the panel and this shows each line against Teton’s ${pg.caseName} case, and how your return on cost compares.`}
          </span>
        </div>
      )}
    </>
  );
}

/** ROI scenarios: the stress tests and the four cases (with Yours). */
function ScenariosBody({ pg, changed, print = false, table = true }: { pg: CalcPage; changed: boolean; print?: boolean; /** The four cases' table ('wide': not on phones). */ table?: boolean | 'wide' }) {
  const money = useMoney();
  const rowH = print ? 'h-[42px] py-0' : 'py-1.5';
  return (
    <>
      <Stress pg={pg} changed={changed} print={print} />
      {table && (
      <div className={`overflow-x-auto mt-3 -mx-1 px-1 ${table === 'wide' ? 'max-sm:hidden' : ''}`}>
        <table className="w-full min-w-[560px] border-separate border-spacing-0 border border-[#ECE8DF] rounded-xl overflow-hidden text-[11.5px]">
          <thead>
            <tr>
              <th className="text-left text-[9px] tracking-[1.1px] uppercase text-[#8A919C] px-2 pt-2.5 pb-1.5 font-extrabold">Source of value</th>
              {pg.cols.map((c) => (
                <th key={c.id} className={`text-[9px] tracking-[1.1px] uppercase px-2 pt-2.5 pb-1.5 font-extrabold align-bottom ${c.modeled ? 'text-center bg-[#F3F0FF] text-[#8A919C]' : c.id === 'yours' ? 'text-left bg-[#FFF4DE] text-[#B26A00]' : 'text-left text-[#8A919C]'}`}>
                  {c.modeled ? (
                    <>
                      <span className="block w-max mx-auto mb-1 rounded-full bg-[#6A5BC7] text-white text-[8px] tracking-[.6px] px-[7px] py-px">MODELED</span>
                      {c.name.replace(/^Modeled /, '')}
                    </>
                  ) : c.id === 'yours' && pg.prodChanges.length ? (
                    <>
                      {c.name}
                      <span className="block normal-case tracking-normal font-semibold text-[9.5px]">{yoursSub(pg)}</span>
                    </>
                  ) : (
                    c.name
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {pg.base.lines.map((l) => (
              <tr key={l.id}>
                <td className={`px-2 ${rowH} border-t border-[#F0EDE7] font-semibold`}>{l.label}</td>
                {pg.cols.map((c) => (
                  <td key={c.id} className={`px-2 ${rowH} border-t border-[#F0EDE7] tabular-nums ${cellCls(c)}`}>
                    {money(c.lines[l.id] ?? 0)}
                  </td>
                ))}
              </tr>
            ))}
            <tr>
              <td className={`px-2 ${rowH} border-t-2 border-[#1B2430] font-bold`}>Net Annual Benefit</td>
              {pg.cols.map((c) => (
                <td key={c.id} className={`px-2 ${rowH} border-t-2 border-[#1B2430] font-bold tabular-nums ${cellCls(c)}`}>
                  {money(c.total)}
                </td>
              ))}
            </tr>
            {pg.prodChanges.length > 0 && (
              <tr>
                <td className={`px-2 ${rowH} border-t border-[#F0EDE7] font-semibold`}>Teton cost</td>
                {pg.cols.map((c) => (
                  <td key={c.id} className={`px-2 ${rowH} border-t border-[#F0EDE7] tabular-nums ${cellCls(c)}`}>
                    {money(-c.cost)}
                  </td>
                ))}
              </tr>
            )}
            <tr>
              <td className={`px-2 ${print ? 'h-[48px] py-0' : 'py-1.5'} border-t border-[#F0EDE7] font-semibold`}>Return on cost</td>
              {pg.cols.map((c) => (
                <td key={c.id} className={`px-2 ${print ? 'h-[48px] py-0' : 'py-1.5'} border-t border-[#F0EDE7] text-[15px] font-semibold tabular-nums ${cellCls(c)}`}>
                  {times(c.total / (c.cost || 1))}
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      )}
    </>
  );
}

function Doc({ pg, title, who, ro, changed, onResetAll, changes, onDownload, byline, actions, busy = false }: { pg: CalcPage; title: string; who: string; ro: boolean; changed: boolean; onResetAll: () => void; changes: ChangesProps; onDownload: () => void; byline?: ReactNode; actions?: ReactNode; busy?: boolean }) {
  const alone = useContext(Standalone);
  const top = useContext(Notes)?.top;
  const railTitle = ro ? 'What changed' : 'What you changed';
  // "1 number you changed", "1 product you changed", "3 changes you made".
  const nk = changes.keys.length;
  const np = pg.prodChanges.length;
  const stripTitle = nk && np ? `${nk + np} ${ro ? 'changes' : 'changes you made'}` : `${changeWords(nk, np)} ${ro ? 'changed' : 'you changed'}`;
  return (
    <div className="px-4 sm:px-8 pt-6 sm:pt-7 pb-28 lg:pb-10 min-w-0">
      <div className="sm:flex sm:items-start sm:gap-4">
        <div className="flex-1 min-w-0">
          <p className="text-[10.5px] font-extrabold tracking-[1.8px] uppercase text-[#D9483B]">ROI calculator</p>
          <h1 className="text-[24px] sm:text-[28px] font-bold tracking-[-.6px] mt-1.5 mb-1">{title}</h1>
          {byline && <div className={`text-[12.5px] text-[#6B7380] ${ro ? 'mb-2' : 'mb-4'}`}>{byline}</div>}
          {ro && (
            <p className="text-[13.5px] text-[#6B7380] leading-relaxed mb-3.5 max-w-[640px]">
              {alone ? 'Teton’s ROI for your communities, and every assumption behind it. Open a line in the panel to see how it’s worked out.' : 'What this person sees: Teton’s assumptions with their changes. Read only for you.'}
            </p>
          )}
          {top && <div className="no-print mb-4 flex flex-wrap items-center gap-2">{top}</div>}
        </div>
        <div className="no-print flex items-center gap-2 mb-3.5 sm:mt-5 flex-shrink-0">
          <button type="button" onClick={onDownload} disabled={busy} aria-label="Download PDF" className="h-[34px] px-3.5 rounded-[9px] border border-[#D2D6DC] bg-white text-[12.5px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap hover:bg-[#FAF8F4] disabled:opacity-70 transition-colors duration-150">
            {busy ? <span className="w-3 h-3 rounded-full border-2 border-[#1B2430]/25 border-t-[#1B2430] animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <span aria-hidden="true">⤓</span>}
            {busy ? 'Making PDF…' : 'Download PDF'}
          </button>
          {actions}
        </div>
      </div>

      <section data-calc-part="measuring" className="bg-white border border-[#ECE8DF] rounded-[14px] p-4 sm:p-[18px]">
        <SectionHead eyebrow="Measuring success" title="Annual Return on Teton Analysis" sub="The annual impact we believe Teton will have across your community." scope={pg.scope} note="measuring" />
        <Collapse open={changed}>
          <div className="flex items-center gap-2.5 flex-wrap border border-[#F2D29B] bg-[#FFF8EC] text-[#7A4A00] rounded-[10px] text-[12px] px-3 py-2 mb-3">
            <b>{who}</b>
            <span>
              · {changeWords(pg.changed, pg.prodChanges.length)} changed · Teton’s {pg.caseName} case was <b>{times(pg.base.total / (pg.baseCost || 1))}</b>
            </span>
            <span className="flex-1" />
            {!ro && (
              <button type="button" onClick={onResetAll} className="text-[12px] font-semibold text-[#2563B8] hover:underline">
                Reset all
              </button>
            )}
          </div>
        </Collapse>
        <WithChanges c={changes} title={railTitle} stripTitle={stripTitle}>
          <MeasuringBody pg={pg} changed={changed} who={who} ro={ro} />
        </WithChanges>
      </section>

      <section className="bg-white border border-[#ECE8DF] rounded-[14px] p-4 sm:p-[18px] mt-3.5">
        <SectionHead eyebrow="ROI scenarios" title="What happens if…" sub="The best case scenario looks good on paper, but Teton specializes in reality." scope={pg.scope} />
        <StressLabel pg={pg} changed={changed} label={ro ? who : 'your numbers'} />
        <WithChanges c={changes} title={railTitle} stripTitle={stripTitle}>
          <ScenariosBody pg={pg} changed={changed} />
          {!changed && !ro && <p className="mt-2 text-[11.5px] text-[#6B7380]">A Yours column appears here once you change something.</p>}
        </WithChanges>
      </section>
    </div>
  );
}
/** Under Yours in the table: "without E-Call", "with Common area sensors". */
const yoursSub = (pg: CalcPage) => {
  const out = pg.prodChanges.filter((x) => x.out).map((x) => pg.products.names[x.id]);
  const inn = pg.prodChanges.filter((x) => !x.out).map((x) => pg.products.names[x.id]);
  return [inn.length ? `with ${inn.join(' and ')}` : '', out.length ? `without ${out.join(' and ')}` : ''].filter(Boolean).join(', ');
};
const cellCls = (c: CalcPage['cols'][number]) => (c.modeled ? 'bg-[#F3F0FF] text-center' : c.id === 'yours' ? 'bg-[#FFF4DE] text-[#7A4A00] font-bold' : '');

/** fill: the PDF, where it grows to the bottom of the page with taller rows. */
function Moved({ pg, who, fill = false }: { pg: CalcPage; who: string; fill?: boolean }) {
  const money = useMoney();
  const rows = pg.mine.lines
    .map((l) => {
      const a = pg.base.lines.find((b) => b.id === l.id)?.value ?? 0;
      return { id: l.id, label: l.label, a, b: l.value, d: a ? (l.value - a) / Math.abs(a) : l.value ? 1 : 0 };
    })
    .sort((x, y) => Math.abs(y.d) - Math.abs(x.d));
  const xa = pg.base.total / (pg.baseCost || 1);
  const xb = pg.mine.total / (pg.cost || 1);
  const xd = xa ? (xb - xa) / xa : 0;
  // A product put in or left out moves what Teton costs (less is better: green).
  const costRow = pg.prodChanges.length > 0 && Math.round(pg.cost) !== Math.round(pg.baseCost);
  const cd = pg.baseCost ? (pg.cost - pg.baseCost) / pg.baseCost : 0;
  const mx = Math.max(0.1, ...rows.map((r) => Math.min(1, Math.abs(r.d))), Math.min(1, Math.abs(xd)), costRow ? Math.min(1, Math.abs(cd)) : 0);
  const grid = fill ? 'grid-cols-[minmax(130px,170px)_minmax(0,1fr)_minmax(170px,210px)]' : 'grid-cols-[minmax(0,1fr)_auto] md:grid-cols-[minmax(110px,160px)_minmax(0,1fr)_minmax(150px,200px)]';
  const bar = (d: number, h = fill ? 'h-4' : 'h-3') => {
    const wd = (Math.min(1, Math.abs(d)) / mx) * 48;
    return (
      <div className={`relative ${h} rounded-[3px] bg-[linear-gradient(90deg,#FDEDEC_50%,#EAF6EF_50%)] ${fill ? '' : 'max-md:col-span-2 max-md:order-3'}`} aria-hidden="true">
        <span className="absolute left-1/2 -top-[3px] -bottom-[3px] w-[1.5px] bg-[#1B2430]" />
        {Math.abs(d) > 1e-9 && <i className="absolute top-0.5 bottom-0.5 transition-[width,left] duration-300 motion-reduce:transition-none" style={{ left: d < 0 ? `${50 - wd}%` : '50%', width: `${wd}%`, background: d < 0 ? '#D9483B' : '#2E9E62', borderRadius: d < 0 ? '3px 0 0 3px' : '0 3px 3px 0' }} />}
      </div>
    );
  };
  const pctPill = (d: number, good = d >= 0) => <span className={`inline-block ml-1.5 rounded-full px-1.5 font-extrabold text-[10.5px] ${good ? 'bg-[#E3F4EA] text-[#17794A]' : 'bg-[#FDECEA] text-[#B4232C]'}`}>{signedPct(d)}</span>;
  return (
    <div className={`border border-[#ECE8DF] rounded-xl px-3.5 pt-3 pb-2 mt-3.5 ${fill ? 'flex-1 min-h-0 flex flex-col' : ''}`}>
      <div className="flex items-start gap-2.5 flex-wrap">
        <div className="flex-1 min-w-[180px]">
          <h3 className="text-[13.5px] font-bold">What moved, and by how much</h3>
          <p className="text-[11.5px] text-[#6B7380] mt-0.5 mb-1.5">{who.startsWith('Your') ? 'Your numbers' : who} compared against Teton’s {pg.caseName} case.</p>
        </div>
        <span className="flex-none inline-flex items-center gap-1.5 bg-[#F0ECFF] text-[#4B32B8] border border-[#D9CFFB] rounded-full px-2.5 py-[3px] text-[11px] font-bold whitespace-nowrap">
          <i className="w-1.5 h-1.5 rounded-full bg-[#6C4FE0]" aria-hidden="true" />
          <span>Compared against {pg.caseName} Case</span>
        </span>
      </div>
      {costRow && (
        <div className={`grid ${grid} gap-x-2.5 gap-y-1 items-center border-b border-[#F1EEE7] text-[12px] ${fill ? 'flex-1 min-h-[26px] max-h-[44px] py-1' : 'py-1.5'}`}>
          <b className="font-semibold">
            Teton cost
            <small className="block font-medium text-[#6B7380] text-[10.5px]">{prodWords(pg)}</small>
          </b>
          {bar(-cd)}
          <div className="text-right tabular-nums">
            <s className="text-[#A3A9B2] mr-1 text-[11px]">{money(pg.baseCost)}</s>
            <b>{money(pg.cost)}</b>
            {pctPill(cd, cd <= 0)}
          </div>
        </div>
      )}
      {rows.map((r) => {
        const same = Math.round(r.a) === Math.round(r.b);
        return (
          <div key={r.id} className={`grid ${grid} gap-x-2.5 gap-y-1 items-center border-b border-[#F1EEE7] text-[12px] ${fill ? 'flex-1 min-h-[26px] max-h-[44px] py-1' : 'py-1.5'}`}>
            <b className="font-semibold">{r.label}</b>
            {bar(same ? 0 : r.d)}
            <div className="text-right tabular-nums">
              {same ? (
                <>
                  <b>{money(r.b)}</b> <small className="text-[#8A919C]">no change</small>
                </>
              ) : (
                <>
                  <s className="text-[#A3A9B2] mr-1 text-[11px]">{money(r.a)}</s>
                  <b>{money(r.b)}</b>
                  {pctPill(r.d)}
                </>
              )}
            </div>
          </div>
        );
      })}
      <div className={`grid ${grid} gap-x-2.5 gap-y-1 items-center flex-none mt-1.5 py-2.5 bg-[#F5F2FF] rounded-[10px] text-[12px] ${fill ? 'px-3' : '-mx-2 px-2'}`}>
        <b className="font-semibold">
          Return on cost
          <small className="block font-medium text-[#6B7380] text-[10.5px]">Return on what Teton costs each year</small>
        </b>
        {bar(xd, fill ? 'h-5' : 'h-3.5')}
        <div className="text-right tabular-nums">
          <s className="text-[#A3A9B2] mr-1 text-[11px]">{times(xa)}</s>
          <b className="text-[19px] text-[#4B32B8]">{times(xb)}</b>
          {Math.abs(xd) > 1e-9 && pctPill(xd)}
        </div>
      </div>
    </div>
  );
}

function Stress({ pg, changed, print = false }: { pg: CalcPage; changed: boolean; print?: boolean }) {
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const cells: Array<{ v: string; was: string; d: string }> = [
    { v: pg.mine.total > 0 ? pct(pg.stress.breakevenShare) : '—', was: pct(pg.baseStress.breakevenShare), d: 'of the projected value needs to be delivered.' },
    { v: times(pg.stress.savingsOnly), was: times(pg.baseStress.savingsOnly), d: 'return if Teton only generates cost savings and avoidance' },
    { v: times(pg.stress.noStaffing), was: times(pg.baseStress.noStaffing), d: 'return if staffing isn’t impacted at all' },
    { v: times(pg.stress.half), was: times(pg.baseStress.half), d: 'return if every source of value is cut in half' },
    { v: times(pg.stress.under), was: times(pg.baseStress.under), d: 'return if Teton under performs' },
  ];
  const k = (c: (typeof cells)[number], big = false) => {
    const moved = changed && c.v !== c.was;
    return (
      <span className="flex flex-col">
        <span className={`font-bold tabular-nums ${big ? 'text-[38px] tracking-[-1px] leading-tight' : 'text-[21px] min-w-[54px]'} ${moved ? 'text-[#B26A00]' : ''}`}>{c.v}</span>
        {moved && (
          <span className="text-[10.5px] text-[#8A919C]">
            was <s className="text-[#A3A9B2]">{c.was}</s>
          </span>
        )}
      </span>
    );
  };
  return (
    <div className={`grid gap-2 ${print ? 'grid-cols-[1.1fr_1fr_1fr] auto-rows-fr' : 'sm:grid-cols-[1.1fr_1fr_1fr] sm:auto-rows-fr'}`}>
      <div className={`border border-[#ECE8DF] rounded-xl px-3 py-2.5 flex flex-col justify-center ${print ? 'row-span-2' : 'sm:row-span-2'}`}>
        <span className="text-[10.5px] font-extrabold tracking-[1.8px] uppercase text-[#8A919C]">To break even</span>
        {k(cells[0], true)}
        <span className="text-[11.5px] text-[#3F4752] leading-snug">{cells[0].d}</span>
      </div>
      {cells.slice(1).map((c) => (
        <div key={c.d} className="border border-[#ECE8DF] rounded-xl px-3 py-2.5 flex items-center gap-2.5">
          {k(c)}
          <span className="text-[11.5px] text-[#3F4752] leading-snug">{c.d}</span>
        </div>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- the panel

interface PanelCtx {
  pg: CalcPage;
  ro: boolean;
  lockPerf: boolean;
  open: Set<LineId>;
  toggle: (id: LineId) => void;
  pulse: CalcKey | null;
  onChip: (k: CalcKey, el: HTMLElement) => void;
  resetLine: (id: LineId) => void;
  /** Absent: read only. */
  setProducts?: (out: RoiProduct[]) => void;
}

/** "Products in your return": E-Call and common area sensors on and off (Resident Monitoring always in). */
function PanelProducts({ ctx }: { ctx: PanelCtx }) {
  const alone = useContext(Standalone);
  const p = ctx.pg.products;
  if (!p.canChoose) return null;
  const out = p.out.map((k) => p.names[k]);
  const outText = out.length > 1 ? `${out.slice(0, -1).join(', ')} and ${out[out.length - 1]}` : out[0];
  const many = out.length > 1;
  return (
    <>
      <p className="text-[10.5px] font-extrabold tracking-[1.8px] uppercase text-[#8A919C] mt-3.5">Products in your return</p>
      <div className="border border-[#EEECE7] rounded-xl px-1.5 py-1 mt-2 bg-white">
        <RoiProductChecks p={p} onChange={ctx.setProducts} />
      </div>
      <p className="text-[11.5px] leading-snug text-[#6B7380] mt-1.5">
        {out.length
          ? `Every benefit comes from ${p.names.monitoring}. ${outText} ${many ? 'are' : 'is'} left out, so ${many ? 'their' : 'its'} cost is too; ${alone ? 'Teton’s pricing' : 'the proposal’s pricing'} still includes ${many ? 'them' : 'it'}.`
          : `${optionalNames(p)} ${p.optional.length > 1 ? 'add' : 'adds'} to Teton’s cost: untick one to see your return without it.`}
      </p>
    </>
  );
}

function Panel({ ctx, who, welcome, onShowMe, onGotIt, onResetAll, roName }: { ctx: PanelCtx; who: string; welcome: boolean; onShowMe: () => void; onGotIt: () => void; onResetAll: () => void; roName: string | null }) {
  const money = useMoney();
  const { pg, ro } = ctx;
  const alone = useContext(Standalone);
  const changed = pg.changed > 0 || pg.prodChanges.length > 0;
  const x = pg.mine.total / (pg.cost || 1);
  const welcomeNote = useContext(Notes)?.welcome;
  return (
    <div className="text-[13px] text-[#1B2430]">
      <h3 className="text-[16px] font-bold mb-1">{ctx.ro ? who : 'Assumption Editor'}</h3>
      <p className="text-[12px] text-[#6B7380] leading-normal mb-3">
        {ro
          ? alone
            ? `Teton’s ${pg.caseName} case for your communities. Open a line to see how it’s worked out.`
            : roName
              ? `What ${roName.split(' ')[0]} sees. Read only for you.`
              : `What someone sees before they change anything. Read only for you.`
          : `Everything starts at Teton’s ${pg.caseName} case. Open a line to see how it’s worked out and change any number in it.${alone ? '' : ' This doesn’t change your proposal.'}`}
      </p>
      <div className="grid grid-cols-3 gap-1.5 border border-[#EEECE7] rounded-xl px-3 py-2.5">
        <div>
          <small className="block text-[9.5px] tracking-[1px] font-extrabold text-[#8A919C] uppercase">Annual return</small>
          <b className="text-[15px] tabular-nums">{money(pg.mine.total)}</b>
        </div>
        <div>
          <small className="block text-[9.5px] tracking-[1px] font-extrabold text-[#8A919C] uppercase">Teton cost</small>
          <b className="text-[15px] tabular-nums">{money(pg.cost)}</b>
        </div>
        <div>
          <small className="block text-[9.5px] tracking-[1px] font-extrabold text-[#8A919C] uppercase">Return</small>
          <b className="text-[15px] tabular-nums text-[#4B32B8]">{times(x)}</b>
          <span className="block text-[11px] text-[#8A919C]">{changed ? `${pg.caseName} ${times(pg.base.total / (pg.baseCost || 1))}` : 'Teton’s case'}</span>
        </div>
      </div>
      <PanelProducts ctx={ctx} />
      <Collapse open={welcome}>
        <div className="bg-[#F5F2FF] border border-[#DCD2FB] rounded-xl px-3.5 py-3 mt-3 text-[12px] leading-normal text-[#3D3170]">
          <b className="block text-[13px] text-[#2D2160] mb-0.5">Start with a number you know</b>
          These are Teton’s assumptions for your communities. Open a line to see how it’s worked out, then click a coloured number to change it.{alone ? ' Your numbers are saved just for you.' : ' Nothing you do here changes your proposal.'}
          <div className="flex gap-2.5 mt-2 items-center">
            {welcomeNote ?? (
              <button type="button" onClick={onShowMe} className="h-7 px-2.5 rounded-lg bg-[#1B2430] text-white text-[12px] font-semibold">
                Show me
              </button>
            )}
            <button type="button" onClick={onGotIt} className="text-[12px] font-semibold text-[#2563B8] hover:underline">
              Got it
            </button>
          </div>
        </div>
      </Collapse>
      <p className="text-[10.5px] font-extrabold tracking-[1.8px] uppercase text-[#8A919C] mt-3.5">Assumption Legend</p>
      <div className="flex gap-1.5 flex-wrap mt-1.5 mb-0.5">
        {(['perf', 'you', 'ind'] as const).map((k) => (
          <span key={k} className={`${chipBase} ${KIND[k].chip}`}>
            {KIND[k].name}
          </span>
        ))}
      </div>
      <Group ctx={ctx} group="s" tag="COST SAVINGS / AVOIDANCE" cls="bg-[#E3F4EA] text-[#22764A]" total={pg.mine.savings} />
      <Group ctx={ctx} group="r" tag="REVENUE GROWTH" cls="bg-[#E1ECFB] text-[#2F64B5]" total={pg.mine.growth} />
      {!ro && changed && (
        <p className="mt-3">
          <button type="button" onClick={onResetAll} className="text-[12px] font-semibold text-[#2563B8] hover:underline">
            Reset all
          </button>
        </p>
      )}
    </div>
  );
}

function Group({ ctx, group, tag, cls, total }: { ctx: PanelCtx; group: 's' | 'r'; tag: string; cls: string; total: number }) {
  const money = useMoney();
  const lines = ctx.pg.mine.lines.filter((l) => l.group === group);
  const notes = useContext(Notes);
  if (!lines.length) return null;
  return (
    <div className="border border-[#EEECE7] rounded-xl mt-2.5">
      <div className="flex items-center gap-2 px-3 py-2.5">
        <span className={`inline-block text-[9px] font-extrabold tracking-[1.2px] rounded-full px-2 py-[3px] ${cls}`}>{tag}</span>
        <span className="ml-auto text-[#8A919C] font-semibold tabular-nums">{money(total)}</span>
      </div>
      {lines.map((l) => {
        const was = ctx.pg.base.lines.find((b) => b.id === l.id)?.value ?? 0;
        const ch = Math.round(was) !== Math.round(l.value);
        const open = ctx.open.has(l.id);
        const lineChanged = LINES.find((x) => x.id === l.id)!.keys.some((k) => Math.abs(ctx.pg.mine.values[k] - ctx.pg.baseValues[k]) > 1e-9);
        const slot = notes?.line?.(l.id, l.label);
        return (
          <div key={l.id} className="border-t border-[#F3F0EA]">
            <div data-calc-note={l.id} className="flex items-center transition-shadow duration-300">
            <button type="button" aria-expanded={open} onClick={() => ctx.toggle(l.id)} className="min-w-0 flex-1 flex items-center gap-1.5 px-3 py-2 font-semibold text-[12.5px] text-left hover:bg-[#FAF8F4] transition-colors duration-150">
              <span className={`text-[9px] text-[#8A919C] transition-transform duration-300 motion-reduce:transition-none ${open ? 'rotate-90' : ''}`} aria-hidden="true">
                ▶
              </span>
              <span className="min-w-0">{l.label}</span>
              <span className="sr-only">, {money(l.value)}</span>
            </button>
            {/* A note's play button sits left of the amount, so the amounts stay in one column. */}
            {slot && <span className="no-print flex-none pl-1">{slot}</span>}
            <button type="button" tabIndex={-1} aria-hidden="true" onClick={() => ctx.toggle(l.id)} className={`flex-none self-stretch pl-2 pr-3 tabular-nums whitespace-nowrap font-semibold text-[12.5px] hover:bg-[#FAF8F4] transition-colors duration-150 ${ch ? 'text-[#B26A00]' : ''}`}>
              {ch && <s className="text-[#A3A9B2] font-medium text-[11px] mr-1">{money(was)}</s>}
              {money(l.value)}
            </button>
            </div>
            <Collapse open={open}>
              <div className="mx-2.5 mb-2.5 bg-[#FAF8F4] border border-[#EFEBE3] rounded-[10px] px-2.5 py-2 text-[12px] leading-[2.05] text-[#3F4752]">
                <Working id={l.id} ctx={ctx} value={l.value} />
                {lineChanged && !ctx.ro && (
                  <div className="text-right leading-normal mt-1">
                    <button type="button" onClick={() => ctx.resetLine(l.id)} className="text-[11.5px] font-semibold text-[#2563B8] hover:underline">
                      Reset this line
                    </button>
                  </div>
                )}
              </div>
            </Collapse>
          </div>
        );
      })}
    </div>
  );
}

/** How a line is worked out, with each assumption as a coloured chip (the engine's own figures for the steps). */
function Working({ id, ctx, value }: { id: LineId; ctx: PanelCtx; value: number }) {
  const money = useMoney();
  const { pg } = ctx;
  const v = pg.mine.values;
  const w = pg.mine.working;
  const C = (k: CalcKey) => {
    const kind = CALC_INPUTS[k].kind;
    const locked = ctx.lockPerf && kind === 'perf';
    const ch = Math.abs(v[k] - pg.baseValues[k]) > 1e-9;
    return (
      <button
        type="button"
        data-chip={k}
        title={CALC_INPUTS[k].label}
        onClick={(e) => ctx.onChip(k, e.currentTarget)}
        className={`${chipBase} ${KIND[kind].chip} hover:brightness-95 ${ch ? 'shadow-[0_0_0_2px_#fff,0_0_0_4px_#F2A93B]' : ''} ${ctx.pulse === k ? 'animate-[calcPulse_2s_ease-in-out_infinite] motion-reduce:animate-none' : ''} ${locked ? 'cursor-help' : ''}`}
      >
        {fmtValue(k, v[k], money)}
        {locked && <span className="text-[9px] opacity-80" aria-label="locked">🔒</span>}
      </button>
    );
  };
  const K = (t: string) => <span className={`${chipBase} text-[#1B2430] bg-white border-[#E2DED6] font-semibold`}>{t}</span>;
  const res = <span className="font-bold text-[#1B2430]">{money(value)}</span>;
  const res2 = `${Math.round(w.residents).toLocaleString('en-US')} residents`;
  switch (id) {
    case 'staff':
      return (
        <>
          {K(`${w.units.toLocaleString('en-US')} units`)} ÷ {C('ratio')} residents per night caregiver × {C('wage')}/hr × {C('shift')} × 365 nights = {K(money(w.nightBase))} night staffing a year × {C('staff')} staffing alignment = {res}
        </>
      );
    case 'fall':
      return (
        <>
          {K(`${w.units.toLocaleString('en-US')} units`)} × {C('occupancy')} occupied = {K(res2)} × {C('falls')} falls a year × {C('fallRed')} prevented = {K(`${n1(w.fallsAvoided)} falls avoided`)} × {C('hospPct')} would go to hospital = {K(`${w.hospStays} stays`)} × {C('hospCost')} = {res}
        </>
      );
    case 'tech':
      return (
        <>
          {K(res2)} × {C('techSpend')} supportive tech a year × {C('tech')} replaced by Teton = {res}
        </>
      );
    case 'care':
      return (
        <>
          {K(res2)} × {C('locPct')} found with a care-level gap each month × {C('coc')} until it’d be noticed otherwise = {K(`${Math.round(w.realigned)} residents moved up a level`)} × {C('locUplift')} more a month × 12 = {res}
        </>
      );
    case 'move':
      return (
        <>
          {K(res2)} × {C('moveRate')} move-ins a month × {C('moveUp')} more with Teton × 12 = {K(`${n1(w.extraMoveIns)} extra move-ins`)} {w.capped && <span className="text-[#8A919C]">(at most your empty units)</span>} × {C('avgRevenue')} a month × {C('yr1')} of year-one revenue = {res}
        </>
      );
    case 'los':
      return (
        <>
          {K(`${n1(w.fallsAvoided)} falls avoided`)} × {C('dischPct')} would have led to a move-out = {K(`${n1(w.dischAvoided)} residents kept`)} × {C('los')} longer stay × {C('avgRent')} rent = {res}
        </>
      );
  }
}

// ---------------------------------------------------------------- the chip editor

function ChipEditor({ k, anchor, pg, value, locked, ro, onSet, onClose }: { k: CalcKey; anchor: HTMLElement; pg: CalcPage; value: number; locked: boolean; ro: boolean; onSet: (v: number | undefined) => void; onClose: () => void }) {
  const money = useMoney();
  const alone = useContext(Standalone);
  const d = CALC_INPUTS[k];
  const kind = KIND[d.kind];
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [shown, setShown] = useState(false);
  const m = isPct(k) ? 100 : 1;
  const [text, setText] = useState(String(+(value * m).toFixed(2)));
  useEffect(() => setText(String(+(value * m).toFixed(2))), [value, m]);
  useLayoutEffect(() => {
    const place = () => {
      const r = anchor.getBoundingClientRect();
      const wd = Math.min(300, window.innerWidth - 16);
      const h = ref.current?.offsetHeight ?? 180;
      const below = r.bottom + 8 + h < window.innerHeight;
      setPos({ left: Math.max(8, Math.min(window.innerWidth - wd - 8, r.left - 140)), top: below ? r.bottom + 8 : Math.max(8, r.top - h - 8) });
    };
    place();
    const f = requestAnimationFrame(() => setShown(true));
    window.addEventListener('resize', place);
    return () => (cancelAnimationFrame(f), window.removeEventListener('resize', place));
  }, [anchor]);
  useEffect(() => {
    const down = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (ref.current?.contains(t) || t.closest('[data-chip]')) return;
      onClose();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const scroll = (e: Event) => {
      if (ref.current && e.target instanceof Node && ref.current.contains(e.target)) return;
      onClose();
    };
    window.addEventListener('pointerdown', down);
    window.addEventListener('keydown', key);
    window.addEventListener('scroll', scroll, { capture: true, passive: true });
    return () => (window.removeEventListener('pointerdown', down), window.removeEventListener('keydown', key), window.removeEventListener('scroll', scroll, { capture: true }));
  }, [onClose]);
  const baseV = pg.baseValues[k];
  const tick = ((baseV - d.min) / (d.max - d.min)) * 100;
  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={`Change ${d.label}`}
      className={`fixed z-[120] w-[300px] max-w-[calc(100vw-16px)] bg-white border border-[#E2DED6] rounded-xl shadow-[0_14px_36px_rgba(21,24,29,.18)] px-3.5 py-3 transition-[opacity,transform] duration-200 motion-reduce:transition-none ${shown && pos ? 'opacity-100 translate-y-0' : 'opacity-0 -translate-y-1'}`}
      style={pos ?? { left: -9999, top: 0 }}
    >
      <div className="text-[10px] font-extrabold tracking-[1.2px] uppercase" style={{ color: kind.ink }}>
        {kind.name}
      </div>
      <h5 className="text-[13.5px] font-bold mt-0.5 mb-1">{d.label}</h5>
      <p className="text-[11.5px] text-[#6B7380] leading-normal mb-2">
        {d.q}. {kind.note}
        {locked ? (alone ? ' Teton has set this one.' : ' Teton has set this one for your proposal.') : ''}
      </p>
      {locked || ro ? (
        <div className="flex justify-between text-[10.5px] text-[#8A919C] gap-2">
          <span>
            {locked ? '🔒 ' : ''}Teton’s {pg.caseName} case: {fmtValue(k, baseV, money)}
          </span>
          {ro && Math.abs(value - baseV) > 1e-9 && <span>Theirs: {fmtValue(k, value, money)}</span>}
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2.5">
            <div className="flex-1 relative">
              <input type="range" min={d.min} max={d.max} step={d.step} value={value} onChange={(e) => onSet(Number(e.target.value))} aria-label={d.label} className="w-full m-0 accent-[#6C4FE0]" />
              <span className="absolute top-[18px] w-0.5 h-1.5 bg-[#8A919C] rounded-sm" style={{ left: `calc(${Math.min(100, Math.max(0, tick))}% - 1px)` }} aria-hidden="true" />
            </div>
            <input
              type="number"
              inputMode="decimal"
              min={d.min * m}
              max={d.max * m}
              step={+(d.step * m).toFixed(3)}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (e.target.value !== '' && Number.isFinite(Number(e.target.value))) onSet(Number(e.target.value) / m);
              }}
              aria-label={`${d.label}${isPct(k) ? ' (%)' : ''}`}
              className="w-[76px] h-8 rounded-lg border border-[#D5D9DE] px-2 text-[12.5px] tabular-nums outline-none focus:border-[#6C4FE0] focus:ring-2 focus:ring-[#6C4FE0]/15"
            />
          </div>
          <div className="flex justify-between text-[10.5px] text-[#8A919C] mt-1.5 gap-2">
            <span>
              Teton’s {pg.caseName} case: {fmtValue(k, baseV, money)}
            </span>
            {Math.abs(value - baseV) > 1e-9 && (
              <button type="button" onClick={() => onSet(undefined)} className="font-semibold text-[#2563B8] hover:underline">
                Reset
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
