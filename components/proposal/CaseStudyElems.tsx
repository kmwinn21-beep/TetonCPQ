'use client';

/**
 * Case study elements (Add → Case study), added to any business-case page like the blank elements, and starting
 * filled in from Teton's published case studies:
 * - Impact cards: a big figure beside three sources of value. "Case study" shows the typed figures; "This deal" shows
 *   the deal's own annual return and its three largest sources of value (live), with wording the rep can change.
 * - Results by customer: the customers, then one strip per result showing where each landed (the band is the range).
 * - Callout cards: dark cards with a figure, a sentence and a source; added and removed, each figure in its own colour.
 */
import { createContext, useContext } from 'react';
import { SegGroup } from '@/components/form/SegGroup';
import { T, useProposalText } from './EditableText';
import { ElemText } from './CustomElems';
import { InspRow, InspSeg, inspBtn, inspIconBtn } from './Inspector';
import { CUSTOMER_COLORS, MAX_ITEMS, MAX_RESULT_ROWS, STAT_COLORS, labelSpots, newId, newItem, resultValue, updateElem, type Elem, type ElemItem, type ElemRow } from '@/lib/proposal/elems';
import { formatVar } from '@/lib/proposal/variables';
import { useMoney } from '@/components/money';

/** The deal's annual return in its selected case, and each source of value in it (largest first). */
export interface DealImpact {
  gross: number;
  communities: number;
  sources: Array<{ idx: number; key: string; label: string; value: number }>;
}
export const DealImpactContext = createContext<DealImpact | null>(null);

/** What each source of value is, for its card in "This deal" (the rep can reword it). */
const SOURCE_DESC: Record<string, string> = {
  'roi.benefit.care': 'Residents whose care needs have outgrown their plan, found and reassessed sooner.',
  'roi.benefit.moveIn': 'More move-ins, with Teton as a reason families choose the community.',
  'roi.benefit.staffing': 'Night-shift hours that continuous visibility lets the team plan around.',
  'roi.benefit.los': 'Residents who stay longer, with fewer fall-related move-outs.',
  'roi.benefit.tech': 'Older systems Teton replaces, and what they cost to keep running.',
  'roi.benefit.falls': 'Fall costs avoided: fewer falls, and fewer that end in a hospital visit.',
};

const colorOf = (i: number) => CUSTOMER_COLORS[i % CUSTOMER_COLORS.length];

type Up = (f: (x: Elem) => Elem) => void;

function useUp(page: string, el: Elem): Up {
  const { setLayout } = useProposalText();
  return (f) => setLayout((l) => updateElem(l, page, el.key, f));
}

/* ---------- Impact cards ---------- */

function SourceSwitch({ value, onChange, className = '' }: { value: 'case' | 'deal'; onChange: (v: 'case' | 'deal') => void; className?: string }) {
  return (
    <SegGroup role="group" label="Figures from" thumbClass="bg-white" className={`inline-flex rounded-lg bg-[#16181D]/90 p-0.5 text-[11px] ${className}`}>
      {(
        [
          ['case', 'Case study'],
          ['deal', 'This deal'],
        ] as const
      ).map(([v, text]) => (
        <button key={v} type="button" aria-pressed={value === v} onClick={() => onChange(v)} className={`relative px-2.5 py-1 rounded-md font-semibold whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none ${value === v ? 'text-[#16181D]' : 'text-white/80 hover:text-white'}`}>
          {text}
        </button>
      ))}
    </SegGroup>
  );
}

