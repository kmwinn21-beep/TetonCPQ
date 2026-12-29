import { describe, expect, it } from 'vitest';
import { inlines, miniBlocks, safeHref } from './miniText';

describe('light formatting for text blocks', () => {
  it('reads bold, italic and links, and keeps unsafe links as text', () => {
    expect(inlines('Hi **there**, *see* [the deck](https://example.com/d)')).toEqual([
      { t: 'text', v: 'Hi ' },
      { t: 'b', v: 'there' },
      { t: 'text', v: ', ' },
      { t: 'i', v: 'see' },
      { t: 'text', v: ' ' },
      { t: 'a', v: 'the deck', href: 'https://example.com/d' },
    ]);
    expect(inlines('[x](javascript:alert(1))')[0]).toMatchObject({ t: 'text' });
    expect(safeHref('mailto:dana@example.com')).toBe('mailto:dana@example.com');
    expect(safeHref('data:text/html,hi')).toBeNull();
  });

  it('groups lines into paragraphs, headings and lists', () => {
    const b = miniBlocks('Intro line\nstill intro\n\n## Before kick-off\n- Floor plans\n- An IT contact\n1. Sign\n2. Kick off\n\nThanks');
    expect(b.map((x) => x.t)).toEqual(['p', 'h', 'ul', 'ol', 'p']);
    expect(b[0]).toEqual({ t: 'p', inl: [{ t: 'text', v: 'Intro line\nstill intro' }] });
    expect(b[2]).toMatchObject({ items: [[{ v: 'Floor plans' }], [{ v: 'An IT contact' }]] });
    expect(b[3]).toMatchObject({ items: [[{ v: 'Sign' }], [{ v: 'Kick off' }]] });
  });
});
