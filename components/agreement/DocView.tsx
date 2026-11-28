'use client';

/**
 * An agreement round as a page: its paragraphs with tracked insertions (green, underlined) and deletions (red, struck
 * through), each change numbered so the list beside it can point to it. Shared by Teton's workspace and the prospect's
 * Agreement tab. Automatic numbering in the Word file isn't shown (Word doesn't store it as text). Word tables are drawn
 * as tables: merged cells, each cell's own lines, a shaded title row and bold headings on data tables; wide ones scroll
 * sideways inside the page.
 */
import type { Paragraph } from '@/lib/agreement/docx';

export interface DocChange {
  id: number;
  cid: string;
  kind: string;
  paragraph: number | null;
  decision: 'accepted' | 'rejected' | null;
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

export function DocView({ paragraphs, partOf, changes, selected, onSelect, compact = false }: { paragraphs: Paragraph[]; /** Word's change marks → change ids (c1…). */ partOf?: Record<string, string>; changes: DocChange[]; selected?: number | null; onSelect?: (changeId: number) => void; compact?: boolean }) {
  const nos = changeNo(changes);
  const keyToCid = new Map(Object.entries(partOf ?? {}));
  const byCid = new Map(changes.map((c) => [c.cid, c]));
  const untrackedAt = new Map<number, DocChange[]>();
  for (const c of changes) if (c.kind === 'untracked' && c.paragraph != null) untrackedAt.set(c.paragraph, [...(untrackedAt.get(c.paragraph) ?? []), c]);
  const marks: number[] = [];

  /** A paragraph's words with its tracked changes marked and numbered. */
  const inline = (p: Paragraph) => (
    <>
      {p.segments.map((s, i) => {
        if (!s.change) return <span key={i}>{s.text}</span>;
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
              onClick={() => c && onSelect?.(c.id)}
              onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && c && (e.preventDefault(), onSelect?.(c.id))}
              className={`${s.kind === 'ins' ? 'bg-[#E3F4E8] text-[#1F6B3A] underline decoration-[1.5px] underline-offset-2' : 'bg-[#FBE6E1] text-[#B4442C] line-through'} ${gone ? 'opacity-35' : ''} ${sel ? 'outline outline-2 outline-[#3F8CEA] outline-offset-1 rounded-sm' : ''} ${onSelect && c ? 'cursor-pointer' : ''} transition-opacity duration-200`}
            >
              {s.text}
            </span>
            {showNo && (
              <sup className={`ml-0.5 inline-grid place-items-center w-4 h-4 rounded-full text-[9px] font-extrabold text-white align-[3px] ${decided === 'accepted' ? 'bg-[#1F6B3A]' : decided === 'rejected' ? 'bg-[#B4442C]' : 'bg-[#E8664A]'}`} style={{ fontFamily: 'Inter, sans-serif' }}>
                {no}
              </sup>
            )}
          </span>
        );
      })}
      {(untrackedAt.get(p.idx) ?? []).map((c) => (
        <button
          key={c.cid}
          type="button"
          onClick={() => onSelect?.(c.id)}
          title="Changed here without Track Changes"
          className={`ml-1 inline-grid place-items-center min-w-4 h-4 px-1 rounded-full text-[9px] font-extrabold align-[3px] border border-dashed border-[#B5762A] text-[#8A5A00] bg-[#FFF3D6] ${selected === c.id ? 'outline outline-2 outline-[#3F8CEA]' : ''}`}
          style={{ fontFamily: 'Inter, sans-serif' }}
        >
          {nos.get(c.cid)}
        </button>
      ))}
    </>
  );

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
                          <div key={p.idx} className={`whitespace-pre-wrap ${num ? 'whitespace-nowrap' : ''}`}>{inline(p)}</div>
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

  return (
    <div className={`bg-white rounded-md shadow-[0_2px_12px_rgba(15,23,32,.08)] min-w-0 ${compact ? 'px-5 py-5 text-[13.5px]' : 'px-6 sm:px-10 py-8 text-[14.5px]'} leading-[1.7] text-[#1d232b]`} style={{ fontFamily: "'Source Serif 4', Georgia, serif" }}>
      {paragraphs.length === 0 && <p className="text-teton-ui-gray text-sm" style={{ fontFamily: 'Inter, sans-serif' }}>This file has no text.</p>}
      {blocksOf(paragraphs).map((b) => {
        if (b.kind === 'table') return table(b);
        const p = b.p;
        const text = p.segments.map((s) => s.text).join('');
        if (!text.trim()) return <div key={p.idx} className="h-3" aria-hidden="true" />;
        return (
          <p key={p.idx} className={`whitespace-pre-wrap mb-3 ${p.heading ? 'font-semibold text-center uppercase tracking-[1.2px] text-[13px] mb-5' : ''} ${p.table ? 'pl-3 border-l-2 border-[#EFEAE2]' : ''}`} style={p.heading ? { fontFamily: 'Inter, sans-serif' } : undefined}>
            {inline(p)}
          </p>
        );
      })}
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