export function ImpactBody({ page, el, eyebrow }: { page: string; el: Elem; eyebrow: React.ReactNode }) {
  const money = useMoney();
  const { editable } = useProposalText();
  const up = useUp(page, el);
  const deal = useContext(DealImpactContext);
  const t = el.t ?? {};
  const setT = (slot: string) => (v: string) => up((x) => ({ ...x, t: { ...(x.t ?? {}), [slot]: v } }));
  const setItem = (id: string, slot: string) => (v: string) => up((x) => ({ ...x, items: (x.items ?? []).map((it) => (it.id === id ? { ...it, t: { ...it.t, [slot]: v } } : it)) }));
  const mode = el.src === 'deal' && deal ? 'deal' : 'case';
  const n = deal?.communities ?? 0;
  const top = (deal?.sources ?? []).slice(0, 3);
  return (
    <div className="bc-x">
      {editable && deal && (
        <div data-edit-ui className="no-print bc-ic-sw">
          <SourceSwitch value={mode} onChange={(v) => up((x) => ({ ...x, src: v }))} />
        </div>
      )}
      {eyebrow}
      <div className="bc-ic">
        <div className="bc-ic-big">
          {mode === 'case' ? (
            <>
              <span className="bc-ic-k"><ElemText value={t.k} onSave={setT('k')} placeholder="Label" /></span>
              <b className="bc-ic-v"><ElemText value={t.v} onSave={setT('v')} placeholder="$—" /></b>
              <span className="bc-ic-s"><ElemText value={t.s} onSave={setT('s')} placeholder="What it covers" /></span>
              {(editable || t.f) && <span className="bc-ic-f"><ElemText value={t.f} onSave={setT('f')} placeholder="Footnote" /></span>}
            </>
          ) : (
            <>
              <span className="bc-ic-k"><ElemText value={t.dk ?? 'Projected annual impact'} onSave={setT('dk')} placeholder="Label" /></span>
              <b className="bc-ic-v">{formatVar(deal!.gross, 'usd', 'k', money)}</b>
              <span className="bc-ic-s"><ElemText value={t.ds ?? `a year, across ${n} communit${n === 1 ? 'y' : 'ies'}`} onSave={setT('ds')} placeholder="What it covers" /></span>
              <span className="bc-ic-f"><ElemText value={t.df ?? 'Built from this proposal’s own figures; every source is in the Sources of value table.'} onSave={setT('df')} placeholder="Footnote" /></span>
            </>
          )}
        </div>
        <div className="bc-ic-list">
          {mode === 'case'
            ? (el.items ?? []).map((it) => (
                <div className="bc-ic-c" key={it.id}>
                  <b className="bc-ic-cv"><ElemText value={it.t.v} onSave={setItem(it.id, 'v')} placeholder="$—" /></b>
                  <div>
                    <b className="bc-ic-ct"><ElemText value={it.t.t} onSave={setItem(it.id, 't')} placeholder="Source of value" /></b>
                    <p><ElemText value={it.t.d} onSave={setItem(it.id, 'd')} placeholder="What it is" /></p>
                  </div>
                </div>
              ))
            : top.map((s) => (
                <div className="bc-ic-c" key={s.key}>
                  <b className="bc-ic-cv">{formatVar(s.value, 'usd', 'k', money)}</b>
                  <div>
                    <b className="bc-ic-ct"><T k={`bc.${s.key}.label`} d={s.label} /></b>
                    <p><ElemText value={t[`dd${s.idx}`] ?? SOURCE_DESC[s.key] ?? ''} onSave={setT(`dd${s.idx}`)} placeholder="What it is" /></p>
                  </div>
                </div>
              ))}
        </div>
      </div>
    </div>
  );
}

/* ---------- Results by customer ---------- */

