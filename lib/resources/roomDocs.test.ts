import { describe, expect, it } from 'vitest';
import { docState, type RoomDocOption } from './roomDocs';

const docs: RoomDocOption[] = [{ id: 'doc-a', name: 'ROI analysis', type: 'roi', pages: 7, print: 'p2' }];
const shared = (prints: Record<string, string>) => ({ versionId: 3, versionNo: 3, figures: true, prints });

describe('docState', () => {
  it('follows the shared version when unchanged', () => {
    expect(docState({ pageId: 'doc-a' }, docs, shared({ 'doc-a': 'p2' }))).toMatchObject({ warn: false, line: 'Follows the shared version (v3)' });
  });
  it('flags edits since the shared version', () => {
    expect(docState({ pageId: 'doc-a' }, docs, shared({ 'doc-a': 'p1' }))).toMatchObject({ warn: true, line: 'Edited since v3' });
  });
  it('flags a document the shared version lacks', () => {
    expect(docState({ pageId: 'doc-a' }, docs, shared({}))).toMatchObject({ warn: true, line: 'Not in v3: update the link to show it' });
  });
  it('flags a deleted document and waits for a link', () => {
    expect(docState({ pageId: 'doc-a' }, [], shared({ 'doc-a': 'p2' })).line).toBe('Deleted since v3');
    expect(docState({ pageId: 'doc-a' }, docs, null)).toMatchObject({ warn: false, line: 'Shows once you share the link' });
  });
});
