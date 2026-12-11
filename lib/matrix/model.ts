/**
 * The vendor decision matrix: the prospect's team weighs categories and criteria, scores each vendor 0–5 on each
 * criterion, and sees who comes out ahead. Same math as the evaluation workbook:
 *   category points = Σ(criterion weight 1–5 × score 0–5) × category weight ÷ 10
 *   fulfillment     = points ÷ most possible points (every criterion scored 5)
 * The setup (vendors, categories, criteria, weights, notes) is shared by the team; scores are each person's own.
 */
import { DEFAULT_CATS } from './defaults';

/** What Teton sees of a person's scores: anonymized ("Evaluator N", vendors masked) or nothing. */
export type MxShare = 'anon' | 'hidden';
export interface MxVendor {
  id: string;
  name: string;
  /** Short name for charts (2–3 letters). */
  ab: string;
  /** Its color. */
  c: string;
  /** "Current state": today, to compare against (not a vendor that can win). */
  base?: boolean;
}
export interface MxRow {
  id: string;
  t: string;
  /** Weight 1–5. */
  w: number;
}
export interface MxCat {
  id: string;
  name: string;
  /** Weight 1–10. */
  w: number;
  notes: string;
  rows: MxRow[];
}
export interface MxSetup {
  title: string;
  org: string;
  vendors: MxVendor[];
  cats: MxCat[];
}
/** One person's scores: criterion id → vendor id → 0–5. */
export type MxScores = Record<string, Record<string, number>>;
export interface MxPerson {
  id: string;
  name: string;
  role: string | null;
  /** Avatar color. */
  c: string;
  share: MxShare;
  /** The person looking. */
  me?: boolean;
  /** Teton's view: shown as "Evaluator N" (no name or role). */
  anon?: boolean;
  /** Teton's view: kept private (no scores sent). */
  hidden?: boolean;
  scores: MxScores;
}
export interface MxState {
  setup: MxSetup;
  people: MxPerson[];
  /** Teton is looking: read only, with each person's sharing choice applied. */
  rep: boolean;
  /** Someone anonymized: Teton sees vendors as Vendor 1, 2, 3… (shuffled) and no team notes. */
  masked: boolean;
  /** The prospect may change the setup and their scores. */
  canEdit: boolean;
  /** The person looking hasn't saved anything yet (first visit: the welcome and privacy choice). */
  firstVisit?: boolean;
}

export const MAX_VENDORS = 6;
export const VCOL = ['#1D5FD8', '#E8660C', '#0E9F6E', '#7C3AED', '#D6336C', '#0891B2'];
export const BASE_COLOR = '#8A929C';
export const PCOL = ['#334155', '#9A6B3F', '#6B7A3A', '#5B4B8A', '#3E6E73', '#8A4B5B', '#55606E', '#7A5C2E'];
export const CATC = ['#2B3A55', '#3F7DD8', '#EE8A3C', '#2FA36B', '#7B57C2', '#22A3A3', '#D35A8A', '#A88A2E'];
export const LABELS = ['None', 'Poor', 'Partial', 'Meets', 'Strong', 'Exceeds'];
export const LONG = ['Doesn’t meet it', 'Poor', 'Partially meets', 'Meets it', 'Strong', 'Exceeds it'];
export const DEFAULT_TITLE = 'Vendor decision matrix';

export const catColor = (i: number) => CATC[i % CATC.length];
export const heat = (s: number | null) => (s == null ? '#fff' : `hsl(${s * 26},62%,93%)`);
export const pct = (x: number) => `${Math.round(x * 100)}%`;
export const fmt = (x: number) => (Math.round(x * 10) / 10).toLocaleString('en-US');
export const initials = (n: string) =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase() || '?';

export const newId = () => `m${Date.now().toString(36).slice(-4)}${Math.random().toString(36).slice(2, 7)}`;