export function ResultsBody({ page, el }: { page: string; el: Elem }) {
  const { editable } = useProposalText();
  const up = useUp(page, el);
  const items = el.items ?? [];
  const rows = el.rows ?? [];
  const setItem = (id: string, slot: string) => (v: string) => up((x) => ({ ...x, items: (x.items ?? []).map((it) => (it.id === id ? { ...it, t: { ...it.t, [slot]: v } } : it)) }));
  const setRow = (id: string, slot: string) => (v: string) => up((x) => ({ ...x, rows: (x.rows ?? []).map((r) => (r.id === id ? { ...r, c: { ...r.c, [slot]: v } } : r)) }));
  return (
    <div className="bc-x">
      <div className="bc-x-row">
        <div className="bc-res-who" style={{ gridTemplateColumns: `repeat(${Math.max(1, items.length)}, minmax(0, 1fr))` }}>
          {items.map((it, i) => (
            <div key={it.id}>
              <b><i style={{ background: colorOf(i) }} aria-hidden="true" /><ElemText value={it.t.n} onSave={setItem(it.id, 'n')} placeholder="Customer" /></b>
              <span><ElemText value={it.t.l} onSave={setItem(it.id, 'l')} placeholder="Community · size · length" /></span>
            </div>
          ))}
        </div>
        {editable && items.length < (MAX_ITEMS.results ?? 4) && (
          <button type="button" data-edit-ui className="no-print bc-x-plus" title="Add a customer" aria-label="Add a customer" onClick={() => up((x) => ({ ...x, items: [...(x.items ?? []), newItem('results')] }))}>
            +
          </button>
        )}
      </div>
      {(editable || el.eb || el.t?.n) && (
        <div className="bc-res-h">
          {(editable || el.eb) && <p><ElemText value={el.eb} onSave={(v) => up((x) => ({ ...x, eb: v || undefined }))} placeholder="Heading (optional)" /></p>}
          {(editable || el.t?.n) && <small><ElemText value={el.t?.n} onSave={(v) => up((x) => ({ ...x, t: { ...(x.t ?? {}), n: v } }))} placeholder="Note (optional)" /></small>}
        </div>
      )}
      {rows.map((r) => {
        const pts = items.map((it, i) => ({ id: it.id, i, v: resultValue(r.c[it.id]) })).filter((p): p is { id: string; i: number; v: number } => p.v != null);
        const lo = pts.length ? Math.min(...pts.map((p) => p.v)) : 0;
        const hi = pts.length ? Math.max(...pts.map((p) => p.v)) : 0;
        const spots = labelSpots(pts.map((p) => p.v));
        // Two values within a few points would hide one dot behind the other: the later one sits a little lower.
        const sorted = [...pts].sort((x, y) => x.v - y.v);
        // The one lowered is the one whose label sits below the line, so each label stays beside its own dot.
        const spotOf = new Map(pts.map((p, k) => [p.id, spots[k]]));
        const nudged = new Set<string>();
        sorted.forEach((p, k) => {
          const prev = sorted[k - 1];
          if (!prev || p.v - prev.v >= 3 || nudged.has(prev.id)) return;
          nudged.add(spotOf.get(prev.id) === 'down' ? prev.id : p.id);
        });
        return (
          <div className="bc-res-row" key={r.id}>
            <div className="bc-res-l">
              <b><ElemText value={r.c.v} onSave={setRow(r.id, 'v')} placeholder="44–76%" /></b>
              <span><ElemText value={r.c.l} onSave={setRow(r.id, 'l')} placeholder="What the result is" /></span>
            </div>
            <div className="bc-res-track" role="img" aria-label={pts.map((p) => `${items[p.i]?.t.n ?? 'Customer'} ${Math.round(p.v)}%`).join(', ')}>
              {pts.length > 1 && <span className="bc-res-range" style={{ left: `${lo}%`, width: `${hi - lo}%` }} />}
              {pts.map((p, k) => (
                <span key={p.id} className={`bc-res-dot${nudged.has(p.id) ? ' bc-res-nudge' : ''}`} style={{ left: `${p.v}%`, background: colorOf(p.i) }}>
                  <em className={`bc-res-${spots[k]}`}>{Math.round(p.v * 10) / 10}%</em>
                </span>
              ))}
            </div>
          </div>
        );
      })}
      {editable && !rows.length && <p data-edit-ui className="no-print bc-res-empty">Add results in the options panel.</p>}
      {rows.length > 0 && (
        <div className="bc-res-ax" aria-hidden="true">
          <span>0%</span>
          <span>25%</span>
          <span>50%</span>
          <span>75%</span>
          <span>100%</span>
        </div>
      )}
    </div>
  );
}

/* ---------- Callout cards ---------- */

/** A small swatch on the card (while editing) that opens a colour picker for its figure. */
function FigureColor({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <label data-edit-ui className="no-print bc-cc-color" title="Figure colour">
      <span style={{ background: value }} aria-hidden="true" />
      <input type="color" value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} aria-label="Figure colour" />
    </label>
  );
}

export function StatsBody({ page, el, eyebrow }: { page: string; el: Elem; eyebrow: React.ReactNode }) {
  const { editable } = useProposalText();
  const up = useUp(page, el);
  const items = el.items ?? [];
  const setItem = (id: string, slot: string) => (v: string) => up((x) => ({ ...x, items: (x.items ?? []).map((it) => (it.id === id ? { ...it, t: { ...it.t, [slot]: v } } : it)) }));
  const setColor = (id: string, color: string) => up((x) => ({ ...x, items: (x.items ?? []).map((it) => (it.id === id ? { ...it, color } : it)) }));
  const add = () => up((x) => ({ ...x, items: [...(x.items ?? []), { ...newItem('stats'), color: nextColor(x.items ?? []) }] }));
  return (
    <div className="bc-x">
      {eyebrow}
      <div className="bc-x-row">
        <div className="bc-ccs" style={{ gridTemplateColumns: `repeat(${Math.max(1, items.length)}, minmax(0, 1fr))` }}>
          {items.map((it) => (
            <div className="bc-cc" key={it.id}>
              <b style={{ color: it.color ?? STAT_COLORS[0] }}><ElemText value={it.t.v} onSave={setItem(it.id, 'v')} placeholder="$—" /></b>
              <span><ElemText value={it.t.d} onSave={setItem(it.id, 'd')} placeholder="What the figure means" /></span>
              {(editable || it.t.s) && <small><ElemText value={it.t.s} onSave={setItem(it.id, 's')} placeholder="Source" /></small>}
              {editable && (
                <span data-edit-ui className="no-print bc-cc-tools">
                  <FigureColor value={it.color ?? STAT_COLORS[0]} onChange={(c) => setColor(it.id, c)} />
                  {items.length > 1 && (
                    <button type="button" className="bc-cc-x" title="Remove this card" aria-label="Remove this card" onClick={() => up((x) => ({ ...x, items: (x.items ?? []).filter((y) => y.id !== it.id) }))}>
                      ×
                    </button>
                  )}
                </span>
              )}
            </div>
          ))}
        </div>
        {editable && items.length < (MAX_ITEMS.stats ?? 4) && (
          <button type="button" data-edit-ui className="no-print bc-x-plus" title="Add a card" aria-label="Add a card" onClick={add}>
            +
          </button>
        )}
      </div>
    </div>
  );
}

