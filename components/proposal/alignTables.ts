'use client';

import { useEffect } from 'react';

/**
 * Lines up proposal tables as they're drawn, page by page:
 *
 * - Filled columns: tables on the same page and at the same width start their filled columns (comparison and total
 *   columns) at the same place. The label column of each takes the widest one's width, so a fill never starts further
 *   left than the others; labels that are shorter just get more room.
 * - Pills over columns (tr.bc-op-pills): each pill runs from the first letter of its left column's header to the last
 *   letter of its right column's header (centered at its own width when the name doesn't fit).
 *
 * It measures what's on screen, so it follows edited text, new rows and options, and runs again before printing.
 */

const MARK = 'data-fa';
const px = (n: number) => `${Math.round(n * 100) / 100}px`;

/** Cells of a row by column index (a cell spanning columns sits at each of them). */
function grid(tr: HTMLTableRowElement): HTMLTableCellElement[] {
  const out: HTMLTableCellElement[] = [];
  for (const c of Array.from(tr.cells)) for (let i = 0; i < Math.max(1, c.colSpan); i++) out.push(c);
  return out;
}

const filled = (bg: string) => !!bg && bg !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(bg);

/** The first column with a fill (a background its row's first cell doesn't have), from the body rows; -1 for none. */
function fillStart(table: HTMLTableElement): number {
  let best = -1;
  for (const tr of Array.from(table.tBodies).flatMap((b) => Array.from(b.rows))) {
    if (tr.classList.contains('bc-op-tot') || Array.from(tr.cells).some((c) => c.colSpan > 1)) continue;
    const cells = Array.from(tr.cells);
    if (cells.length < 2) continue;
    const base = getComputedStyle(cells[0]).backgroundColor;
    const at = cells.findIndex((c, i) => {
      if (i === 0) return false;
      const bg = getComputedStyle(c).backgroundColor;
      return filled(bg) && bg !== base;
    });
    if (at > 0 && (best < 0 || at < best)) best = at;
  }
  return best;
}

/** The rows whose cells set column widths: no spans before the fill. */
function leadCells(table: HTMLTableElement, start: number): HTMLTableCellElement[][] {
  const out: HTMLTableCellElement[][] = [];
  for (const tr of Array.from(table.rows)) {
    const cells = Array.from(tr.cells);
    let col = 0;
    const lead: HTMLTableCellElement[] = [];
    for (const c of cells) {
      if (col >= start) break;
      if (c.colSpan > 1) {
        lead.length = 0;
        break;
      }
      lead.push(c);
      col++;
    }
    if (lead.length === start) out.push(lead);
  }
  return out;
}

function clearFills(root: HTMLElement) {
  root.querySelectorAll<HTMLElement>(`[${MARK}]`).forEach((el) => {
    el.style.removeProperty('width');
    el.style.removeProperty('min-width');
    el.style.removeProperty('max-width');
    el.style.removeProperty('margin-left');
    el.style.removeProperty('margin-right');
    el.style.removeProperty('display');
    el.style.removeProperty('box-sizing');
    el.style.removeProperty('text-align');
    el.removeAttribute(MARK);
    el.removeAttribute('data-fa-w');
  });
}

function setW(el: HTMLElement, w: number) {
  el.setAttribute(MARK, '');
  el.style.width = px(w);
  el.style.minWidth = px(w);
  el.style.maxWidth = px(w);
}

