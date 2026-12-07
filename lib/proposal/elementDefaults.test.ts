import { describe, expect, it } from 'vitest';
import { addStarterElem, addStarterList, freshElem, isBuiltIn, sanitizeElementDefaults, STARTER_KEY, STARTER_PAGE, starterFromPage, starterPage, starterTokens } from './elementDefaults';
import { blankElem, type Elem } from './elems';
import { countChanges, EMPTY_DEFAULTS, sanitizeDefaults } from './defaults';
import { fillTemplate, renderText } from './text';
import { isSomeDealsVar } from './variables';
import type { ProposalLayout } from './layout';

const noElems = (): Pick<ProposalLayout, 'bcElems'> => ({ bcElems: {} });
const noLists = (): Pick<ProposalLayout, 'bcLists' | 'hiddenValues'> => ({ bcLists: {}, hiddenValues: [] });

const table: Elem = {
  key: STARTER_KEY,
  kind: 'table',
  cols: [
    { id: 'colaaa', h: 'Item' },
    { id: 'colbbb', h: 'Price', fill: 'mint' },
  ],
  rows: [{ id: 'rowaaa', c: { colaaa: 'Sensors', colbbb: '{v_sub_sensor_unit}' } }],
  total: 'sum',
  totalLabel: 'Total',
};

describe('element defaults', () => {
  it('keeps valid starters and drops unknown kinds or mismatched elements', () => {
    const d = sanitizeElementDefaults({
      table,
      nope: table,
      cards: table,
      list: { list: { items: [['aaa1', 'bbb2'], []] }, text: { h: 'Why Teton', 'i.aaa1': 'Fewer falls', 'i.zzz9': 'stray', x: 'bad' }, hidden: ['t0', 'evil'] },
    });
    expect(Object.keys(d).sort()).toEqual(['list', 'table']);
    expect(d.list).toEqual({ list: { items: [['aaa1', 'bbb2'], []] }, text: { h: 'Why Teton', 'i.aaa1': 'Fewer falls' }, hidden: ['t0'] });
  });

  it('round-trips a starter through its editing page', () => {
    const p = starterPage('table', { table });
    expect(p.layout.bcPages).toEqual([STARTER_PAGE]);
    expect(starterFromPage('table', p.layout, p.edits)).toEqual(table);
    const lp = starterPage('list', { list: { list: { items: [['aaa1'], []] }, text: { h: 'Key facts', 'i.aaa1': 'One' }, hidden: ['t0'] } });
    expect(lp.edits).toEqual({ [`bc.ls.${STARTER_KEY}.h`]: 'Key facts', [`bc.ls.${STARTER_KEY}.i.aaa1`]: 'One' });
    expect(starterFromPage('list', lp.layout, lp.edits)).toEqual({ list: { items: [['aaa1'], []] }, text: { h: 'Key facts', 'i.aaa1': 'One' }, hidden: ['t0'] });
    expect(starterFromPage('table', {}, {})).toBeNull();
  });

  it('knows an untouched element is the built-in one', () => {
    expect(isBuiltIn('table', blankElem('table', STARTER_KEY))).toBe(true);
    expect(isBuiltIn('table', table)).toBe(false);
    expect(isBuiltIn('impact', blankElem('impact', STARTER_KEY))).toBe(true);
    expect(isBuiltIn('list', { list: { items: [['a1a', 'b2b', 'c3c'], []] }, text: {} })).toBe(true);
    expect(isBuiltIn('list', { list: { items: [['a1a'], []] }, text: { h: 'Hi' } })).toBe(false);
  });

  it('adds a copy with its own key and ids; cells follow their columns', () => {
    const l = addStarterElem(noElems(), 'roi', 'table', { table }, 'newkey12');
    const el = l.bcElems!.roi[0];
    expect(el.key).toBe('newkey12');
    expect(el.cols!.map((c) => c.id)).not.toContain('colaaa');
    expect(el.rows![0].c[el.cols![1].id]).toBe('{v_sub_sensor_unit}');
    expect(el.cols![1].fill).toBe('mint');
    expect(freshElem(table, 'abcdefgh').rows![0].id).not.toBe('rowaaa');
    // No starter: the built-in element.
    expect(addStarterElem(noElems(), 'roi', 'callout', { table }, 'newkey13').bcElems!.roi[0]).toMatchObject({ kind: 'callout', fill: 'mint' });
  });

  it('adds a list with its wording as edits under the new key', () => {
    const r = addStarterList(noLists(), 'roi', { list: { list: { cols: 2, items: [['aaa1'], ['bbb2']] }, text: { h: 'Why', 'i.bbb2': 'Two' }, hidden: ['t0'] } }, 'listkey1');
    expect(r.layout.bcLists!.roi[0]).toEqual({ key: 'listkey1', cols: 2, items: [['aaa1'], ['bbb2']] });
    expect(r.edits).toEqual({ 'bc.ls.listkey1.h': 'Why', 'bc.ls.listkey1.i.bbb2': 'Two' });
    expect(r.layout.hiddenValues).toEqual(['bc.ls.listkey1.t0']);
  });

  it('counts live values and the ones only some deals have', () => {
    const t = starterTokens({ ...table, t: { h: '{v_pilot_total} over {v_beds} beds' } });
    expect(t.sort()).toEqual(['v_beds', 'v_pilot_total', 'v_sub_sensor_unit']);
    expect(t.filter(isSomeDealsVar).sort()).toEqual(['v_pilot_total', 'v_sub_sensor_unit']);
    expect(isSomeDealsVar('v_pilot_total__k')).toBe(true);
    expect(isSomeDealsVar('v_beds')).toBe(false);
  });

  it('is part of the defaults and their change count', () => {
    const d = sanitizeDefaults({ elements: { table } }, (h) => h);
    expect(d.elements.table).toEqual(table);
    expect(sanitizeDefaults({}, (h) => h).elements).toEqual({});
    expect(countChanges(d, structuredClone(EMPTY_DEFAULTS))).toBe(1);
  });
});

describe('missing live values', () => {
  it('show a dash, never the raw token', () => {
    expect(renderText('Pilot: {v_pilot_total}', {})).toBe('Pilot: —');
    expect(fillTemplate('{v_pilot_total}', {})).toEqual([{ token: 'v_pilot_total', value: '—', missing: true }]);
    expect(renderText('Hi {nobody}', {})).toBe('Hi {nobody}');
    expect(renderText('{v_beds}', { v_beds: '120' })).toBe('120');
  });
});