/** A fresh setup: Current state plus three blank vendors, and the workbook's categories and criteria. */
export function blankSetup(org: string): MxSetup {
  let n = 0;
  const id = (p: string) => `${p}${++n}`;
  return {
    title: DEFAULT_TITLE,
    org,
    vendors: [{ id: 'cs', name: 'Current state', ab: 'CS', c: BASE_COLOR, base: true }, ...[0, 1, 2].map((i) => ({ id: id('v'), name: '', ab: '', c: VCOL[i] }))],
    cats: DEFAULT_CATS.map(([name, w, rows]) => ({ id: id('c'), name, w, notes: '', rows: rows.map(([t, rw]) => ({ id: id('r'), t, w: rw })) })),
  };
}

/**
 * Where a newly shared matrix starts: Teton's standard criteria (or one empty category, to build their own), and the
 * vendors the rep listed (padded with blank ones so there are at least three to fill in), after Current state.
 */
export function startingSetup(org: string, opts: { blank?: boolean; vendors?: unknown }): MxSetup {
  const s = blankSetup(org);
  const names: string[] = [];
  for (const v of Array.isArray(opts.vendors) ? opts.vendors : []) {
    const n = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 60) : '';
    if (n && !names.some((x) => x.toLowerCase() === n.toLowerCase()) && n.toLowerCase() !== 'current state') names.push(n);
  }
  const comps = names.slice(0, MAX_VENDORS).map((name, i) => ({ id: `v${i + 1}`, name, ab: '', c: VCOL[i % VCOL.length] }));
  for (let i = comps.length; i < 3; i++) comps.push({ id: `v${i + 1}`, name: '', ab: '', c: VCOL[i % VCOL.length] });
  return {
    ...s,
    vendors: [s.vendors[0], ...comps],
    cats: opts.blank ? [{ id: 'c1', name: '', w: 5, notes: '', rows: [{ id: 'r1', t: '', w: 3 }] }] : s.cats,
  };
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').slice(0, max) : '');
const okId = (v: unknown) => typeof v === 'string' && /^[\w-]{1,24}$/.test(v);
const clampInt = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};
const okColor = (v: unknown) => typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v);

/** A setup from the browser, made safe: known shapes, sane sizes, unique ids, one Current state at most. */
export function sanitizeSetup(raw: unknown, fallbackOrg: string): MxSetup {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const seen = new Set<string>();
  const uid = (v: unknown) => {
    const id = okId(v) && !seen.has(v as string) ? (v as string) : newId();
    seen.add(id);
    return id;
  };
  let base = false;
  const vendors: MxVendor[] = [];
  for (const v of Array.isArray(o.vendors) ? o.vendors : []) {
    if (!v || typeof v !== 'object') continue;
    const x = v as Record<string, unknown>;
    const isBase = x.base === true && !base;
    if (isBase) base = true;
    else if (vendors.filter((y) => !y.base).length >= MAX_VENDORS) continue;
    const comp = vendors.filter((y) => !y.base).length;
    vendors.push({
      id: uid(x.id),
      name: str(x.name, 60) || (isBase ? 'Current state' : ''),
      ab: isBase ? 'CS' : str(x.ab, 12).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3),
      c: isBase ? BASE_COLOR : okColor(x.c) ? (x.c as string) : VCOL[comp % VCOL.length],
      ...(isBase ? { base: true } : {}),
    });
  }
  const cats: MxCat[] = [];
  for (const c of (Array.isArray(o.cats) ? o.cats : []).slice(0, 12)) {
    if (!c || typeof c !== 'object') continue;
    const x = c as Record<string, unknown>;
    const rows: MxRow[] = [];
    for (const r of (Array.isArray(x.rows) ? x.rows : []).slice(0, 80)) {
      if (!r || typeof r !== 'object') continue;
      const y = r as Record<string, unknown>;
      rows.push({ id: uid(y.id), t: str(y.t, 400), w: clampInt(y.w, 1, 5, 3) });
    }
    cats.push({ id: uid(x.id), name: str(x.name, 80), w: clampInt(x.w, 1, 10, 5), notes: str(x.notes, 3000), rows });
  }
  return { title: str(o.title, 100) || DEFAULT_TITLE, org: str(o.org, 100) || fallbackOrg, vendors, cats };
}