/** Fill starts on one page: tables of the same width and place share the widest label column. */
function alignFills(page: HTMLElement) {
  const tables = Array.from(page.querySelectorAll<HTMLTableElement>('table')).filter((t) => t.offsetParent && t.rows.length > 1);
  const items = tables
    .map((t) => {
      const start = fillStart(t);
      if (start < 1) return null;
      const rows = leadCells(t, start);
      if (!rows.length) return null;
      const r = t.getBoundingClientRect();
      const lead = rows[0];
      const fillLeft = lead[lead.length - 1].getBoundingClientRect().right;
      return { t, r, rows, x: fillLeft - r.left, widths: lead.map((c) => c.getBoundingClientRect().width) };
    })
    .filter((x): x is NonNullable<typeof x> => !!x);
  // Group by place and width (a narrow table in a side card isn't matched to a full-width one).
  const groups: (typeof items)[] = [];
  for (const it of items) {
    const g = groups.find((gr) => Math.abs(gr[0].r.left - it.r.left) < 2 && Math.abs(gr[0].r.width - it.r.width) < 2);
    if (g) g.push(it);
    else groups.push([it]);
  }
  for (let g of groups) {
    for (let pass = 0; pass < 3 && g.length > 1; pass++) {
      const x = Math.max(...g.map((it) => it.x));
      for (const it of g) {
        // The label column takes what the other lead columns (e.g. Qty) leave of the shared width.
        const rest = it.widths.slice(1).reduce((s, w) => s + w, 0);
        for (const row of it.rows)
          row.forEach((c, i) => {
            setW(c, i === 0 ? x - rest : it.widths[i]);
          });
      }
      // A table that couldn't take it (its fill no longer fits) keeps its own widths; try again without it.
      const off = g.filter((it) => {
        const lead = it.rows[0];
        const r = it.t.getBoundingClientRect();
        return Math.abs(lead[lead.length - 1].getBoundingClientRect().right - r.left - x) > 1.5 || r.width > it.r.width + 1.5;
      });
      if (!off.length) break;
      for (const it of off) for (const row of it.rows) row.forEach((c) => clearCell(c));
      g = g.filter((it) => !off.includes(it));
    }
    if (g.length > 1) matchFillColumns(g.map((it) => it.t), g.map((it) => fillStart(it.t)));
  }
}

/** Rows with one cell per column (no spans): they set the column widths. */
function fullRows(t: HTMLTableElement): HTMLTableCellElement[][] {
  const rows = Array.from(t.rows).map((r) => Array.from(r.cells));
  const n = Math.max(...rows.map((r) => r.length));
  return rows.filter((r) => r.length === n && r.every((c) => c.colSpan === 1));
}

/**
 * Tables that also have the same filled columns (e.g. Unit and Total for each option) split the fill the same way, so
 * the columns and the pills over them line up too. Each column gets the widest table's share.
 */
function matchFillColumns(tables: HTMLTableElement[], starts: number[]) {
  const info = tables.map((t, i) => {
    const rows = fullRows(t);
    const head = rows[0];
    return head ? { t, rows, start: starts[i], widths: head.slice(starts[i]).map((c) => c.getBoundingClientRect().width), tw: t.getBoundingClientRect().width } : null;
  });
  const byCount = new Map<number, NonNullable<(typeof info)[number]>[]>();
  for (const it of info) if (it && it.widths.length > 1) byCount.set(it.widths.length, [...(byCount.get(it.widths.length) ?? []), it]);
  for (const set of Array.from(byCount.values())) {
    if (set.length < 2) continue;
    const n = set[0].widths.length;
    const want = Array.from({ length: n }, (_, j) => Math.max(...set.map((it) => it.widths[j])));
    for (const it of set) {
      const avail = it.widths.reduce((s, w) => s + w, 0);
      const k = avail / want.reduce((s, w) => s + w, 0);
      // The last column takes what's left (rounding).
      for (const row of it.rows) for (let j = 0; j < n - 1; j++) setW(row[it.start + j], want[j] * k);
      if (it.t.getBoundingClientRect().width > it.tw + 1.5) for (const row of it.rows) for (let j = 0; j < n - 1; j++) clearCell(row[it.start + j]);
    }
  }
}

function clearCell(c: HTMLElement) {
  c.style.removeProperty('width');
  c.style.removeProperty('min-width');
  c.style.removeProperty('max-width');
  c.removeAttribute(MARK);
}

/** The text's own box in a cell (editing controls left out). */
function textBox(cell: HTMLElement): { left: number; right: number } | null {
  const walker = document.createTreeWalker(cell, NodeFilter.SHOW_TEXT, {
    acceptNode: (n) => (n.textContent?.trim() && !(n.parentElement?.closest('[data-edit-ui]')) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT),
  });
  let left = Infinity;
  let right = -Infinity;
  const range = document.createRange();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    range.selectNodeContents(n);
    for (const r of Array.from(range.getClientRects())) {
      if (!r.width) continue;
      left = Math.min(left, r.left);
      right = Math.max(right, r.right);
    }
  }
  return left < right ? { left, right } : null;
}

