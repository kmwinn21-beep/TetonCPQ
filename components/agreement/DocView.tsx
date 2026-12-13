'use client';

/**
 * An agreement round as a page: its paragraphs with tracked insertions (green, underlined) and deletions (red, struck
 * through), each change numbered so the list beside it can point to it. Shared by Teton's workspace and the prospect's
 * Agreement tab. Automatic numbering in the Word file isn't shown (Word doesn't store it as text). Word tables are drawn
 * as tables: merged cells, each cell's own lines, a shaded title row and bold headings on data tables; wide ones scroll
 * sideways inside the page.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Paragraph } from '@/lib/agreement/docx';
import { locateEdit } from '@/lib/agreement/diff';

export interface DocChange {
  id: number;
  cid: string;
  kind: string;
  paragraph: number | null;
  decision: 'accepted' | 'rejected' | null;
  /** The words, for edits made without Track Changes: shown where they were made. */
  deleted?: string;
  inserted?: string;
  before?: string;
  after?: string;
}

const changeNo = (changes: DocChange[]) => new Map(changes.map((c, i) => [c.cid, i + 1]));

type Block = { kind: 'p'; p: Paragraph } | { kind: 'table'; t: number; ps: Paragraph[] };

/** Paragraphs in order, a table's cells gathered into one block. */
function blocksOf(paragraphs: Paragraph[]): Block[] {
  const out: Block[] = [];
  for (const p of paragraphs) {
    const last = out[out.length - 1];
    if (p.cell && last?.kind === 'table' && last.t === p.cell.t) last.ps.push(p);
    else if (p.cell) out.push({ kind: 'table', t: p.cell.t, ps: [p] });
    else out.push({ kind: 'p', p });
  }
  return out;
}

interface GridCell {
  r: number;
  c: number;
  span: number;
  rowSpan: number;
  edges: string;
  ps: Paragraph[];
}
interface Grid {
  rows: GridCell[][];
  width: number;
  data: boolean;
  /** The first row is one cell across the whole table (its title). */
  title: boolean;
  /** The row with the column headings (after the title), or -1. */
  head: number;
}

const textOf = (ps: Paragraph[]) => ps.map((p) => p.segments.filter((s) => s.kind !== 'del').map((s) => s.text).join('')).join(' ').replace(/\s+/g, ' ').trim();

function gridOf(ps: Paragraph[]): Grid {
  const cells = new Map<string, GridCell & { vm?: string }>();
  for (const p of ps) {
    const c = p.cell!;
    const k = `${c.r}:${c.c}`;
    const x = cells.get(k);
    if (x) x.ps.push(p);
    else cells.set(k, { r: c.r, c: c.c, span: c.span, rowSpan: 1, edges: c.edges ?? (c.borders ? 'trbl' : ''), ps: [p], vm: c.vm });
  }
  const all = [...cells.values()];
  // Vertical merges: the first cell spans down over the ones that continue it.
  for (const x of all.filter((x) => x.vm === 'restart')) {
    let r = x.r + 1;
    while (cells.get(`${r}:${x.c}`)?.vm === 'cont') r++;
    x.rowSpan = r - x.r;
  }
  const kept = all.filter((x) => x.vm !== 'cont');
  const nRows = Math.max(0, ...kept.map((x) => x.r + 1));
  const rows: GridCell[][] = Array.from({ length: nRows }, (_, r) => kept.filter((x) => x.r === r).sort((a, b) => a.c - b.c));
  const width = Math.max(1, ...kept.map((x) => x.c + x.span));
  const data = !!ps[0]?.cell?.borders;
  const title = data && rows.length > 1 && rows[0].length === 1 && rows[0][0].span >= width && width > 1;
  const headAt = title ? 1 : 0;
  return { rows, width, data, title, head: data && rows.length > headAt + 1 ? headAt : -1 };
}

const NUMERIC = /^[\s$€£()\-–—.,%\d/]*\d[\s$€£()\-–—.,%\d/]*$/;

/**
 * Where a paragraph sits when it's in a table: "Core Recurring Fees · Jackson Creek · Per Bed Rate (post-pilot)"
 * (the table's title, the row's first cell, the column's heading). Null outside tables.
 */
