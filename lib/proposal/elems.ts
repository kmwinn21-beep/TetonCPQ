/**
 * Blank proposal elements a rep adds to any business-case page (Add → Blank elements): the same cards, tiles, tables,
 * strips and boxes the built-in pages use, with the rep's own content. Each is a section on its page (it moves, takes
 * space above, can be removed). Its words live with the element (not with the proposal's wording), and may hold
 * {variables} (lib/proposal/variables) that stay live with the deal.
 */
import type { ProposalLayout } from './layout';

export const ELEM_KINDS = ['cards', 'tiles', 'counts', 'table', 'checks', 'callout', 'strip', 'text', 'note', 'options', 'hardware', 'prepared', 'or', 'quote'] as const;
export type ElemKind = (typeof ELEM_KINDS)[number];

export const ELEM_NAMES: Record<ElemKind, { name: string; sub: string }> = {
  cards: { name: 'Unit price cards', sub: 'Dark cards: title, price, unit, description, footnote' },
  tiles: { name: 'Figure tiles', sub: 'Big figure + caption' },
  counts: { name: 'Count cards', sub: 'Gradient strip: icon, count, label' },
  table: { name: 'Table', sub: 'Columns, rows, sub-text and a total row' },
  checks: { name: 'Check-mark table', sub: "Like What's included: ✓ / – per column" },
  callout: { name: 'Callout box', sub: 'Figure + sentence' },
  strip: { name: 'Cost strip', sub: '2–4 parts, like the pilot costs' },
  text: { name: 'Text block', sub: 'Eyebrow, heading, paragraph' },
  note: { name: 'Note', sub: 'Small print under a table' },
  options: { name: 'Option cards', sub: 'Tick box, title, two figures, footer' },
  hardware: { name: 'Hardware cards', sub: 'Picture, name, description' },
  prepared: { name: 'Prepared-for box', sub: 'Labels and values' },
  or: { name: '“or” divider', sub: 'Between two tables' },
  quote: { name: 'Quote', sub: 'Quote, name and role' },
};

/** Column / row fills: the tints the proposal's own tables use (only those in use are offered). */
export const FILLS = ['mint', 'lav', 'coral', 'blue', 'peach'] as const;
export type Fill = (typeof FILLS)[number];
/** Pill tones: the product pills' colors. */
export const TONES = ['rm', 'ble', 'inov'] as const;
export type Tone = (typeof TONES)[number];
export const ICONS = ['res', 's', 'e', 'dv'] as const;
export type CountIcon = (typeof ICONS)[number];

export interface ElemImage {
  /** A saved card image (/api/card-images/<key>) or a built-in product photo. */
  src: string;
  /** Where the crop centres (0–100 each way) and the zoom (1–4). */
  x: number;
  y: number;
  z: number;
  fit: 'cover' | 'contain';
  bg?: 'white' | 'cream';
}
export interface ElemItem {
  id: string;
  /** Card / tile / part texts by slot ("k", "v", "u", "d", "f", "l", "s", "t", "a", "al", "b", "bl", "n"). */
  t: Record<string, string>;
  icon?: CountIcon;
  tone?: Tone;
  img?: ElemImage;
}
export interface ElemCol {
  id: string;
  h: string;
  fill?: Fill;
  /** The pill over this column (consecutive columns with the same pill share one). */
  pill?: string;
  tone?: Tone;
}
export interface ElemRow {
  id: string;
  /** Cell text by column id (the first column is the row's label). */
  c: Record<string, string>;
  sub?: string;
  fill?: Fill;
  /** Check-mark tables: ✓ (true) or – per column. */
  m?: Record<string, boolean>;
}
export interface Elem {
  key: string;
  kind: ElemKind;
  /** The gray eyebrow above it ("" = none). */
  eb?: string;
  /** Single texts (callout, text block, note, divider, quote, prepared-for title). */
  t?: Record<string, string>;
  items?: ElemItem[];
  cols?: ElemCol[];
  rows?: ElemRow[];
  /** Tables: the total row (off, the columns summed, or typed) and its typed cells. */
  total?: 'off' | 'sum' | 'typed';
  totalCells?: Record<string, string>;
  totalLabel?: string;
  pills?: boolean;
  compact?: boolean;
  /** Callout / last strip part tint. */
  fill?: Fill;
  size?: 'condensed' | 'large';
}

