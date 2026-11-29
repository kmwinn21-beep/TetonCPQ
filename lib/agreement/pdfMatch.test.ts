import { describe, expect, it } from 'vitest';
import { guessDoc } from './pdfMatch';

const docs = [
  { id: 1, name: 'Master Services Agreement', kind: 'msa' },
  { id: 2, name: 'Order Form', kind: 'order_form' },
];

describe('matching dropped PDFs to documents', () => {
  it('uses the document name, initials and kind', () => {
    expect(guessDoc('MSA - Dial Senior Living - final.pdf', docs)).toBe(1);
    expect(guessDoc('Master_Services_Agreement_v4.pdf', docs)).toBe(1);
    expect(guessDoc('Teton Order Form #1 - Dial (2).pdf', docs)).toBe(2);
    expect(guessDoc('order-form-final.PDF', docs)).toBe(2);
  });
  it('asks when it can’t tell', () => {
    expect(guessDoc('Dial final signed copy.pdf', docs)).toBeNull();
    expect(guessDoc('MSA and Order Form.pdf', docs)).toBeNull();
  });
});
