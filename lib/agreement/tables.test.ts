import { describe, expect, it } from 'vitest';
import { parseDocx } from './docx';
import { del, ins, makeDocx, p, r } from './testDocx';
import { acceptedTextOf } from '@/components/agreement/compare';
import { cellLabel } from '@/components/agreement/DocView';

const line = '<w:top w:val="single" w:sz="8"/><w:left w:val="single" w:sz="8"/><w:bottom w:val="single" w:sz="8"/><w:right w:val="single" w:sz="8"/>';
const none = '<w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/><w:right w:val="nil"/>';
const tc = (body: string, opts: { span?: number; vm?: 'restart' | 'cont'; borders?: string } = {}) =>
  `<w:tc><w:tcPr>${opts.span ? `<w:gridSpan w:val="${opts.span}"/>` : ''}${opts.vm ? `<w:vMerge${opts.vm === 'restart' ? ' w:val="restart"' : ''}/>` : ''}<w:tcBorders>${opts.borders ?? line}</w:tcBorders></w:tcPr>${body}</w:tc>`;
const tr = (...cells: string[]) => `<w:tr>${cells.join('')}</w:tr>`;
const tbl = (...rows: string[]) => `<w:tbl><w:tblPr><w:tblBorders>${none}</w:tblBorders></w:tblPr>${rows.join('')}</w:tbl>`;

// Like the Order Form: a title across the table, headings, a row with a redlined price, a merged cell down.
const fees = tbl(
  tr(tc(p(r('Core Recurring Fees')), { span: 3 })),
  tr(tc(p(r('Community'))), tc(p(r('Beds'))), tc(p(r('Per Bed Rate')))),
  tr(tc(p(r('Jackson Creek')), { vm: 'restart' }), tc(p(r('137'))), tc(p(del(1, 'Dana', '$99'), ins(2, 'Dana', '$89')))),
  tr(tc(p(r('')), { vm: 'cont' }), tc(p(r('20'))), tc(p(r('$99')))),
);
const sig = tbl(tr(tc(p(r('For the Client')), { borders: none }), tc(p(r('For Teton')), { borders: none })), tr(tc(p(r('Name:')), { borders: none }), tc(p(r('Mikkel')), { borders: none })));

describe('tables in agreement documents', () => {
  const doc = parseDocx(makeDocx([p(r('Fees.')), fees, p(r('Signatures')), sig]));
  const ps = doc.paragraphs;

  it('each cell paragraph knows its table, row, column, span, merge and lines', () => {
    const title = ps.find((x) => x.segments.map((s) => s.text).join('') === 'Core Recurring Fees')!;
    expect(title.cell).toMatchObject({ t: 0, r: 0, c: 0, span: 3, borders: true, edges: 'trbl' });
    const price = ps[doc.changes[0].paragraph];
    expect(price.cell).toMatchObject({ t: 0, r: 2, c: 2, span: 1 });
    expect(ps.find((x) => x.cell?.r === 3 && x.cell.c === 0)!.cell!.vm).toBe('cont');
    expect(ps.find((x) => x.segments[0]?.text === 'For Teton')!.cell).toMatchObject({ t: 1, r: 0, c: 1, borders: false, edges: '' });
    expect(ps[0].cell).toBeUndefined();
  });

  it('changes in cells are read as usual, and say where they are', () => {
    expect(doc.changes.map((c) => [c.kind, c.deleted, c.inserted])).toEqual([['replace', '$99', '$89']]);
    expect(cellLabel(ps, doc.changes[0].paragraph)).toBe('Table: Core Recurring Fees · Jackson Creek · Per Bed Rate');
    expect(cellLabel(ps, 0)).toBeNull();
  });

  it('compare reads a table row as one line', () => {
    expect(acceptedTextOf(ps)).toEqual(['Fees.', 'Core Recurring Fees', 'Community  |  Beds  |  Per Bed Rate', 'Jackson Creek  |  137  |  $89', '  |  20  |  $99', 'Signatures', 'For the Client  |  For Teton', 'Name:  |  Mikkel']);
  });
});
