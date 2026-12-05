import { describe, expect, it } from 'vitest';
import { addElem, blankElem, columnSum, labelSpots, removeElem, resultValue, sanitizeElem, updateElem, ELEM_KINDS } from './elems';
import { DEFAULT_LAYOUT, sanitizeLayout } from './layout';

describe('blank elements', () => {
  it('every kind has a blank version that survives being stored', () => {
    for (const kind of ELEM_KINDS) {
      const e = blankElem(kind, `k${kind.slice(0, 5)}123`.slice(0, 10).padEnd(6, '0'));
      expect(sanitizeElem(JSON.parse(JSON.stringify(e)))).toEqual(e);
    }
  });

  it('added to a page, changed and removed; stored in the layout', () => {
    let l = addElem({ ...DEFAULT_LAYOUT }, 'scope', 'table', 'abc12345');
    expect(l.bcElems?.scope?.[0].kind).toBe('table');
    l = updateElem(l, 'scope', 'abc12345', (x) => ({ ...x, eb: 'Training plan', rows: [...(x.rows ?? []), { id: 'row999', c: { [x.cols![0].id]: 'Super users {v_beds}' }, sub: '', fill: 'blue' }] }));
    const back = sanitizeLayout(JSON.parse(JSON.stringify(l)), (h) => h);
    expect(back.bcElems?.scope?.[0].eb).toBe('Training plan');
    expect(back.bcElems?.scope?.[0].rows?.at(-1)).toMatchObject({ id: 'row999', sub: '', fill: 'blue' });
    expect(removeElem(back, 'scope', 'abc12345').bcElems).toBeUndefined();
  });

  it('bad stored values drop out (unknown kinds, fills, pictures from elsewhere)', () => {
    expect(sanitizeElem({ key: 'abc12345', kind: 'chart' })).toBeNull();
    const e = sanitizeElem({ key: 'abc12345', kind: 'hardware', items: [{ id: 'aaa111', t: { n: 'Hub' }, img: { src: 'https://evil.example/x.png', x: 50, y: 50, z: 1, fit: 'cover' } }, { id: 'bbb222', t: {}, img: { src: '/Teton_Sensor.png', x: 140, y: -5, z: 9, fit: 'contain' } }], fill: 'neon' });
    expect(e?.items?.[0].img).toBeUndefined();
    expect(e?.items?.[1].img).toEqual({ src: '/Teton_Sensor.png', x: 100, y: 0, z: 4, fit: 'contain' });
    expect(e?.fill).toBeUndefined();
  });

  it('a table column sums its cells, as money when they are', () => {
    expect(columnSum(['$400', '$1,250.50', '', 'n/a'])).toBe('$1,650.50');
    expect(columnSum(['$2,178 / mo', '$220 / mo'])).toBe('$2,398 / mo');
    expect(columnSum(['36', '12'])).toBe('48');
    expect(columnSum(['', 'x'])).toBe('');
  });
});

describe('case study elements', () => {
  it('start filled in, and survive being stored', () => {
    const r = blankElem('results', 'res12345');
    expect(r.items).toHaveLength(4);
    expect(r.rows?.[0].c[r.items![0].id]).toBe('76');
    const back = sanitizeElem(JSON.parse(JSON.stringify(r)));
    expect(back).toEqual(r);
    expect(blankElem('impact', 'imp12345').src).toBe('case');
    expect(blankElem('stats', 'sta12345').items?.map((i) => i.color)).toEqual(['#F4A08E', '#7FD8A6', '#B9AEF2', '#FFFFFF']);
  });

  it('keeps only real colours and known figure sources', () => {
    const e = sanitizeElem({ key: 'abc12345', kind: 'stats', items: [{ id: 'aaa111', t: { v: '1' }, color: '#12ab9F' }, { id: 'bbb222', t: {}, color: 'red;background:url(x)' }] });
    expect(e?.items?.[0].color).toBe('#12ab9F');
    expect(e?.items?.[1].color).toBeUndefined();
    expect(sanitizeElem({ key: 'abc12345', kind: 'impact', src: 'deal' })?.src).toBe('deal');
    expect(sanitizeElem({ key: 'abc12345', kind: 'impact', src: 'other' })?.src).toBe('case');
  });

  it('reads result values and keeps close labels apart', () => {
    expect(resultValue('76%')).toBe(76);
    expect(resultValue(' ')).toBeNull();
    expect(resultValue('140')).toBe(100);
    // 88, 89 and 91: above, below, then to the right; 80 well apart goes above.
    expect(labelSpots([80, 88, 89, 91])).toEqual(['up', 'up', 'down', 'right']);
    expect(labelSpots([9, 44, 69, 76])).toEqual(['up', 'up', 'up', 'up']);
  });

  it('has an eyebrow header element that keeps its text', () => {
    const e = blankElem('eyebrow', 'abc12345');
    expect(e.t).toEqual({ e: 'Eyebrow' });
    expect(sanitizeElem({ ...e, t: { e: 'Why now' } })?.t).toEqual({ e: 'Why now' });
  });
});