/** A new card's colour: the first default not already used. */
function nextColor(items: ElemItem[]): string {
  const used = new Set(items.map((i) => i.color));
  return STAT_COLORS.find((c) => !used.has(c)) ?? STAT_COLORS[0];
}

/* ---------- Options panel ---------- */

const move = <X,>(xs: X[], i: number, d: -1 | 1) => {
  const j = i + d;
  if (j < 0 || j >= xs.length) return xs;
  const out = [...xs];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
};

function ListRow({ name, dot, first, last, canRemove, onMove, onRemove, children }: { name: string; dot?: string; first: boolean; last: boolean; canRemove: boolean; onMove: (d: -1 | 1) => void; onRemove: () => void; children?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-1.5 text-[12.5px]">
      {dot && <span className="w-2.5 h-2.5 rounded-full flex-none" style={{ background: dot }} aria-hidden="true" />}
      <span className="flex-1 min-w-0 truncate">{name}</span>
      {children}
      <button type="button" className={`${inspIconBtn} !w-6 !h-6 !text-[11px]`} disabled={first} onClick={() => onMove(-1)} aria-label="Move earlier">↑</button>
      <button type="button" className={`${inspIconBtn} !w-6 !h-6 !text-[11px]`} disabled={last} onClick={() => onMove(1)} aria-label="Move later">↓</button>
      <button type="button" className={`${inspIconBtn} !w-6 !h-6 !text-[11px]`} disabled={!canRemove} onClick={onRemove} aria-label="Remove">×</button>
    </li>
  );
}

const plainText = (s: string | undefined) => (s ?? '').replace(/\{[^}]*\}/g, '…');

