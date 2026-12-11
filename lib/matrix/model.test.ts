import { describe, expect, it } from 'vitest';
import { blankSetup, catCalc, categoryWins, lanes, laneY, progress, repView, sanitizeScores, scoresOn, sanitizeSetup, teamDisagreements, totals, vab, vendorSplits, type MxPerson, type MxSetup } from './model';

const setup = (): MxSetup => ({
  title: 'Vendor decision matrix',
  org: 'ABC Senior Living',
  vendors: [
    { id: 'cs', name: 'Current state', ab: 'CS', c: '#8A929C', base: true },
    { id: 'a', name: 'Alpha Care', ab: '', c: '#1D5FD8' },
    { id: 'b', name: 'Beta', ab: 'bt', c: '#E8660C' },
  ],
  cats: [
    { id: 'c1', name: 'Safety', w: 10, notes: '', rows: [{ id: 'r1', t: 'Alerts', w: 5 }, { id: 'r2', t: 'Coverage', w: 3 }, { id: 'r3', t: '  ', w: 5 }] },
    { id: 'c2', name: 'Cost', w: 5, notes: '', rows: [{ id: 'r4', t: 'Price', w: 4 }] },
  ],
});
const person = (id: string, scores: MxPerson['scores'], extra: Partial<MxPerson> = {}): MxPerson => ({ id, name: id, role: null, c: '#334155', share: 'hidden', scores, ...extra });

describe('decision matrix math (same as the workbook)', () => {
  it('category points = Σ(weight × score) × category weight ÷ 10; fulfillment out of the most possible; blank criteria skipped', () => {
    const s = setup();
    const p = [person('p1', { r1: { a: 5, b: 2 }, r2: { a: 3 }, r4: { a: 1, b: 4 } })];
    const k = catCalc(s, p, s.cats[0], 'p1');
    expect(k.max).toBe((5 * 5 + 3 * 5) * 1);
    expect(k.rows).toBe(2);
    expect(k.per.a).toEqual({ pts: 5 * 5 + 3 * 3, pct: 34 / 40, n: 2 });
    expect(k.per.b).toEqual({ pts: 10, pct: 10 / 40, n: 1 });
    const T = totals(s, p, 'p1');
    expect(T.max).toBe(40 + 4 * 5 * 0.5);
    expect(T.per.a.pts).toBe(34 + 4 * 0.5);
    expect(T.per.b.pct).toBeCloseTo((10 + 8) / 50);
  });

  it('combined averages the people who scored each cell, leaving hidden people out', () => {
    const s = setup();
    const p = [person('p1', { r1: { a: 5 } }, { share: 'anon' }), person('p2', { r1: { a: 2 } }), person('p3', { r1: { a: 0 } }, { hidden: true })];
    expect(catCalc(s, p, s.cats[0], 'all').per.a.pts).toBeCloseTo(5 * 3.5);
  });

  it('insights: category wins (ties share), biggest vendor splits, team disagreements of 2+', () => {
    const s = setup();
    const p = [person('p1', { r1: { a: 5, b: 1 }, r2: { a: 2, b: 2 }, r4: { a: 3, b: 3 } }), person('p2', { r1: { a: 2, b: 1 } })];
    const T = totals(s, p, 'all');
    const w = categoryWins(s, T);
    expect(w[0].map((v) => v.id)).toEqual(['a']);
    expect(w[1].map((v) => v.id).sort()).toEqual(['a', 'b']);
    const sp = vendorSplits(s, p, 'all');
    expect(sp[0].r.id).toBe('r1');
    expect(sp[0].spread).toBeCloseTo((3.5 - 1) * 5 * 10);
    const dis = teamDisagreements(s, p);
    expect(dis).toHaveLength(1);
    expect(dis[0]).toMatchObject({ v: { id: 'a' }, sp: 3 * 5 * 10 });
  });

  it('dots that would overlap move to other lanes', () => {
    const L = lanes([{ x: 0.5 }, { x: 0.52 }, { x: 0.53, top: true }, { x: 0.9 }], 0.085);
    expect(L.n).toBe(3);
    expect(L.items[L.items.length - 1].top).toBe(true);
    expect([0, 1, 2, 3, 4].map(laneY)).toEqual([0, -1, 1, -2, 2]);
  });

  it('short names: typed, else initials, Current state is CS', () => {
    const s = setup();
    expect(s.vendors.map((v) => vab(s, v))).toEqual(['CS', 'AC', 'BT']);
  });

  it('progress counts real criteria × vendors', () => {
    const s = setup();
    expect(progress(s, person('p1', { r1: { a: 5, zz: 1 } }))).toEqual({ done: 1, need: 9 });
  });
});