/** A person's scores from the browser: only criteria and vendors in the setup, whole numbers 0–5. */
export function sanitizeScores(raw: unknown, setup: MxSetup): MxScores {
  const rows = new Set(setup.cats.flatMap((c) => c.rows.map((r) => r.id)));
  const vs = new Set(setup.vendors.map((v) => v.id));
  const out: MxScores = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [rid, m] of Object.entries(raw as Record<string, unknown>)) {
    if (!rows.has(rid) || !m || typeof m !== 'object') continue;
    for (const [vid, s] of Object.entries(m as Record<string, unknown>)) {
      if (!vs.has(vid) || typeof s !== 'number' || !Number.isInteger(s) || s < 0 || s > 5) continue;
      (out[rid] ??= {})[vid] = s;
    }
  }
  return out;
}

export const isShare = (v: unknown): v is MxShare => v === 'anon' || v === 'hidden';
/** A stored or sent choice as one of today's options: the retired "full scores" reads as anonymized. */
export const toShare = (v: unknown): MxShare | null => (v === 'hidden' ? 'hidden' : v === 'anon' || v === 'full' ? 'anon' : null);

const hash = (s: string) => {
  let h = 7;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 100003;
  return h;
};

/**
 * What Teton may see. Hidden people come through as a lock with no scores; anonymized people as "Evaluator N". If
 * anyone anonymized, vendors become Vendor 1, 2, 3… in a shuffled (but steady) order, with matching colors, and team
 * notes are dropped: otherwise the rep could match names up by comparing views.
 */
export function repView(setup: MxSetup, people: MxPerson[]): { setup: MxSetup; people: MxPerson[]; masked: boolean } {
  const masked = people.some((p) => p.share === 'anon');
  const outPeople = people.map((p, i): MxPerson => {
    if (p.share === 'hidden') return { id: p.id, name: 'Private', role: null, c: '#B9B4AA', share: 'hidden', hidden: true, scores: {} };
    if (p.share === 'anon') return { id: p.id, name: `Evaluator ${i + 1}`, role: null, c: BASE_COLOR, share: 'anon', anon: true, scores: p.scores };
    return { ...p, me: false };
  });
  if (!masked) return { setup, people: outPeople, masked };
  const comps = setup.vendors.filter((v) => !v.base);
  const order = [...comps].sort((a, b) => hash(`${a.id}·${setup.org}`) - hash(`${b.id}·${setup.org}`));
  const vendors = [...setup.vendors.filter((v) => v.base), ...order.map((v, i) => ({ id: v.id, name: `Vendor ${i + 1}`, ab: `V${i + 1}`, c: VCOL[i % VCOL.length] }))];
  return { setup: { ...setup, vendors, cats: setup.cats.map((c) => ({ ...c, notes: '' })) }, people: outPeople, masked };
}

/* ---------------- names ---------------- */

export const comps = (s: MxSetup) => s.vendors.filter((v) => !v.base);
export function vname(s: MxSetup, v: MxVendor) {
  if (v.base) return v.name.trim() || 'Current state';
  return v.name.trim() || `Vendor ${comps(s).indexOf(v) + 1}`;
}
export function vab(s: MxSetup, v: MxVendor) {
  if (v.base) return 'CS';
  const a = v.ab.trim();
  if (a) return a.toUpperCase().slice(0, 3);
  const n = vname(s, v);
  const w = n.split(/\s+/);
  return (w.length > 1 && /\d/.test(w[1]) ? `V${w[1]}` : w.length > 1 ? w[0][0] + w[1][0] : n.slice(0, 2)).toUpperCase();
}
export const vcol = (s: MxSetup, v: MxVendor) => (v.base ? BASE_COLOR : v.c || VCOL[comps(s).indexOf(v) % VCOL.length]);

