/** A deal room document card against the version the link shares (shared by the editor and the proposal's strip). */
import type { DocType } from '@/lib/proposal/layout';
import type { Resource } from './model';

export interface RoomDocOption {
  id: string;
  name: string;
  type: DocType;
  pages: number;
  print: string;
}
export interface SharedDocs {
  versionId: number;
  versionNo: number;
  figures: boolean;
  prints: Record<string, string>;
}
/** How a document card stands against the version the link shares. */
export function docState(r: Pick<Resource, 'pageId'>, docs: RoomDocOption[], shared: SharedDocs | null): { doc: RoomDocOption | null; line: string; warn: boolean } {
  const doc = docs.find((x) => x.id === r.pageId) ?? null;
  if (!shared) return { doc, line: 'Shows once you share the link', warn: false };
  const was = r.pageId ? shared.prints[r.pageId] : undefined;
  if (!was) return { doc, line: `Not in v${shared.versionNo}: update the link to show it`, warn: true };
  if (doc && doc.print !== was) return { doc, line: `Edited since v${shared.versionNo}`, warn: true };
  if (!doc) return { doc, line: `Deleted since v${shared.versionNo}`, warn: true };
  return { doc, line: `Follows the shared version (v${shared.versionNo})`, warn: false };
}
