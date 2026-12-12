/**
 * Blank proposal elements a rep adds to any business-case page (Add → Blank elements): the same cards, tiles, tables,
 * strips and boxes the built-in pages use, with the rep's own content. Each is a section on its page (it moves, takes
 * space above, can be removed). Its words live with the element (not with the proposal's wording), and may hold
 * {variables} (lib/proposal/variables) that stay live with the deal.
 */
import type { ProposalLayout } from './layout';
import { USD, type Money } from '@/lib/money';

export const ELEM_KINDS = ['cards', 'tiles', 'counts', 'table', 'checks', 'callout', 'strip', 'text', 'eyebrow', 'note', 'options', 'hardware', 'prepared', 'or', 'quote', 'impact', 'results', 'stats'] as const;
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
  eyebrow: { name: 'Eyebrow header', sub: 'Small colored caps label, like a section’s' },
  note: { name: 'Note', sub: 'Small print under a table' },
  options: { name: 'Option cards', sub: 'Tick box, title, two figures, footer' },
  hardware: { name: 'Hardware cards', sub: 'Picture, name, description' },
  prepared: { name: 'Prepared-for box', sub: 'Labels and values' },
  or: { name: '“or” divider', sub: 'Between two tables' },
  quote: { name: 'Quote', sub: 'Quote, name and role' },
  impact: { name: 'Impact cards', sub: 'Big figure + three sources · case study or this deal' },
  results: { name: 'Results by customer', sub: 'Customers + where each landed on key results' },
  stats: { name: 'Callout cards', sub: 'Dark cards: figure, sentence, source' },
};

/** Case study elements, offered together in the Add menu (they start filled in from Teton's published case studies). */
export const CASE_KINDS: readonly ElemKind[] = ['impact', 'results', 'stats'];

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
  /** Callout cards: the figure's colour (#rrggbb). */
  color?: string;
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
  /** Impact cards: the case study's figures (as typed) or this deal's own (live). */
  src?: 'case' | 'deal';
}

export const ELEM_KEY = /^[a-z0-9]{6,12}$/;
const ID = /^[a-z0-9]{3,10}$/;
export const MAX_ELEMS_PER_PAGE = 12;
const MAX_TEXT = 600;
export const MAX_ITEMS: Partial<Record<ElemKind, number>> = { cards: 4, tiles: 4, counts: 4, strip: 4, options: 4, hardware: 4, impact: 3, results: 4, stats: 4 };
export const MIN_ITEMS: Partial<Record<ElemKind, number>> = { strip: 2, impact: 3 };
/** Case study results: at most this many result rows. */
export const MAX_RESULT_ROWS = 6;
const HEX = /^#[0-9a-fA-F]{6}$/;
/** Callout card figure colours offered (the first four are the defaults, in order). */
export const STAT_COLORS = ['#F4A08E', '#7FD8A6', '#B9AEF2', '#FFFFFF', '#8FC1F5', '#F6D27A'] as const;
/** Case study customers' colours, by position. */
export const CUSTOMER_COLORS = ['#E0715F', '#7B6AD8', '#2F9E6A', '#2F6FD0'] as const;
export const MAX_COLS = 8;
export const MAX_ROWS = 30;

const rid = (n: number) => Math.random().toString(36).slice(2, 2 + n).padEnd(n, '0');
export const newElemKey = () => rid(8);
export const newId = () => rid(6);
/** The element's name in the section list: its kind, and its heading when it has one. */
export const elemLabel = (el: Elem) => `${ELEM_NAMES[el.kind].name}${el.kind === 'eyebrow' && el.t?.e ? ` · ${el.t.e.replace(/\{[^}]*\}/g, '…').slice(0, 30)}` : el.eb ? ` · ${el.eb.replace(/\{[^}]*\}/g, '…').slice(0, 30)}` : ''}`;
export const elemBlockId = (key: string) => `x-${key}`;
export const isElemBlock = (id: string) => id.startsWith('x-');

/** A new item of a kind (blank texts). */
export function newItem(kind: ElemKind): ElemItem {
  if (kind === 'counts') return { id: newId(), t: {}, icon: 's' };
  if (kind === 'options') return { id: newId(), t: {}, tone: 'rm' };
  if (kind === 'stats') return { id: newId(), t: {}, color: STAT_COLORS[0] };
  return { id: newId(), t: {} };
}

/** A result's value for a customer, as a share 0–100 (from text like "76" or "76%"), or null when not reported. */
export function resultValue(s: string | undefined): number | null {
  if (s == null || !s.trim()) return null;
  const n = Number(s.replace(/[%\s]/g, ''));
  return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : null;
}

/**
 * Where each value's label sits on a result strip so neighbours don't collide: above the dot, below it, or to its right,
 * taking the first that is at least `gap` points from the last label in that place.
 */
export function labelSpots(values: number[], gap = 7): Array<'up' | 'down' | 'right'> {
  const order = values.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  const last: Record<'up' | 'down' | 'right', number> = { up: -99, down: -99, right: -99 };
  const out: Array<'up' | 'down' | 'right'> = new Array(values.length).fill('up');
  for (const [v, i] of order) {
    const spot = (['up', 'down', 'right'] as const).find((p) => v - last[p] >= gap) ?? 'right';
    last[spot] = v;
    out[i] = spot;
  }
  return out;
}