/* ---------------- math ---------------- */

/** 'all' (everyone visible, averaged) or one person's id. */
export type MxView = string;
export interface VendorScore {
  pts: number;
  pct: number;
  /** How many criteria have a score. */
  n: number;
}
export interface CatTotals {
  max: number;
  per: Record<string, VendorScore>;
  rows: number;
}
export interface Totals {
  cs: CatTotals[];
  max: number;
  per: Record<string, VendorScore>;
  rows: number;
}

export const liveRows = (c: MxCat) => c.rows.filter((r) => r.t.trim());

/** One cell: a person's score, or (view 'all') the average of everyone who scored it; null when nobody has. */
export function cell(people: MxPerson[], r: MxRow, vid: string, view: MxView): number | null {
  if (view !== 'all') {
    const v = people.find((p) => p.id === view)?.scores[r.id]?.[vid];
    return v == null ? null : v;
  }
  const vals = people.filter((p) => !p.hidden).map((p) => p.scores[r.id]?.[vid]).filter((v): v is number => v != null);
  return vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
}

export function catCalc(s: MxSetup, people: MxPerson[], c: MxCat, view: MxView): CatTotals {
  const live = liveRows(c);
  const maxRaw = live.reduce((a, r) => a + r.w * 5, 0);
  const f = c.w / 10;
  const per: Record<string, VendorScore> = {};
  for (const v of s.vendors) {
    let raw = 0;
    let n = 0;
    for (const r of live) {
      const x = cell(people, r, v.id, view);
      if (x != null) {
        raw += r.w * x;
        n++;
      }
    }
    per[v.id] = { pts: raw * f, pct: maxRaw ? raw / maxRaw : 0, n };
  }
  return { max: maxRaw * f, per, rows: live.length };
}

export function totals(s: MxSetup, people: MxPerson[], view: MxView): Totals {
  const cs = s.cats.map((c) => catCalc(s, people, c, view));
  const max = cs.reduce((a, c) => a + c.max, 0);
  const per: Record<string, VendorScore> = {};
  for (const v of s.vendors) {
    const pts = cs.reduce((a, c) => a + c.per[v.id].pts, 0);
    per[v.id] = { pts, pct: max ? pts / max : 0, n: cs.reduce((a, c) => a + c.per[v.id].n, 0) };
  }
  return { cs, max, per, rows: cs.reduce((a, c) => a + c.rows, 0) };
}

/* ---------------- insights ---------------- */

/** Who led each category (ties share it); none when nobody scored above 0. */
export function categoryWins(s: MxSetup, T: Totals): MxVendor[][] {
  const cv = comps(s);
  return T.cs.map((k) => {
    const sc = cv.filter((v) => k.per[v.id].n);
    const best = Math.max(0, ...sc.map((v) => k.per[v.id].pct));
    return best > 0 ? sc.filter((v) => k.per[v.id].pct === best) : [];
  });
}

export interface Split {
  c: MxCat;
  r: MxRow;
  vals: Array<[MxVendor, number]>;
  spread: number;
}
/** Criteria where the vendors scored furthest apart, weighted by how much the criterion and its category matter. */
export function vendorSplits(s: MxSetup, people: MxPerson[], view: MxView): Split[] {
  const out: Split[] = [];
  for (const c of s.cats)
    for (const r of liveRows(c)) {
      const vals = comps(s)
        .map((v): [MxVendor, number | null] => [v, cell(people, r, v.id, view)])
        .filter((x): x is [MxVendor, number] => x[1] != null);
      if (vals.length < 2) continue;
      const n = vals.map((x) => x[1]);
      out.push({ c, r, vals, spread: (Math.max(...n) - Math.min(...n)) * r.w * c.w });
    }
  return out.sort((a, b) => b.spread - a.spread);
}