export const ELEM_KEY = /^[a-z0-9]{6,12}$/;
const ID = /^[a-z0-9]{3,10}$/;
export const MAX_ELEMS_PER_PAGE = 12;
const MAX_TEXT = 600;
export const MAX_ITEMS: Partial<Record<ElemKind, number>> = { cards: 4, tiles: 4, counts: 4, strip: 4, options: 4, hardware: 4 };
export const MIN_ITEMS: Partial<Record<ElemKind, number>> = { strip: 2 };
export const MAX_COLS = 8;
export const MAX_ROWS = 30;

const rid = (n: number) => Math.random().toString(36).slice(2, 2 + n).padEnd(n, '0');
export const newElemKey = () => rid(8);
export const newId = () => rid(6);
/** The element's name in the section list: its kind, and its heading when it has one. */
export const elemLabel = (el: Elem) => `${ELEM_NAMES[el.kind].name}${el.eb ? ` · ${el.eb.replace(/\{[^}]*\}/g, '…').slice(0, 30)}` : ''}`;
export const elemBlockId = (key: string) => `x-${key}`;
export const isElemBlock = (id: string) => id.startsWith('x-');

/** A new item of a kind (blank texts). */
export function newItem(kind: ElemKind): ElemItem {
  if (kind === 'counts') return { id: newId(), t: {}, icon: 's' };
  if (kind === 'options') return { id: newId(), t: {}, tone: 'rm' };
  return { id: newId(), t: {} };
}

/** A blank element of a kind, ready to fill in. */
export function blankElem(kind: ElemKind, key = newElemKey()): Elem {
  switch (kind) {
    case 'cards':
    case 'tiles':
    case 'counts':
    case 'options':
      return { key, kind, items: [newItem(kind), newItem(kind), newItem(kind)] };
    case 'hardware':
      return { key, kind, items: [newItem(kind), newItem(kind)] };
    case 'strip':
      return { key, kind, items: [newItem(kind), newItem(kind), newItem(kind)], fill: 'mint' };
    case 'table': {
      const cols: ElemCol[] = [{ id: newId(), h: 'Item' }, { id: newId(), h: 'Unit price' }, { id: newId(), h: 'Quantity' }, { id: newId(), h: 'Total', fill: 'mint' }];
      return { key, kind, cols, rows: [0, 1, 2].map(() => ({ id: newId(), c: {} })), total: 'sum', totalLabel: 'Total' };
    }
    case 'checks': {
      const cols: ElemCol[] = [{ id: newId(), h: 'Included' }, { id: newId(), h: 'Option A' }, { id: newId(), h: 'Option B' }];
      return { key, kind, cols, rows: [0, 1, 2].map(() => ({ id: newId(), c: {}, m: Object.fromEntries(cols.slice(1).map((c) => [c.id, true])) })) };
    }
    case 'prepared':
      return { key, kind, t: { h: 'Prepared for' }, rows: [{ id: newId(), c: { l: 'Customer' } }, { id: newId(), c: { l: 'Community' } }, { id: newId(), c: { l: 'Date' } }] };
    case 'or':
      return { key, kind, t: { t: 'or' } };
    case 'callout':
      return { key, kind, t: {}, fill: 'mint' };
    default:
      return { key, kind, t: {} };
  }
}

type L = Pick<ProposalLayout, 'bcElems'>;

