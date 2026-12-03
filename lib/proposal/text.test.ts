import { describe, expect, it } from 'vitest';
import { sanitizeEdits } from './text';

describe('proposal text edits', () => {
  it('accepts wording kept per product mix ("…@mix") alongside ordinary keys', () => {
    const edits = { 'bc.opunit.recurring.desc@mon': 'Monthly costs', 'bc.scope.unitPrices': 'Unit prices', 'cp.ab12cd34.bc.title': 'Copy' };
    expect(sanitizeEdits(edits)).toEqual(edits);
  });
  it('still rejects keys that aren’t keys', () => {
    expect(() => sanitizeEdits({ '@mon': 'x' })).toThrow(/Bad text key/);
    expect(() => sanitizeEdits({ 'bc.title<script>': 'x' })).toThrow(/Bad text key/);
    expect(() => sanitizeEdits({ 'bc.title': 5 })).toThrow(/must be a string/);
  });
});
