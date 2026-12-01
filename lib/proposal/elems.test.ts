import { describe, expect, it } from 'vitest';
import { addElem, blankElem, columnSum, removeElem, sanitizeElem, updateElem, ELEM_KINDS } from './elems';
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