/** Pills: from the first letter of the left column's header to the last letter of the right one's. */
function alignPills(root: HTMLElement) {
  for (const tr of Array.from(root.querySelectorAll<HTMLTableRowElement>('tr.bc-op-pills'))) {
    const head = tr.nextElementSibling as HTMLTableRowElement | null;
    if (!head || !tr.offsetParent) continue;
    const cols = grid(head);
    let col = 0;
    for (const td of Array.from(tr.cells)) {
      const span = Math.max(1, td.colSpan);
      const from = col;
      col += span;
      const pill = td.querySelector<HTMLElement>(':scope > .bc-sys');
      if (!pill) continue;
      const a = cols[from] && textBox(cols[from]);
      const b = cols[from + span - 1] && textBox(cols[from + span - 1]);
      if (!a || !b || b.right <= a.left) continue;
      const cs = getComputedStyle(td);
      const inner = td.getBoundingClientRect().left + parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth);
      // Its own width, measured before it's placed (the second pass keeps the first measurement).
      const natural = pill.hasAttribute('data-fa-w') ? Number(pill.getAttribute('data-fa-w')) : pill.getBoundingClientRect().width;
      pill.setAttribute('data-fa-w', String(natural));
      const w = b.right - a.left;
      const width = Math.max(w, natural);
      const left = natural > w ? (a.left + b.right) / 2 - natural / 2 : a.left;
      pill.setAttribute(MARK, '');
      pill.style.display = 'block';
      pill.style.boxSizing = 'border-box';
      pill.style.textAlign = 'center';
      pill.style.width = px(width);
      // The header text can run into the pill cell's padding (cells pad differently): let the pill reach it.
      pill.style.maxWidth = 'none';
      pill.style.marginLeft = px(left - inner);
      // Take no room of its own, so placing it doesn't change the column widths it was measured against.
      pill.style.marginRight = px(-(left - inner) - width);
    }
  }
}

export function alignTables(root: HTMLElement) {
  clearFills(root);
  const pages = Array.from(root.querySelectorAll<HTMLElement>('.bc-page'));
  for (const p of pages.length ? pages : [root]) alignFills(p);
  // Twice: the first placement can let the columns settle (the pills no longer push on them).
  alignPills(root);
  alignPills(root);
}

/** Keeps the tables in the element with this id lined up while it's on screen. */
export function useAlignedTables(id: string) {
  useEffect(() => {
    const root = document.getElementById(id);
    if (!root || typeof window === 'undefined') return;
    let frame = 0;
    let busy = false;
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        busy = true;
        try {
          alignTables(root);
        } finally {
          // Our own style changes don't count as changes to react to.
          mo.takeRecords();
          busy = false;
        }
      });
    };
    const mo = new MutationObserver((recs) => {
      if (busy) return;
      // Only changes to content (text, rows, classes); our own inline widths are attribute changes on style.
      if (recs.some((r) => r.type !== 'attributes' || r.attributeName === 'class')) run();
    });
    mo.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class'] });
    let lastW = root.getBoundingClientRect().width;
    const ro = new ResizeObserver(() => {
      const w = root.getBoundingClientRect().width;
      if (Math.abs(w - lastW) > 0.5) {
        lastW = w;
        run();
      }
    });
    ro.observe(root);
    const fonts = (document as Document & { fonts?: FontFaceSet }).fonts;
    fonts?.ready.then(run).catch(() => {});
    const before = () => alignTables(root);
    // The PDF export lays the page out for paper, then asks for the tables to be lined up again.
    const w = window as Window & { __bcAlignTables?: () => void };
    w.__bcAlignTables = before;
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', run);
    run();
    return () => {
      cancelAnimationFrame(frame);
      mo.disconnect();
      ro.disconnect();
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', run);
      if (w.__bcAlignTables === before) delete w.__bcAlignTables;
    };
  }, [id]);
}
