import { describe, expect, it } from 'vitest';
import { DEFAULT_LAYOUT, sanitizeLayout, type ProposalLayout } from './layout';
import { addDoc, canHide, copyPage, createDoc, dropPage, prospectLayout, removeDoc, setShown } from './docs';
import { applyTemplate, dealVars, standardBusinessCase, templateDoc, templateFrom } from './templates';

const base = (extra: Partial<ProposalLayout> = {}): ProposalLayout => ({ ...structuredClone(DEFAULT_LAYOUT), bcPages: ['cover', 'execsum', 'roi', 'bcpage-x', 'terms'], bcCustom: { 'bcpage-x': { title: 'Clinical', html: '<p>x</p>' } }, bcGaps: { roi: { a: 8 } }, bcChart: 'stacked', ...extra });

describe('documents', () => {
  it('starts a document from its type, a blank page or copies of proposal pages', () => {
    const p = { edits: { 'bc.roi.lede': 'Mine' }, layout: base({ bcHiddenPages: ['terms'] }) };
    const roi = createDoc(p, { name: '  ROI   analysis ', type: 'roi', start: 'starter', id: 'doc-abcd1' });
    expect(roi).toMatchObject({ id: 'doc-abcd1', name: 'ROI analysis', type: 'roi', edits: { 'bc.roi.lede': 'Mine' } });
    expect(roi.layout.bcPages).toEqual(['cover', 'roi', 'success', 'whatif', 'summary', 'assumptions']);
    // The proposal's view settings come along; its other pages' settings, documents and hidden pages don't.
    expect(roi.layout.bcChart).toBe('stacked');
    expect(roi.layout.bcGaps).toEqual({ roi: { a: 8 } });
    expect(roi.layout.bcCustom).toEqual({});
    expect(roi.layout.bcHiddenPages).toBeUndefined();
    const blank = createDoc(p, { name: '', type: 'other', start: 'blank' });
    expect(blank.name).toBe('Other document');
    expect(blank.layout.bcPages).toHaveLength(2);
    expect(Object.values(blank.layout.bcCustom ?? {})).toEqual([{ title: '', html: '', header: { eyebrow: '', lede: '' } }]);
    const copy = createDoc(p, { name: 'CFO', type: 'pricing', start: 'copy', pick: ['bcpage-x', 'nope', 'terms'] });
    expect(copy.layout.bcPages).toEqual(['bcpage-x', 'terms']);
    expect(copy.layout.bcCustom).toEqual({ 'bcpage-x': { title: 'Clinical', html: '<p>x</p>' } });
  });

  it('copies and moves a page with its settings, once per document', () => {
    const from = { edits: { 'bc.a': 'A', 'bc.b': 'B' }, layout: base() };
    const to = { edits: { 'bc.a': 'Own' }, layout: { ...structuredClone(DEFAULT_LAYOUT), bcPages: ['cover'] } };
    const out = copyPage(from, 'bcpage-x', to);
    expect(out.layout.bcPages).toEqual(['cover', 'bcpage-x']);
    expect(out.layout.bcCustom).toEqual({ 'bcpage-x': { title: 'Clinical', html: '<p>x</p>' } });
    expect(out.edits).toEqual({ 'bc.a': 'Own', 'bc.b': 'B' });
    expect(copyPage(from, 'cover', to)).toBe(to);
    const moved = dropPage(base({ bcHiddenPages: ['roi'] }), 'roi');
    expect(moved.bcPages).toEqual(['cover', 'execsum', 'bcpage-x', 'terms']);
    expect(moved.bcGaps).toEqual({});
    expect(moved.bcHiddenPages).toBeUndefined();
  });

  it('hides pages from the prospect, keeping the cover and one page', () => {
    let l = base();
    l = setShown(l, 'roi', false);
    l = setShown(l, 'cover', false);
    expect(l.bcHiddenPages).toEqual(['roi']);
    l = { ...l, bcPages: ['cover', 'roi'] };
    expect(canHide(l, 'roi')).toBe(true); // already hidden: can be shown again
    expect(canHide({ ...l, bcHiddenPages: undefined }, 'roi')).toBe(false);
    const doc = createDoc({ edits: {}, layout: l }, { name: 'ROI', type: 'roi', start: 'starter' });
    const pv = prospectLayout(addDoc(base({ bcHiddenPages: ['roi'] }), doc));
    expect(pv.bcPages).toEqual(['cover', 'execsum', 'bcpage-x', 'terms']);
    expect(pv.bcDocs).toBeUndefined();
    expect(pv.bcHiddenPages).toBeUndefined();
  });

  it('keeps documents through saving, templates and the standard reset', () => {
    const doc = createDoc({ edits: { 'bc.x': 'For ABC Senior Living', 'cover.t': 'std' }, layout: base() }, { name: 'ROI', type: 'roi', start: 'starter', id: 'doc-abcd1' });
    const l = addDoc(base({ bcHiddenPages: ['terms'] }), doc);
    const saved = sanitizeLayout(JSON.parse(JSON.stringify(l)), (h) => h);
    expect(saved.bcDocs?.[0]).toMatchObject({ id: 'doc-abcd1', name: 'ROI', type: 'roi' });
    expect(saved.bcDocs?.[0].layout.bcPages).toEqual(doc.layout.bcPages);
    expect(saved.bcHiddenPages).toEqual(['terms']);
    expect(() => sanitizeLayout({ bcDocs: [{ id: 'nope' }] }, (h) => h)).toThrow();
    // A document inside a document is dropped.
    expect(sanitizeLayout({ bcDocs: [{ ...doc, layout: { ...doc.layout, bcDocs: [doc] } }] }, (h) => h).bcDocs?.[0].layout.bcDocs).toBeUndefined();

    const tpl = templateFrom({}, saved, dealVars({ customerName: 'ABC Senior Living', communities: [] }));
    expect(tpl.layout.bcDocs?.[0].edits).toEqual({ 'bc.x': 'For {customer}' });
    expect(tpl.layout.bcHiddenPages).toEqual(['terms']);
    const other = addDoc(base(), createDoc({ edits: {}, layout: base() }, { name: 'Mine', type: 'other', start: 'blank', id: 'doc-mine1' }));
    const applied = applyTemplate({ edits: {}, layout: other }, tpl, 'all', { id: 1, name: 'T' });
    expect(applied.layout.bcDocs?.map((d) => d.name)).toEqual(['Mine', 'ROI']);
    expect(applied.layout.bcDocs?.[1].id).not.toBe('doc-abcd1');
    expect(standardBusinessCase(applied).layout.bcDocs).toHaveLength(2);
    expect(removeDoc(applied.layout, 'doc-mine1').bcDocs?.map((d) => d.name)).toEqual(['ROI']);
  });

  it('starts a document from a saved template: its pages and wording, not its documents or hidden pages', () => {
    const inner = createDoc({ edits: {}, layout: base() }, { name: 'Inner', type: 'other', start: 'blank', id: 'doc-inner1' });
    const tpl = { edits: { 'bc.roi.lede': 'For {customer}' }, layout: { bcPages: ['cover', 'roi', 'bcpage-t'], bcCustom: { 'bcpage-t': { title: 'Why now', html: '' } }, bcHiddenPages: ['roi'], bcDocs: [inner] } as Partial<ProposalLayout> };
    const proposal = { edits: { 'bc.roi.lede': 'Mine', 'cover.t': 'std' }, layout: addDoc(base({ bcHiddenPages: ['terms'] }), inner) };
    const content = templateDoc(proposal, tpl, { id: 3, name: 'CFO' });
    const doc = createDoc(proposal, { name: 'CFO pack', type: 'bc', start: 'template', content, id: 'doc-tpl01' });
    expect(doc.layout.bcPages).toEqual(['cover', 'roi', 'bcpage-t']);
    expect(Object.keys(doc.layout.bcCustom ?? {})).toEqual(['bcpage-t']);
    expect(doc.layout.bcDocs).toBeUndefined();
    expect(doc.layout.bcHiddenPages).toBeUndefined();
    expect(doc.layout.bcTemplate).toBeUndefined();
    expect(doc.edits).toEqual({ 'bc.roi.lede': 'For {customer}', 'cover.t': 'std' });
    // The proposal itself is untouched.
    expect(proposal.layout.bcPages).toEqual(['cover', 'execsum', 'roi', 'bcpage-x', 'terms']);
    const saved = sanitizeLayout(JSON.parse(JSON.stringify(addDoc(proposal.layout, doc))), (h) => h);
    expect(saved.bcDocs?.map((d) => d.id)).toEqual(['doc-inner1', 'doc-tpl01']);
  });
});