export interface Disagreement {
  r: MxRow;
  v: MxVendor;
  vals: Array<[MxPerson, number]>;
  sp: number;
}
/** The same vendor and criterion scored 2+ points apart by different people (one entry per criterion, biggest first). */
export function teamDisagreements(s: MxSetup, people: MxPerson[]): Disagreement[] {
  const inc = people.filter((p) => !p.hidden);
  const out: Disagreement[] = [];
  if (inc.length < 2) return out;
  for (const c of s.cats)
    for (const r of liveRows(c))
      for (const v of comps(s)) {
        const vals = inc.map((p): [MxPerson, number | undefined] => [p, p.scores[r.id]?.[v.id]]).filter((x): x is [MxPerson, number] => x[1] != null);
        if (vals.length < 2) continue;
        const n = vals.map((x) => x[1]);
        const sp = Math.max(...n) - Math.min(...n);
        if (sp >= 2) out.push({ r, v, vals, sp: sp * r.w * c.w });
      }
  out.sort((a, b) => b.sp - a.sp);
  return out.filter((d, i, a) => a.findIndex((x) => x.r === d.r) === i);
}

/* ---------------- dot lanes ---------------- */

export interface LaneItem {
  x: number;
  top?: boolean;
  lane?: number;
}
/** Dots closer than `gap` move to another lane (0, then above, below, above…); the highlighted one draws last. */
export function lanes<T extends LaneItem>(items: T[], gap: number): { items: Array<T & { lane: number }>; n: number } {
  const s = [...items].sort((a, b) => a.x - b.x || (a.top ? 1 : 0) - (b.top ? 1 : 0)) as Array<T & { lane: number }>;
  const last: number[] = [];
  for (const it of s) {
    let l = 0;
    while (last[l] != null && it.x - last[l] < gap) l++;
    it.lane = l;
    last[l] = it.x;
  }
  return { items: s.sort((a, b) => (a.top ? 1 : 0) - (b.top ? 1 : 0)), n: Math.max(1, last.length) };
}
export const laneY = (l: number) => (l === 0 ? 0 : (l % 2 ? -1 : 1) * Math.ceil(l / 2));

/** How many scores a person has entered, out of every named vendor × criterion (a vendor not named yet can't be scored). */
export function progress(s: MxSetup, p: MxPerson | undefined) {
  const live = s.cats.flatMap(liveRows);
  const named = s.vendors.filter((v) => v.base || v.name.trim());
  const need = live.length * named.length;
  const ids = new Set(named.map((v) => v.id));
  const done = p ? live.reduce((a, r) => a + Object.keys(p.scores[r.id] ?? {}).filter((k) => ids.has(k)).length, 0) : 0;
  return { done, need };
}

/** How many scores the team has on these criteria, and whose: "11 scores: 6 of yours, 5 of Maria's". */
export function scoresOn(s: MxSetup, people: MxPerson[], ids: Set<string>): { n: number; line: string } {
  const per = people
    .filter((p) => !p.hidden)
    .map((p) => {
      let n = 0;
      for (const id of ids) for (const v of s.vendors) if (p.scores[id]?.[v.id] != null) n++;
      return { p, n };
    })
    .filter((x) => x.n > 0)
    .sort((a, b) => Number(!!b.p.me) - Number(!!a.p.me) || b.n - a.n);
  const n = per.reduce((a, x) => a + x.n, 0);
  const named = per.slice(0, 3).map(({ p, n: k }) => `${k} of ${p.me ? 'yours' : `${p.name.split(' ')[0]}’s`}`);
  const more = per.length > 3 ? `, and ${per.length - 3} more ${per.length - 3 === 1 ? 'person' : 'people'}` : '';
  return { n, line: `${n} ${n === 1 ? 'score' : 'scores'}: ${named.join(', ')}${more}` };
}