/** A blank element added to the end of a page. */
export function addElem<T extends L>(l: T, page: string, kind: ElemKind, key = newElemKey()): T {
  const list = l.bcElems?.[page] ?? [];
  const taken = Object.values(l.bcElems ?? {}).some((xs) => xs.some((x) => x.key === key));
  if (!ELEM_KEY.test(key) || taken || list.length >= MAX_ELEMS_PER_PAGE) return l;
  return { ...l, bcElems: { ...(l.bcElems ?? {}), [page]: [...list, blankElem(kind, key)] } };
}
export function updateElem<T extends L>(l: T, page: string, key: string, f: (x: Elem) => Elem): T {
  const list = l.bcElems?.[page];
  if (!list) return l;
  return { ...l, bcElems: { ...(l.bcElems ?? {}), [page]: list.map((x) => (x.key === key ? sanitizeElem(f(x)) ?? x : x)) } };
}
export function removeElem<T extends L>(l: T, page: string, key: string): T {
  const list = (l.bcElems?.[page] ?? []).filter((x) => x.key !== key);
  const all = { ...(l.bcElems ?? {}) };
  if (list.length) all[page] = list;
  else delete all[page];
  return { ...l, bcElems: Object.keys(all).length ? all : undefined };
}
export function dropElems<T extends L>(l: T, pages: (page: string) => boolean): T {
  if (!l.bcElems) return l;
  const all = Object.fromEntries(Object.entries(l.bcElems).filter(([p]) => !pages(p)));
  return { ...l, bcElems: Object.keys(all).length ? all : undefined };
}

/* ---------- Checking stored elements ---------- */

