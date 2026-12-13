import { describe, expect, it } from 'vitest';
import { locateEdit, wordDiff } from './diff';

const find = (a: string, b: string) => wordDiff(a, b).map((d) => {
  const r = locateEdit(b, d);
  return r && !('end' in r && r.end === true) ? { ...d, at: r as { start: number; end: number } } : { ...d, at: r };
});

describe('locateEdit', () => {
  it('finds removed words at the point they were taken from', () => {
    const a = 'Either party may terminate if the other party materially breaches this agreement; or becomes insolvent.';
    const b = 'Either party may terminate if the other party becomes insolvent.';
    const [d] = find(a, b);
    const r = d.at as { start: number; end: number };
    expect(r.start).toBe(r.end);
    expect(b.slice(0, r.start)).toBe('Either party may terminate if the other party ');
  });
  it('finds inserted words, picking the right one of two', () => {
    const a = 'Fees are due in 30 days. Late fees are due in 30 days.';
    const b = 'Fees are due in 30 days. Late fees are due in 60 days.';
    const [d] = find(a, b);
    const r = d.at as { start: number; end: number };
    expect(b.slice(r.start, r.end)).toBe(d.inserted);
    expect(r.start).toBeGreaterThan(30);
  });
  it('copes with different spacing', () => {
    const r = locateEdit('The  term is\tthree years.', { deleted: 'two', inserted: 'three', before: 'The term is ', after: ' years.' }) as { start: number; end: number };
    expect('The  term is\tthree years.'.slice(r.start, r.end)).toBe('three');
  });
  it('marks a removed paragraph, and gives up when the words around it are gone', () => {
    expect(locateEdit('Anything', { deleted: 'A whole paragraph', inserted: '', before: '', after: '' })).toEqual({ end: true });
    expect(locateEdit('Something else entirely', { deleted: 'x', inserted: '', before: 'not here ', after: ' either' })).toBeNull();
  });
});