export function CaseStudyOptions({ page, el }: { page: string; el: Elem }) {
  const up = useUp(page, el);
  const deal = useContext(DealImpactContext);
  const items = el.items ?? [];

  if (el.kind === 'impact')
    return (
      <div className="space-y-1">
        <InspRow label="Figures from" sub={el.src === 'deal' ? 'The deal’s annual return and its three largest sources (live)' : 'The figures typed on the cards'}>
          <InspSeg label="Figures from" options={[['case', 'Case study'], ['deal', 'This deal']] as const} value={el.src === 'deal' && deal ? 'deal' : 'case'} onChange={(v) => up((x) => ({ ...x, src: v }))} />
        </InspRow>
        {!deal && <p className="text-[11px] text-teton-ui-gray">This deal has no returns yet, so the case study’s figures show.</p>}
      </div>
    );

  if (el.kind === 'stats')
    return (
      <div className="space-y-1">
        <p className="text-[11px] font-semibold text-teton-ui-gray mb-1">Cards · {items.length}</p>
        <ul className="space-y-1.5">
          {items.map((it, i) => (
            <ListRow key={it.id} name={plainText(it.t.v) || `Card ${i + 1}`} first={i === 0} last={i === items.length - 1} canRemove={items.length > 1} onMove={(d) => up((x) => ({ ...x, items: move(x.items ?? [], i, d) }))} onRemove={() => up((x) => ({ ...x, items: (x.items ?? []).filter((y) => y.id !== it.id) }))}>
              <span className="inline-flex gap-0.5" role="group" aria-label="Figure colour">
                {STAT_COLORS.map((c) => (
                  <button key={c} type="button" title={c} aria-label={`Figure colour ${c}`} aria-pressed={(it.color ?? STAT_COLORS[0]).toUpperCase() === c} onClick={() => up((x) => ({ ...x, items: (x.items ?? []).map((y) => (y.id === it.id ? { ...y, color: c } : y)) }))} className={`w-4 h-4 rounded-full border border-black/20 ${(it.color ?? STAT_COLORS[0]).toUpperCase() === c ? 'ring-2 ring-teton-ink ring-offset-1' : ''}`} style={{ background: c }} />
                ))}
                <label className="w-4 h-4 rounded-full border border-dashed border-teton-ui-gray grid place-items-center text-[9px] cursor-pointer relative overflow-hidden" title="Any colour">
                  +
                  <input type="color" className="absolute inset-0 opacity-0 cursor-pointer" value={it.color ?? STAT_COLORS[0]} onChange={(e) => { const c = e.target.value.toUpperCase(); up((x) => ({ ...x, items: (x.items ?? []).map((y) => (y.id === it.id ? { ...y, color: c } : y)) })); }} aria-label="Any figure colour" />
                </label>
              </span>
            </ListRow>
          ))}
        </ul>
        <button type="button" className={`${inspBtn} mt-1`} disabled={items.length >= (MAX_ITEMS.stats ?? 4)} onClick={() => up((x) => ({ ...x, items: [...(x.items ?? []), { ...newItem('stats'), color: nextColor(x.items ?? []) }] }))}>
          + Add a card
        </button>
      </div>
    );

  // Results by customer: customers, and each result's value for each customer.
  const rows = el.rows ?? [];
  const setVal = (r: ElemRow, id: string, v: string) => up((x) => ({ ...x, rows: (x.rows ?? []).map((y) => (y.id === r.id ? { ...y, c: { ...y.c, [id]: v } } : y)) }));
  return (
    <div className="space-y-1">
      <p className="text-[11px] font-semibold text-teton-ui-gray mb-1">Customers · {items.length}</p>
      <ul className="space-y-1">
        {items.map((it, i) => (
          <ListRow key={it.id} dot={colorOf(i)} name={plainText(it.t.n) || `Customer ${i + 1}`} first={i === 0} last={i === items.length - 1} canRemove={items.length > 1} onMove={(d) => up((x) => ({ ...x, items: move(x.items ?? [], i, d) }))} onRemove={() => up((x) => ({ ...x, items: (x.items ?? []).filter((y) => y.id !== it.id) }))} />
        ))}
      </ul>
      <button type="button" className={`${inspBtn} mt-1`} disabled={items.length >= (MAX_ITEMS.results ?? 4)} onClick={() => up((x) => ({ ...x, items: [...(x.items ?? []), newItem('results')] }))}>
        + Customer
      </button>
      <p className="text-[11px] font-semibold text-teton-ui-gray mt-3 mb-1">Results · {rows.length}</p>
      <ul className="space-y-2">
        {rows.map((r, i) => (
          <li key={r.id} className="rounded-lg border border-teton-off-white p-2">
            <ul className="space-y-1">
              <ListRow name={plainText(r.c.v) || `Result ${i + 1}`} first={i === 0} last={i === rows.length - 1} canRemove onMove={(d) => up((x) => ({ ...x, rows: move(x.rows ?? [], i, d) }))} onRemove={() => up((x) => ({ ...x, rows: (x.rows ?? []).filter((y) => y.id !== r.id) }))} />
            </ul>
            <div className="grid grid-cols-2 gap-1.5 mt-1.5">
              {items.map((it, k) => (
                <label key={it.id} className="flex items-center gap-1.5 text-[11.5px] min-w-0">
                  <span className="w-2 h-2 rounded-full flex-none" style={{ background: colorOf(k) }} aria-hidden="true" />
                  <span className="truncate flex-1 min-w-0 text-teton-ui-gray">{plainText(it.t.n) || `Customer ${k + 1}`}</span>
                  <input inputMode="decimal" value={r.c[it.id] ?? ''} onChange={(e) => setVal(r, it.id, e.target.value.replace(/[^0-9.]/g, '').slice(0, 5))} placeholder="—" className="w-12 h-7 rounded-md border border-teton-pale-gray px-1.5 text-[12px] text-right" aria-label={`${plainText(r.c.v) || `Result ${i + 1}`}: ${plainText(it.t.n) || `customer ${k + 1}`} (%)`} />
                  <span className="text-teton-light-gray">%</span>
                </label>
              ))}
            </div>
          </li>
        ))}
      </ul>
      <button type="button" className={`${inspBtn} mt-1`} disabled={rows.length >= MAX_RESULT_ROWS} onClick={() => up((x) => ({ ...x, rows: [...(x.rows ?? []), { id: newId(), c: {} }] }))}>
        + Result
      </button>
      <p className="text-[11px] text-teton-ui-gray">Leave a value empty where a customer didn’t report it. The band runs from the lowest to the highest.</p>
    </div>
  );
}