const str = (v: unknown) => (typeof v === 'string' ? v.slice(0, MAX_TEXT) : undefined);
const texts = (v: unknown): Record<string, string> => {
  const out: Record<string, string> = {};
  if (v && typeof v === 'object' && !Array.isArray(v))
    for (const [k, x] of Object.entries(v as Record<string, unknown>).slice(0, 40)) {
      const s = str(x);
      if (/^[a-zA-Z0-9]{1,12}$/.test(k) && s != null && s !== '') out[k] = s;
    }
  return out;
};
const oneOf = <T extends string>(v: unknown, all: readonly T[]): T | undefined => (all.includes(v as T) ? (v as T) : undefined);
const BUILTIN_IMAGES = ['/Teton_Sensor.png', '/Teton_ComputeUnit.png', '/Bluetooth_Pendant.png', '/Inovonics_Pullcord.png'];
export const BUILT_IN_PHOTOS = BUILTIN_IMAGES;
const clamp = (v: unknown, lo: number, hi: number, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
function image(v: unknown): ElemImage | undefined {
  if (!v || typeof v !== 'object') return undefined;
  const r = v as Record<string, unknown>;
  const src = typeof r.src === 'string' && (BUILTIN_IMAGES.includes(r.src) || /^\/api\/card-images\/[0-9a-f]{24}$/.test(r.src)) ? r.src : null;
  if (!src) return undefined;
  return { src, x: clamp(r.x, 0, 100, 50), y: clamp(r.y, 0, 100, 50), z: clamp(r.z, 1, 4, 1), fit: r.fit === 'contain' ? 'contain' : 'cover', ...(r.bg === 'cream' ? { bg: 'cream' as const } : {}) };
}

export function sanitizeElem(v: unknown): Elem | null {
  if (!v || typeof v !== 'object') return null;
  const r = v as Record<string, unknown>;
  const kind = oneOf(r.kind, ELEM_KINDS);
  if (!kind || typeof r.key !== 'string' || !ELEM_KEY.test(r.key)) return null;
  const out: Elem = { key: r.key, kind };
  const eb = str(r.eb);
  if (eb) out.eb = eb;
  const t = texts(r.t);
  if (Object.keys(t).length || r.t) out.t = t;
  if (Array.isArray(r.items)) {
    const ids = new Set<string>();
    out.items = r.items
      .slice(0, MAX_ITEMS[kind] ?? 4)
      .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string' && ID.test((x as { id: string }).id) && !ids.has((x as { id: string }).id) && !!ids.add((x as { id: string }).id))
      .map((x) => ({ id: x.id as string, t: texts(x.t), ...(oneOf(x.icon, ICONS) ? { icon: x.icon as CountIcon } : {}), ...(oneOf(x.tone, TONES) ? { tone: x.tone as Tone } : {}), ...(image(x.img) ? { img: image(x.img)! } : {}) }));
  }
  if (Array.isArray(r.cols)) {
    const ids = new Set<string>();
    out.cols = r.cols
      .slice(0, MAX_COLS)
      .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string' && ID.test((x as { id: string }).id) && !ids.has((x as { id: string }).id) && !!ids.add((x as { id: string }).id))
      .map((x) => ({ id: x.id as string, h: str(x.h) ?? '', ...(oneOf(x.fill, FILLS) ? { fill: x.fill as Fill } : {}), ...(str(x.pill) ? { pill: str(x.pill)! } : {}), ...(oneOf(x.tone, TONES) ? { tone: x.tone as Tone } : {}) }));
  }
  if (Array.isArray(r.rows)) {
    const ids = new Set<string>();
    const colIds = new Set((out.cols ?? []).map((c) => c.id));
    out.rows = r.rows
      .slice(0, MAX_ROWS)
      .filter((x): x is Record<string, unknown> => !!x && typeof x === 'object' && typeof (x as { id?: unknown }).id === 'string' && ID.test((x as { id: string }).id) && !ids.has((x as { id: string }).id) && !!ids.add((x as { id: string }).id))
      .map((x) => {
        const m: Record<string, boolean> = {};
        if (x.m && typeof x.m === 'object') for (const [k, b] of Object.entries(x.m as Record<string, unknown>)) if (colIds.has(k) && typeof b === 'boolean') m[k] = b;
        return { id: x.id as string, c: texts(x.c), ...(typeof x.sub === 'string' ? { sub: str(x.sub)! } : {}), ...(oneOf(x.fill, FILLS) ? { fill: x.fill as Fill } : {}), ...(Object.keys(m).length ? { m } : {}) };
      });
  }
  const total = oneOf(r.total, ['off', 'sum', 'typed'] as const);
  if (total) out.total = total;
  const tc = texts(r.totalCells);
  if (Object.keys(tc).length) out.totalCells = tc;
  if (str(r.totalLabel) != null) out.totalLabel = str(r.totalLabel);
  if (r.pills === true) out.pills = true;
  if (r.compact === true) out.compact = true;
  if (oneOf(r.fill, FILLS)) out.fill = r.fill as Fill;
  if (r.size === 'condensed' || r.size === 'large') out.size = r.size;
  return out;
}

export function sanitizeElems(v: unknown, isPage: (id: string) => boolean): Record<string, Elem[]> | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const out: Record<string, Elem[]> = {};
  const keys = new Set<string>();
  for (const [page, list] of Object.entries(v as Record<string, unknown>).slice(0, 40)) {
    if (!isPage(page) || !Array.isArray(list)) continue;
    const mine: Elem[] = [];
    for (const x of list.slice(0, MAX_ELEMS_PER_PAGE)) {
      const e = sanitizeElem(x);
      if (!e || keys.has(e.key)) continue;
      keys.add(e.key);
      mine.push(e);
    }
    if (mine.length) out[page] = mine;
  }
  return Object.keys(out).length ? out : undefined;
}

/* ---------- Tables ---------- */

/** The first number in a cell's text ("$1,250 / mo" → 1250), or null. */
export function cellNumber(s: string): number | null {
  const m = s.replace(/−/g, '-').match(/-?\$?\s?\d[\d,]*(\.\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace(/[$,\s]/g, ''));
  return Number.isFinite(n) ? n : null;
}

/** A column's sum for the total row: the numbers in its cells added up, as money when any cell is money. */
export function columnSum(cells: string[]): string {
  const nums = cells.map(cellNumber).filter((n): n is number => n != null);
  if (!nums.length) return '';
  const total = nums.reduce((s, n) => s + n, 0);
  const money = cells.some((c) => c.includes('$'));
  const monthly = cells.some((c) => /\/\s?mo\b/.test(c));
  const cents = cells.some((c) => /\d\.\d{2}\b/.test(c));
  const s = Math.abs(total).toLocaleString('en-US', { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 });
  return `${total < 0 ? '−' : ''}${money ? '$' : ''}${s}${monthly ? ' / mo' : ''}`;
}