export function cellLabel(paragraphs: Paragraph[], idx: number | null | undefined): string | null {
  const p = idx == null ? undefined : paragraphs[idx];
  if (!p?.cell) return null;
  const g = gridOf(paragraphs.filter((x) => x.cell?.t === p.cell!.t));
  const title = g.title ? textOf(g.rows[0][0].ps) : `Table ${p.cell.t + 1}`;
  const row = g.rows[p.cell.r]?.[0];
  const rowName = row && row.c !== p.cell.c ? textOf(row.ps) : '';
  const head = g.head >= 0 && p.cell.r > g.head ? g.rows[g.head].find((x) => x.c <= p.cell!.c && p.cell!.c < x.c + x.span) : undefined;
  const colName = head ? textOf(head.ps) : '';
  return ['Table: ' + title, rowName, colName].filter(Boolean).join(' · ');
}

const usePhone = () => {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 767px)');
    const f = () => setPhone(m.matches);
    f();
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return phone;
};
const reduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * `renderCard`: clicking a change's number (or its marked words) opens that change's card right under it (a sheet
 * from the bottom on phones), with ‹ › to step through the changes. Without it, a click only selects the change.
 */
export function DocView({ paragraphs, partOf, changes, selected, onSelect, compact = false, renderCard, goTo }: { paragraphs: Paragraph[]; /** Word's change marks → change ids (c1…). */ partOf?: Record<string, string>; changes: DocChange[]; selected?: number | null; onSelect?: (changeId: number) => void; compact?: boolean; renderCard?: (changeId: number) => React.ReactNode; /** Scrolls to this change and flashes its paragraph (`at` makes a repeat click count). */ goTo?: { id: number; at: number } | null }) {
  const root = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [pop, setPop] = useState<{ id: number; leaving?: boolean } | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number; arrow: number } | null>(null);
  const phone = usePhone();
  const [flash, setFlash] = useState<number | null>(null);
  useEffect(() => {
    if (!goTo) return;
    const a = root.current?.querySelector<HTMLElement>(`[data-chg="${goTo.id}"]`);
    if (!a) return;
    a.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
    setFlash(goTo.id);
    const t = setTimeout(() => setFlash((f) => (f === goTo.id ? null : f)), 1600);
    return () => clearTimeout(t);
  }, [goTo]);
  const open = useCallback(
    (id: number) => {
      onSelect?.(id);
      if (renderCard) setPop({ id });
    },
    [onSelect, renderCard],
  );
  const closePop = useCallback(() => {
    setPop((p) => (p && !p.leaving ? { ...p, leaving: true } : p));
    setTimeout(() => setPop((p) => (p?.leaving ? null : p)), 160);
  }, []);
  const anchorOf = (id: number) => root.current?.querySelector<HTMLElement>(`sup[data-chg="${id}"], button[data-chg="${id}"]`) ?? root.current?.querySelector<HTMLElement>(`[data-chg="${id}"]`) ?? null;
  // Under the badge, kept inside the page; follows resizes.
  useLayoutEffect(() => {
    if (!pop || phone) return;
    const place = () => {
      const a = anchorOf(pop.id);
      const r = root.current;
      if (!a || !r) return setPos(null);
      const ra = a.getBoundingClientRect();
      const rr = r.getBoundingClientRect();
      const w = Math.min(320, rr.width - 16);
      const x = ra.left - rr.left + ra.width / 2;
      const left = Math.max(8, Math.min(x - 28, rr.width - w - 8));
      setPos({ top: ra.bottom - rr.top + 9, left, arrow: Math.max(12, Math.min(x - left - 6, w - 24)) });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pop?.id, phone, paragraphs]);
  // Esc or a click outside closes it.
  useEffect(() => {
    if (!pop || pop.leaving) return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && (e.stopPropagation(), closePop());
    const down = (e: MouseEvent) => {
      const t = e.target as HTMLElement;
      if (popRef.current?.contains(t) || t.closest?.('[data-chg]')) return;
      closePop();
    };
    window.addEventListener('keydown', key, true);
    document.addEventListener('mousedown', down);
    return () => {
      window.removeEventListener('keydown', key, true);
      document.removeEventListener('mousedown', down);
    };
  }, [pop, closePop]);
  const step = (dir: 1 | -1) => {
    if (!pop) return;
    const i = changes.findIndex((c) => c.id === pop.id);
    const next = changes[(i + dir + changes.length) % changes.length];
    if (!next) return;
    open(next.id);
    anchorOf(next.id)?.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
  };
  const nos = changeNo(changes);
  const keyToCid = new Map(Object.entries(partOf ?? {}));
  const byCid = new Map(changes.map((c) => [c.cid, c]));
  const untrackedAt = new Map<number, DocChange[]>();
  for (const c of changes) if (c.kind === 'untracked' && c.paragraph != null) untrackedAt.set(c.paragraph, [...(untrackedAt.get(c.paragraph) ?? []), c]);
  const marks: number[] = [];

  /** Edits made without Track Changes, placed in the paragraph's text (before its own tracked insertions). */
  type Spot = { c: DocChange; start: number; end: number; ghost: string };
  const spotsOf = (p: Paragraph) => {
    const list = untrackedAt.get(p.idx) ?? [];
    const base = p.segments.filter((s) => s.kind !== 'ins').map((s) => s.text).join('');
    const spots: Spot[] = [];
    const tail: DocChange[] = [];
    const loose: DocChange[] = [];
    for (const c of list) {
      const r = c.deleted != null || c.inserted != null ? locateEdit(base, { deleted: c.deleted ?? '', inserted: c.inserted ?? '', before: c.before ?? '', after: c.after ?? '' }) : null;
      if (!r) loose.push(c);
      else if (r.end === true) tail.push(c);
      else spots.push({ c, start: r.start, end: r.end, ghost: (c.deleted ?? '').trim() });
    }
    return { spots: spots.sort((a, b) => a.start - b.start), tail, loose };
  };
  const badge = (c: DocChange) => (
    <button
      key={`b${c.cid}`}
      type="button"
      data-chg={c.id}
      onClick={(e) => (e.stopPropagation(), open(c.id))}
      title="Changed here without Track Changes"
      className={`ml-1 inline-grid place-items-center min-w-4 h-4 px-1 rounded-full text-[9px] font-extrabold align-[3px] border border-dashed border-[#B5762A] text-[#8A5A00] bg-[#FFF3D6] ${selected === c.id ? 'outline outline-2 outline-[#3F8CEA]' : ''}`}
      style={{ fontFamily: 'Inter, sans-serif' }}
    >
      {nos.get(c.cid)}
    </button>
  );
  const amber = (c: DocChange, gone: boolean) =>
    `${gone ? 'line-through decoration-[#B5762A] text-[#8A5A00]' : 'text-[#5E3E00]'} bg-[#FFF3D6] border-b-[1.5px] border-dashed border-[#B5762A] ${c.decision === 'rejected' && !gone ? 'opacity-45' : c.decision === 'accepted' && gone ? 'opacity-45' : ''} ${selected === c.id ? 'outline outline-2 outline-[#3F8CEA] outline-offset-1 rounded-sm' : ''} cursor-pointer transition-opacity duration-200`;
  const ghost = (sp: Spot) => (
    <span key={`g${sp.c.cid}`}>
      {sp.ghost && (
        <span data-chg={sp.c.id} role="button" tabIndex={0} title="Removed without Track Changes" onClick={() => open(sp.c.id)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open(sp.c.id))} className={amber(sp.c, true)}>
          {sp.ghost}
        </span>
      )}
      {sp.start === sp.end && badge(sp.c)}
      {sp.ghost ? ' ' : ''}
    </span>
  );

  /** A paragraph's words with its tracked changes marked and numbered, and edits made without Track Changes in amber. */
  const inline = (p: Paragraph) => {
    const { spots, tail, loose } = spotsOf(p);
    const shown = new Set<string>();
    let off = 0;
    // A run of the paragraph's own text, split where edits made without Track Changes start and end.
    const body = (text: string, from: number) => {
      if (!spots.length) return text;
      const cuts = new Set([0, text.length]);
      for (const sp of spots) for (const x of [sp.start - from, sp.end - from]) if (x > 0 && x < text.length) cuts.add(x);
      const pts = [...cuts].sort((a, b) => a - b);
      const out: React.ReactNode[] = [];
      for (let k = 0; k < pts.length - 1; k++) {
        const a = from + pts[k];
        const b = from + pts[k + 1];
        for (const sp of spots) if (sp.start === a && !shown.has(sp.c.cid)) (shown.add(sp.c.cid), out.push(ghost(sp)));
        const inside = spots.find((sp) => sp.start <= a && b <= sp.end && sp.start < sp.end);
        const piece = text.slice(pts[k], pts[k + 1]);
        out.push(inside ? <span key={`t${a}`} data-chg={inside.c.id} title="Added without Track Changes" onClick={(e) => (e.stopPropagation(), open(inside.c.id))} className={amber(inside.c, false)}>{piece}</span> : <span key={`t${a}`}>{piece}</span>);
        for (const sp of spots) if (sp.start < sp.end && sp.end === b) out.push(badge(sp.c));
      }
      return out;
    };
    const parts = p.segments.map((s, i) => {
      const from = off;
      if (s.kind !== 'ins') off += s.text.length;
      const inner = s.kind === 'ins' ? s.text : body(s.text, from);
      if (!s.change) return <span key={i}>{inner}</span>;
      const cid = keyToCid.get(s.change);
      const c = cid ? byCid.get(cid) : undefined;
      const no = cid ? nos.get(cid) : undefined;
      const sel = c && selected === c.id;
      const decided = c?.decision;
      // Show the outcome once decided: a rejected insertion and an accepted deletion fade out.
      const gone = (s.kind === 'ins' && decided === 'rejected') || (s.kind === 'del' && decided === 'accepted');
      const showNo = no != null && !marks.includes(no) && !(c?.kind === 'replace' && s.kind === 'del');
      if (showNo) marks.push(no);
      return (
        <span key={i}>
          <span
            role={onSelect && c ? 'button' : undefined}
            tabIndex={onSelect && c ? 0 : undefined}
            data-chg={c?.id}
            onClick={() => c && open(c.id)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && c && (e.preventDefault(), open(c.id))}
            className={`${s.kind === 'ins' ? 'bg-[#E3F4E8] text-[#1F6B3A] underline decoration-[1.5px] underline-offset-2' : 'bg-[#FBE6E1] text-[#B4442C] line-through'} ${gone ? 'opacity-35' : ''} ${sel ? 'outline outline-2 outline-[#3F8CEA] outline-offset-1 rounded-sm' : ''} ${onSelect && c ? 'cursor-pointer' : ''} transition-opacity duration-200`}
          >
            {inner}
          </span>
          {showNo && (
            <sup data-chg={c?.id} onClick={() => c && open(c.id)} className={`${c && (onSelect || renderCard) ? 'cursor-pointer' : ''} ${c && pop?.id === c.id ? 'outline outline-2 outline-[#3F8CEA] outline-offset-1' : ''} ml-0.5 inline-grid place-items-center w-4 h-4 rounded-full text-[9px] font-extrabold text-white align-[3px] ${decided === 'accepted' ? 'bg-[#1F6B3A]' : decided === 'rejected' ? 'bg-[#B4442C]' : 'bg-[#E8664A]'}`} style={{ fontFamily: 'Inter, sans-serif' }}>
              {no}
            </sup>
          )}
        </span>
      );
    });
    return (
      <>
        {parts}
        {spots.filter((sp) => !shown.has(sp.c.cid)).map(ghost)}
        {loose.map(badge)}
        {tail.map((c) => (
          <span key={`d${c.cid}`} className="block mt-2">
            <span data-chg={c.id} role="button" tabIndex={0} title="Paragraph removed without Track Changes" onClick={() => open(c.id)} onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), open(c.id))} className={amber(c, true)}>{(c.deleted ?? '').trim()}</span>
            {badge(c)}
          </span>
        ))}
      </>
    );
  };
  /** Paragraphs with edits made without Track Changes get an amber bar; the one Go to lands on flashes. */
  const edited = (p: Paragraph) => untrackedAt.has(p.idx);
  const holds = (p: Paragraph, id: number | null) => id != null && ((untrackedAt.get(p.idx) ?? []).some((c) => c.id === id) || p.segments.some((s) => s.change && byCid.get(keyToCid.get(s.change) ?? '')?.id === id));

  const line = '1px solid #D9D4CB';
  const table = (b: Extract<Block, { kind: 'table' }>) => {
    const g = gridOf(b.ps);
    return (
      <div key={`t${b.t}`} className="overflow-x-auto overscroll-x-contain mb-4 -mx-1 px-1">
        <table className="border-collapse w-full text-[12.5px] leading-[1.45]" style={{ minWidth: g.width > 4 ? g.width * 88 : undefined }}>
          <tbody>
            {g.rows.map((row, ri) => {
              const isTitle = g.title && ri === 0;
              const isHead = ri === g.head;
              const total = g.data && !isTitle && !isHead && /^total\b/i.test(textOf(row[0]?.ps ?? []));
              return (
                <tr key={ri}>
                  {row.map((x) => {
                    const words = textOf(x.ps);
                    const num = g.data && !isTitle && !isHead && x.c > 0 && NUMERIC.test(words);
                    return (
                      <td
                        key={x.c}
                        colSpan={x.span > 1 ? x.span : undefined}
                        rowSpan={x.rowSpan > 1 ? x.rowSpan : undefined}
                        className={`align-top px-2 py-1.5 ${isTitle ? 'bg-[#F4F1EC] text-center font-semibold' : isHead ? 'bg-[#FAF8F4] font-semibold' : total ? 'font-semibold' : ''} ${num ? 'text-right tabular-nums' : ''}`}
                        style={{ borderTop: x.edges.includes('t') ? line : undefined, borderRight: x.edges.includes('r') ? line : undefined, borderBottom: x.edges.includes('b') ? line : undefined, borderLeft: x.edges.includes('l') ? line : undefined }}
                      >
                        {x.ps.filter((p) => p.segments.some((s) => s.text.trim()) || untrackedAt.has(p.idx)).map((p) => (
                          <div key={p.idx} className={`whitespace-pre-wrap rounded-sm transition-colors duration-700 motion-reduce:transition-none ${num ? 'whitespace-nowrap' : ''} ${flash != null && holds(p, flash) ? 'bg-[#FFE9B0]' : ''}`}>{inline(p)}</div>
                        ))}
                        {!words && !x.ps.some((p) => untrackedAt.has(p.idx)) && <span aria-hidden="true">&nbsp;</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  };

  const no = pop ? nos.get(changes.find((c) => c.id === pop.id)?.cid ?? '') : undefined;
  const head = pop && (
    <div className="flex items-center gap-1.5 mb-1.5" style={{ fontFamily: 'Inter, sans-serif' }}>
      <span className="text-[10.5px] font-extrabold uppercase tracking-[.8px] text-teton-ui-gray">Change {no} of {changes.length}</span>
      <span className="flex-1" />
      {changes.length > 1 && (
        <>
          <button type="button" aria-label="Previous change" onClick={() => step(-1)} className="w-8 h-8 rounded-lg border border-[#E7E2D9] bg-white text-[13px] hover:bg-[#FBFAF7]">‹</button>
          <button type="button" aria-label="Next change" onClick={() => step(1)} className="w-8 h-8 rounded-lg border border-[#E7E2D9] bg-white text-[13px] hover:bg-[#FBFAF7]">›</button>
        </>
      )}
      <button type="button" aria-label="Close" onClick={closePop} className="w-8 h-8 rounded-lg text-teton-ui-gray hover:bg-[#F3F1EC]">✕</button>
    </div>
  );
  const popover =
    pop && renderCard
      ? phone
        ? createPortal(
            <div ref={popRef} role="dialog" aria-label={`Change ${no}`} className={`fixed inset-x-0 bottom-0 z-[96] max-h-[70vh] overflow-y-auto rounded-t-2xl bg-white px-3.5 pt-2 pb-4 shadow-[0_-10px_30px_rgba(0,0,0,.18)] ${pop.leaving ? 'sheet-out' : '[animation:sheetUp_.25s_ease-out]'} motion-reduce:[animation:none]`}>
              <div className="mx-auto mb-2 h-1 w-10 rounded-full bg-[#D5CFC5]" aria-hidden="true" />
              {head}
              {renderCard(pop.id)}
            </div>,
            document.body,
          )
        : pos && (
            <div ref={popRef} role="dialog" aria-label={`Change ${no}`} className={`absolute z-20 w-[min(320px,calc(100%-16px))] rounded-xl border border-[#CFE0F7] bg-white p-2.5 shadow-[0_14px_34px_rgba(15,23,32,.18)] ${pop.leaving ? '[animation:bcImpOut_.15s_ease-in_forwards]' : '[animation:bcImpIn_.2s_ease-out]'} motion-reduce:[animation:none]`} style={{ top: pos.top, left: pos.left, fontFamily: 'Inter, sans-serif' }}>
              <span aria-hidden="true" className="absolute -top-[7px] w-3 h-3 rotate-45 bg-white border-l border-t border-[#CFE0F7]" style={{ left: pos.arrow }} />
              {head}
              {renderCard(pop.id)}
            </div>
          )
      : null;

  return (
    <div ref={root} className={`relative bg-white rounded-md shadow-[0_2px_12px_rgba(15,23,32,.08)] min-w-0 ${compact ? 'px-5 py-5 text-[13.5px]' : 'px-6 sm:px-10 py-8 text-[14.5px]'} leading-[1.7] text-[#1d232b]`} style={{ fontFamily: "'Source Serif 4', Georgia, serif" }}>
      {paragraphs.length === 0 && <p className="text-teton-ui-gray text-sm" style={{ fontFamily: 'Inter, sans-serif' }}>This file has no text.</p>}
      {blocksOf(paragraphs).map((b) => {
        if (b.kind === 'table') return table(b);
        const p = b.p;
        const text = p.segments.map((s) => s.text).join('');
        if (!text.trim()) return <div key={p.idx} className="h-3" aria-hidden="true" />;
        return (
          <p key={p.idx} className={`whitespace-pre-wrap mb-3 ${p.heading ? 'font-semibold text-center uppercase tracking-[1.2px] text-[13px] mb-5' : ''} ${edited(p) ? `relative pl-2.5 pr-1 py-0.5 border-l-[3px] border-[#E0A030] rounded-r-md transition-colors duration-700 motion-reduce:transition-none ${flash != null && holds(p, flash) ? 'bg-[#FFE9B0]' : 'bg-[#FFFBF0]'}` : p.table ? 'pl-3 border-l-2 border-[#EFEAE2]' : ''} ${!edited(p) && flash != null && holds(p, flash) ? 'bg-[#E8F1FD] rounded-md transition-colors duration-700' : !edited(p) ? 'transition-colors duration-700' : ''}`} style={p.heading ? { fontFamily: 'Inter, sans-serif' } : undefined}>
            {edited(p) && !compact && <span aria-hidden="true" className="hidden sm:block absolute -left-10 top-1 w-8 text-right text-[10px] font-semibold normal-case tracking-normal text-[#8A5A00]" style={{ fontFamily: 'Inter, sans-serif' }}>Edited</span>}
            {inline(p)}
          </p>
        );
      })}
      {popover}
    </div>
  );
}

/** A change's words: "thirty-six (36) → twenty-four (24)", with the deleted text struck through. */
export function ChangeText({ c }: { c: { kind: string; deleted: string; inserted: string } }) {
  return (
    <span className="text-[13px] leading-snug" style={{ fontFamily: "'Source Serif 4', Georgia, serif" }}>
      {c.deleted && <del className="bg-[#FBE6E1] text-[#B4442C]">{c.deleted}</del>}
      {c.deleted && c.inserted && ' '}
      {c.inserted && <ins className="bg-[#E3F4E8] text-[#1F6B3A] no-underline">{c.inserted}</ins>}
    </span>
  );
}

export const kindLabel = (k: string) => (k === 'replace' ? 'Replaced' : k === 'ins' ? 'Inserted' : k === 'del' ? 'Deleted' : 'Changed without Track Changes');
