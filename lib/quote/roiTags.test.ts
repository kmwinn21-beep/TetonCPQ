import { describe, expect, it } from 'vitest';
import { DEFAULT_ROI_TAGS, cleanTagName, findOption, roiTagChanges, roiTagOf, sanitizeRoiCustom, sanitizeRoiTags, STD_DEPARTMENTS } from './roiTags';
import { priceBook } from '@/lib/pricing/catalog';
import { defaultDraft, normalizeDraft } from './draft';
import { diffDrafts } from './diff';

describe('roi tags', () => {
  it('falls back to the suggested tags per group', () => {
    expect(roiTagOf(undefined, 'falls')).toEqual(DEFAULT_ROI_TAGS.falls);
    expect(roiTagOf({ falls: { depts: ['Finance'], type: null } }, 'falls')).toEqual({ depts: ['Finance'], type: null });
    expect(roiTagOf({ falls: { depts: [], type: null } }, 'staffing')).toEqual(DEFAULT_ROI_TAGS.staffing);
  });

  it('tidies names and finds existing options ignoring case', () => {
    expect(cleanTagName('  Risk   &  Compliance ')).toBe('Risk & Compliance');
    expect(cleanTagName('x'.repeat(60))).toHaveLength(40);
    expect(findOption('finance', [STD_DEPARTMENTS])).toBe('Finance');
    expect(findOption('Quality', [STD_DEPARTMENTS, ['quality']])).toBe('quality');
    expect(findOption('  ', [STD_DEPARTMENTS])).toBeNull();
  });

  it('sanitizes saved tags and deal-only options', () => {
    expect(sanitizeRoiTags(null)).toBeUndefined();
    expect(sanitizeRoiTags({ nope: { depts: ['A'] }, falls: { depts: ['Clinical', 'clinical', ' ', 7], type: '  ' } })).toEqual({ falls: { depts: ['Clinical', '7'], type: null } });
    // Valuation and CFO inputs carry no tags.
    expect(sanitizeRoiTags({ valuation: { depts: ['Finance'], type: 'Cost Savings' } })).toBeUndefined();
    expect(sanitizeRoiCustom({ depts: ['Hospice', 'hospice'], types: [] })).toEqual({ depts: ['Hospice'], types: [] });
    expect(sanitizeRoiCustom({ depts: [], types: [] })).toBeUndefined();
  });

  it('keeps tags through normalizeDraft', () => {
    const d = normalizeDraft({ ...defaultDraft('X', priceBook()), roiTags: { movein: { depts: ['Sales'], type: 'Revenue Growth' } }, roiCustom: { depts: ['Quality'], types: [] } });
    expect(d.roiTags).toEqual({ movein: { depts: ['Sales'], type: 'Revenue Growth' } });
    expect(d.roiCustom).toEqual({ depts: ['Quality'], types: [] });
  });

  it('lists tag changes for Version History', () => {
    expect(roiTagChanges(undefined, undefined)).toEqual([]);
    // Saving the defaults explicitly isn't a change.
    expect(roiTagChanges(undefined, { falls: DEFAULT_ROI_TAGS.falls })).toEqual([]);
    expect(roiTagChanges(undefined, { falls: { depts: ['Clinical'], type: 'Risk Mitigation' } })).toEqual([
      { label: 'Client — falls: Departments impacted', from: 'Clinical, Operations', to: 'Clinical' },
      { label: 'Client — falls: ROI type', from: 'Cost Avoidance', to: 'Risk Mitigation' },
    ]);
    const a = defaultDraft('X', priceBook());
    const b = { ...a, roiTags: { staffing: { depts: ['Staffing'], type: null } }, roiCustom: { depts: ['X'], types: [] } };
    const cs = diffDrafts(a, b);
    expect(cs).toEqual([
      { group: 'ROI Assumptions', label: 'Client — night staffing: Departments impacted', from: 'Staffing, Operations', to: 'Staffing' },
      { group: 'ROI Assumptions', label: 'Client — night staffing: ROI type', from: 'Cost Savings', to: 'not set' },
    ]);
  });
});
