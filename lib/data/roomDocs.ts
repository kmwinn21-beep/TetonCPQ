/**
 * Documents in a deal room (deal_resources kind 'document'): which ones a prospect may read, taken from the version
 * the link shares, so they never see a newer draft. Reading one needs the version's figures, so a version without
 * them (a room-only link on an unsaved draft) shows none; neither does a person whose access hides the proposal.
 */
import type { Client } from '@libsql/client';
import type { BcDoc } from '@/lib/proposal/layout';
import { docsOf } from '@/lib/proposal/docs';
import { getVersion } from './quotes';
import { getProposalCustomization } from './proposalText';
import { prospectAccess } from './agreementDocs';
import type { PublicLink } from './shareLinks';

export interface RoomDocs {
  /** The documents this person may read, by id. */
  docs: Map<string, BcDoc>;
}

export async function roomDocsFor(db: Client, l: PublicLink, who: { email: string; team?: boolean | null }): Promise<RoomDocs> {
  const none: RoomDocs = { docs: new Map() };
  const v = await getVersion(db, l.versionId);
  if (!v?.outputs) return none;
  // A link with the proposal: only people who may see the proposal see its documents. A deal-room-only link: anyone on it.
  if (l.content !== 'room' && !who.team && !(await prospectAccess(db, l.dealId, who.email)).showProposal) return none;
  const stored = await getProposalCustomization(db, v.id);
  return { docs: new Map(docsOf(stored.layout).map((d) => [d.id, d])) };
}