describe('cleaning what the browser sends', () => {
  it('setups: one Current state, at most 6 vendors, weights in range, unique ids', () => {
    const raw = {
      title: '',
      vendors: [{ id: 'x', name: 'Today', base: true }, { id: 'x', name: 'Dup id', base: true }, ...Array.from({ length: 8 }, (_, i) => ({ id: `v${i}`, name: `V${i}`, ab: 'a-b!c', c: 'red' }))],
      cats: [{ id: 'c', name: 'One', w: 40, rows: [{ id: 'r', t: 'x', w: 0 }, 'junk'] }],
    };
    const s = sanitizeSetup(raw, 'ABC Senior Living');
    expect(s.title).toBe('Vendor decision matrix');
    expect(s.org).toBe('ABC Senior Living');
    expect(s.vendors.filter((v) => v.base)).toHaveLength(1);
    expect(s.vendors.filter((v) => !v.base)).toHaveLength(6);
    expect(new Set(s.vendors.map((v) => v.id)).size).toBe(s.vendors.length);
    expect(s.vendors[2]).toMatchObject({ ab: 'ABC', c: expect.stringMatching(/^#/) });
    expect(s.cats[0]).toMatchObject({ w: 10, rows: [{ w: 1 }] });
  });

  it('scores: whole numbers 0–5 on known criteria and vendors only', () => {
    expect(sanitizeScores({ r1: { a: 3, b: 6, cs: -1, zz: 2 }, r2: { a: 1.5 }, nope: { a: 1 }, r4: 'x' }, setup())).toEqual({ r1: { a: 3 } });
  });

  it('a blank setup has the workbook’s 7 categories and 114 criteria', () => {
    const s = blankSetup('ABC Senior Living');
    expect(s.cats).toHaveLength(7);
    expect(s.cats.flatMap((c) => c.rows)).toHaveLength(114);
    expect(s.vendors).toHaveLength(4);
  });
});

describe('what Teton sees', () => {
  it('anonymizing masks every vendor name, in a steady shuffled order, and drops notes', () => {
    const s = { ...setup(), cats: setup().cats.map((c) => ({ ...c, notes: 'secret' })) };
    const p = [person('p1', { r1: { a: 5 } }, { share: 'anon' }), person('p2', { r1: { b: 3 } }, { share: 'anon', name: 'Maria Santos', role: 'DON' }), person('p3', { r1: { a: 1 } }, { share: 'hidden', name: 'Jordan Park' })];
    const v = repView(s, p);
    expect(v.masked).toBe(true);
    const text = JSON.stringify(v);
    for (const x of ['Alpha', 'Beta', 'Maria', 'Jordan', 'DON', 'secret']) expect(text).not.toContain(x);
    expect(v.people[1].name).toBe('Evaluator 2');
    expect(v.people[2].scores).toEqual({});
    expect(repView(s, p).setup.vendors.map((x) => x.id)).toEqual(v.setup.vendors.map((x) => x.id));
  });

  it('with everyone private, vendor names stay', () => {
    const v = repView(setup(), [person('p1', {})]);
    expect(v.masked).toBe(false);
    expect(v.setup.vendors[1].name).toBe('Alpha Care');
  });
});

const ds = { org: 'ABC Senior Living', vendors: [{ id: 'cs', name: '', base: true }, { id: 'a', name: 'Teton' }, { id: 'b', name: 'Sage' }], cats: [] } as unknown as MxSetup;
const named = (id: string, name: string, scores: MxPerson['scores'], extra: Partial<MxPerson> = {}): MxPerson => ({ id, name, role: null, c: '#334155', share: 'hidden', scores, ...extra });

describe('scores lost with deleted criteria', () => {
  it('counts each person’s scores on those criteria, yours first, by first name', () => {
    const people = [
      named('p1', 'Maria Santos', { r1: { a: 3, b: 2 }, r2: { a: 1 }, r9: { a: 5 } }),
      named('p2', 'Dana Lee', { r1: { cs: 1, a: 4 } }, { me: true }),
      named('p3', 'Jordan Park', { r9: { a: 2 } }),
    ];
    expect(scoresOn(ds, people, new Set(['r1', 'r2']))).toEqual({ n: 5, line: '5 scores: 2 of yours, 3 of Maria’s' });
    expect(scoresOn(ds, people, new Set(['r3'])).n).toBe(0);
  });
});