/** Case study elements start filled in from Teton's published case studies (every word can be changed). */
function caseStudyElem(kind: 'impact' | 'results' | 'stats', key: string): Elem {
  if (kind === 'impact') {
    const card = (v: string, t: string, d: string): ElemItem => ({ id: newId(), t: { v, t, d } });
    return {
      key,
      kind,
      src: 'case',
      t: { k: 'Projected annual impact', v: '$430K', s: 'for a single community', f: 'Built from three sources of value, each checked with Sagora.' },
      items: [
        card('$110K', 'Reduced fall-related move-outs', 'About 9 residents a year stay who would otherwise have left after a fall, each for roughly three months longer.'),
        card('$150K', 'Increased move-ins', 'Teton as a sales differentiator; 100% of new Bristol Park move-ins now opt in.'),
        card('$169K', 'Improved care assessments', 'Teton spots residents who now need more help than their care plan covers, so it can be updated before something goes wrong.'),
      ],
    };
  }
  if (kind === 'stats') {
    const card = (v: string, d: string, src: string, color: string): ElemItem => ({ id: newId(), t: { v, d, s: src }, color });
    return {
      key,
      kind,
      items: [
        card('$430K', 'projected annual impact at one community', 'Sagora', STAT_COLORS[0]),
        card('−40 pts', 'ER send-out rate, with clips showing what happened', 'Aquinas', STAT_COLORS[1]),
        card('+17%', 'more rest per resident each night (10.2 → 11.9 hrs)', 'VitaCare', STAT_COLORS[2]),
        card('~2 min', 'average time for a caregiver to arrive after a fall', 'Sagora · VitaCare', STAT_COLORS[3]),
      ],
    };
  }
  const cust = [
    { n: 'Sagora', l: 'Bristol Park, TX · AL & MC · 101 beds · 6 mo' },
    { n: 'Aquinas', l: 'Heritage Springs, PA · PC & MC · 57 rooms · 5 mo' },
    { n: 'Gardant', l: 'Noblesville, IN · AL & MC · 3 mo' },
    { n: 'VitaCare', l: 'Proctor · 30 beds · 3 mo' },
  ].map((t) => ({ id: newId(), t }));
  const [s, a, g, v] = cust.map((c) => c.id);
  const row = (big: string, label: string, vals: Record<string, string>): ElemRow => ({ id: newId(), c: { v: big, l: label, ...vals } });
  return {
    key,
    kind,
    eb: 'Falls & response',
    t: { n: 'Each dot is one community; the green band is the range.' },
    items: cust,
    rows: [
      row('44–76%', 'fewer falls in three communities (Aquinas: 9%, after one outlier)', { [s]: '76', [a]: '9', [g]: '69', [v]: '44' }),
      row('60–97%', 'faster response once a resident falls', { [s]: '95', [a]: '90', [g]: '97', [v]: '60' }),
      row('80–91%', 'of falls answered within five minutes', { [s]: '91', [a]: '89', [g]: '80', [v]: '88' }),
      row('84–92%', 'less time on the floor', { [a]: '84', [g]: '92' }),
    ],
  };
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
    case 'eyebrow':
      return { key, kind, t: { e: 'Eyebrow' } };
    case 'callout':
      return { key, kind, t: {}, fill: 'mint' };
    case 'impact':
    case 'results':
    case 'stats':
      return caseStudyElem(kind, key);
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
      .map((x) => ({ id: x.id as string, t: texts(x.t), ...(oneOf(x.icon, ICONS) ? { icon: x.icon as CountIcon } : {}), ...(oneOf(x.tone, TONES) ? { tone: x.tone as Tone } : {}), ...(image(x.img) ? { img: image(x.img)! } : {}), ...(typeof x.color === 'string' && HEX.test(x.color) ? { color: x.color } : {}) }));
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
      .slice(0, kind === 'results' ? MAX_RESULT_ROWS : MAX_ROWS)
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
  if (kind === 'impact') out.src = r.src === 'deal' ? 'deal' : 'case';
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

const reEsc = (c: string) => c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The first number in a cell's text, written in the deal's money format ("$1,250 / mo" → 1250, "1 450,50 kr" → 1450.5), or null. */
export function cellNumber(s: string, money: Money = USD): number | null {
  const f = money.fmt;
  // A space thousands separator also matches a plain space (typed by hand).
  const g = /[\s ]/.test(f.group) ? '[ \\u00a0]' : reEsc(f.group);
  const m = s.replace(/−/g, '-').match(new RegExp(`-?(?:${reEsc(money.symbol)})?\\s?\\d(?:\\d|${g}(?=\\d{3}))*(?:${reEsc(f.decimal)}\\d+)?`));
  if (!m) return null;
  const n = Number(m[0].replace(money.symbol, '').replace(new RegExp(g, 'g'), '').replace(/\s/g, '').replace(f.decimal, '.'));
  return Number.isFinite(n) ? n : null;
}

/** A column's sum for the total row: the numbers in its cells added up, as money when any cell is money. */
export function columnSum(cells: string[], money: Money = USD): string {
  const nums = cells.map((c) => cellNumber(c, money)).filter((n): n is number => n != null);
  if (!nums.length) return '';
  const total = nums.reduce((s, n) => s + n, 0);
  const isMoney = cells.some((c) => c.includes(money.symbol));
  const monthly = cells.some((c) => /\/\s?mo\b/.test(c));
  const cents = cells.some((c) => new RegExp(`\\d${reEsc(money.fmt.decimal)}\\d{2}\\b`).test(c));
  const body = money.num(total, cents ? 2 : 0);
  return `${isMoney ? money.wrap(body, total < 0) : `${total < 0 ? '−' : ''}${body}`}${monthly ? ' / mo' : ''}`;
}
