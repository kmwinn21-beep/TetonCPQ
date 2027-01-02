import { describe, expect, it } from 'vitest';
import { defaultBlocks, MAX_BLOCKS, newBlock, normalizeBlocks, SUMMARY_LAYOUTS } from './summary';
import { normalizeBody } from './site';

describe('Proposal summary elements', () => {
  it('keeps a section with no elements on today’s layout', () => {
    expect(normalizeBody('proposal', { lines: false })).toEqual({ lines: false, blocks: null });
    const d = defaultBlocks({ pilot: true, monthly: true, onetime: true }, true);
    expect(d.map((b) => `${b.kind}:${b.kind === 'stat' ? b.metric : ''}:${b.w}`)).toEqual(['stat:pilot:third', 'stat:monthly:third', 'stat:onetime:third', 'pilot::full', 'after::full']);
    expect(defaultBlocks({ pilot: false, monthly: true, onetime: false }, false).map((b) => b.metric)).toEqual(['contract', 'monthly']);
  });

  it('checks what it saves', () => {
    const list = normalizeBlocks([
      { kind: 'nope' },
      { kind: 'stat', metric: 'bogus', w: 'huge', tone: 'dark', id: 'a1', ov: { value: '  $1  ', empty: '   ', ['x'.repeat(60)]: 'long key' } },
      { kind: 'after', cols: ['qty', 'community', 'made-up'], id: 'a1' },
      { kind: 'payback', figs: ['annual', 'annual', 'other'], roiCase: 'stretch' },
      { kind: 'included', items: ['One', '', 'Two'] },
    ])!;
    expect(list.map((b) => b.kind)).toEqual(['stat', 'after', 'payback', 'included']);
    expect(list[0]).toMatchObject({ metric: 'monthly', w: 'half', tone: 'dark', id: 'a1', ov: { value: '$1', ['x'.repeat(40)]: 'long key' } });
    expect(list[0].ov.empty).toBeUndefined();
    // Columns keep the table's order; a repeated id gets a new one.
    expect(list[1].cols).toEqual(['community', 'qty']);
    expect(list[1].id).not.toBe('a1');
    expect(list[2]).toMatchObject({ figs: ['annual'], roiCase: 'stretch' });
    expect(list[3].items).toEqual(['One', 'Two']);
    expect(normalizeBlocks(Array.from({ length: 40 }, () => newBlock('note')))!.length).toBe(MAX_BLOCKS);
  });

  it('leaves the ROI elements out of a layout when the deal has no calculator', () => {
    const value = SUMMARY_LAYOUTS.find((l) => l.id === 'value')!;
    const has = { pilot: true, monthly: true, onetime: true };
    expect(value.blocks(has, true).map((b) => b.kind)).toEqual(['payback', 'note', 'roi', 'stat', 'stat']);
    expect(value.blocks(has, false).map((b) => b.kind)).toEqual(['note', 'stat', 'stat']);
    expect(SUMMARY_LAYOUTS.find((l) => l.id === 'full')!.blocks(has, true).filter((b) => b.kind === 'savings' || b.kind === 'growth')).toHaveLength(2);
  });
});
