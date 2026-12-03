import { describe, expect, it } from 'vitest';
import { DEFAULT_ROI_TAGS, cleanTagName, findOption, roiTagChanges, roiTagOf, sanitizeRoiCustom, sanitizeRoiTags, STD_DEPARTMENTS } from './roiTags';
import { priceBook } from '@/lib/pricing/catalog';
import { defaultDraft, normalizeDraft } from './draft';
import { diffDrafts } from './diff';

describe('roi tags', () => {
  it('falls back to the suggested tags per component', () => {
    expect(roiTagOf(undefined, 'fallsHospitalization')).toEqual(DEFAULT_ROI_TAGS.fallsHospitalization);
    expect(roiTagOf({ fallsHospitalization: { depts: ['Finance'], type: null } }, 'fallsHospitalization')).toEqual({ depts: ['Finance'], type: null });
    expect(roiTagOf({ fallsHospitalization: { depts: [], type: null } }, 'staffingAlignment')).toEqual(DEFAULT_ROI_TAGS.staffingAlignment);
    // Every component has a suggested ROI type.
    for (const t of Object.values(DEFAULT_ROI_TAGS)) expect(t.type).toBeTruthy();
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
    expect(sanitizeRoiTags({ nope: { depts: ['A'] }, techReplacement: { depts: ['Clinical', 'clinical', ' ', 7], type: '  ' } })).toEqual({ techReplacement: { depts: ['Clinical', '7'], type: null } });
    // Valuation and CFO inputs carry no tags.
    expect(sanitizeRoiTags({ valuation: { depts: ['Finance'], type: 'Cost Savings' } })).toBeUndefined();
  });

  it('moves tags saved on the old Assumptions groups to their components', () => {
    const t = sanitizeRoiTags({
      revenue: { depts: ['Finance'], type: 'Revenue Growth' },
      falls: { depts: ['Clinical'], type: 'Risk Mitigation' },
      staffing: { depts: ['Staffing'], type: 'Cost Savings' },
      // A component's own tag wins over its old group's.
      fallsDischarge: { depts: ['Sales'], type: 'Revenue Growth' },
    });
    expect(t).toEqual({
      fallsDischarge: { depts: ['Sales'], type: 'Revenue Growth' },
      careRevenueRecapture: { depts: ['Finance'], type: 'Revenue Growth' },
      fallsHospitalization: { depts: ['Clinical'], type: 'Risk Mitigation' },
      staffingAlignment: { depts: ['Staffing'], type: 'Cost Savings' },
    });
    // Old tags read through normalizeDraft, and aren't a Version History change on their own.
    const d = normalizeDraft({ ...defaultDraft('X', priceBook()), roiTags: { movein: { depts: ['Sales'], type: 'Revenue Growth' } } as never });
    expect(d.roiTags).toEqual({ moveInImpact: { depts: ['Sales'], type: 'Revenue Growth' } });
    expect(roiTagChanges({ movein: { depts: ['Sales'], type: 'Revenue Growth' } } as never, d.roiTags)).toEqual([]);
    expect(sanitizeRoiCustom({ depts: ['Hospice', 'hospice'], types: [] })).toEqual({ depts: ['Hospice'], types: [] });
    expect(sanitizeRoiCustom({ depts: [], types: [] })).toBeUndefined();
  });

  it('keeps tags through normalizeDraft', () => {
    const d = normalizeDraft({ ...defaultDraft('X', priceBook()), roiTags: { moveInImpact: { depts: ['Sales'], type: 'Revenue Growth' } }, roiCustom: { depts: ['Quality'], types: [] } });
    expect(d.roiTags).toEqual({ moveInImpact: { depts: ['Sales'], type: 'Revenue Growth' } });
    expect(d.roiCustom).toEqual({ depts: ['Quality'], types: [] });
  });

  it('lists tag changes for Version History', () => {
    expect(roiTagChanges(undefined, undefined)).toEqual([]);
    // Saving the defaults explicitly isn't a change.
    expect(roiTagChanges(undefined, { fallsHospitalization: DEFAULT_ROI_TAGS.fallsHospitalization })).toEqual([]);
    expect(roiTagChanges(undefined, { fallsHospitalization: { depts: ['Clinical'], type: 'Risk Mitigation' } })).toEqual([
      { label: 'Falls → Hospitalization: Departments impacted', from: 'Clinical, Operations', to: 'Clinical' },
      { label: 'Falls → Hospitalization: ROI type', from: 'Cost Avoidance', to: 'Risk Mitigation' },
    ]);
    const a = defaultDraft('X', priceBook());
    const b = { ...a, roiTags: { staffingAlignment: { depts: ['Staffing'], type: null } }, roiCustom: { depts: ['X'], types: [] } };
    const cs = diffDrafts(a, b);
    expect(cs).toEqual([
      { group: 'ROI Setup', label: 'Staffing Alignment: Departments impacted', from: 'Staffing, Operations', to: 'Staffing' },
      { group: 'ROI Setup', label: 'Staffing Alignment: ROI type', from: 'Cost Savings', to: 'not set' },
    ]);
  });
});
